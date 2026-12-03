// Projects "Media files download" job (replaces backend/projectMediaFileDownload.py).
//
// The project list page only saves a request (tbl_project_folder_download_log, status 0).
// This job, run every few minutes from server.js, does the rest, one request at a time:
//   1. builds a ZIP of the user's project documents (same files and folders as the Python script)
//   2. emails a download link that works for 3 hours (projectMediaLinkDownload serves it)
//   3. deletes ZIPs whose link has expired
//
// Status values in tbl_project_folder_download_log:
//   0 = requested, 2 = being processed, 1 = ZIP ready and email sent,
//   3 = link expired (ZIP deleted), 4 = failed (no projects / ZIP or email failed / ZIP missing)
//
// To keep the website responsive the ZIP is streamed straight to disk (files are not copied to a
// temporary folder first) with light compression, and only one request is handled at a time.

import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import archiver from 'archiver';
import nodemailer from 'nodemailer';
import { pool } from '../db.js';

const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const UPLOADS_DIR = path.join(BACKEND_ROOT, 'fileuploads');
const PROJECT_DOCUMENTS_DIR = path.join(UPLOADS_DIR, 'Project_Documents');
const CLEARANCE_DIR = path.join(UPLOADS_DIR, 'Clearance_Document');
export const MEDIA_ZIP_DIR = path.join(UPLOADS_DIR, 'project-media-files-download');

const LINK_VALID_HOURS = 3;

const STATUS = { REQUESTED: 0, READY: 1, PROCESSING: 2, EXPIRED: 3, FAILED: 4 };

// Same as the Python script: these roles get every project, all other roles only their organisation's
const ALL_PROJECT_ROLE_IDS = new Set([2, 3, 4, 5, 8]);

const UNDER_TENDERING_FOLDERS = [
    'Technical_Sactioned_Obtained',
    'Tender_Document_Approved',
    'Tender_Notice_Issued',
    'Technical_Evaluation_Completed',
    'Financial_Evaluation_Completed',
    'Work_Awarded',
    'Contract_Agreement_Signed',
];

const PROJECT_FILES_SQL = `
    SELECT
        tbl_project.project_id,
        tbl_sub_project.sub_project_id,
        tbl_project.on_sub_project_available,
        document_type,
        document_name,
        clearance_document
    FROM tbl_project
    LEFT JOIN tbl_sub_project
        ON tbl_sub_project.project_id = tbl_project.project_id
    LEFT JOIN tbl_project_document
        ON tbl_project.project_id = tbl_project_document.project_id
        OR tbl_sub_project.sub_project_id = tbl_project_document.sub_project_id
    LEFT JOIN tbl_project_clearances
        ON tbl_project.project_id = tbl_project_clearances.project_id
        OR tbl_sub_project.sub_project_id = tbl_project_clearances.sub_project_id
    WHERE
        (
            (tbl_sub_project.sub_project_id IS NOT NULL AND tbl_sub_project.sub_status = 1)
            OR
            (tbl_sub_project.sub_project_id IS NULL AND tbl_project.status = 1)
        )`;

const ORGANISATION_FILTER_SQL = `
        AND ISNULL(tbl_sub_project.sub_organisation_id, tbl_project.organisation_id) = @organisationId`;

let running = false;

// On by default only on production; MEDIA_FILES_JOB=true/false in .env overrides it.
// (Locally the database holds real users' requests, so it must be switched on on purpose.)
export function isMediaFilesJobEnabled() {
    const flag = String(process.env.MEDIA_FILES_JOB || '').trim().toLowerCase();
    if (flag === 'true') return true;
    if (flag === 'false') return false;
    return process.env.NODE_ENV === 'production';
}

function mediaFilesMailer() {
    // Outlook (Office 365) with SENDER_EMAIL / SENDER_PASSWORD, as the Python script did
    return nodemailer.createTransport({
        host: 'smtp.office365.com',
        port: 587,
        secure: false,
        auth: {
            user: process.env.SENDER_EMAIL,
            pass: process.env.SENDER_PASSWORD,
        },
    });
}

async function sendDownloadEmail(receiverEmail, token) {
    const downloadLink = `${process.env.BASE_URL}/project-media-files-download/${token}`;
    const text = `Hello,

Your project media files are ready for download.

Download Link:
${downloadLink}

This download link will expire after ${LINK_VALID_HOURS} hours.

Regards,
Sagarmanthan Team
`;
    await mediaFilesMailer().sendMail({
        from: process.env.SENDER_EMAIL,
        to: receiverEmail,
        subject: 'Project Media Files Download',
        text,
    });
}

// A file name from the database, only if it stays inside baseDir (no "../" tricks)
function fileInside(baseDir, ...parts) {
    const full = path.resolve(baseDir, ...parts.map(String));
    return full.startsWith(baseDir + path.sep) ? full : null;
}

async function isExistingFile(filePath) {
    if (!filePath) return false;
    try {
        return (await fsp.stat(filePath)).isFile();
    } catch {
        return false;
    }
}

async function removeFile(filePath) {
    try {
        await fsp.rm(filePath, { force: true });
    } catch (err) {
        console.error(`[MEDIA_FILES] Could not delete ${filePath}:`, err.message);
    }
}

// Folders and files of the ZIP, laid out as the Python script did:
//   <project or sub-project id>/Basic Information/<document>
//   <project or sub-project id>/Clearance/<clearance document>
//   <project or sub-project id>/Under Tendering/<stage>.pdf
async function collectZipEntries(projectRows) {
    const folders = new Set();
    const files = new Map(); // name in ZIP -> file on disk (same name twice = copied once)

    // The query repeats each project many times (one row per document x clearance), so every
    // path on disk is checked once and remembered
    const checked = new Map();
    const isFile = (filePath) => {
        if (!checked.has(filePath)) checked.set(filePath, isExistingFile(filePath));
        return checked.get(filePath);
    };

    for (const row of projectRows) {
        const isMainProject = Number(row.on_sub_project_available) === 0;
        const folderId = isMainProject ? row.project_id : (row.sub_project_id ?? row.project_id);
        const base = String(folderId);

        folders.add(`${base}/`);
        folders.add(`${base}/Basic Information/`);
        folders.add(`${base}/Clearance/`);
        folders.add(`${base}/Under Tendering/`);

        if (row.document_name) {
            const source = fileInside(
                PROJECT_DOCUMENTS_DIR,
                row.document_type,
                isMainProject ? 'mainProject' : 'subProject',
                row.document_name,
            );
            const name = `${base}/Basic Information/${path.basename(String(row.document_name))}`;
            if (!files.has(name) && await isFile(source)) files.set(name, source);
        }

        if (row.clearance_document) {
            const source = fileInside(CLEARANCE_DIR, row.clearance_document);
            const name = `${base}/Clearance/${path.basename(String(row.clearance_document))}`;
            if (!files.has(name) && await isFile(source)) files.set(name, source);
        }

        const tenderFileName = `${folderId}.pdf`;
        for (const stage of UNDER_TENDERING_FOLDERS) {
            const name = `${base}/Under Tendering/${stage}.pdf`;
            if (files.has(name)) continue;
            const source = fileInside(PROJECT_DOCUMENTS_DIR, stage, tenderFileName);
            if (await isFile(source)) files.set(name, source);
        }
    }

    return { folders, files };
}

function writeZip(zipPath, { folders, files }) {
    return new Promise((resolve, reject) => {
        const output = fs.createWriteStream(zipPath);
        // Level 1: little CPU. The documents are mostly PDFs, which hardly compress anyway.
        const archive = archiver('zip', { zlib: { level: 1 } });

        output.on('close', resolve);
        output.on('error', reject);
        archive.on('error', reject);
        archive.on('warning', (err) => console.warn('[MEDIA_FILES] ZIP warning:', err.message));

        archive.pipe(output);
        for (const folder of folders) {
            archive.append(null, { name: folder, type: 'directory' });
        }
        for (const [name, source] of files) {
            archive.file(source, { name });
        }
        archive.finalize();
    });
}

async function markFailed(conn, logId, reason) {
    console.log(`[MEDIA_FILES] Log ${logId}: failed (${reason}).`);
    await conn.request()
        .input('logId', logId)
        .query(`
            UPDATE tbl_project_folder_download_log
            SET status = ${STATUS.FAILED}, download_token = NULL, download_expiry_datetime = NULL
            WHERE log_id = @logId`);
}

// Local testing safety lock: MEDIA_FILES_TEST_RECIPIENTS=a@x.com,b@y.com makes the job handle
// only requests for these addresses; every other request is left untouched (never emailed).
// Not set on production.
function testRecipients() {
    return String(process.env.MEDIA_FILES_TEST_RECIPIENTS || '')
        .split(',')
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean);
}

// Takes the oldest waiting request and marks it as being processed, so it is handled only once
async function claimNextRequest(conn) {
    const request = conn.request();
    const recipients = testRecipients();
    let recipientFilter = '';
    if (recipients.length) {
        recipients.forEach((email, i) => request.input(`recipient${i}`, email));
        recipientFilter = `AND LOWER(LTRIM(RTRIM(email_id))) IN (${recipients.map((_, i) => `@recipient${i}`).join(', ')})`;
    }

    const result = await request.query(`
        ;WITH next_request AS (
            SELECT TOP (1) *
            FROM tbl_project_folder_download_log WITH (UPDLOCK, READPAST, ROWLOCK)
            WHERE status = ${STATUS.REQUESTED} AND download_token IS NULL
              ${recipientFilter}
            ORDER BY log_id
        )
        UPDATE next_request
        SET status = ${STATUS.PROCESSING}
        OUTPUT inserted.log_id, inserted.user_id, inserted.email_id`);
    return result.recordset[0] || null;
}

async function processRequest(conn, request) {
    const { log_id: logId, user_id: userId, email_id: receiverEmail } = request;
    console.log(`[MEDIA_FILES] Log ${logId}: building ZIP for user ${userId}.`);

    const userResult = await conn.request()
        .input('userId', userId)
        .query('SELECT role_id, organisation_id FROM tbl_user WHERE user_id = @userId');
    const user = userResult.recordset[0];
    if (!user) {
        await markFailed(conn, logId, 'user not found');
        return;
    }

    const allProjects = ALL_PROJECT_ROLE_IDS.has(Number(user.role_id));
    if (!allProjects && user.organisation_id == null) {
        await markFailed(conn, logId, 'user has no organisation');
        return;
    }

    const projectsRequest = conn.request();
    if (!allProjects) projectsRequest.input('organisationId', user.organisation_id);
    const projectsResult = await projectsRequest.query(
        allProjects ? PROJECT_FILES_SQL : PROJECT_FILES_SQL + ORGANISATION_FILTER_SQL,
    );

    if (!projectsResult.recordset.length) {
        await markFailed(conn, logId, 'no projects found');
        return;
    }

    const token = crypto.randomUUID();
    const zipPath = path.join(MEDIA_ZIP_DIR, `${token}.zip`);

    try {
        const entries = await collectZipEntries(projectsResult.recordset);
        await fsp.mkdir(MEDIA_ZIP_DIR, { recursive: true });
        await writeZip(zipPath, entries);
        console.log(`[MEDIA_FILES] Log ${logId}: ZIP ready (${entries.files.size} files).`);
    } catch (err) {
        console.error(`[MEDIA_FILES] Log ${logId}: ZIP creation failed:`, err.message);
        await removeFile(zipPath);
        await markFailed(conn, logId, 'ZIP creation failed');
        return;
    }

    // Expiry is set with the database clock, the same clock the download route compares with
    await conn.request()
        .input('logId', logId)
        .input('token', token)
        .query(`
            UPDATE tbl_project_folder_download_log
            SET download_token = @token,
                download_expiry_datetime = DATEADD(HOUR, ${LINK_VALID_HOURS}, GETDATE())
            WHERE log_id = @logId AND status = ${STATUS.PROCESSING}`);

    try {
        await sendDownloadEmail(receiverEmail, token);
    } catch (err) {
        console.error(`[MEDIA_FILES] Log ${logId}: email failed:`, err.message);
        await removeFile(zipPath);
        await markFailed(conn, logId, 'email failed');
        return;
    }

    await conn.request()
        .input('logId', logId)
        .query(`
            UPDATE tbl_project_folder_download_log
            SET status = ${STATUS.READY}, mail_sent_datetime = CURRENT_TIMESTAMP
            WHERE log_id = @logId`);
    console.log(`[MEDIA_FILES] Log ${logId}: email sent, link valid for ${LINK_VALID_HOURS} hours.`);
}

// Same checks as the Python script's cleanup_download_files
async function cleanupDownloads(conn) {
    const result = await conn.request().query(`
        SELECT
            log_id,
            download_token,
            CASE
                WHEN download_expiry_datetime IS NULL THEN 'missing'
                WHEN download_expiry_datetime <= GETDATE() THEN 'expired'
                ELSE 'active'
            END AS expiry_state
        FROM tbl_project_folder_download_log
        WHERE status = ${STATUS.READY} AND download_token IS NOT NULL`);

    for (const row of result.recordset) {
        const zipPath = fileInside(MEDIA_ZIP_DIR, `${row.download_token}.zip`);
        let newStatus = null;

        if (row.expiry_state === 'expired') {
            newStatus = STATUS.EXPIRED;
        } else if (row.expiry_state === 'missing' || !(await isExistingFile(zipPath))) {
            newStatus = STATUS.FAILED;
        }
        if (newStatus == null) continue;

        if (zipPath) await removeFile(zipPath);
        await conn.request()
            .input('logId', row.log_id)
            .query(`
                UPDATE tbl_project_folder_download_log
                SET status = ${newStatus}, download_token = NULL, download_expiry_datetime = NULL
                WHERE log_id = @logId AND status = ${STATUS.READY}`);
        console.log(`[MEDIA_FILES] Log ${row.log_id}: ${newStatus === STATUS.EXPIRED ? 'link expired' : 'ZIP missing'}, status ${newStatus}.`);
    }
}

export async function runProjectMediaFilesJob() {
    if (running) return; // the previous run is still busy
    running = true;
    try {
        const conn = await pool;

        // A request left "being processed" means the server stopped in the middle:
        // drop its half-made ZIP and try it again
        const interrupted = await conn.request().query(`
            UPDATE tbl_project_folder_download_log
            SET status = ${STATUS.REQUESTED}, download_token = NULL, download_expiry_datetime = NULL
            OUTPUT deleted.download_token
            WHERE status = ${STATUS.PROCESSING}`);
        for (const row of interrupted.recordset) {
            const zipPath = row.download_token && fileInside(MEDIA_ZIP_DIR, `${row.download_token}.zip`);
            if (zipPath) await removeFile(zipPath);
        }

        let request;
        while ((request = await claimNextRequest(conn))) {
            try {
                await processRequest(conn, request);
            } catch (err) {
                console.error(`[MEDIA_FILES] Log ${request.log_id}: unexpected error:`, err);
                await markFailed(conn, request.log_id, 'unexpected error').catch(() => {});
            }
        }

        await cleanupDownloads(conn);
    } catch (err) {
        console.error('[MEDIA_FILES] Job error:', err);
    } finally {
        running = false;
    }
}

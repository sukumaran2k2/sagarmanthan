import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { pool } from "../../db.js";
import sql from 'mssql';
import { fileURLToPath } from 'url';
import { access, stat } from 'fs/promises';
import { createReadStream } from 'fs';
import { scanFile } from '../../utils/clamav.js';
import { applyDataScope, isWideRole, isOrganisationRole, getDataScope } from "../../middleware/dataScope.js";

// These are the admin role IDs used in the current application context.
const OFV_ORG_MASTER_ADMIN_ROLE_IDS = [2, 3, 4, 5];


async function resolveOrganisationId(tx, organisationSelect, newOrganisation, userID) {

    if (String(organisationSelect).trim().toLowerCase() !== 'others') {

        const organisationID = Number(organisationSelect);

        if (!Number.isInteger(organisationID) || organisationID <= 0) {
            const error = new Error('Invalid organisation.');
            error.statusCode = 400;
            throw error;
        }

        const orgCheck = await new sql.Request(tx)
            .input('organisationID', sql.Int, organisationID)
            .query(`
                SELECT organisation_id
                FROM mmt_organisation
                WHERE organisation_id = @organisationID
            `);

        if (!orgCheck.recordset.length) {
            const error = new Error('Organisation not found.');
            error.statusCode = 400;
            throw error;
        }

        return organisationID;
    }

    const orgName = String(newOrganisation || '').trim();

    if (!orgName) {
        const error = new Error('New organisation name is required.');
        error.statusCode = 400;
        throw error;
    }

    const findRequest = new sql.Request(tx);
    findRequest.input('orgName', sql.NVarChar, orgName);

    const existingOrg = await findRequest.query(`
        SELECT TOP 1 organisation_id
        FROM mmt_organisation WITH (UPDLOCK, HOLDLOCK)
        WHERE LOWER(LTRIM(RTRIM(organisation_name))) =
              LOWER(LTRIM(RTRIM(@orgName)));
    `);

    if (existingOrg.recordset.length > 0) {
        return existingOrg.recordset[0].organisation_id;
    }

    const userRequest = new sql.Request(tx);
    userRequest.input('userID', sql.Int, Number(userID));

    const userResult = await userRequest.query(`
        SELECT role_id
        FROM tbl_user
        WHERE user_id = @userID;
    `);

    if (!userResult.recordset.length) {
        const error = new Error('User not found.');
        error.statusCode = 401;
        throw error;
    }

    const roleID = Number(userResult.recordset[0].role_id);

    if (!OFV_ORG_MASTER_ADMIN_ROLE_IDS.includes(roleID)) {
        const error = new Error(
            'This organisation is not available. Please contact the administrator to add it.'
        );
        error.statusCode = 403;
        throw error;
    }

    const insertRequest = new sql.Request(tx);
    insertRequest.input('orgName', sql.NVarChar, orgName);

    const insertResult = await insertRequest.query(`
        INSERT INTO mmt_organisation (organisation_name)
        OUTPUT INSERTED.organisation_id
        VALUES (@orgName);
    `);

    return insertResult.recordset[0].organisation_id;
}


const OFV_MASTER_IDS = Object.freeze({
    VISIT_TYPE_OTHERS: 8,
    DESIGNATION_OTHERS: 115,
    MINISTRY_ORGANISATION: 14
});


const uploadDestination = './fileuploads/Official_Foreign_Visit';

if (!fs.existsSync(uploadDestination)) {
    fs.mkdirSync(uploadDestination, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, callback) => {
        callback(null, "./fileuploads/Official_Foreign_Visit");
    },
    filename: (req, file, callback) => {
        const uniqueFileName = generateUniqueFileName(file.originalname);
        req.uniqueFileName = uniqueFileName;
        callback(null, uniqueFileName);
    },
});

const fileFilter = (req, file, callback) => {
    const allowedTypes = {
        '.pdf': 'application/pdf',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
    };

    const extension = path.extname(file.originalname).toLowerCase();
    const expectedMimeType = allowedTypes[extension];

    if (expectedMimeType && file.mimetype === expectedMimeType) {
        return callback(null, true);
    }

    return callback(null, false);
};


const upload = multer({ 
    storage: storage,
    fileFilter,
    limits: { fileSize: 2 * 1024 * 1024 } 
});


async function getOFVData(req, res) {
    try
    {
        const conn = await pool;
        
        // Get authenticated user ID
        const userID = Number(req.user.userId);
        const organisationID = Number(req.params.organisationID);

        if (
            !Number.isInteger(userID) ||
            userID <= 0 ||
            !Number.isInteger(organisationID) ||
            organisationID < 0
        ) {
            return res.status(400).json({
                message: 'Invalid user ID or organisation ID'
            });
        }

          const userResult = await conn
            .request()
            .input('userID', sql.Int, userID)
            .query(`
                SELECT role_id, organisation_id
                FROM tbl_user
                WHERE user_id = @userID
            `);

        if (!userResult.recordset.length) {
            return res.status(404).json({
                message: 'User not found'
            });
        }

        const { role_id, organisation_id } = userResult.recordset[0];

        if (await isWideRole(role_id)) {
            const result = await conn.query(` SELECT 
                ofv.id, 
                ofv.fv_id,
                ofv.year, 
                ofv.name, 
                ofv.visit,
                ofv.organisation AS organisation_id,
                ofv.visit_type AS visit_type_id,
                ofv.other_visit_type,
                mmt_ofv_stage.fv_stage_name,
                CASE
                WHEN ofv.organisation = ${OFV_MASTER_IDS.MINISTRY_ORGANISATION} THEN
                    CASE 
                        WHEN ofv.GOI_designation = 'Secretary' THEN 'Secretary'
                        WHEN ofv.GOI_designation = 'SS' THEN 'Special Secretary'
                        WHEN ofv.GOI_designation = 'AS' THEN 'Additional Secretary'
                        WHEN ofv.GOI_designation = 'JS' THEN 'Joint Secretary'
                        WHEN ofv.GOI_designation = 'DIR' THEN 'Director'
                        WHEN ofv.GOI_designation = 'DS' THEN 'Deputy Secretary'
                        WHEN ofv.GOI_designation = 'US' THEN 'Under Secretary'
                        WHEN ofv.GOI_designation = 'SO' THEN 'Section Officer'
                        WHEN ofv.GOI_designation = 'YP/ASO' THEN 'Young Professionals/Assistant Section Officer'
                        ELSE ofv.GOI_designation
                    END

                WHEN ofv.designation_organisation = ${OFV_MASTER_IDS.DESIGNATION_OTHERS} THEN
                    ofv.other_designation

                ELSE
                    desig.designation
            END AS designation,
                org.organisation_name, 
                ofv.to_date,
                ofv.duration, 
                vt.visit_type_name,
                ofv.check_sanctioned, 
                ofv.purpose,
                ofv.visited_completed, 
                ofv.created_by, 
                CONVERT(VARCHAR(10), ofv.updated_date, 23) AS updated_date,
                
                -- Subquery to fetch latest 'Tour' document
                (SELECT TOP 1 doc.file_name
                FROM tbl_ofv_doc doc
                WHERE doc.ofv_id = ofv.id AND doc.doc_related IN ('Tour', 'TourReport')
                ORDER BY doc.id DESC) AS tour_file_name,

                -- Subquery to fetch latest 'Sanction' document
                (SELECT TOP 1 doc.file_name
                FROM tbl_ofv_doc doc
                WHERE doc.ofv_id = ofv.id AND doc.doc_related = 'Sanction'
                ORDER BY doc.id DESC) AS sanction_file_name,

                -- GOI Designation Mapping
                CASE 
                    WHEN ofv.GOI_designation = 'Secretary' THEN 'Secretary'
                    WHEN ofv.GOI_designation = 'SS' THEN 'Special Secretary'
                    WHEN ofv.GOI_designation = 'AS' THEN 'Additional Secretary'
                    WHEN ofv.GOI_designation = 'JS' THEN 'Joint Secretary'
                    WHEN ofv.GOI_designation = 'DIR' THEN 'Director'
                    WHEN ofv.GOI_designation = 'DS' THEN 'Deputy Secretary'
                    WHEN ofv.GOI_designation = 'US' THEN 'Under Secretary'
                    WHEN ofv.GOI_designation = 'SO' THEN 'Section Officer'
                    WHEN ofv.GOI_designation = 'YP/ASO' THEN 'Young Professionals/Assistant Section Officer'
                    ELSE ofv.GOI_designation 
                END AS goi_designation

            FROM 
                tbl_official_foreign_visit ofv
            LEFT JOIN 
                mmt_organisation org ON org.organisation_id = ofv.organisation
            LEFT JOIN
                mmt_ofv_visit_type vt ON vt.Id = ofv.visit_type
            LEFT JOIN
                mmt_designation desig ON desig.id = ofv.designation_organisation
            INNER JOIN 
                mmt_ofv_stage ON mmt_ofv_stage.fv_stage_id = ofv.visit
            ORDER BY 
                ofv.id;

            `);
            res.json(result.recordset);
        }

        else {
        const result = await conn
        .request()
        .input('organisationID', sql.Int, Number(organisationID))
        .query(`

            SELECT 
                ofv.id, 
                ofv.fv_id,
                ofv.year, 
                ofv.name, 
                ofv.visit,
                ofv.organisation AS organisation_id,
                ofv.visit_type AS visit_type_id,
                ofv.other_visit_type,
                mmt_ofv_stage.fv_stage_name,
                CASE
                WHEN ofv.organisation = ${OFV_MASTER_IDS.MINISTRY_ORGANISATION} THEN
                    CASE 
                        WHEN ofv.GOI_designation = 'Secretary' THEN 'Secretary'
                        WHEN ofv.GOI_designation = 'SS' THEN 'Special Secretary'
                        WHEN ofv.GOI_designation = 'AS' THEN 'Additional Secretary'
                        WHEN ofv.GOI_designation = 'JS' THEN 'Joint Secretary'
                        WHEN ofv.GOI_designation = 'DIR' THEN 'Director'
                        WHEN ofv.GOI_designation = 'DS' THEN 'Deputy Secretary'
                        WHEN ofv.GOI_designation = 'US' THEN 'Under Secretary'
                        WHEN ofv.GOI_designation = 'SO' THEN 'Section Officer'
                        WHEN ofv.GOI_designation = 'YP/ASO' THEN 'Young Professionals/Assistant Section Officer'
                        ELSE ofv.GOI_designation
                    END

                WHEN ofv.designation_organisation = ${OFV_MASTER_IDS.DESIGNATION_OTHERS} THEN
                    ofv.other_designation

                ELSE
                    desig.designation
            END AS designation,
                org.organisation_name, 
                ofv.to_date,
                ofv.duration, 
                vt.visit_type_name,
                ofv.check_sanctioned, 
                ofv.purpose,
                ofv.visited_completed, 
                ofv.created_by, 
                CONVERT(VARCHAR(10), ofv.updated_date, 23) AS updated_date,
                ofv.organisation,
     
                -- Tour document
                (
                    SELECT TOP 1 doc.file_name
                    FROM tbl_ofv_doc doc
                    WHERE doc.ofv_id = ofv.id 
                    AND doc.doc_related IN ('Tour', 'TourReport')
                    ORDER BY doc.id DESC
                ) AS tour_file_name,

                -- Sanction document
                (
                    SELECT TOP 1 doc.file_name
                    FROM tbl_ofv_doc doc
                    WHERE doc.ofv_id = ofv.id 
                    AND doc.doc_related = 'Sanction'
                    ORDER BY doc.id DESC
                ) AS sanction_file_name,

                -- GOI Designation Mapping
                CASE 
                    WHEN ofv.GOI_designation = 'Secretary' THEN 'Secretary'
                    WHEN ofv.GOI_designation = 'SS' THEN 'Special Secretary'
                    WHEN ofv.GOI_designation = 'AS' THEN 'Additional Secretary'
                    WHEN ofv.GOI_designation = 'JS' THEN 'Joint Secretary'
                    WHEN ofv.GOI_designation = 'DIR' THEN 'Director'
                    WHEN ofv.GOI_designation = 'DS' THEN 'Deputy Secretary'
                    WHEN ofv.GOI_designation = 'US' THEN 'Under Secretary'
                    WHEN ofv.GOI_designation = 'SO' THEN 'Section Officer'
                    WHEN ofv.GOI_designation = 'YP/ASO' THEN 'Young Professionals/Assistant Section Officer'
                    ELSE ofv.GOI_designation 
                END AS goi_designation

            FROM tbl_official_foreign_visit ofv

            LEFT JOIN mmt_organisation org 
                ON org.organisation_id = ofv.organisation

            LEFT JOIN mmt_ofv_visit_type vt 
                ON vt.Id = ofv.visit_type

            LEFT JOIN mmt_designation desig 
                ON desig.id = ofv.designation_organisation

            INNER JOIN mmt_ofv_stage 
                ON mmt_ofv_stage.fv_stage_id = ofv.visit

            WHERE ofv.organisation = @organisationID

            ORDER BY ofv.id

        `);

        res.json(result.recordset);
    }
    } catch (err) {
        return res.sendStatus(500);
    }
}

async function getUpdateOFVData(req, res) {
    try {
        const conn = await pool;
        const request = conn.request();

        const id = Number(req.params.ID);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                message: 'Invalid foreign visit ID.'
            });
        }

        request.input('id', sql.Int, id);

        const scope = applyDataScope(request, req.user, {
            strategy: 'directOrgColumn',
            alias: 'ofv',
            orgColumn: 'organisation'
        });

        const query = `
            SELECT ofv.*
            FROM tbl_official_foreign_visit AS ofv
            WHERE ofv.id = @id
            ${scope.whereSql}
        `;

        const result = await request.query(query);

        if (!result.recordset.length) {
            return res.status(404).json({
                message: 'Foreign visit record not found.'
            });
        }

        return res.json(result.recordset);

    } catch (err) {
        console.error('Error in getUpdateOFVData:', err);

        return res.status(500).json({
            message: 'Failed to fetch foreign visit details.'
        });
    }
}


async function getUploadData(req, res) {
    try {
        const conn = await pool;
        const request = conn.request();

        const id = Number(req.params.ID);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                message: 'Invalid foreign visit ID.'
            });
        }

        request.input('id', sql.Int, id);

        const scope = applyDataScope(request, req.user, {
            strategy: 'directOrgColumn',
            alias: 'ofv',
            orgColumn: 'organisation'
        });

        const query = `
            SELECT doc.*
            FROM tbl_ofv_doc AS doc
            INNER JOIN tbl_official_foreign_visit AS ofv
                ON ofv.id = doc.ofv_id
            WHERE doc.ofv_id = @id
            ${scope.whereSql}
        `;

        const result = await request.query(query);

        return res.json(result.recordset);

    } catch (err) {
        console.error('Error in getUploadData:', err);

        return res.status(500).json({
            message: 'Failed to fetch uploaded documents.'
        });
    }
}

// CHANGED: getFvID now takes a transaction and locks the table until commit
async function getFvID(tx) {
    const result = await new sql.Request(tx).query(`
        SELECT ISNULL(MAX(CAST(SUBSTRING(fv_id, 3, 10) AS INT)), 0) + 1 AS n
        FROM tbl_official_foreign_visit WITH (UPDLOCK, HOLDLOCK)
    `);
    return 'FV' + String(result.recordset[0].n).padStart(4, '0');
}


async function addOFVData(req, res) {
    const body = req.body || {};

    let {
        reportYear, visit, visitPurpose, title, officerName, newOrganisation,
        designationGOI, visitFrom, visitTo, visitDuration, noCities,
        ministryDelegation, FVMS, authority, sanctionedAuthority,
        tourSanctioned, visitType, newVisitType, country, organisationSelect,
        city, otherCityName, cityNames, remarks, designation, newDesignation,
        sponsoringAgency, checkSanctioned
    } = body;

    // Always use authenticated user ID
    const userID = Number(req.user?.userId);

    let conn;
    let tx;
    let transactionStarted = false;

    // -------------------- Authentication validation --------------------

    if (!Number.isInteger(userID) || userID <= 0) {
        return res.status(401).json({
            message: 'Unauthenticated user.'
        });
    }

    // -------------------- Helper functions --------------------

    const isBlank = (value) =>
        value === undefined ||
        value === null ||
        String(value).trim() === '';

    const isValidDate = (value) => {
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return false;
        }

        const date = new Date(`${value}T00:00:00.000Z`);

        return !Number.isNaN(date.getTime()) &&
            date.toISOString().slice(0, 10) === value;
    };

    const isNonNegativeNumber = (value) =>
        !isBlank(value) &&
        Number.isFinite(Number(value)) &&
        Number(value) >= 0;

    const isNonNegativeInteger = (value) =>
        isNonNegativeNumber(value) &&
        Number.isInteger(Number(value));

    const normalizeArray = (value) =>
        Array.isArray(value) ? value.join(',') : value;

    const normalizeOptional = (value) =>
        isBlank(value) ? null : value;

    const errors = [];

    // -------------------- Normalize input --------------------

    country = normalizeArray(country);
    city = normalizeArray(city);
    cityNames = normalizeArray(cityNames);
    sponsoringAgency = normalizeArray(sponsoringAgency);

    remarks = normalizeOptional(remarks);
    otherCityName = normalizeOptional(otherCityName);
    newOrganisation = normalizeOptional(newOrganisation);
    newVisitType = normalizeOptional(newVisitType);
    newDesignation = normalizeOptional(newDesignation);
    sanctionedAuthority = normalizeOptional(sanctionedAuthority);

    if (String(designation || '').trim().toLowerCase() === 'others') {
        designation = OFV_MASTER_IDS.DESIGNATION_OTHERS;
    }

    // -------------------- Required field validation --------------------

    const requiredFields = [
        ['Visit From Date', visitFrom],
        ['Visit To Date', visitTo],
        ['Visit Stage', visit],
        ['Visit Type', visitType],
        ['Visit Purpose', visitPurpose],
        ['Title', title],
        ['Officer Name', officerName],
        ['Organisation', organisationSelect],
        ['Country', country],
        ['City', city],
        ['Ministry Delegation', ministryDelegation]
    ];

    requiredFields.forEach(([field, value]) => {
        if (isBlank(value)) {
            errors.push(`${field} is required.`);
        }
    });

    if (isBlank(designation) && isBlank(designationGOI)) {
        errors.push('Designation is required.');
    }

    if (
        String(organisationSelect || '').trim().toLowerCase() === 'others' &&
        isBlank(newOrganisation)
    ) {
        errors.push('Please enter the new organisation name.');
    }

    // -------------------- Date validation --------------------

    if (!isBlank(visitFrom) && !isValidDate(visitFrom)) {
        errors.push('Visit From Date is invalid.');
    }

    if (!isBlank(visitTo) && !isValidDate(visitTo)) {
        errors.push('Visit To Date is invalid.');
    }

    if (
        isValidDate(visitFrom) &&
        isValidDate(visitTo) &&
        visitTo < visitFrom
    ) {
        errors.push(
            'Visit To Date must be greater than or equal to Visit From Date.'
        );
    }

    const calculatedReportYear = isValidDate(visitFrom)
        ? Number(visitFrom.substring(0, 4))
        : null;

    if (
        !isBlank(reportYear) &&
        calculatedReportYear !== null &&
        Number(reportYear) !== calculatedReportYear
    ) {
        errors.push('Report Year must match the Visit From Date year.');
    }

    // -------------------- Numeric validation --------------------

    if (!isBlank(visitDuration) && !isNonNegativeNumber(visitDuration)) {
        errors.push('Visit Duration must be a valid non-negative number.');
    }

    if (!isBlank(noCities) && !isNonNegativeInteger(noCities)) {
        errors.push('Total Cities must be a valid non-negative integer.');
    }
    
    if (
        !isBlank(ministryDelegation) &&
        ![0, 1, '0', '1', true, false].includes(ministryDelegation)
    ) {
        errors.push('Invalid Ministry Delegation value.');
    }

    if (errors.length > 0) {
        return res.status(400).json({
            message: 'Validation failed.',
            errors
        });
    }

    // -------------------- Database column length validation --------------------

    try {
        conn = await pool;

        const schemaResult = await conn.request().query(`
            SELECT
                TABLE_NAME,
                COLUMN_NAME,
                CHARACTER_MAXIMUM_LENGTH
            FROM INFORMATION_SCHEMA.COLUMNS
            WHERE
                (
                    TABLE_NAME = 'tbl_official_foreign_visit'
                    AND COLUMN_NAME IN (
                        'purpose', 'title', 'name', 'country_visited',
                        'cities_name', 'reason_for_not_visited',
                        'other_cities_name', 'other_designation',
                        'other_visit_type', 'sanctioned_authority',
                        'GOI_designation'
                    )
                )
                OR
                (
                    TABLE_NAME = 'mmt_organisation'
                    AND COLUMN_NAME = 'organisation_name'
                )
        `);

        const columnLengths = new Map();

        schemaResult.recordset.forEach((row) => {
            columnLengths.set(
                `${row.TABLE_NAME}.${row.COLUMN_NAME}`.toLowerCase(),
                row.CHARACTER_MAXIMUM_LENGTH
            );
        });

        const fieldsToCheck = [
            ['tbl_official_foreign_visit', 'purpose', 'Visit Purpose', visitPurpose],
            ['tbl_official_foreign_visit', 'title', 'Title', title],
            ['tbl_official_foreign_visit', 'name', 'Officer Name', officerName],
            ['tbl_official_foreign_visit', 'country_visited', 'Country', country],
            ['tbl_official_foreign_visit', 'cities_name', 'City', city],
            ['tbl_official_foreign_visit', 'reason_for_not_visited', 'Remarks', remarks],
            ['tbl_official_foreign_visit', 'other_cities_name', 'Other City Name', otherCityName],
            ['tbl_official_foreign_visit', 'other_designation', 'Other Designation', newDesignation],
            ['tbl_official_foreign_visit', 'other_visit_type', 'Other Visit Type', newVisitType],
            ['tbl_official_foreign_visit', 'sanctioned_authority', 'Sanctioned Authority', sanctionedAuthority],
            ['tbl_official_foreign_visit', 'GOI_designation', 'GOI Designation', designationGOI],
            ['mmt_organisation', 'organisation_name', 'New Organisation', newOrganisation]
        ];

        fieldsToCheck.forEach(([table, column, label, value]) => {
            if (isBlank(value)) return;

            const maxLength = columnLengths.get(
                `${table}.${column}`.toLowerCase()
            );

            if (maxLength === undefined) {
                throw new Error(
                    `Unable to read SQL column length for ${table}.${column}`
                );
            }

            if (maxLength !== -1 && String(value).length > maxLength) {
                errors.push(
                    `${label} cannot exceed ${maxLength} characters.`
                );
            }
        });

    } catch (err) {
        console.error('OFV validation error:', err);

        return res.status(500).json({
            message: 'Unable to validate OFV input.'
        });
    }

    if (errors.length > 0) {
        return res.status(400).json({
            message: 'Validation failed.',
            errors
        });
    }

    // -------------------- Prepare database values --------------------

    reportYear = calculatedReportYear;

    // Use the same city value for validation, city count and database insert.
    const cityValue = normalizeOptional(
        !isBlank(cityNames) ? cityNames : city
    );

    noCities = cityValue
        ? cityValue.split(',').map(item => item.trim()).filter(Boolean).length
        : 0;

    if (visit == '1') checkSanctioned = 0;
    if (visit == '3') checkSanctioned = 1;

    let valueForDbSanctioned;

    const tourSanctionedStr = String(tourSanctioned).toLowerCase();

    if (
        tourSanctionedStr === 'yes' ||
        tourSanctionedStr === '1' ||
        tourSanctioned === true
    ) {
        valueForDbSanctioned = 1;
    } else if (
        tourSanctionedStr === 'no' ||
        tourSanctionedStr === '0' ||
        tourSanctioned === false
    ) {
        valueForDbSanctioned = 0;
    } else {
        valueForDbSanctioned = null;
    }

    // -------------------- Transaction and INSERT --------------------

    try {
        tx = new sql.Transaction(conn);

        await tx.begin();
        transactionStarted = true;

        const foreignVisitId = await getFvID(tx);

        // Resolve organisation inside the same transaction
        organisationSelect = await resolveOrganisationId(
            tx,
            organisationSelect,
            newOrganisation,
            userID
        );

        const request = new sql.Request(tx);

        request.input('foreignVisitId', foreignVisitId);
        request.input('reportYear', reportYear);
        request.input('visit', visit);
        request.input('visitType', visitType);
        request.input('newVisitType', newVisitType);
        request.input('visitPurpose', visitPurpose);
        request.input('title', title);
        request.input('officerName', officerName);
        request.input('organisationSelect', organisationSelect);
        request.input('designationGOI', designationGOI);
        request.input('visitFrom', visitFrom);
        request.input('visitTo', visitTo);
        request.input('visitDuration', visitDuration);
        request.input('country', country);
        request.input('city', cityValue);
        request.input('otherCityName', otherCityName);
        request.input('noCities', noCities);
        request.input('cityNames', cityNames);
        request.input('ministryDelegation', ministryDelegation);
        request.input('FVMS', FVMS);
        request.input('authority', authority);
        request.input('sponsoringAgency', sponsoringAgency);
        request.input('sanctionedAuthority', sanctionedAuthority);
        request.input('remarks', remarks);
        request.input('checkSanctioned', valueForDbSanctioned);
        request.input('userID', sql.Int, userID);
        request.input('newDesignation', newDesignation);
        request.input('designation', designation);

        await request.query(`
            INSERT INTO tbl_official_foreign_visit (
                fv_id,
                year,
                visit,
                visit_type,
                purpose,
                title,
                name,
                organisation,
                designation_organisation,
                GOI_designation,
                from_date,
                to_date,
                duration,
                country_visited,
                total_city,
                cities_name,
                check_sanctioned,
                ministerial_delegation,
                competent_authority,
                sponsoring_agency,
                sanctioned_authority,
                FVMS,
                reason_for_not_visited,
                created_by,
                other_cities_name,
                other_designation,
                other_visit_type,
                created_date,
                updated_date
            )
            VALUES (
                @foreignVisitId,
                @reportYear,
                @visit,
                @visitType,
                @visitPurpose,
                @title,
                @officerName,
                @organisationSelect,
                @designation,
                @designationGOI,
                @visitFrom,
                @visitTo,
                @visitDuration,
                @country,
                @noCities,
                @city,
                @checkSanctioned,
                @ministryDelegation,
                @authority,
                @sponsoringAgency,
                @sanctionedAuthority,
                @FVMS,
                @remarks,
                @userID,
                @otherCityName,
                @newDesignation,
                @newVisitType,
                GETDATE(),
                GETDATE()
            )
        `);

        await tx.commit();
        transactionStarted = false;

        return res.sendStatus(201);

    } catch (err) {
        if (tx && transactionStarted) {
            try {
                await tx.rollback();
            } catch (rollbackError) {
                console.error('OFV rollback error:', rollbackError);
            }
        }

        console.error('OFV insert error:', err);

        return res.status(err.statusCode || 500).json({
            message: err.statusCode
                ? err.message
                : 'Failed to create foreign visit.'
        });
    }
}

async function addOFVDocument(req, res) {
    try {
        const conn = await pool;
        const request = conn.request();

        // Extract and validate form data
        let ID = parseInt(req.body.ID, 10);
        const type = req.body.type;

        if (!req.file) {
            return res.status(400).json({
                error: "Invalid file. Only PDF, JPG, JPEG and PNG files are allowed.",
            });
        }

        if (!req.uniqueFileName) {
            return res.status(400).json({
                error: "Missing unique file name"
            });
        }

        // Validate OFV ID and document type.
        // ID = -1 is accepted for new records: the frontend sends -1 when attaching a
        // document immediately after creating a visit (the create endpoint returns no id).
        if (!Number.isInteger(ID) || ID === 0 || ID < -1) {
            deleteFile(req.uniqueFileName);
            return res.status(400).json({
                error: "Invalid official foreign visit ID."
            });
        }

        if (!type) {
            deleteFile(req.uniqueFileName);
            return res.status(400).json({
                error: "Document type is required."
            });
        }

        // ClamAV virus scan
        let scanResult;

        try {
            scanResult = await scanFile(req.file.path);
        } catch (scanError) {
            console.error('OFV ClamAV scan failed:', scanError);
            deleteFile(req.uniqueFileName);

            return res.status(503).json({
                error: 'File scanning is unavailable. Please try again later.'
            });
        }

        // Reject infected files
        if (scanResult.status === 'infected') {
            console.warn(
                'OFV: infected upload rejected:',
                req.file.originalname,
                scanResult.threat
            );

            deleteFile(req.uniqueFileName);

            return res.status(422).json({
                error: 'File rejected: a virus was detected.'
            });
        }

        // Fail closed if scanning is unavailable or failed
        if (scanResult.status !== 'clean') {
            deleteFile(req.uniqueFileName);

            return res.status(503).json({
                error: 'File scanning is unavailable. Please try again later.'
            });
        }

        // Bind SQL inputs
        request.input("ID", sql.Int, ID);
        request.input("type", sql.NVarChar, type);
        request.input("fileName", sql.NVarChar, req.uniqueFileName);

        // Check whether document already exists
        const checkRecord = await request.query(`
            SELECT COUNT(*) AS recordCount
            FROM tbl_ofv_doc
            WHERE ofv_id = @ID AND doc_related = @type
        `);

        const recordCount = checkRecord.recordset[0].recordCount;

        let oldFileName = null;
        let sqlQuery;

        if (recordCount === 1) {

            // Get existing file name
            const docName = await request.query(`
                SELECT file_name AS name
                FROM tbl_ofv_doc
                WHERE ofv_id = @ID AND doc_related = @type
            `);

            oldFileName = docName.recordset[0]?.name || null;

            // Update existing document
            sqlQuery = `
                UPDATE tbl_ofv_doc
                SET file_name = @fileName
                WHERE ofv_id = @ID AND doc_related = @type
            `;

        } else {

            // Insert new document
            sqlQuery = `
                INSERT INTO tbl_ofv_doc (ofv_id, file_name, doc_related)
                VALUES (@ID, @fileName, @type)
            `;
        }

        // Save database record first
        await request.query(sqlQuery);

        // Delete old file only after successful database operation
        if (oldFileName && oldFileName !== req.uniqueFileName) {
            deleteFile(oldFileName);
        }

        return res.status(201).json({
            message: "Document uploaded successfully"
        });

    } catch (err) {
        console.error("Upload failed:", err.message, err.stack);

        // Clean up newly uploaded file if upload/database operation fails
        if (req.uniqueFileName) {
            deleteFile(req.uniqueFileName);
        }

        return res.status(500).json({
            error: "Internal Server Error during file upload"
        });
    }
}

async function getOFVReport(req, res) {
    try {
        const conn = await pool;
        const request = conn.request();

        const { year, fromDate, toDate, officerName, visit, status, organisation, country, designation } = req.body;

        const { orgID, roleId } = req.params;


        const whereClause = [];

        // Treat 0, empty string, null, and undefined as unset filters.
        const isFilterApplied = (value) =>
            value !== undefined &&
            value !== null &&
            value !== '' &&
            value !== 0 &&
            value !== '0';

        const wideRole = await isWideRole(Number(roleId));

       if (!wideRole) {
            if (isFilterApplied(orgID)) {
                request.input("orgID", Number(orgID)); whereClause.push("tbl_official_foreign_visit.organisation = @orgID");
            } else {
                // Prevent users from viewing all organisations
                whereClause.push("1 = 0");
            }
        }

        if (isFilterApplied(year)) {
            request.input("year", year); whereClause.push("tbl_official_foreign_visit.year = @year");
        }

        if (isFilterApplied(fromDate)) {
            request.input("fromDate", fromDate); whereClause.push("tbl_official_foreign_visit.from_date >= @fromDate");
        }

        if (isFilterApplied(toDate)) {
            request.input("toDate", toDate); whereClause.push("tbl_official_foreign_visit.to_date <= @toDate");
        }

        if (isFilterApplied(officerName)) {
            request.input("officerName", officerName); whereClause.push("LTRIM(RTRIM(tbl_official_foreign_visit.name)) = @officerName");
        }

        if (isFilterApplied(visit)) {
            request.input("visit", visit); whereClause.push("tbl_official_foreign_visit.visit_type = @visit");
        }

        if (isFilterApplied(status)) {
            request.input("status", status); whereClause.push("mmt_ofv_stage.fv_stage_name = @status");
        }

        if (isFilterApplied(organisation)) {
            request.input("organisation", organisation); whereClause.push("tbl_official_foreign_visit.organisation = @organisation");
        }

        if (isFilterApplied(country)) {
            request.input("country", country); whereClause.push("tbl_official_foreign_visit.country_visited LIKE '%' + @country + '%'");
        }

        if (isFilterApplied(designation)) {
            request.input("designation", designation); whereClause.push("tbl_official_foreign_visit.designation_organisation = @designation");
        }
        const whereCondition = whereClause.length
            ? `WHERE ${whereClause.join(" AND ")}`
            : "";

        const result = await request.query(`
            SELECT
                tbl_official_foreign_visit.id,
                tbl_official_foreign_visit.fv_id AS [Foreign Visit ID],
                tbl_official_foreign_visit.year AS [Year],
                mmt_ofv_stage.fv_stage_name AS [Visit],
                mmt_organisation.organisation_name AS [Organisation],
                tbl_official_foreign_visit.from_date AS [From Date],
                tbl_official_foreign_visit.to_date AS [To Date],
                tbl_official_foreign_visit.name AS [Name of the Officer],

                CASE
                    WHEN tbl_official_foreign_visit.organisation = ${OFV_MASTER_IDS.MINISTRY_ORGANISATION} THEN
                        CASE 
                            WHEN tbl_official_foreign_visit.GOI_designation = 'Secretary' THEN 'Secretary'
                            WHEN tbl_official_foreign_visit.GOI_designation = 'SS' THEN 'Special Secretary'
                            WHEN tbl_official_foreign_visit.GOI_designation = 'AS' THEN 'Additional Secretary'
                            WHEN tbl_official_foreign_visit.GOI_designation = 'JS' THEN 'Joint Secretary'
                            WHEN tbl_official_foreign_visit.GOI_designation = 'DIR' THEN 'Director'
                            WHEN tbl_official_foreign_visit.GOI_designation = 'DS' THEN 'Deputy Secretary'
                            WHEN tbl_official_foreign_visit.GOI_designation = 'US' THEN 'Under Secretary'
                            WHEN tbl_official_foreign_visit.GOI_designation = 'SO' THEN 'Section Officer'
                            WHEN tbl_official_foreign_visit.GOI_designation = 'YP/ASO' THEN 'Young Professionals/Assistant Section Officer'
                            ELSE tbl_official_foreign_visit.GOI_designation
                        END

                    WHEN tbl_official_foreign_visit.designation_organisation = ${OFV_MASTER_IDS.DESIGNATION_OTHERS} THEN
                        tbl_official_foreign_visit.other_designation

                    ELSE
                        mmt_designation.designation
                END AS [Designation],

                mmt_ofv_visit_type.visit_type_name AS [Visit Type],
                tbl_official_foreign_visit.purpose AS [Purpose/Keywords],
                tbl_official_foreign_visit.country_visited AS [Country],

                MAX(
                    CASE
                        WHEN filtered_ofv_doc.doc_related IN ('Tour', 'TourReport')
                        THEN filtered_ofv_doc.file_name
                    END
                ) AS [Tour File],

                MAX(
                    CASE
                        WHEN filtered_ofv_doc.doc_related = 'Sanction'
                        THEN filtered_ofv_doc.file_name
                    END
                ) AS [Sanctioned Report],

                tbl_official_foreign_visit.Remarks

            FROM tbl_official_foreign_visit

            LEFT JOIN tbl_ofv_doc AS filtered_ofv_doc
                ON filtered_ofv_doc.ofv_id = tbl_official_foreign_visit.id

            LEFT JOIN mmt_organisation
                ON mmt_organisation.organisation_id =
                   tbl_official_foreign_visit.organisation

            LEFT JOIN mmt_ofv_visit_type
                ON mmt_ofv_visit_type.Id =
                   tbl_official_foreign_visit.visit_type

            LEFT JOIN mmt_designation
                ON mmt_designation.id =
                   tbl_official_foreign_visit.designation_organisation

            INNER JOIN mmt_ofv_stage
                ON mmt_ofv_stage.fv_stage_id =
                   tbl_official_foreign_visit.visit

            ${whereCondition}

            GROUP BY
                tbl_official_foreign_visit.id,
                tbl_official_foreign_visit.fv_id,
                tbl_official_foreign_visit.year,
                tbl_official_foreign_visit.name,
                tbl_official_foreign_visit.visit,
                tbl_official_foreign_visit.organisation,
                tbl_official_foreign_visit.designation_organisation,
                tbl_official_foreign_visit.GOI_designation,
                tbl_official_foreign_visit.other_designation,
                mmt_ofv_stage.fv_stage_name,
                mmt_designation.designation,
                mmt_organisation.organisation_name,
                tbl_official_foreign_visit.from_date,
                tbl_official_foreign_visit.to_date,
                tbl_official_foreign_visit.duration,
                mmt_ofv_visit_type.visit_type_name,
                tbl_official_foreign_visit.country_visited,
                tbl_official_foreign_visit.purpose,
                tbl_official_foreign_visit.Remarks

            ORDER BY
                [Visit] ASC,
                [Year] DESC;
        `);

        const rowData = result.recordset;

        if (rowData.length === 0) {
            return res.status(404).json({
                error: "No data available for this selection"
            });
        }

        const columnDefs = Object.keys(rowData[0]).map(key => ({
            headerName: key,
            field: key
        }));

        return res.json({
            columnDefs,
            rowData
        });

    } catch (err) {
        console.error("getOFVReport Error:", err);
        return res.status(500).json({
            error: "Failed to fetch OFV report",
            details: err.message
        });
    }
}


async function getDetailYearOFVReport(req, res){
    const year = req.params.year;
    const type = req.params.type;
    const yearCurrent = new Date().getFullYear();
    const conn = await pool;
    const request = conn.request();

    request.input("year", year);
    request.input("yearCurrent", yearCurrent);

    try {
        let result ;
        if (type == 'Proposed'){
            result = await request.query(` SELECT 
                tbl_official_foreign_visit.id, 
                year AS Year, 
                mmt_organisation.organisation_name AS Organisation, 
                from_date AS [From Date],
				to_date AS [To Date],
                name AS [Name of the Officer], 
                designation_organisation AS Designation, 
                --duration AS [Number of days], 
                visit_type_name AS [Visit Type], 
                purpose AS [Purpose/Keywords], 
                country_visited AS Country
                --MAX(CASE WHEN filtered_ofv_doc.doc_related = 'Tour' THEN filtered_ofv_doc.file_name END) AS [Tour File],
                --MAX(CASE WHEN filtered_ofv_doc.doc_related = 'Sanction' THEN filtered_ofv_doc.file_name END) AS [Sanctioned Report],
                --Remarks
            FROM 
                tbl_official_foreign_visit
            LEFT JOIN (
                SELECT 
                    ofv_id,
                    file_name,
                    doc_related
                FROM 
                    tbl_ofv_doc
            ) AS filtered_ofv_doc ON filtered_ofv_doc.ofv_id = tbl_official_foreign_visit.id
            LEFT JOIN 
                mmt_organisation ON mmt_organisation.organisation_id = tbl_official_foreign_visit.organisation
            LEFT JOIN
                mmt_ofv_visit_type ON mmt_ofv_visit_type.Id = tbl_official_foreign_visit.visit_type
            WHERE 
                tbl_official_foreign_visit.year = @year AND tbl_official_foreign_visit.visit = 'Proposed'
            GROUP BY 
                tbl_official_foreign_visit.id, 
                year, 
                name, 
                designation_organisation, 
                mmt_organisation.organisation_name, 
                from_date,
				to_date,
                duration, 
                visit_type_name, 
                country_visited,
                purpose,
                Remarks
            ORDER BY 
                tbl_official_foreign_visit.id;
            ;`);

        } else if (type == 'On Going') {

            result = await request.query(` SELECT 
                tbl_official_foreign_visit.id, 
                year AS Year, 
                mmt_organisation.organisation_name AS Organisation, 
                from_date AS [From Date],
				to_date AS [To Date],
                name AS [Name of the Officer], 
                designation_organisation AS Designation, 
                --duration AS [Number of days], 
                visit_type_name AS [Visit Type], 
                purpose AS [Purpose/Keywords], 
                country_visited AS Country,
                --MAX(CASE WHEN filtered_ofv_doc.doc_related = 'Tour' THEN filtered_ofv_doc.file_name END) AS [Tour File],
                MAX(CASE WHEN filtered_ofv_doc.doc_related = 'Sanction' THEN filtered_ofv_doc.file_name END) AS [Sanctioned Report]
                --Remarks
            FROM 
                tbl_official_foreign_visit
            LEFT JOIN (
                SELECT 
                    ofv_id,
                    file_name,
                    doc_related
                FROM 
                    tbl_ofv_doc
            ) AS filtered_ofv_doc ON filtered_ofv_doc.ofv_id = tbl_official_foreign_visit.id
            LEFT JOIN 
                mmt_organisation ON mmt_organisation.organisation_id = tbl_official_foreign_visit.organisation
            LEFT JOIN
                mmt_ofv_visit_type ON mmt_ofv_visit_type.Id = tbl_official_foreign_visit.visit_type
            WHERE 
                tbl_official_foreign_visit.year = @year
            GROUP BY 
                tbl_official_foreign_visit.id, 
                year, 
                name, 
                designation_organisation, 
                mmt_organisation.organisation_name, 
                from_date,
				to_date,
                duration, 
                visit_type_name,
                country_visited,
                purpose,
                Remarks
            ORDER BY 
                tbl_official_foreign_visit.id;
            ;`);
        } else if (type == 'Complete') {

            result = await request.query(`SELECT 
                    tbl_official_foreign_visit.id, 
                    year AS Year, 
                    mmt_organisation.organisation_name AS Organisation, 
                    from_date AS [From Date],
                    to_date AS [To Date],
                    name AS [Name of the Officer], 
                    designation_organisation AS Designation, 
                    --duration AS [Number of days], 
                    visit_type_name AS [Visit Type], 
                    purpose AS [Purpose/Keywords], 
                    country_visited AS Country,
                    MAX(CASE WHEN filtered_ofv_doc.doc_related IN ('Tour', 'TourReport') THEN filtered_ofv_doc.file_name END) AS [Tour File],
                    MAX(CASE WHEN filtered_ofv_doc.doc_related = 'Sanction' THEN filtered_ofv_doc.file_name END) AS [Sanctioned Report],
                    Remarks
                FROM 
                    tbl_official_foreign_visit
                LEFT JOIN (
                    SELECT 
                        ofv_id,
                        file_name,
                        doc_related
                    FROM 
                        tbl_ofv_doc
                ) AS filtered_ofv_doc ON filtered_ofv_doc.ofv_id = tbl_official_foreign_visit.id
                LEFT JOIN 
                    mmt_organisation ON mmt_organisation.organisation_id = tbl_official_foreign_visit.organisation
                LEFT JOIN
                    mmt_ofv_visit_type ON mmt_ofv_visit_type.Id = tbl_official_foreign_visit.visit_type
                WHERE 
                    tbl_official_foreign_visit.year = @year AND tbl_official_foreign_visit.year < @yearCurrent  
                GROUP BY 
                    tbl_official_foreign_visit.id, 
                    year, 
                    name, 
                    designation_organisation, 
                    mmt_organisation.organisation_name, 
                    from_date,
                    to_date,
                    duration, 
                    visit_type_name,
                    country_visited,
                    purpose,
                    Remarks
                ORDER BY 
                    tbl_official_foreign_visit.year DESC;
            ;`);

        }

        const rowData = result.recordset;  

        if (rowData.length === 0) {
            return res.status(404).json({ error: 'No data available for this selection' });
        }

        let columnDefs;

        if(type == 'Complete'){

            columnDefs = [
                {
                    headerName: "Id",
                    field: "id",
                    headerClass : "headerGroup",
                    cellStyle: {textAlign: 'center'}
                },
                {
                    headerName: "Year",
                    field: "Year",
                    headerClass : "headerGroup",
                    cellStyle: {textAlign: 'center'}
                },
                {
                    headerName: "Organisation",
                    field: "Organisation",
                    headerClass : "headerGroup",
                    cellStyle: {textAlign: 'center'}
                },
                {
                    headerName: "From Date",
                    field: "From Date",
                    headerClass : "headerGroup",
                },
                {
                    headerName: "To Date",
                    field: "To Date",
                    headerClass : "headerGroup",
                    width:20,
                },
                {
                    headerName: "Name of the Officer",
                    field: "Name of the Officer",
                    headerClass : "headerGroup",
                },
                {
                    headerName: "Designation",
                    field: "Designation",
                    headerClass : "headerGroup",
                },
                {
                    headerName: "Visit Type",
                    field: "Visit Type",
                    headerClass : "headerGroup",
                },
                {
                    headerName: "Purpose/Keywords",
                    field: "Purpose/Keywords",
                    headerClass : "headerGroup",
                },
                {
                    headerName: "Tour Details",
                    field: "Details",
                    headerClass : "headercenter",
                    children: [
                        {
                            headerName: "Country",
                            field: "Country",
                            headerClass : "headerGroup",
                        },
                        {
                            headerName: "Tour File",
                            field: "Tour File",
                            width: 340,
                            headerClass : "headerGroup",
                        },
                        {
                            headerName: "Sanctioned Report",
                            field: "Sanctioned Report",
                            headerClass : "headerGroup",
                            width: 340,
                        },
                        {
                            headerName: "Details",
                            field: "",
                            headerClass : "headerGroup",
                            width: 340,
                        },
                    ]
                },
            ];

        } else {

            columnDefs = Object.keys(rowData[0]).map(key => ({
                headerName: key.charAt(0).toUpperCase() + key.slice(1), 
                field: key,
            }));

        }
     
        res.json({ columnDefs, rowData });

    } catch (err) {
        return res.sendStatus(500);
    }

}

async function getDetailNameOFVReport(req, res){
    const name = req.params.name;
    const type = req.params.type;
    const conn = await pool;
    const request = conn.request();

    request.input("name", name);


    try {
        let result ;
        if (type == 'Proposed'){
            result = await request.query(` SELECT 
                tbl_official_foreign_visit.id, 
                year AS Year, 
                mmt_organisation.organisation_name AS Organisation, 
                from_date AS [From Date],
				to_date AS [To Date],
                name AS [Name of the Officer], 
                designation_organisation AS Designation, 
                --duration AS [Number of days], 
                visit_type_name AS [Visit Type], 
                purpose AS [Purpose/Keywords], 
                country_visited AS Country
                --MAX(CASE WHEN filtered_ofv_doc.doc_related = 'Tour' THEN filtered_ofv_doc.file_name END) AS [Tour File],
                --MAX(CASE WHEN filtered_ofv_doc.doc_related = 'Sanction' THEN filtered_ofv_doc.file_name END) AS [Sanctioned Report],
                --Remarks
            FROM 
                tbl_official_foreign_visit
            LEFT JOIN (
                SELECT 
                    ofv_id,
                    file_name,
                    doc_related
                FROM 
                    tbl_ofv_doc
            ) AS filtered_ofv_doc ON filtered_ofv_doc.ofv_id = tbl_official_foreign_visit.id
            LEFT JOIN 
                mmt_organisation ON mmt_organisation.organisation_id = tbl_official_foreign_visit.organisation
            LEFT JOIN
                mmt_ofv_visit_type ON mmt_ofv_visit_type.Id = tbl_official_foreign_visit.visit_type
            WHERE 
                tbl_official_foreign_visit.name = @name AND tbl_official_foreign_visit.visit  = 'Proposed'  
            GROUP BY 
                tbl_official_foreign_visit.id, 
                year, 
                name, 
                designation_organisation, 
                mmt_organisation.organisation_name, 
                from_date,
				to_date,
                duration, 
                visit_type_name, 
                country_visited,
                purpose,
                Remarks
            ORDER BY 
                tbl_official_foreign_visit.id;
            ;`);

        } else if (type == 'On Going') {

            const year = new Date().getFullYear();

            request.input("year", year);

            result = await request.query(` SELECT 
                tbl_official_foreign_visit.id, 
                year AS Year, 
                mmt_organisation.organisation_name AS Organisation, 
                from_date AS [From Date],
				to_date AS [To Date],
                name AS [Name of the Officer], 
                designation_organisation AS Designation, 
                --duration AS [Number of days], 
                visit_type_name AS [Visit Type], 
                purpose AS [Purpose/Keywords], 
                country_visited AS Country,
                --MAX(CASE WHEN filtered_ofv_doc.doc_related = 'Tour' THEN filtered_ofv_doc.file_name END) AS [Tour File],
                MAX(CASE WHEN filtered_ofv_doc.doc_related = 'Sanction' THEN filtered_ofv_doc.file_name END) AS [Sanctioned Report]
                --Remarks
            FROM 
                tbl_official_foreign_visit
            LEFT JOIN (
                SELECT 
                    ofv_id,
                    file_name,
                    doc_related
                FROM 
                    tbl_ofv_doc
            ) AS filtered_ofv_doc ON filtered_ofv_doc.ofv_id = tbl_official_foreign_visit.id
            LEFT JOIN 
                mmt_organisation ON mmt_organisation.organisation_id = tbl_official_foreign_visit.organisation
            LEFT JOIN
                mmt_ofv_visit_type ON mmt_ofv_visit_type.Id = tbl_official_foreign_visit.visit_type
            WHERE 
                tbl_official_foreign_visit.name = @name AND tbl_official_foreign_visit.year = @year
            GROUP BY 
                tbl_official_foreign_visit.id, 
                year, 
                name, 
                designation_organisation, 
                mmt_organisation.organisation_name, 
                from_date,
				to_date,
                duration, 
                visit_type_name,
                country_visited,
                purpose,
                Remarks
            ORDER BY 
                tbl_official_foreign_visit.id;
            ;`);
        } else if (type == 'Complete') {

            const year = new Date().getFullYear();

            request.input("year",year);

            result = await conn.query(`SELECT 
                    tbl_official_foreign_visit.id, 
                    year AS Year, 
                    mmt_organisation.organisation_name AS Organisation, 
                    from_date AS [From Date],
                    to_date AS [To Date],
                    name AS [Name of the Officer], 
                    designation_organisation AS Designation, 
                    --duration AS [Number of days], 
                    visit_type_name AS [Visit Type], 
                    purpose AS [Purpose/Keywords], 
                    country_visited AS Country,
                    MAX(CASE WHEN filtered_ofv_doc.doc_related IN ('Tour', 'TourReport') THEN filtered_ofv_doc.file_name END) AS [Tour File],
                    MAX(CASE WHEN filtered_ofv_doc.doc_related = 'Sanction' THEN filtered_ofv_doc.file_name END) AS [Sanctioned Report],
                    Remarks
                FROM 
                    tbl_official_foreign_visit
                LEFT JOIN (
                    SELECT 
                        ofv_id,
                        file_name,
                        doc_related
                    FROM 
                        tbl_ofv_doc
                ) AS filtered_ofv_doc ON filtered_ofv_doc.ofv_id = tbl_official_foreign_visit.id
                LEFT JOIN 
                    mmt_organisation ON mmt_organisation.organisation_id = tbl_official_foreign_visit.organisation
                LEFT JOIN
                    mmt_ofv_visit_type ON mmt_ofv_visit_type.Id = tbl_official_foreign_visit.visit_type
                WHERE 
                    tbl_official_foreign_visit.name = @name AND tbl_official_foreign_visit.year < @year
                GROUP BY 
                    tbl_official_foreign_visit.id, 
                    year, 
                    name, 
                    designation_organisation, 
                    mmt_organisation.organisation_name, 
                    from_date,
                    to_date,
                    duration, 
                    visit_type_name,
                    country_visited,
                    purpose,
                    Remarks
                ORDER BY 
                    tbl_official_foreign_visit.year DESC;
            ;`);

        }

        const rowData = result.recordset;  

        if (rowData.length === 0) {
            return res.status(404).json({ error: 'No data available for this selection' });
        }

        let columnDefs;

        if(type == 'Complete'){

            columnDefs = [
                {
                    headerName: "Id",
                    field: "id",
                    headerClass : "headerGroup",
                    cellStyle: {textAlign: 'center'}
                },
                {
                    headerName: "Year",
                    field: "Year",
                    headerClass : "headerGroup",
                    cellStyle: {textAlign: 'center'}
                },
                {
                    headerName: "Organisation",
                    field: "Organisation",
                    headerClass : "headerGroup",
                    cellStyle: {textAlign: 'center'}
                },
                {
                    headerName: "From Date",
                    field: "From Date",
                    headerClass : "headerGroup",
                },
                {
                    headerName: "To Date",
                    field: "To Date",
                    headerClass : "headerGroup",
                    width:20,
                },
                {
                    headerName: "Name of the Officer",
                    field: "Name of the Officer",
                    headerClass : "headerGroup",
                },
                {
                    headerName: "Designation",
                    field: "Designation",
                    headerClass : "headerGroup",
                },
                {
                    headerName: "Visit Type",
                    field: "Visit Type",
                    headerClass : "headerGroup",
                },
                {
                    headerName: "Purpose/Keywords",
                    field: "Purpose/Keywords",
                    headerClass : "headerGroup",
                },
                {
                    headerName: "Tour Details",
                    field: "Detail",
                    headerClass : "headercenter",
                    children: [
                        {
                            headerName: "Country",
                            field: "Country",
                            headerClass : "headerGroup",
                        },
                        {
                            headerName: "Tour File",
                            field: "Tour File",
                            width: 340,
                            headerClass : "headerGroup",
                        },
                        {
                            headerName: "Sanctioned Report",
                            field: "Sanctioned Report",
                            headerClass : "headerGroup",
                            width: 340,
                        },
                        {
                            headerName: "Details",
                            field: "",
                            headerClass: "headerGroup",
                            width: 340,
                        },
                    ]
                },
            ];

        } else {

            columnDefs = Object.keys(rowData[0]).map(key => ({
                headerName: key.charAt(0).toUpperCase() + key.slice(1), 
                field: key,
            }));

        }
     
        res.json({ columnDefs, rowData });

    } catch (err) {
        return res.sendStatus(500);
    }
}

async function getDetailedInfoOFV(req, res) {
    try {
        const conn = await pool;
        const request = conn.request();

        request.input('id', sql.Int, Number(req.params.id));

        const scope = getDataScope(request, req.user, {
            strategy: 'directOrgColumn',
            alias: 'ofv',
            orgColumn: 'organisation'
        });

        const query = `
            SELECT
                ofv.sponsoring_agency AS [Sponsoring Agency],
                ofv.sanctioned_authority AS [Sanctioned Authority],
                ofv.cities_name AS [Cities Visited],
                ofv.Remarks
            FROM tbl_official_foreign_visit ofv
            WHERE ofv.id = @id
            ${scope.whereSql}
        `;

        const result = await request.query(query);

        return res.json(result.recordset);
    } catch (err) {
        console.error('Error in getDetailedInfoOFV:', err);
        return res.sendStatus(500);
    }
}

//---------------------------------------------------------------------------- Download logic ----------------------------------------------------------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function downloadTour(req, res) {
    try {
        const rawFileName = String(req.params.id || '');
        const fileName = path.basename(rawFileName);

        if (
            !rawFileName ||
            rawFileName !== fileName ||
            fileName.includes('..') ||
            !/^[a-zA-Z0-9._-]+$/.test(fileName)
        ) {
            return res.status(400).json({ message: 'Invalid file name' });
        }

        const conn = await pool;
        const request = conn.request();

        request.input('fileName', sql.NVarChar, fileName);

        const scope = getDataScope(request, req.user, { 
            strategy: 'directOrgColumn', 
            alias: 'ofv', 
            orgColumn: 'organisation' });

        const result = await request.query(`
            SELECT doc.file_name
            FROM tbl_ofv_doc doc
            INNER JOIN tbl_official_foreign_visit ofv ON ofv.id = doc.ofv_id
            ${scope.joinSql}
            WHERE doc.file_name = @fileName
            ${scope.whereSql}
        `);

        if (!result.recordset.length) {
            return res.status(404).json({ message: 'File not found' });
        }

        const uploadDir = path.resolve(__dirname, '../../../fileuploads/Official_Foreign_Visit');
        const filePath = path.resolve(uploadDir, fileName);

        if (!filePath.startsWith(uploadDir + path.sep)) {
            return res.status(400).json({ message: 'Invalid file path' });
        }

        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
            return res.status(404).json({ message: 'File not found' });
        }

        const stat = fs.statSync(filePath);

        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader( 'Content-Disposition',
            `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}` );
        res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
        res.setHeader('Content-Length', stat.size);

        const fileStream = fs.createReadStream(filePath);

        fileStream.on('error', (err) => {
            console.error('OFV download stream error:', err);
            if (!res.headersSent) {
                res.status(500).json({ message: 'Unable to download file' });
            } else {
                res.destroy(err);
            }
        });

        fileStream.pipe(res);

    } catch (err) {
        console.error('OFV download error:', err);
        if (!res.headersSent) {
            res.status(500).json({ message: 'Unable to download file' });
        }
    }
}

//------------------------------------------------------------------------------ Other functions -----------------------------------------------------------

function generateUniqueFileName(originalFileName) {
    const currentDate = new Date();
    const year = currentDate.getFullYear();
    const month = (currentDate.getMonth() + 1).toString().padStart(2, '0'); 
    const day = currentDate.getDate().toString().padStart(2, '0');
    
    // Add time
    const hours = currentDate.getHours().toString().padStart(2, '0');
    const minutes = currentDate.getMinutes().toString().padStart(2, '0');
    const seconds = currentDate.getSeconds().toString().padStart(2, '0');

    const fileExtension = originalFileName.split('.').pop();
    const baseFileName = originalFileName.substring(0, originalFileName.lastIndexOf('.'));
    
    return `${baseFileName}_${day}${month}${year}_${hours}${minutes}${seconds}.${fileExtension}`;
}

// function deleteFile(fileName) {
//     if (fileName) {
//         const filePath = `fileuploads/Official_Foreign_Visit/${fileName}`;
//         if (fs.existsSync(filePath)) {
//             fs.unlinkSync(filePath); 
//         }
//     }
//     if (fileName && fs.existsSync(fileName.path)) {
//         fs.unlinkSync(fileName.path); 
//     }
// }


function deleteFile(fileName) {
    if (!fileName || typeof fileName !== 'string') {
        return;
    }

    const safeFileName = path.basename(fileName);

    if (safeFileName !== fileName) {
        return;
    }

    const filePath = path.resolve(
        uploadDestination,
        safeFileName
    );

    if (!filePath.startsWith(path.resolve(uploadDestination) + path.sep)) {
        return;
    }

    try {
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
            fs.unlinkSync(filePath);
        }
    } catch (error) {
        console.error('OFV file cleanup failed:', error);
    }
}


async function getOFVChart(req, res) {

    const conn = await pool;
    const request = conn.request();

    try {

        const orgID = parseInt(req.params.orgID);
        const desigID = parseInt(req.params.desigID);
        const roleId = parseInt(req.params.roleId);
        const officerName = req.params.officerName;

        request.input("orgID", orgID);
        request.input("desigID", desigID);
        request.input("officerName", officerName);

        let whereClause = [];

        if ((await isOrganisationRole(roleId)) ||
            (orgID !== 0 && orgID)
        ) {
            whereClause.push("tbl_official_foreign_visit.organisation = @orgID");
        }

        // Common filters
        if (desigID !== 0) {
            whereClause.push("tbl_official_foreign_visit.designation_organisation = @desigID");
        }

        if (officerName !== '0') {
            whereClause.push("tbl_official_foreign_visit.name = @officerName");
        }

        let whereCatgeoryCondition = "";

        if (whereClause.length > 0) {
            whereCatgeoryCondition = 'WHERE ' + whereClause.join(' AND ');
        }

        const totalOVDResult = await request.query(`
            SELECT
                COUNT(*) AS Total,
                year
            FROM tbl_official_foreign_visit
            ${whereCatgeoryCondition}
            GROUP BY year
        `);

        const combinedResult = {
            total: totalOVDResult.recordset
        };

        res.json(combinedResult);

    } catch (err) {

        return res.sendStatus(500);
    }
}

async function getCountOFV(req, res) {
    const conn = await pool;
    const request = conn.request();

    const { year,orgID,roleId,desigID,officerName } = req.body;

    request.input("year", year);
    request.input("orgID", orgID);
    request.input("roleId", roleId);
    request.input("desigID", desigID);
    request.input("officerName", officerName);    

    try {
        let whereClause = [];
    whereClause.push("(check_sanctioned = 1 OR check_sanctioned IS NULL)");
    // if (roleId == 6 || roleId == 7) {
    //     whereClause.push("organisation = @orgID");
    // }
    const wideRole = await isWideRole(Number(roleId));
    const numericOrgID = Number(orgID);

    if (!wideRole) {
        if (numericOrgID > 0) {
            whereClause.push("organisation = @orgID");
        } else {
            whereClause.push("1 = 0");
        }
    } else if (numericOrgID > 0) {
        whereClause.push("organisation = @orgID");
    }
    if (year !== 0 && year) {
        whereClause.push("year = @year");
    }
    if (desigID !== 0 && desigID) {
        whereClause.push("designation_organisation = @desigID");
    }
    if (officerName !== '0' && officerName) {
        whereClause.push("name = @officerName");
    }


        let whereCatgeoryCondition = whereClause.length > 0 ? 'WHERE ' + whereClause.join(' AND ') : '';

        const result = await request.query(` SELECT
                SUM(CASE WHEN visit = 1 THEN 1 ELSE 0 END) AS proposed,
                SUM(CASE WHEN visit = 2 THEN 1 ELSE 0 END) AS sanctioned,
                SUM(CASE WHEN visit = 3 THEN 1 ELSE 0 END) AS tour_visited,  
                SUM(CASE WHEN visit = 4 THEN 1 ELSE 0 END) AS tour_notvisited
                
            FROM tbl_official_foreign_visit
            ${whereCatgeoryCondition};
        ;`);
        
        const typeVisit = await request.query(`SELECT DISTINCT mmt_ofv_visit_type.visit_type_name,count(*) AS Total 
        FROM tbl_official_foreign_visit
        LEFT JOIN mmt_ofv_visit_type ON tbl_official_foreign_visit.visit_type = mmt_ofv_visit_type.Id
            ${whereCatgeoryCondition}
            GROUP by visit_type,mmt_ofv_visit_type.visit_type_name;
        ;`);

        const combinedResult = {
            count: result.recordset,
            type: typeVisit.recordset
        };
        res.json(combinedResult);

    } catch (err) {
        return res.sendStatus(500);
    }
}

async function getOnGoingListOFV(req, res) {
    const conn = await pool;
    const request = conn.request();
    const orgID = parseInt(req.params.orgID);
    const roleId = parseInt(req.params.roleId);
    const desigID = parseInt(req.params.desigID);
    const officerName = req.params.officerName;

    request.input("orgID", orgID);
    request.input("roleId", roleId);
    request.input("desigID", desigID);
    request.input("officerName", officerName);

    try {
        let whereClause = [];

        if ((await isOrganisationRole(roleId)) ||
            (orgID !== 0 && orgID)
        ) {
            whereClause.push("tbl_official_foreign_visit.organisation = @orgID");
        }

        // Common filters
        if (desigID !== 0 && desigID) {
            whereClause.push("tbl_official_foreign_visit.designation_organisation = @desigID");
        }

        if (officerName !== '0' && officerName) {
            whereClause.push("tbl_official_foreign_visit.name = @officerName");
        }

        // Only sanctioned visits
        whereClause.push("(tbl_official_foreign_visit.visit) IN (2)");


        const whereCategoryCondition = 'WHERE ' + whereClause.join(' AND ');


        const query = `
            SELECT 
                fv_id,
                name,
                mmt_ofv_visit_type.visit_type_name,
                mmt_designation.designation,
                mmt_organisation.organisation_name AS Organisation,
                CASE 
                    WHEN GOI_designation = 'Secretary' THEN 'Secretary'
                    WHEN GOI_designation = 'SS' THEN 'Special Secretary'
                    WHEN GOI_designation = 'AS' THEN 'Additional Secretary'
                    WHEN GOI_designation = 'JS' THEN 'Joint Secretary'
                    WHEN GOI_designation = 'DIR' THEN 'Director'
                    WHEN GOI_designation = 'DS' THEN 'Deputy Secretary'
                    WHEN GOI_designation = 'US' THEN 'Under Secretary'
                    WHEN GOI_designation = 'SO' THEN 'Section Officer'
                    WHEN GOI_designation = 'YP/ASO' THEN 'Young Professionals/Assistant Section Officer'
                    ELSE GOI_designation 
                END AS goi_designation
            FROM 
                tbl_official_foreign_visit
            LEFT JOIN 
                mmt_ofv_visit_type ON tbl_official_foreign_visit.visit_type = mmt_ofv_visit_type.Id
            LEFT JOIN 
                mmt_designation ON tbl_official_foreign_visit.designation_organisation = mmt_designation.id
            LEFT JOIN 
                mmt_organisation ON mmt_organisation.organisation_id = tbl_official_foreign_visit.organisation
            LEFT JOIN 
                mmt_ofv_stage ON mmt_ofv_stage.fv_stage_id = tbl_official_foreign_visit.visit
            ${whereCategoryCondition};
        `;

        const result = await request.query(query);
        res.json(result.recordset);
    } catch (err) {
        return res.sendStatus(500);
    }
}


async function updateProposedInformation(req, res) {
    const body = req.body || {};

    let {
        visitFrom,
        visitTo,
        reportYear,
        visitDuration,
        visit,
        visitType,
        newVisitType,
        visitPurpose,
        title,
        officerName,
        organisationSelect,
        newOrganisation,
        designation,
        newDesignation,
        designationGOI,
        country,
        cityNames,
        otherCityName,
        ministryDelegation,
        FVMS,
        authority,
        remarksDelay,
        ID
    } = body;

    const userID = req.user?.userId;

    let tx;
    let transactionStarted = false;

    try {
        const conn = await pool;

        tx = new sql.Transaction(conn);
        await tx.begin();
        transactionStarted = true;

        if (designation?.toString().trim().toLowerCase() === 'others') {
            designation = OFV_MASTER_IDS.DESIGNATION_OTHERS;
        }

        if (visitType?.toString().trim().toLowerCase() === 'others') {
            visitType = OFV_MASTER_IDS.VISIT_TYPE_OTHERS;
        }

        if (Array.isArray(country)) {
            country = country.join(',');
        }

        if (Array.isArray(cityNames)) {
            cityNames = cityNames.join(',');
        }

        // Verify the caller's org owns this record before updating.
        const ownerCheck = new sql.Request(tx);
        ownerCheck.input('checkID', sql.Int, ID);
        const ownerScope = applyDataScope(ownerCheck, req.user, {
            strategy: 'directOrgColumn',
            alias: 'ofv',
            orgColumn: 'organisation'
        });
        const ownerResult = await ownerCheck.query(
            `SELECT 1 FROM tbl_official_foreign_visit AS ofv WHERE ofv.id = @checkID ${ownerScope.whereSql}`
        );
        if (!ownerResult.recordset.length) {
            await tx.rollback();
            transactionStarted = false;
            return res.status(403).json({ error: 'You do not have permission to update this record.' });
        }

        // Resolve organisation within this transaction.
        organisationSelect = await resolveOrganisationId(
            tx,
            organisationSelect,
            newOrganisation,
            userID
        );

        // Keep the existing visit type handling.
        if (isNaN(visitType)) {
            const visitTypeRequest = new sql.Request(tx);

            const visitTypeResult = await visitTypeRequest.query(`
                SELECT TOP 1 Id
                FROM mmt_ofv_visit_type
                ORDER BY Id DESC;
            `);

            visitType = visitTypeResult.recordset[0]?.Id;
        }

        const request = new sql.Request(tx);

        request.input('reportYear', reportYear);
        request.input('visit', visit);
        request.input('visitType', visitType);
        request.input('newVisitType', newVisitType);
        request.input('visitPurpose', visitPurpose);
        request.input('title', title);
        request.input('officerName', officerName);
        request.input('visitFrom', visitFrom);
        request.input('visitTo', visitTo);
        request.input('visitDuration', visitDuration);
        request.input('country', country);
        request.input('otherCityName', otherCityName);
        request.input('designation', designation);
        request.input('newDesignation', newDesignation);
        request.input('designationGOI', designationGOI);
        request.input('cityNames', cityNames);
        request.input('ministryDelegation', ministryDelegation);
        request.input('FVMS', FVMS);
        request.input('authority', authority);
        request.input('remarksDelay', remarksDelay);
        request.input('userID', userID);
        request.input('ID', ID);
        request.input('organisationSelect', organisationSelect);

        const result = await request.query(`
            UPDATE tbl_official_foreign_visit
            SET
                year = @reportYear,
                visit = @visit,
                visit_type = @visitType,
                other_visit_type = @newVisitType,
                purpose = @visitPurpose,
                title = @title,
                name = @officerName,
                organisation = @organisationSelect,
                designation_organisation = @designation,
                other_designation = @newDesignation,
                GOI_designation = @designationGOI,
                from_date = @visitFrom,
                to_date = @visitTo,
                duration = @visitDuration,
                country_visited = @country,
                cities_name = @cityNames,
                ministerial_delegation = @ministryDelegation,
                competent_authority = @authority,
                reason_for_not_visited = @remarksDelay,
                FVMS = @FVMS,
                updated_by = @userID,
                updated_date = GETDATE()
            WHERE id = @ID;
        `);

        if (result.rowsAffected[0] === 0) {
            await tx.rollback();
            transactionStarted = false;

            return res.status(404).json({
                error: 'Foreign visit record not found.'
            });
        }

        await tx.commit();
        transactionStarted = false;

        return res.status(200).json({
            message: 'Proposed information updated successfully.'
        });

    } catch (error) {
        if (tx && transactionStarted) {
            try {
                await tx.rollback();
            } catch (rollbackError) {
                console.error('OFV update rollback error:', rollbackError);
            }
        }

        console.error('updateProposedInformation error:', error);

        return res.status(error.statusCode || 500).json({
            error: error.statusCode === 403
                ? error.message
                : 'Failed to update proposed information.'
        });
    }
}

async function updateSanctionedInfo(req, res) {
    try {
        const {
            tourSanctioned,
            sanctionedAuthority,
            remarksForNotApproval,
            visit,
            ID
        } = req.body;

        const userID = req.user.userId;
        const conn = await pool;

        // Verify the caller's org owns this record before updating.
        const ownerCheck = conn.request();
        ownerCheck.input('checkID', sql.Int, ID);
        const ownerScope = applyDataScope(ownerCheck, req.user, {
            strategy: 'directOrgColumn',
            alias: 'ofv',
            orgColumn: 'organisation'
        });
        const ownerResult = await ownerCheck.query(
            `SELECT 1 FROM tbl_official_foreign_visit AS ofv WHERE ofv.id = @checkID ${ownerScope.whereSql}`
        );
        if (!ownerResult.recordset.length) {
            return res.status(403).json({ error: 'You do not have permission to update this record.' });
        }

        const request = conn.request();

        let ofvStage;

        if (tourSanctioned == 1) {
            if (visit === '1') {
                ofvStage = '2';
            } else {
                ofvStage = visit;
            }
        } else {
            ofvStage = '5';
        }

        request.input("tourSanctioned", tourSanctioned);
        request.input("sanctionedAuthority", sanctionedAuthority);
        request.input("remarksForNotApproval", remarksForNotApproval);
        request.input("visit", visit);
        request.input("userID", userID);
        request.input("ID", ID);
        request.input("ofvStage", ofvStage);

        const result = await request.query(`
            UPDATE tbl_official_foreign_visit
            SET
                check_sanctioned = @tourSanctioned,
                sanctioned_authority = @sanctionedAuthority,
                remarks_not_approval = @remarksForNotApproval,
                visit = @ofvStage,
                updated_by = @userID,
                updated_date = GETDATE()
            WHERE id = @ID;
        `);

        if (result.rowsAffected[0] === 0) {
            return res.status(404).json({
                error: "Foreign visit record not found."
            });
        }

        return res.status(200).json({
            message: "Sanctioned information updated successfully."
        });

    } catch (error) {
        console.error("updateSanctionedInfo error:", error);

        return res.status(500).json({
            error: "Failed to update sanctioned information."
        });
    }
}


async function updateVisitTab(req, res) {
    try {
        const {
            visitCompleted,
            reasonForNotVisited,
            visit,
            ID
        } = req.body;

        const userID = req.user.userId;
        const conn = await pool;

        // Verify the caller's org owns this record before updating.
        const ownerCheck = conn.request();
        ownerCheck.input('checkID', sql.Int, ID);
        const ownerScope = applyDataScope(ownerCheck, req.user, {
            strategy: 'directOrgColumn',
            alias: 'ofv',
            orgColumn: 'organisation'
        });
        const ownerResult = await ownerCheck.query(
            `SELECT 1 FROM tbl_official_foreign_visit AS ofv WHERE ofv.id = @checkID ${ownerScope.whereSql}`
        );
        if (!ownerResult.recordset.length) {
            return res.status(403).json({ error: 'You do not have permission to update this record.' });
        }

        const request = conn.request();

        let ofvStage;

        if (reasonForNotVisited) {
            ofvStage = '4';
        } else {
            ofvStage = '3';
        }

        request.input("visitCompleted", visitCompleted);
        request.input("reasonForNotVisited", reasonForNotVisited);
        request.input("visit", visit);
        request.input("userID", userID);
        request.input("ID", ID);
        request.input("ofvStage", ofvStage);

        const result = await request.query(`
            UPDATE tbl_official_foreign_visit
            SET
                visited_completed = @visitCompleted,
                reason_for_not_visited = @reasonForNotVisited,
                visit = @ofvStage,
                updated_by = @userID,
                updated_date = GETDATE()
            WHERE id = @ID;
        `);

        if (result.rowsAffected[0] === 0) {
            return res.status(404).json({
                error: "Foreign visit record not found."
            });
        }

        return res.status(200).json({
            message: "Visit information updated successfully."
        });

    } catch (error) {
        console.error("updateVisitTab error:", error);

        return res.status(500).json({
            error: "Failed to update visit information."
        });
    }
}


const officialForeignVisitTab = {
    getOFVData, getUpdateOFVData, getOFVReport,
    addOFVData, upload, addOFVDocument, 
    downloadTour, getDetailYearOFVReport, getDetailNameOFVReport,
    getDetailedInfoOFV, getOFVChart, getCountOFV, getOnGoingListOFV,getUploadData,
    updateProposedInformation,updateSanctionedInfo,updateVisitTab
};

export default officialForeignVisitTab;

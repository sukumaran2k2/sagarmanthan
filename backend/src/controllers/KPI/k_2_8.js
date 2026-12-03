import sql from "mssql";
import { pool } from "../../db.js";
import { resolveUserId } from "./kpiEntryCommon.js";

// K-2.8 Vessel and Port Survey / Audits by MMDs (tbl_vessel_survey).
// One row per year + month + MMD: an add or edit that would repeat one is refused (409), checked under lock
// in the same transaction as the write. The acting user comes from the JWT, not the request body.
// tbl_vessel_survey_log keeps the vessels surveyed per year + month; it is worked out again from the
// survey rows after every add, edit and delete, so it always matches them.

const DUPLICATE = "Data for this year, month and MMD already exists. Edit it from the Data List instead.";

// Sets the month's total to the sum of its survey rows (inserting the month's row if needed)
async function rebuildMonthTotal(transaction, year, month, userId) {
    const request = new sql.Request(transaction);
    request.input("year", sql.Int, year);
    request.input("month", sql.Int, month);
    request.input("userId", sql.Int, userId);
    await request.query(`
        DECLARE @total DECIMAL(12,2) = (SELECT ISNULL(SUM(actual_no_of_vessels), 0)
            FROM tbl_vessel_survey WHERE year = @year AND month = @month);
        IF EXISTS (SELECT 1 FROM tbl_vessel_survey_log WITH (UPDLOCK, HOLDLOCK) WHERE year = @year AND month = @month)
            UPDATE tbl_vessel_survey_log
            SET total_survey_carried = @total, updated_by = @userId, updated_date = GETDATE()
            WHERE year = @year AND month = @month;
        ELSE
            INSERT INTO tbl_vessel_survey_log (year, month, total_survey_carried, created_by, created_date)
            VALUES (@year, @month, @total, @userId, GETDATE());`);
}

// True when another row (not excludeId) already has this year + month + MMD; takes a lock on the range
async function periodTaken(transaction, { year, month, mmdId, excludeId = null }) {
    const request = new sql.Request(transaction);
    request.input("year", sql.Int, year);
    request.input("month", sql.Int, month);
    request.input("mmdId", sql.Int, mmdId);
    request.input("excludeId", sql.Int, excludeId);
    const result = await request.query(`
        SELECT TOP 1 id FROM tbl_vessel_survey WITH (UPDLOCK, HOLDLOCK)
        WHERE year = @year AND month = @month AND mmd_id = @mmdId AND (@excludeId IS NULL OR id <> @excludeId)`);
    return result.recordset.length > 0;
}

function surveyInputs(request, body, userId) {
    request.input("year", sql.Int, Number(body.year));
    request.input("month", sql.Int, Number(body.month));
    request.input("mmdId", sql.Int, Number(body.mmdId));
    request.input("surveyorsPosted", body.surveyorsPosted);
    request.input("targetVessels", body.targetVessels);
    request.input("actualVessels", body.actualVessels);
    request.input("percentageAchieved", body.percentageAchieved);
    request.input("userId", sql.Int, userId);
}

async function submitVesselSurveyData(req, res) {
    const userId = resolveUserId(req);
    const { year, month, mmdId } = req.body;
    const transaction = new sql.Transaction(await pool);
    try {
        await transaction.begin();
        if (await periodTaken(transaction, { year: Number(year), month: Number(month), mmdId: Number(mmdId) })) {
            await transaction.rollback();
            return res.status(409).json({ message: DUPLICATE });
        }
        const request = new sql.Request(transaction);
        surveyInputs(request, req.body, userId);
        await request.query(`
            INSERT INTO tbl_vessel_survey
            (year, month, mmd_id, no_of_surveyors_posted, target_no_of_vessels, actual_no_of_vessels, percent_vessel_survey_achieved, created_by, created_date)
            VALUES (@year, @month, @mmdId, @surveyorsPosted, @targetVessels, @actualVessels, @percentageAchieved, @userId, GETDATE())`);
        await rebuildMonthTotal(transaction, Number(year), Number(month), userId);
        await transaction.commit();
        return res.status(201).send("Vessel survey data added and logged successfully.");
    } catch (error) {
        try { await transaction.rollback(); } catch { /* already rolled back */ }
        console.error("Error submitting vessel survey data:", error);
        return res.sendStatus(500);
    }
}


async function getVesselSurveyData(req, res) {
    const conn = await pool;

    try {
        const request = conn.request();
        const query = `
            SELECT 
                vs.id,
                vs.year,
                vs.month,
                mmd.mmd_name,
                vs.no_of_surveyors_posted,
                vs.target_no_of_vessels,
                vs.actual_no_of_vessels,
                vs.percent_vessel_survey_achieved
            FROM 
                tbl_vessel_survey vs
            INNER JOIN 
                mmt_mmd_name mmd ON vs.mmd_id = mmd.mmd_id
            ORDER BY year DESC, month ASC
        `;

        const result = await request.query(query);
        res.json(result.recordset);
    } catch (error) {
        console.error("Error fetching vessel survey data:", error);
        res.sendStatus(500);
    }
}


async function updateVesselSurveyData(req, res) {
    const userId = resolveUserId(req);
    const { vesselSurveyId, year, month, mmdId } = req.body;
    const transaction = new sql.Transaction(await pool);
    try {
        await transaction.begin();
        const existingRequest = new sql.Request(transaction);
        existingRequest.input("vesselSurveyId", sql.Int, Number(vesselSurveyId));
        const existing = (await existingRequest.query(`
            SELECT year, month FROM tbl_vessel_survey WITH (UPDLOCK, HOLDLOCK) WHERE id = @vesselSurveyId`)).recordset[0];
        if (!existing) {
            await transaction.rollback();
            return res.status(404).json({ message: 'No record found to update.' });
        }
        if (await periodTaken(transaction, { year: Number(year), month: Number(month), mmdId: Number(mmdId), excludeId: Number(vesselSurveyId) })) {
            await transaction.rollback();
            return res.status(409).json({ message: DUPLICATE });
        }
        const request = new sql.Request(transaction);
        surveyInputs(request, req.body, userId);
        request.input("vesselSurveyId", sql.Int, Number(vesselSurveyId));
        await request.query(`
            UPDATE tbl_vessel_survey
            SET year = @year, month = @month, mmd_id = @mmdId,
                no_of_surveyors_posted = @surveyorsPosted, target_no_of_vessels = @targetVessels,
                actual_no_of_vessels = @actualVessels, percent_vessel_survey_achieved = @percentageAchieved,
                updated_by = @userId, updated_date = GETDATE()
            WHERE id = @vesselSurveyId`);
        // The new month, and the old one when the row moved to another month
        await rebuildMonthTotal(transaction, Number(year), Number(month), userId);
        if (existing.year !== Number(year) || existing.month !== Number(month)) {
            await rebuildMonthTotal(transaction, existing.year, existing.month, userId);
        }
        await transaction.commit();
        return res.status(200).json({ message: 'Vessel survey data updated successfully.' });
    } catch (error) {
        try { await transaction.rollback(); } catch { /* already rolled back */ }
        console.error("Error updating vessel survey data:", error);
        return res.status(500).json({ message: 'Error updating vessel survey data.' });
    }
}


async function deleteDgsKpi2_8_Data(req, res) {
    const userId = resolveUserId(req);
    const transaction = new sql.Transaction(await pool);
    try {
        await transaction.begin();
        const request = new sql.Request(transaction);
        request.input("id", sql.Int, Number(req.params.id));
        const deleted = (await request.query(`
            DELETE FROM tbl_vessel_survey OUTPUT DELETED.year, DELETED.month WHERE id = @id`)).recordset[0];
        if (!deleted) {
            await transaction.rollback();
            return res.status(404).json({ message: 'No record found to delete.' });
        }
        await rebuildMonthTotal(transaction, deleted.year, deleted.month, userId);
        await transaction.commit();
        return res.sendStatus(200);
    } catch (err) {
        try { await transaction.rollback(); } catch { /* already rolled back */ }
        console.error(err);
        return res.sendStatus(500);
    }
}


async function getVesselSurveyDataById(req, res) {
    const { id } = req.params;
    const conn = await pool;

    try {
        const request = conn.request();
        request.input("vesselSurveyId", id);

        const result = await request.query(`
            SELECT * FROM tbl_vessel_survey
            WHERE id = @vesselSurveyId
        `);

        if (result.recordset.length > 0) {
            return res.status(200).json(result.recordset[0]);
        } else {
            return res.status(404).json({ message: 'No data found for this ID.' });
        }
    } catch (error) {
        console.error("Error fetching vessel survey data:", error);
        return res.status(500).json({ message: 'Error fetching vessel survey data.' });
    }
}


const VesselSurveyTab = { submitVesselSurveyData, getVesselSurveyData, updateVesselSurveyData, deleteDgsKpi2_8_Data,
    getVesselSurveyDataById };
export default VesselSurveyTab;

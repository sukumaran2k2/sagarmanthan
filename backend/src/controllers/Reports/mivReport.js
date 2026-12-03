import { pool } from "../../db.js";
import path from 'path';
import { fileURLToPath } from 'url';
import { access, stat } from 'fs/promises';
import { createReadStream } from 'fs';
import fs from 'fs';
import { isWideRole, getDataScope, MOPSW_ORGANISATION_ID } from "../../middleware/dataScope.js";
// import mssql from "mssql";

async function getMIVOrgWisePerformanceReport(req, res) {
    try {
        const conn = await pool;

        const userID = Number(req.params.userID);
        console.log("iser",userID)
        if (!userID) {
            return res.status(400).json({ message: "Invalid userID"});
        }

        const userRequest = conn.request();
        userRequest.input("userID", userID);

        const userResult = await userRequest.query(`
            SELECT role_id, organisation_id FROM tbl_user
            WHERE user_id = @userID
        `);

        if (userResult.recordset.length === 0) {
            return res.status(404).json({ message: "User not found" });
        }
        const { role_id, organisation_id } = userResult.recordset[0];

        let result;
        if (await isWideRole(role_id)) {

            const request = conn.request();
            result = await request.query(`
                SELECT
                    mmt.organisation_id AS OrganisationID,
                    mmt.organisation_name AS Organisation,
                    COUNT(ini.initiative_id) AS [Total Initiatives],
                    SUM( ISNULL(ini.total_cost, 0)  ) AS [Total Investment (Cr.)],
                    SUM(
                        CASE
                            WHEN ini.status_current = 'Completed'
                            THEN 1
                            ELSE 0
                        END
                    ) AS [Completed],
                    SUM(
                        CASE
                            WHEN ini.status_current = 'Under Implementation - On Time'
                            THEN 1
                            ELSE 0
                        END
                    ) AS [In Progress - On Time],
                    SUM(
                        CASE
                            WHEN ini.status_current = 'Under Implementation - Delayed'
                            THEN 1
                            ELSE 0
                        END
                    ) AS [In Progress - Delayed],
                    SUM(
                        CASE
                            WHEN ini.status_current = 'Yet to be Started'
                            THEN 1
                            ELSE 0
                        END
                    ) AS [Not Started],
                     CAST(
    (
        SUM(
            CASE
                WHEN ini.status_current = 'Completed'
                THEN 100
                WHEN ini.status_current = 'Under Implementation - On Time'
                THEN 75
                WHEN ini.status_current = 'Under Implementation - Delayed'
                THEN 40
                WHEN ini.status_current = 'Yet to be Started'
                THEN 0
                ELSE 0
            END
        ) * 1.0
    ) / NULLIF(COUNT(ini.initiative_id), 0)
    AS DECIMAL(5,2)
) AS [performanceScore]

                FROM tbl_initiative ini
                LEFT JOIN mmt_organisation mmt ON ini.organisation_id = mmt.organisation_id
                GROUP BY
                    mmt.organisation_id,
                    mmt.organisation_name

                ORDER BY
                    [Total Initiatives] DESC;
            `);
        } else {

            const request = conn.request();
            request.input( "organisation_id", organisation_id );

            result = await request.query(`
                SELECT
                    mmt.organisation_id AS OrganisationID,
                    mmt.organisation_name AS Organisation,
                    COUNT(ini.initiative_id) AS [Total Initiatives],
                    SUM(
                        ISNULL(ini.total_cost, 0)
                    ) AS [Total Investment (Cr.)],
                    SUM(
                        CASE
                            WHEN ini.status_current = 'Completed'
                            THEN 1
                            ELSE 0
                        END
                    ) AS [Completed],
                    SUM(
                        CASE
                            WHEN ini.status_current = 'Under Implementation - On Time'
                            THEN 1
                            ELSE 0
                        END
                    ) AS [In Progress - On Time],
                    SUM(
                        CASE
                            WHEN ini.status_current = 'Under Implementation - Delayed'
                            THEN 1
                            ELSE 0
                        END
                    ) AS [In Progress - Delayed],
                    SUM(
                        CASE
                            WHEN ini.status_current = 'Yet to be Started'
                            THEN 1
                            ELSE 0
                        END
                    ) AS [Not Started],
                     CAST(
    (
        SUM(
            CASE
                WHEN ini.status_current = 'Completed'
                THEN 100
                WHEN ini.status_current = 'Under Implementation - On Time'
                THEN 75
                WHEN ini.status_current = 'Under Implementation - Delayed'
                THEN 40
                WHEN ini.status_current = 'Yet to be Started'
                THEN 0
                ELSE 0
            END
        ) * 1.0
    ) / NULLIF(COUNT(ini.initiative_id), 0)
    AS DECIMAL(5,2)
) AS [performanceScore]

                FROM tbl_initiative ini
                LEFT JOIN mmt_organisation mmt ON ini.organisation_id = mmt.organisation_id
                WHERE mmt.organisation_id = @organisation_id
                GROUP BY
                    mmt.organisation_id,
                    mmt.organisation_name
                ORDER BY
                    [Total Initiatives] DESC;
            `);
        }

        return res.json({ rows: result.recordset });
    } catch (err) {
        console.error( "Error in getMIVOrgWisePerformanceReport:", err );
        return res.status(500).json({ message: "Internal server error" });
    }
}

//AG GRID THEME WISE CODE
async function getThemeWiseMIVPerformanceReport(req, res) {
    // console.log("function worked!");
    try {
        const conn = await pool;
        const request = conn.request();
        const userID = req.params.userID;

         const userRequest = conn.request();
        userRequest.input("userID", userID);

        const userResult = await userRequest.query(`
            SELECT role_id, organisation_id FROM tbl_user
            WHERE user_id = @userID
        `);

        if (userResult.recordset.length === 0) {
            return res.status(404).json({ message: "User not found" });
        }
        const { role_id, organisation_id } = userResult.recordset[0];

        let result;

        if (await isWideRole(role_id)) {

            const request = conn.request();
            result = await request.query(`
                select mti.initiative_name,

COUNT(ini.initiative_id) AS [Total Initiatives],
    SUM(ISNULL(ini.total_cost, 0)) AS [Total Investment (Cr.)],
    SUM(
        CASE
            WHEN ini.status_current = 'Completed'
            THEN 1
            ELSE 0
        END
    ) AS [Completed],
    SUM(
        CASE
            WHEN ini.status_current = 'Under Implementation - On Time'
            THEN 1
            ELSE 0
        END
    ) AS [In Progress - On Time],
    SUM(
        CASE
            WHEN ini.status_current = 'Under Implementation - Delayed'
            THEN 1
            ELSE 0
        END
    ) AS [In Progress - Delayed],
    SUM(
        CASE
            WHEN ini.status_current = 'Yet to be Started'
            THEN 1
            ELSE 0
        END
    ) AS [Not Started],
     CAST(
    (
        SUM(
            CASE
                WHEN ini.status_current = 'Completed'
                THEN 100
                WHEN ini.status_current = 'Under Implementation - On Time'
                THEN 75
                WHEN ini.status_current = 'Under Implementation - Delayed'
                THEN 40
                WHEN ini.status_current = 'Yet to be Started'
                THEN 0
                ELSE 0
            END
        ) * 1.0
    ) / NULLIF(COUNT(ini.initiative_id), 0)
    AS DECIMAL(5,2)
) AS [performanceScore]


from tbl_initiative ini
LEFT JOIN mmt_theme_initiative mti ON ini.theme_Initiative = mti.theme_initiative_id
GROUP BY 
	mti.initiative_name 
            `);

        } else {
            const request = conn.request();
            request.input( "organisation_id", organisation_id );
            result = await request.query(`
            select mti.initiative_name,

COUNT(ini.initiative_id) AS [Total Initiatives],
    SUM(ISNULL(ini.total_cost, 0)) AS [Total Investment (Cr.)],
    SUM(
        CASE
            WHEN ini.status_current = 'Completed'
            THEN 1
            ELSE 0
        END
    ) AS [Completed],
    SUM(
        CASE
            WHEN ini.status_current = 'Under Implementation - On Time'
            THEN 1
            ELSE 0
        END
    ) AS [In Progress - On Time],
    SUM(
        CASE
            WHEN ini.status_current = 'Under Implementation - Delayed'
            THEN 1
            ELSE 0
        END
    ) AS [In Progress - Delayed],
    SUM(
        CASE
            WHEN ini.status_current = 'Yet to be Started'
            THEN 1
            ELSE 0
        END
    ) AS [Not Started],
     CAST(
    (
        SUM(
            CASE
                WHEN ini.status_current = 'Completed'
                THEN 100
                WHEN ini.status_current = 'Under Implementation - On Time'
                THEN 75
                WHEN ini.status_current = 'Under Implementation - Delayed'
                THEN 40
                WHEN ini.status_current = 'Yet to be Started'
                THEN 0
                ELSE 0
            END
        ) * 1.0
    ) / NULLIF(COUNT(ini.initiative_id), 0)
    AS DECIMAL(5,2)
) AS [performanceScore]


from tbl_initiative ini
LEFT JOIN mmt_theme_initiative mti ON ini.theme_Initiative = mti.theme_initiative_id
WHERE ini.organisation_id = @organisation_id
GROUP BY 
	mti.initiative_name   
            `);

        }

       return res.json({ rows: result.recordset });
    } catch (err) {
        console.log(err);
        return res.sendStatus(500);
    }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const INITIATIVE_DIR = path.join(__dirname, "../../../fileuploads/MIV/initiatives");

function downloadDocument(req, res) {
    const fileName = path.basename(req.params.filename);

    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    res.download(
        fileName,
        fileName,
        { root: INITIATIVE_DIR, headers: { "Content-Type": "application/octet-stream" } },
        (err) => {
            // If sending already started, there is nothing more to reply
            if (!err || res.headersSent) return;
            console.error("MIV document download failed:", err.code || err.message);
            res.status(404).send({ message: "File not found" });
        }
    );
}

//-----------------------------------------------------------------------Delete logic--------------------------------------------------------------------------
async function deleteMeeting(req, res) {
    try {
        const id = parseInt(req.params.id, 10);
        if (Number.isNaN(id)) {
            return res.status(400).send({ message: 'Invalid meeting id' });
        }

        const conn = await pool;

        const result = await conn
            .request()
            .input('id', id)
            .query(`SELECT file_name FROM tbl_meeting_document WHERE meeting_document_id = @id`);

        if (result.recordset.length === 0) {
            return res.status(404).send({ message: 'Meeting record not found' });
        }

        const fileName = result.recordset[0].file_name;

        await conn
            .request()
            .input('id', id)
            .query(`DELETE FROM tbl_meeting_document WHERE meeting_document_id = @id`);

        if (fileName) {
            const filePath = path.join('./fileuploads/MIV/meeting', path.basename(fileName));
            fs.unlink(filePath, (err) => {
                if (err && err.code !== 'ENOENT') {
                    console.error('Error deleting file:', err);
                }
            });
        }

        return res.status(200).send({ message: 'Meeting record deleted successfully' });
    } catch (err) {
        console.error(err);
        return res.status(500).send({ message: err.message });
    }
}

async function getCategoryWiseMIVPerformanceReport(req,res) {
    try {
        const conn = await pool;
        const request = conn.request();
        const userID = req.params.userID;

         const userRequest = conn.request();
        userRequest.input("userID", userID);

        const userResult = await userRequest.query(`
            SELECT role_id, organisation_id FROM tbl_user
            WHERE user_id = @userID
        `);

        if (userResult.recordset.length === 0) {
            return res.status(404).json({ message: "User not found" });
        }
        const { role_id, organisation_id } = userResult.recordset[0];

        let result;

        if (await isWideRole(role_id)) {

            const request = conn.request();
            result = await request.query(`
            select ini.category,

            COUNT(ini.initiative_id) AS [Total Initiatives],
                SUM(ISNULL(ini.total_cost, 0)) AS [Total Investment (Cr.)],
                SUM(
                    CASE
                        WHEN ini.status_current = 'Completed'
                        THEN 1
                        ELSE 0
                    END
                ) AS [Completed],
                SUM(
                    CASE
                        WHEN ini.status_current = 'Under Implementation - On Time'
                        THEN 1
                        ELSE 0
                    END
                ) AS [In Progress - On Time],
                SUM(
                    CASE
                        WHEN ini.status_current = 'Under Implementation - Delayed'
                        THEN 1
                        ELSE 0
                    END
                ) AS [In Progress - Delayed],
                SUM(
                    CASE
                        WHEN ini.status_current = 'Yet to be Started'
                        THEN 1
                        ELSE 0
                    END
                ) AS [Not Started],
                  CAST(
                (
                    SUM(
                        CASE
                            WHEN ini.status_current = 'Completed'
                            THEN 100
                            WHEN ini.status_current = 'Under Implementation - On Time'
                            THEN 75
                            WHEN ini.status_current = 'Under Implementation - Delayed'
                            THEN 40
                            WHEN ini.status_current = 'Yet to be Started'
                            THEN 0
                            ELSE 0
                        END
                    ) * 1.0
                ) / NULLIF(COUNT(ini.initiative_id), 0)
                AS DECIMAL(5,2)
            ) AS [performanceScore]
            from tbl_initiative ini
            GROUP BY 
                ini.category
            `);

        } else {
            const request = conn.request();
            request.input( "organisation_id", organisation_id );
            result = await request.query(`
            select ini.category,

            COUNT(ini.initiative_id) AS [Total Initiatives],
                SUM(ISNULL(ini.total_cost, 0)) AS [Total Investment (Cr.)],
                SUM(
                    CASE
                        WHEN ini.status_current = 'Completed'
                        THEN 1
                        ELSE 0
                    END
                ) AS [Completed],
                SUM(
                    CASE
                        WHEN ini.status_current = 'Under Implementation - On Time'
                        THEN 1
                        ELSE 0
                    END
                ) AS [In Progress - On Time],
                SUM(
                    CASE
                        WHEN ini.status_current = 'Under Implementation - Delayed'
                        THEN 1
                        ELSE 0
                    END
                ) AS [In Progress - Delayed],
                SUM(
                    CASE
                        WHEN ini.status_current = 'Yet to be Started'
                        THEN 1
                        ELSE 0
                    END
                ) AS [Not Started],
                CAST(
                (
                    SUM(
                        CASE
                            WHEN ini.status_current = 'Completed'
                            THEN 100
                            WHEN ini.status_current = 'Under Implementation - On Time'
                            THEN 75
                            WHEN ini.status_current = 'Under Implementation - Delayed'
                            THEN 40
                            WHEN ini.status_current = 'Yet to be Started'
                            THEN 0
                            ELSE 0
                        END
                    ) * 1.0
                ) / NULLIF(COUNT(ini.initiative_id), 0)
                AS DECIMAL(5,2)
            ) AS [performanceScore]
            from tbl_initiative ini
            WHERE ini.organisation_id = @organisation_id
            GROUP BY 
                ini.category
            `);

        }

       return res.json({ rows: result.recordset });
    } catch (err) {
        console.log(err);
        return res.sendStatus(500);
    }
}


async function getSummaryReportOverdueInitiatives(req, res) {
    try {
        const conn = await pool;

        const userID = Number(req.params.userID);

        if (!Number.isInteger(userID) || userID <= 0) {
            return res.status(400).json({
                message: "Invalid userID"
            });
        }

        const userRequest = conn.request();

        userRequest.input("userID", userID);

        const userResult = await userRequest.query(`
            SELECT
                role_id,
                organisation_id
            FROM tbl_user
            WHERE user_id = @userID
        `);

        if (userResult.recordset.length === 0) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        // Access from the logged-in user, not the user id in the address: Ministry / master scope and
        // MoPSW's own staff see every organisation; other organisation users only their own
        const { isWide, organisationId: userOrganisationId } = getDataScope(req.user);
        const canViewAllOrganisations = isWide || userOrganisationId === MOPSW_ORGANISATION_ID;

        if (
            !canViewAllOrganisations &&
            (!Number.isInteger(userOrganisationId) ||
                userOrganisationId <= 0)
        ) {
            return res.status(403).json({
                message: "User is not mapped to an organisation"
            });
        }

        const request = conn.request();

        if (!canViewAllOrganisations) {
            request.input(
                "organisation_id",
                userOrganisationId
            );
        }

        const organisationFilter = canViewAllOrganisations
            ? ""
            : `
                AND ini.organisation_id = @organisation_id
            `;

        const result = await request.query(`
            WITH InitiativeDelay AS (
                SELECT
                    ini.initiative_id,

                    ini.organisation_id,

                    mmt.organisation_name,

                    ini.actual_date,

                    ISNULL(
                        ini.total_cost,
                        0
                    ) AS total_cost,

                    DATEDIFF(
                        DAY,
                        ini.actual_date,
                        CAST(GETDATE() AS DATE)
                    ) AS delay_days

                FROM tbl_initiative ini

                INNER JOIN mmt_organisation mmt
                    ON ini.organisation_id =
                       mmt.organisation_id

                WHERE
                    ini.actual_date IS NOT NULL

                    ${organisationFilter}
            )

            SELECT
                organisation_id,

                organisation_name,

                /*
                 * Total delayed initiatives
                 */
                COUNT(
                    CASE
                        WHEN delay_days > 0
                        THEN 1
                    END
                ) AS total_delayed_initiatives,

                /*
                 * Delayed < 6 Months
                 */
                COUNT(
                    CASE
                        WHEN delay_days > 0
                         AND delay_days < 180
                        THEN 1
                    END
                ) AS delayed_less_than_6_months,

                /*
                 * Delayed 6-12 Months
                 */
                COUNT(
                    CASE
                        WHEN delay_days >= 180
                         AND delay_days < 365
                        THEN 1
                    END
                ) AS delayed_6_12_months,

                /*
                 * Severely Delayed > 1 Year
                 */
                COUNT(
                    CASE
                        WHEN delay_days >= 365
                        THEN 1
                    END
                ) AS severely_delayed_more_than_1_year,

                /*
                 * Total cost of delayed initiatives
                 */
                SUM(
                    CASE
                        WHEN delay_days > 0
                        THEN total_cost
                        ELSE 0
                    END
                ) AS total_cost

            FROM InitiativeDelay

            /*
             * Only organisations having
             * at least one delayed initiative
             */
            GROUP BY
                organisation_id,
                organisation_name

            HAVING
                COUNT(
                    CASE
                        WHEN delay_days > 0
                        THEN 1
                    END
                ) > 0

            ORDER BY
                organisation_name;
        `);

        return res.status(200).json({
            rows: result.recordset
        });

    } catch (err) {

        console.error(
            "getSummaryReportOverdueInitiatives Error:",
            err
        );

        return res.status(500).json({
            message: "Internal server error",
            error: err.message
        });
    }
}

async function detailedReportDelayedOverdueInitiatives(req, res) {
    try {
        const conn = await pool;

        const userID = Number(req.params.userID);

        if (!Number.isInteger(userID) || userID <= 0) {
            return res.status(400).json({
                message: "Invalid userID"
            });
        }

        const userRequest = conn.request();

        userRequest.input("userID", userID);

        const userResult = await userRequest.query(`
            SELECT
                role_id,
                organisation_id
            FROM tbl_user
            WHERE user_id = @userID
        `);

        if (userResult.recordset.length === 0) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        // Access from the logged-in user, not the user id in the address: Ministry / master scope and
        // MoPSW's own staff see every organisation; other organisation users only their own
        const { isWide, organisationId: userOrganisationId } = getDataScope(req.user);
        const canViewAllOrganisations = isWide || userOrganisationId === MOPSW_ORGANISATION_ID;

        if (
            !canViewAllOrganisations &&
            (!Number.isInteger(userOrganisationId) ||
                userOrganisationId <= 0)
        ) {
            return res.status(403).json({
                message: "User is not mapped to an organisation"
            });
        }

        const request = conn.request();

        if (!canViewAllOrganisations) {
            request.input(
                "organisation_id",
                userOrganisationId
            );
        }

        const organisationFilter = canViewAllOrganisations
            ? ""
            : `
                AND ini.organisation_id = @organisation_id
            `;

        const result = await request.query(`
            SELECT

                ROW_NUMBER() OVER (
                    ORDER BY
                        mmt.organisation_name,
                        ini.actual_date,
                        ini.initiative_id
                ) AS sno,

                /*
                 * Organisation
                 */
                mmt.organisation_name
                    AS organisation_name,

                /*
                 * Initiative
                 */
                ini.initiative_id
                    AS initiative_id,

                ini.initiative_name
                    AS initiative_name,

                /*
                 * Category
                 */
                ini.category
                    AS category,

                /*
                 * Cost
                 */
                ISNULL(
                    ini.total_cost,
                    0
                ) AS total_cost,

                /*
                 * Expected / Actual completion date
                 */
                ini.actual_date
                    AS expected_actual_completion_date,

                /*
                 * Days overdue
                 */
                DATEDIFF(
                    DAY,
                    ini.actual_date,
                    CAST(GETDATE() AS DATE)
                ) AS days_overdue,

                /*
                 * Reason for delay
                 */
                ISNULL(
                    ini.reasons_for_delay,
                    '-'
                ) AS reason_for_delay,

                /*
                 * Severity
                 */
                CASE

                    WHEN DATEDIFF(
                        DAY,
                        ini.actual_date,
                        CAST(GETDATE() AS DATE)
                    ) < 180
                    THEN 'Delayed < 6 Months'

                    WHEN DATEDIFF(
                        DAY,
                        ini.actual_date,
                        CAST(GETDATE() AS DATE)
                    ) < 365
                    THEN 'Delayed 6-12 Months'

                    ELSE
                        'Severely Delayed > 1 Year'

                END AS severity_status

            FROM tbl_initiative ini

            INNER JOIN mmt_organisation mmt
                ON ini.organisation_id =
                   mmt.organisation_id

            WHERE

                /*
                 * Completion / expected date exists
                 */
                ini.actual_date IS NOT NULL

                /*
                 * Only overdue initiatives
                 */
                AND ini.actual_date <
                    CAST(GETDATE() AS DATE)

                /*
                 * Organisation restriction
                 */
                ${organisationFilter}

            ORDER BY
                mmt.organisation_name,
                ini.actual_date,
                ini.initiative_id;
        `);

        return res.status(200).json({
            rows: result.recordset
        });

    } catch (err) {

        console.error(
            "detailedReportDelayedOverdueInitiatives Error:",
            err
        );

        return res.status(500).json({
            message: "Internal server error",
            error: err.message
        });
    }
}

export default { downloadDocument, deleteMeeting,
   getMIVOrgWisePerformanceReport,getThemeWiseMIVPerformanceReport, getCategoryWiseMIVPerformanceReport,getSummaryReportOverdueInitiatives,detailedReportDelayedOverdueInitiatives
};
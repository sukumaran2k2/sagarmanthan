import { pool } from "../../db.js";

async function getKpiDgs2_0(req, res) {
  try {
    const conn = await pool;
    const result = await conn.request().query(`
      DECLARE @lastMonthLastDay DATE = EOMONTH(DATEADD(MONTH, -1, GETDATE()));

      SELECT
        shipyard_name,

        -- Received (any status) until last month
        COUNT(CASE WHEN application_date <= @lastMonthLastDay THEN 1 END) AS received_app_count,
        SUM(CASE WHEN application_date <= @lastMonthLastDay THEN contractual_value_inr END) AS received_app_cost,

        -- Approved until last month
        COUNT(CASE WHEN status = 'Approved In-Principle' AND approval_or_rejection_date <= @lastMonthLastDay THEN 1 END) AS approved_app_count,
        SUM(CASE WHEN status = 'Approved In-Principle' AND approval_or_rejection_date <= @lastMonthLastDay THEN contractual_value_inr END) AS approved_app_cost,

        -- Rejected until last month
        COUNT(CASE WHEN status = 'Rejected In-Principle' AND rejection_date <= @lastMonthLastDay THEN 1 END) AS rejected_app_count,
        SUM(CASE WHEN status = 'Rejected In-Principle' AND rejection_date <= @lastMonthLastDay THEN contractual_value_inr END) AS rejected_app_cost,

        -- Pending until last month
        COUNT(CASE WHEN status = 'Pending In-Principle' AND application_date <= @lastMonthLastDay THEN 1 END) AS pending_app_count,
        SUM(CASE WHEN status = 'Pending In-Principle' AND application_date <= @lastMonthLastDay THEN contractual_value_inr END) AS pending_app_cost
      FROM tbl_kpi_dgs_2_2
      GROUP BY shipyard_name
      ORDER BY shipyard_name;
    `);

    const rowData = result.recordset;

    if (rowData.length === 0) {
      return res.status(404).json({ error: 'No data available' });
    }

    const group = (headerName, prefix) => ({
      headerName,
      headerClass: 'headercenter',
      children: [
        { headerName: 'Count', field: `${prefix}_app_count` },
        { headerName: 'Cost', field: `${prefix}_app_cost` },
      ],
    });

    const columnDefs = [
      { headerName: 'Shipyard Name', field: 'shipyard_name', headerClass: 'headercenter', pinned: true },
      group('Received Applications', 'received'),
      group('Approved Applications', 'approved'),
      group('Rejected Applications', 'rejected'),
      group('Pending Applications', 'pending'),
    ];

    res.json({ columnDefs, rowData });
  } catch (err) {
    console.log(err);
    return res.sendStatus(500);
  }
}

async function getKpiDgs2_1(req, res) {
  try {
    const conn = await pool;
    const result = await conn.request().query(`
      DECLARE @currentDate DATE = GETDATE();
      DECLARE @firstDayOfCurrentMonth DATE = DATEADD(MONTH, DATEDIFF(MONTH, 0, @currentDate), 0);
      DECLARE @lastMonthLastDay DATE = EOMONTH(DATEADD(MONTH, -1, @currentDate));
      DECLARE @lastDayOfcurrentMonth DATE = EOMONTH(@currentDate);

      SELECT
        shipyard_name,

        -- Till last month
        COUNT(CASE WHEN fund_application_date <= @lastMonthLastDay THEN 1 END) AS received_app_count,
        SUM(CASE WHEN fund_application_date <= @lastMonthLastDay THEN actual_contract_price END) AS received_app_cost,

        COUNT(CASE WHEN status LIKE 'Approved%' AND approval_date <= @lastMonthLastDay THEN 1 END) AS approved_app_count,
        SUM(CASE WHEN status LIKE 'Approved%' AND approval_date <= @lastMonthLastDay THEN amount_approved_for_release END) AS approved_app_cost,

        COUNT(CASE WHEN status LIKE 'Reject%' AND rejected_date <= @lastMonthLastDay THEN 1 END) AS rejected_app_count,
        SUM(CASE WHEN status LIKE 'Reject%' AND rejected_date <= @lastMonthLastDay THEN actual_contract_price END) AS rejected_app_cost,

        -- Current month
        COUNT(CASE WHEN fund_application_date BETWEEN @firstDayOfCurrentMonth AND @lastDayOfcurrentMonth THEN 1 END) AS received_app_count_cur_month,
        SUM(CASE WHEN fund_application_date BETWEEN @firstDayOfCurrentMonth AND @lastDayOfcurrentMonth THEN actual_contract_price END) AS received_app_cost_cur_month,

        COUNT(CASE WHEN status LIKE 'Approved%' AND approval_date BETWEEN @firstDayOfCurrentMonth AND @lastDayOfcurrentMonth THEN 1 END) AS approved_app_count_cur_month,
        SUM(CASE WHEN status LIKE 'Approved%' AND approval_date BETWEEN @firstDayOfCurrentMonth AND @lastDayOfcurrentMonth THEN amount_approved_for_release END) AS approved_app_cost_cur_month,

        COUNT(CASE WHEN status LIKE 'Reject%' AND rejected_date BETWEEN @firstDayOfCurrentMonth AND @lastDayOfcurrentMonth THEN 1 END) AS rejected_app_count_cur_month,
        SUM(CASE WHEN status LIKE 'Reject%' AND rejected_date BETWEEN @firstDayOfCurrentMonth AND @lastDayOfcurrentMonth THEN actual_contract_price END) AS rejected_app_cost_cur_month,

        COUNT(CASE WHEN status LIKE 'Pending%' AND fund_application_date <= @lastMonthLastDay THEN 1 END) AS pending_app_count,
        SUM(CASE WHEN status LIKE 'Pending%' AND fund_application_date <= @lastMonthLastDay THEN actual_contract_price END) AS pending_app_cost
      FROM tbl_kpi_dgs_2_2_fa
      GROUP BY shipyard_name
      ORDER BY shipyard_name;
    `);

    // Empty result is not an error: send an empty table
    res.json({ columnDefs: [], rowData: result.recordset });
  } catch (err) {
    console.log(err);
    return res.sendStatus(500);
  }
}

async function getKpiDgs2_2 (req, res) 
{

    const conn = await pool;
    const request = conn.request();

    try 
    {
            const result = await request.query(`
            SELECT
                unique_application_no AS [Unique Application No],
                shipyard_name AS [Shipyard Name],
                no_of_vessels AS [No of Vessels],
                CONVERT(VARCHAR, contract_date, 105) AS [Contract Date],
                contract_date_fy AS [Contract Date (Financial Year)],
                contractual_value_inr AS [Contractual Value (INR)],
                CONVERT(VARCHAR, expected_date_of_delivery, 105) AS [Expected Date Of Delivery],
                CONVERT(VARCHAR, application_date, 105) AS [Application Date],
                application_date_fy AS [Application Date (Financial Year)],
                current_stage AS [Current Stage],
                general_remarks AS [Remarks],
                applicable_rate_of_financial_assistance AS [Applicable Rate Of Financial Assistance (%)],
                estimated_financial_assistance AS [Estimated Financial Assistance (INR Cr)]
            FROM tbl_kpi_dgs_2_2
            Where status = 'Pending In-Principle'
            ORDER BY RIGHT(unique_application_no, 3) DESC
        ;`);
        const rowData = result.recordset;  

        if (rowData.length === 0) {
            return res.status(404).json({ error: 'No pending Applications for In principal approval - SBFAP' });
        }
        
        const columnDefs = Object.keys(rowData[0]).map(key => ({
            headerName: key.charAt(0).toUpperCase() + key.slice(1), 
            field: key,
        }));

        res.json({ columnDefs, rowData });
    }
    catch(err) 
    {
        console.log(err);
        return res.sendStatus(500);
    }
};


async function getKpiDgs2_3 (req, res) 
{

    const conn = await pool;
    const request = conn.request();

    try 
    {
            const result = await request.query(`
            SELECT 
                unique_application_no AS [Unique Application No],
                shipyard_name AS [Shipyard Name],
                no_of_vessels AS [No of Vessels],
                CONVERT(VARCHAR, contract_date, 105) AS [Contract Date],
                contractual_value_inr AS [Contractual Value (INR)],
                CONVERT(VARCHAR, expected_date_of_delivery, 105) AS [Expected Date Of Delivery],
                CONVERT(VARCHAR, application_date, 105) AS [Application Date],
                CONVERT(VARCHAR, approval_or_rejection_date, 105) AS [Rejection Date],
                remarks_for_rejections AS [Reasons for Rejection (Brief)],
                estimated_financial_assistance AS [Estimated Financial Assistance (Rs Cr)]
            FROM tbl_kpi_dgs_2_2
            Where status = 'Rejected In-Principle'
            ORDER BY RIGHT(unique_application_no, 3) DESC
        ;`);
        const rowData = result.recordset;  

        if (rowData.length === 0) {
            return res.status(404).json({ error: 'No data available' });
        }
        
        const columnDefs = Object.keys(rowData[0]).map(key => ({
            headerName: key.charAt(0).toUpperCase() + key.slice(1), 
            field: key,
        }));

        res.json({ columnDefs, rowData });
    }
    catch(err) 
    {
        console.log(err);
        return res.sendStatus(500);
    }
};


async function getKpiDgs2_4 (req, res) 
{

    const conn = await pool;
    const request = conn.request();

    try 
    {
        const result = await request.query(`
            SELECT 
                fund_application_no AS [Fund Application No],
                CONVERT(VARCHAR, fund_application_date, 105) AS [Fund Application Date],
                fund_application_date_financial_year AS [Fund Application Date (Financial Year)],
                CONVERT(VARCHAR, actual_delivery_date, 105) AS [Actual Delivery Date],
                actual_delivery_date_financial_year AS [Actual Delivery Date (Financial Year)],
                actual_contract_price AS [Actual Contract Price (Rs Cr)],
                amount_approved_for_release AS [Amount Approved For Release (Rs Cr)],
                COALESCE(CAST(amount_released_90 AS FLOAT),0) + COALESCE(CAST(amount_released_10 AS FLOAT),0) AS [Amount Released (Rs Cr)],            
                no_of_vessels AS [No of Vessels],
                gross_tonnage AS [Gross Tonnage],
                CONVERT(VARCHAR, approval_date, 105) AS [Approval Date],
                approval_date_financial_year AS [Approval Date (Financial Year)],
                CONVERT(VARCHAR, release_date_90, 105) AS [Release Date (90%)],
                release_date_90_fy AS [Release Date 90% (Financial Year)],
                CONVERT(VARCHAR, release_date_10, 105) AS [Release Date (10%)],
                release_date_10_fy AS [Release Date 10% (Financial Year)]
            FROM tbl_kpi_dgs_2_2_fa
            Where status = 'Approved Fund Release'            
        ;`);
        const rowData = result.recordset;  

        if (rowData.length === 0) {
            return res.status(404).json({ error: 'No data available' });
        }
        
        const columnDefs = Object.keys(rowData[0]).map(key => ({
            headerName: key.charAt(0).toUpperCase() + key.slice(1), 
            field: key,
        }));

        res.json({ columnDefs, rowData });
    }
    catch(err) 
    {
        console.log(err);
        return res.sendStatus(500);
    }
};



async function getKpiDgs2_5 (req, res) 
{

    const conn = await pool;
    const request = conn.request();

    try 
    {
        const result = await request.query(`
        SELECT 
            fund_application_no AS [Fund Application No],
            shipyard_name AS [Shipyard Name],
            no_of_vessels AS [No of Vessels],
            gross_tonnage AS [Gross Tonnage],
            CONVERT(VARCHAR, actual_delivery_date, 105) AS [Actual Date of Delivery],
            CONVERT(VARCHAR, fund_application_date, 105) AS [Date of Submission of Application],
            CONVERT(VARCHAR, fund_application_date_financial_year) AS [Date of Submission of Application (Financial Year)],
            current_stage AS [Current Stage]

        FROM tbl_kpi_dgs_2_2_fa
        Where status = 'Pending Fund Release'
        ;`);
        const rowData = result.recordset;  

        if (rowData.length === 0) {
            return res.status(404).json({ error: 'No data available' });
        }
        
        const columnDefs = Object.keys(rowData[0]).map(key => ({
            headerName: key.charAt(0).toUpperCase() + key.slice(1), 
            field: key,
        }));

        res.json({ columnDefs, rowData });
    }
    catch(err) 
    {
        console.log(err);
        return res.sendStatus(500);
    }
};

async function getKpiDgs2_6 (req, res) 
{

    const conn = await pool;
    const request = conn.request();

    try 
    {
        const result = await request.query(`
        SELECT 
            fund_application_no AS [Fund Application No],
            shipyard_name AS [Shipyard Name],
            no_of_vessels AS [No of Vessels],
            gross_tonnage AS [Gross Tonnage],
            --no contract date in fund table
            CONVERT(VARCHAR, actual_delivery_date, 105) AS [Actual Date of Delivery],
            CONVERT(VARCHAR, fund_application_date, 105) AS [Date of Submission of Application],
            CONVERT(VARCHAR, rejected_date, 105) AS [Rejected Date],
            remarks_for_rejection AS [Remarks for Rejection]

        FROM tbl_kpi_dgs_2_2_fa
        Where status = 'Rejected Fund Release'
        ;`);
        const rowData = result.recordset;  

        if (rowData.length === 0) {
            return res.status(404).json({ error: 'No data available' });
        }
        
        const columnDefs = Object.keys(rowData[0]).map(key => ({
            headerName: key.charAt(0).toUpperCase() + key.slice(1), 
            field: key,
        }));

        res.json({ columnDefs, rowData });
    }
    catch(err) 
    {
        console.log(err);
        return res.sendStatus(500);
    }
};
async function submitShipyard(req, res) {
    const { shipyardName } = req.body;
    const status = req.body.status === undefined ? 1 : Number(req.body.status) ? 1 : 0;
    const conn = await pool;

    try {
        const request = conn.request();
        request.input("shipyardName", shipyardName);
        request.input("status", status);

        const result = await request.query(`
            INSERT INTO mmt_shipyard
            (shipyard_name, status)
            VALUES (@shipyardName, @status)
        `);

        if (result.rowsAffected[0] > 0) {
            return res.status(201).send("Shipyard data added successfully.");
        } else {
            return res.status(400).send("Error adding shipyard data.");
        }
    } catch (error) {
        console.error("Error submitting shipyard data:", error);
        return res.sendStatus(500);
    }
}
async function updateShipyard(req, res) {
    const { shipyardId, shipyardName } = req.body;
    const conn = await pool;

    try {
        const request = conn.request();
        request.input("shipyardId", shipyardId);
        request.input("shipyardName", shipyardName);

        const result = await request.query(`
            UPDATE mmt_shipyard
            SET shipyard_name = @shipyardName
            WHERE shipyard_id = @shipyardId
        `);

        if (result.rowsAffected[0] > 0) {
            return res.status(200).send("Shipyard data updated successfully.");
        } else {
            return res.status(404).send("Shipyard not found.");
        }
    } catch (error) {
        console.error("Error updating shipyard data:", error);
        return res.sendStatus(500);
    }
}

async function updateShipyardStatus(req, res) {
    const { shipyardId, status } = req.body;
    const conn = await pool;

    try {
        const request = conn.request();
        request.input("shipyardId", shipyardId);
        request.input("status", Number(status) ? 1 : 0);

        const result = await request.query(`
            UPDATE mmt_shipyard
            SET status = @status
            WHERE shipyard_id = @shipyardId
        `);

        if (result.rowsAffected[0] > 0) {
            return res.status(200).send("Shipyard status updated successfully.");
        } else {
            return res.status(404).send("Shipyard not found.");
        }
    } catch (error) {
        console.error("Error updating shipyard status:", error);
        return res.sendStatus(500);
    }
}

export default {getKpiDgs2_0,  getKpiDgs2_1,getKpiDgs2_2,getKpiDgs2_3,getKpiDgs2_4, getKpiDgs2_5, getKpiDgs2_6,submitShipyard ,updateShipyardStatus,updateShipyard};
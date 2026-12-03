import { pool } from "../../db.js";
import { isWideRole } from "../../middleware/dataScope.js";
import sql from "mssql";

const NON_PORT_CATEGORY = 3;

const CLASS_NUMBERS = { 1: 1, 2: 2, 3: 3, 4: 4, I: 1, II: 2, III: 3, IV: 4 };

const toClassNumber = (value) =>
  CLASS_NUMBERS[String(value ?? "").toUpperCase().replace(/CLASS|[\s.\-]/g, "")] ?? null;

const GENDERS = { M: "Male", MALE: "Male", F: "Female", FEMALE: "Female", T: "Transgender", TRANSGENDER: "Transgender" };
const toGender = (value) => GENDERS[String(value ?? "").trim().toUpperCase()] ?? null;

const cleanOrgName = (name) => String(name).replace(/\./g, " ");
const byName = (a, b) => a.localeCompare(b);
const column = (headerName, field = headerName) => ({
  headerName,
  field,
  headerClass: "headerGroup",
  cellStyle: { textAlign: "center" },
});

async function fetchNonPortRows(conn) {
  const request = conn.request();
  request.input("orgCategory", NON_PORT_CATEGORY);

  const result = await request.query(`
    DECLARE @lastMonth DATE = DATEADD(MONTH, -1, GETDATE());

    SELECT
      o.organisation_name,
      v.department,
      v.class,
      v.gender,
      COUNT(v.Entry_id) AS sanctioned,
      SUM(CASE WHEN LTRIM(RTRIM(v.vacant_or_filled)) = 'filled' THEN 1 ELSE 0 END) AS actual,
      MONTH(@lastMonth) AS periodMonth,
      YEAR(@lastMonth) AS periodYear
    FROM mmt_organisation o
    LEFT JOIN tbl_hr_other_org_vacancy_details v
      ON v.organisation_id = o.organisation_id
      AND v.Uploaded_year = YEAR(@lastMonth)
      AND v.Uploaded_month = MONTH(@lastMonth)
    WHERE o.organisation_category_id = @orgCategory
    GROUP BY o.organisation_name, v.department, v.class, v.gender;
  `);

  return result.recordset || [];
}

function sendNonPortReport(res, source, columnDefs, rowData) {
  const { periodMonth, periodYear } = source[0];
  return res.json({
    period: `${String(periodMonth).padStart(2, "0")}/${periodYear}`,
    columnDefs,
    rowData,
  });
}

const noData = (res) => res.status(404).json({ error: "No data available" });

function pivotByDepartment(records, measures) {
  const orgs = [...new Set(records.map((r) => cleanOrgName(r.organisation_name)))].sort(byName);
  const fields = orgs.flatMap((org) => measures.map((m) => `${org}_${m.suffix}`));
  const departments = new Map(); // upper-case name -> row, so spelling in different case is merged

  records.forEach((r) => {
    const name = String(r.department ?? "").trim() || "Not specified";
    const key = name.toUpperCase();
    if (!departments.has(key)) {
      departments.set(key, { Department: name, ...Object.fromEntries(fields.map((f) => [f, 0])) });
    }
    const row = departments.get(key);
    measures.forEach((m) => {
      row[`${cleanOrgName(r.organisation_name)}_${m.suffix}`] += m.count(r);
    });
  });

  return {
    columnDefs: [
      column("Department"),
      ...orgs.map((org) => ({
        headerName: org,
        children: measures.map((m) => column(m.header, `${org}_${m.suffix}`)),
      })),
    ],
    rowData: [...departments.values()].sort((a, b) => byName(a.Department, b.Department)),
  };
}

// H-2.1  Manpower Overview: Organisation | Regular (Sanctioned, Actual)
async function getNonPortStaffingOverview(req, res) {
  try {
    if (Number(req.params.orgCategory) !== NON_PORT_CATEGORY) return noData(res);

    const records = await fetchNonPortRows(await pool);
    if (!records.some((r) => r.sanctioned > 0)) return noData(res);

    const orgs = new Map();
    records.forEach((r) => {
      const name = r.organisation_name;
      if (!orgs.has(name)) orgs.set(name, { Organisation: name, Sanctioned: 0, Actual: 0 });
      orgs.get(name).Sanctioned += r.sanctioned;
      orgs.get(name).Actual += r.actual;
    });

    return sendNonPortReport(
      res,
      records,
      [column("Organisation"), { headerName: "Regular", children: [column("Sanctioned"), column("Actual")] }],
      [...orgs.values()].sort((a, b) => byName(a.Organisation, b.Organisation))
    );
  } catch (err) {
    console.error("Error occurred while fetching non-port staffing overview", err);
    return res.status(500).json({ error: "Could not load the report." });
  }
}

// H-2.2  Total Manpower Sanction and Actual
async function sendNonPortSanctionActual(conn, classID, res) {
  const records = (await fetchNonPortRows(conn)).filter(
    (r) => r.sanctioned > 0 && (!classID || toClassNumber(r.class) === classID)
  );
  if (!records.length) return noData(res);

  const { columnDefs, rowData } = pivotByDepartment(records, [
    { header: "Sanctioned", suffix: "Sanctioned", count: (r) => r.sanctioned },
    { header: "Actual", suffix: "Actual", count: (r) => r.actual },
  ]);
  return sendNonPortReport(res, records, columnDefs, rowData);
}

// H-2.4  Actual Manpower: total filled posts only, without the class split
async function sendNonPortClassWise(conn, res) {
  const records = (await fetchNonPortRows(conn)).filter((r) => r.actual > 0);
  if (!records.length) return noData(res);

  const { columnDefs, rowData } = pivotByDepartment(records, [
    { header: "Total", suffix: "Total_Filled", count: (r) => r.actual },
  ]);
  return sendNonPortReport(res, records, columnDefs, rowData);
}

// H-2.3  Gender Wise Manpower: Male, Female and Total filled posts, without classes
async function sendNonPortGenderWise(conn, res) {
  const records = (await fetchNonPortRows(conn)).filter(
    (r) => r.actual > 0 && ["Male", "Female"].includes(toGender(r.gender))
  );
  if (!records.length) return noData(res);

  const orgs = [...new Set(records.map((r) => cleanOrgName(r.organisation_name)))].sort(byName);

  const rowData = ["Male", "Female", "Total"].map((gender) => {
    const row = { GENDER: gender };
    orgs.forEach((org) => {
      row[org] = records
        .filter((r) => cleanOrgName(r.organisation_name) === org)
        .filter((r) => gender === "Total" || toGender(r.gender) === gender)
        .reduce((sum, r) => sum + r.actual, 0);
    });
    return row;
  });

  const columnDefs = ["GENDER", ...orgs].map((name) => column(name));
  return sendNonPortReport(res, records, columnDefs, rowData);
}

// H-1.x  Total Manpower Sanction and Actual. Live data, or a month's snapshot with ?year&month
async function getTotalManpowerSanctionActual(req, res) {
  const { period, error: periodError } = readMisPeriod(req);
  if (periodError) return res.status(400).json({ error: periodError });

  const departmentID = parseInt(req.params.departmentID, 10);
  const orgCategory = parseInt(req.params.orgCategory, 10);
  const deptCategory = parseInt(req.params.deptCategory, 10);
  const classID = req.params.classID;

  if (Number.isNaN(departmentID) || Number.isNaN(orgCategory)) {
    return res.status(400).json({ error: "Invalid parameters." });
  }

  // null means "no filter"; the SQL below handles it with (@x IS NULL OR ...)
  const departmentParam = departmentID !== 0 ? departmentID : null;
  const classParam = classID && classID !== "0" ? classID : null;
  const byCategory = deptCategory > 0;

  try {
    const conn = await pool;

    if (orgCategory === NON_PORT_CATEGORY) {
      return await sendNonPortSanctionActual(conn, Number(classID), res);
    }

    // 404 when the month asked for has no usable snapshot
    if (!(await ensureMisSnapshot(conn, period, res))) return;

    const request = conn.request();
    const sourceSql = misSourceSql(request, period); // fills #hr_post (live or the month's snapshot)
    request.input("orgCategory", orgCategory);
    request.input("departmentID", departmentParam);
    request.input("classID", classParam);

    // Only static, hard-coded SQL fragments are chosen here -- never request data.
    const groupId = byCategory ? "b.department_category_id" : "b.department_id";
    const groupName = byCategory ? "b.department_category_name" : "b.department_name";
    const categoryGuard = byCategory ? "AND dc.department_category_id IS NOT NULL" : "";

    const result = await request.query(`
      ${sourceSql}

      WITH base AS (
        SELECT
          h.organisation_id,
          REPLACE(o.organisation_name, '.', ' ') AS organisation_name,
          h.sanctioned_strength,
          h.filled,
          d.department_id,
          d.department_name,
          dc.department_category_id,
          dc.department_category_name
        FROM #hr_post h
        JOIN mmt_organisation o  ON o.organisation_id = h.organisation_id
        JOIN mmt_hr_department d ON d.department_id = h.department_id
        LEFT JOIN mmt_hr_department_category dc
               ON dc.department_category_id = d.department_category_id
        WHERE o.organisation_category_id = @orgCategory
          AND o.organisation_id <> 4
          AND (@departmentID IS NULL OR h.department_id = @departmentID)
          AND (@classID IS NULL OR h.class_id = @classID)
          ${categoryGuard}
      )
      SELECT
        ${groupId}   AS groupId,
        ${groupName} AS Department,
        b.organisation_id,
        b.organisation_name,
        ISNULL(SUM(b.sanctioned_strength), 0) AS Sanctioned,
        ISNULL(SUM(b.filled), 0)              AS Actual
      FROM base b
      GROUP BY ${groupId}, ${groupName}, b.organisation_id, b.organisation_name
      ORDER BY ${groupName}, b.organisation_name;
    `);

    const rows = result.recordset;
    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: "No data available" });
    }

    // Pivot long rows -> one row per department, two fields per organisation.
    // Field names use the numeric org id, so org names never touch SQL or field parsing.
    const orgs = new Map(); // organisation_id -> display name
    const depts = new Map(); // groupId -> row
    for (const r of rows) {
      orgs.set(r.organisation_id, r.organisation_name);
      if (!depts.has(r.groupId)) depts.set(r.groupId, { Department: r.Department });
      const row = depts.get(r.groupId);
      row[`org${r.organisation_id}_Sanctioned`] = r.Sanctioned;
      row[`org${r.organisation_id}_Actual`] = r.Actual;
    }

    const rowData = [...depts.values()].map((row) => {
      for (const id of orgs.keys()) {
        row[`org${id}_Sanctioned`] ??= 0;
        row[`org${id}_Actual`] ??= 0;
      }
      return row;
    });

    const cell = { headerClass: "headerGroup", cellStyle: { textAlign: "center" } };
    const columnDefs = [
      { headerName: "Department", field: "Department", pinned: "left", ...cell },
      ...[...orgs].map(([id, name]) => ({
        headerName: name,
        children: [
          { headerName: "Sanctioned", field: `org${id}_Sanctioned`, width: 150, ...cell },
          { headerName: "Actual", field: `org${id}_Actual`, width: 150, ...cell },
        ],
      })),
    ];

    res.json({ period: periodLabel(period), columnDefs, rowData });
  } catch (err) {
    console.error("Error occurred while fetching MIS Manpower Report", err);
    if (!res.headersSent) res.status(500).json({ error: "Failed to fetch MIS Manpower Report" });
  }
}

const periodLabel = (period) =>
  period ? `${String(period.month).padStart(2, "0")}/${period.year}` : null;

// Runs selectSql after #hr_post / #hr_contract are filled (live, or the month's snapshot).
// Returns the rows, or null when a 404 for a missing snapshot month has already been sent.
async function queryMis(conn, period, res, bind, selectSql) {
  if (!(await ensureMisSnapshot(conn, period, res))) return null;
  const request = conn.request();
  const sourceSql = misSourceSql(request, period);
  bind(request);
  const result = await request.query(`${sourceSql}\n${selectSql}`);
  return result.recordset ?? [];
}

const CLASS_LABELS = { 1: "CLASS 1", 2: "CLASS 2", 3: "CLASS 3", 4: "CLASS 4" };
const GENDER_ORDER = ["Male", "Female", "Transgender"];

// H-2.3  Gender Wise Manpower (Major Ports). Live, or a month's snapshot with ?year&month
async function getHRGenderWiseCountMajorReport(req, res) {
  const { period, error: periodError } = readMisPeriod(req);
  if (periodError) return res.status(400).json({ error: periodError });
  const orgCategory = Number.parseInt(req.params.orgCategory, 10);
  if (!Number.isInteger(orgCategory)) {
    return res.status(400).json({ error: "Invalid organisation category" });
  }

  try {
    const conn = await pool;
    if (orgCategory === NON_PORT_CATEGORY) {
      return await sendNonPortGenderWise(conn, res);
    }

    const records = await queryMis(conn, period, res, (r) => r.input("orgCategory", sql.Int, orgCategory), `
      SELECT h.class_id,
             REPLACE(o.organisation_name, '.', ' ') AS organisation_name,
             SUM(ISNULL(h.male, 0)) AS male,
             SUM(ISNULL(h.female, 0)) AS female,
             SUM(ISNULL(h.transgender, 0)) AS transgender
      FROM #hr_post h
      JOIN mmt_organisation o ON o.organisation_id = h.organisation_id
      WHERE o.organisation_category_id = @orgCategory AND o.organisation_id <> 4
      GROUP BY h.class_id, o.organisation_name;
    `);
    if (!records) return;

    const countOf = (r, gender) => Number(r[gender.toLowerCase()]) || 0;
    const orgs = [...new Set(
      records.filter((r) => GENDER_ORDER.some((g) => countOf(r, g) > 0)).map((r) => r.organisation_name)
    )].sort(byName);
    if (!orgs.length) return noData(res);

    // One block per class (and a Total block): a row per gender that has employees, then Total.
    // CLASS is shown on the block's first row only, as before.
    const sections = [
      ...[1, 2, 3, 4].map((id) => ({ label: CLASS_LABELS[id], rows: records.filter((r) => Number(r.class_id) === id) })),
      { label: "Total", rows: records },
    ];
    const rowData = [];
    sections.forEach(({ label, rows }) => {
      const sum = (gender, org) =>
        rows.filter((r) => r.organisation_name === org).reduce((n, r) => n + countOf(r, gender), 0);
      const genders = GENDER_ORDER.filter((g) => orgs.some((org) => sum(g, org) > 0));
      if (!genders.length) return;
      [...genders, "Total"].forEach((gender, i) => {
        const row = { CLASS: i === 0 ? label : "", GENDER: gender };
        orgs.forEach((org) => {
          row[org] = gender === "Total" ? genders.reduce((n, g) => n + sum(g, org), 0) : sum(gender, org);
        });
        rowData.push(row);
      });
    });

    const columnDefs = ["CLASS", "GENDER", ...orgs].map((name) => column(name));
    res.json({ period: periodLabel(period), columnDefs, rowData });
  } catch (err) {
    console.error("Error occurred while fetching MIS Gender Wise Major Port Report", err);
    if (!res.headersSent) res.status(500).json({ error: "Could not load the report." });
  }
}

// H-2.4  Actual Manpower Regular - Class Wise. Live, or a month's snapshot with ?year&month
async function getTotalManpowerClassWiseReport(req, res) {
  const { period, error: periodError } = readMisPeriod(req);
  if (periodError) return res.status(400).json({ error: periodError });
  const orgCategory = Number.parseInt(req.params.orgCategory, 10);
  if (!Number.isInteger(orgCategory)) {
    return res.status(400).json({ error: "Invalid organisation category" });
  }
  const byCategory = Number.parseInt(req.params.deptCategory, 10) > 0;

  try {
    const conn = await pool;
    if (orgCategory === NON_PORT_CATEGORY) {
      return await sendNonPortClassWise(conn, res);
    }

    // Static SQL only: departments, or department clusters (departments without one -> '')
    const groupSql = byCategory
      ? { select: "ISNULL(dc.department_category_name, '') AS groupKey, ISNULL(dc.department_category_name, '') AS Department",
          groupBy: "dc.department_category_name" }
      : { select: "CAST(d.department_id AS NVARCHAR(50)) AS groupKey, d.department_name AS Department",
          groupBy: "d.department_id, d.department_name" };

    const records = await queryMis(conn, period, res, (r) => r.input("orgCategory", sql.Int, orgCategory), `
      SELECT ${groupSql.select},
             REPLACE(o.organisation_name, '.', ' ') AS organisation_name,
             h.class_id,
             SUM(ISNULL(h.filled, 0)) AS filled
      FROM #hr_post h
      JOIN mmt_organisation o  ON o.organisation_id = h.organisation_id
      JOIN mmt_hr_department d ON d.department_id = h.department_id
      LEFT JOIN mmt_hr_department_category dc ON dc.department_category_id = d.department_category_id
      WHERE o.organisation_category_id = @orgCategory AND o.organisation_id <> 4
      GROUP BY ${groupSql.groupBy}, o.organisation_name, h.class_id;
    `);
    if (!records) return;
    if (!records.length) return noData(res);

    const orgs = [...new Set(records.map((r) => r.organisation_name))].sort(byName);
    const suffixes = ["CLASS 1", "CLASS 2", "CLASS 3", "CLASS 4", "Total_Filled"];
    const groups = new Map();
    records.forEach((r) => {
      if (!groups.has(r.groupKey)) {
        const row = { Department: r.Department ?? "" };
        orgs.forEach((org) => suffixes.forEach((sfx) => { row[`${org}_${sfx}`] = 0; }));
        groups.set(r.groupKey, row);
      }
      const label = CLASS_LABELS[Number(r.class_id)];
      if (!label) return; // posts outside classes 1-4 were never counted
      const row = groups.get(r.groupKey);
      row[`${r.organisation_name}_${label}`] += r.filled;
      row[`${r.organisation_name}_Total_Filled`] += r.filled;
    });
    const rowData = [...groups.values()].sort((a, b) => byName(String(a.Department), String(b.Department)));

    const columnDefs = [
      { headerName: "Department", field: "Department", headerClass: "headerGroup", pinned: "left", cellStyle: { fontWeight: "bold" } },
      ...orgs.map((org) => ({
        headerName: org,
        children: suffixes.map((sfx) => ({
          headerName: sfx === "Total_Filled" ? "Total" : sfx,
          field: `${org}_${sfx}`,
          cellStyle: { textAlign: "center" },
        })),
      })),
    ];

    res.json({ period: periodLabel(period), columnDefs, rowData });
  } catch (err) {
    console.error("Error occurred while fetching total manpower class wise report", err);
    if (!res.headersSent) res.status(500).json({ error: "Could not load the report." });
  }
}

// H-2.1  Manpower Overview (Major Ports). Live, or a month's snapshot with ?year&month
// Officers: class 1 & 2; non-officers: class 3 & 4
async function getHRStaffingOverviewReport(req, res) {
  const { period, error: periodError } = readMisPeriod(req);
  if (periodError) return res.status(400).json({ error: periodError });
  const orgCategory = Number.parseInt(req.params.orgCategory, 10);
  if (!Number.isInteger(orgCategory)) {
    return res.status(400).json({ error: "Invalid organisation category" });
  }

  try {
    const conn = await pool;
    const rowData = await queryMis(conn, period, res, (r) => r.input("orgCategory", sql.Int, orgCategory), `
      SELECT
          ROW_NUMBER() OVER (ORDER BY o.organisation_name) AS [Sl No],
          o.organisation_name AS [Organisation],
          ISNULL(r.officers_sanctioned, 0)     AS [Reg Officers Sanctioned],
          ISNULL(r.officers_actual, 0)         AS [Reg Officers Actual],
          ISNULL(r.non_officers_sanctioned, 0) AS [Reg Non-Officers Sanctioned],
          ISNULL(r.non_officers_actual, 0)     AS [Reg Non-Officers Actual],
          ISNULL(r.total_sanctioned, 0)        AS [Reg Total Sanctioned],
          ISNULL(r.total_actual, 0)            AS [Reg Total Actual],
          ISNULL(c.officers, 0)                AS [Contract Officers],
          ISNULL(c.non_officers, 0)            AS [Contract Non-Officers],
          ISNULL(c.officers, 0) + ISNULL(c.non_officers, 0) AS [Contract Total],
          ISNULL(r.officers_actual, 0) + ISNULL(c.officers, 0) AS [Total Officers],
          ISNULL(r.non_officers_actual, 0) + ISNULL(c.non_officers, 0) AS [Total Non-Officers],
          ISNULL(r.total_actual, 0) + ISNULL(c.officers, 0) + ISNULL(c.non_officers, 0) AS [Grand Total]
      FROM mmt_organisation o
      LEFT JOIN (
          SELECT organisation_id,
                 SUM(CASE WHEN class_id IN (1, 2) THEN sanctioned_strength END) AS officers_sanctioned,
                 SUM(CASE WHEN class_id IN (1, 2) THEN filled END)              AS officers_actual,
                 SUM(CASE WHEN class_id IN (3, 4) THEN sanctioned_strength END) AS non_officers_sanctioned,
                 SUM(CASE WHEN class_id IN (3, 4) THEN filled END)              AS non_officers_actual,
                 SUM(sanctioned_strength) AS total_sanctioned,
                 SUM(filled)              AS total_actual
          FROM #hr_post
          GROUP BY organisation_id
      ) r ON r.organisation_id = o.organisation_id
      LEFT JOIN #hr_contract c ON c.organisation_id = o.organisation_id
      WHERE o.organisation_category_id = @orgCategory AND o.organisation_id <> 4
      ORDER BY o.organisation_name;
    `);
    if (!rowData) return;
    if (!rowData.length) return noData(res);

    const columnDefs = [
      { headerName: "Organisation", field: "Organisation", width: 320 },
      {
        headerName: "Regular",
        children: [
          {
            headerName: "Officers (Class 1 & 2)",
            children: [
              { headerName: "Sanctioned", field: "Reg Officers Sanctioned", type: "numericColumn" },
              { headerName: "Actual", field: "Reg Officers Actual", type: "numericColumn" },
            ],
          },
          {
            headerName: "Non-Officers (Class 3 & 4)",
            children: [
              { headerName: "Sanctioned", field: "Reg Non-Officers Sanctioned", type: "numericColumn" },
              { headerName: "Actual", field: "Reg Non-Officers Actual", type: "numericColumn" },
            ],
          },
          {
            headerName: "Total",
            children: [
              { headerName: "Sanctioned", field: "Reg Total Sanctioned", type: "numericColumn" },
              { headerName: "Actual", field: "Reg Total Actual", type: "numericColumn" },
            ],
          },
        ],
      },
      {
        headerName: "Contract",
        children: [
          { headerName: "Officers", field: "Contract Officers", type: "numericColumn" },
          { headerName: "Non-Officers", field: "Contract Non-Officers", type: "numericColumn" },
          { headerName: "Total", field: "Contract Total", type: "numericColumn" },
        ],
      },
      {
        headerName: "Grand Total",
        children: [
          { headerName: "Officers", field: "Total Officers", type: "numericColumn" },
          { headerName: "Non-Officers", field: "Total Non-Officers", type: "numericColumn" },
          { headerName: "Total", field: "Grand Total", type: "numericColumn" },
        ],
      },
    ];

    res.json({ period: periodLabel(period), columnDefs, rowData });
  } catch (err) {
    console.error("Error occurred while fetching MIS Staffing Overview Report", err);
    if (!res.headersSent) res.status(500).json({ error: "Could not load the report." });
  }
}

async function getTrainingDetailsReport(req, res) {
  try {
    const conn = await pool;
    const request = conn.request();

    const roleID = req.params.roleID;
    const organisationID = req.params.organisationID;

    request.input("roleID", roleID);
    request.input("organisationID", organisationID);

    const result = await request.query(`
      	SELECT 
          tt.TRAINING_TYPE_NAME AS Training_Type,
          org.organisation_name AS Organisation,
          COALESCE(
              NULLIF(COUNT(hst.TRAINING_ID), 0),
              SUM(ht.NO_OF_PARTICIPANTS)
          ) AS Count
      FROM TBL_HR_TRAINING ht 
      JOIN mmt_organisation org ON ht.ORGANISATION_ID = org.organisation_id
      JOIN TBL_TRAINING_TITLE tit ON ht.TRAINING_TITLE_ID = tit.TRAINING_TITLE_ID
      JOIN TBL_TRAINING_TYPE tt ON tit.TRAINING_TYPE_ID = tt.TRAINING_TYPE_ID
      LEFT JOIN TBL_HR_STAFF_TRAINING hst ON ht.TRAINING_ID = hst.TRAINING_ID
      ${!(await isWideRole(roleID)) ? "WHERE org.organisation_id = @organisationID" : ""}
      GROUP BY tt.TRAINING_TYPE_NAME, org.organisation_name;
    `);

    const records = result.recordset;

    // Field sanitization: replace spaces/special characters with underscores
    const sanitizeFieldName = (name) =>
      name.replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_]/g, "_");

    // Step 1: Extract unique organisation names
    const organisations = [...new Set(records.map(r => r.Organisation))];

    // Step 2: Pivot and sanitize field names
    const pivot = {};
    records.forEach(({ Training_Type, Organisation, Count }) => {
      const cleanOrg = sanitizeFieldName(Organisation);
      if (!pivot[Training_Type]) {
        pivot[Training_Type] = { Training_Type };
      }
      pivot[Training_Type][cleanOrg] = Count;
    });

    const rowData = Object.values(pivot);

    // Step 3: Build column definitions with sanitized fields
    const columnDefs = [
      {
        headerName: "S.No",
        valueGetter: "node.rowIndex + 1",
        cellStyle: { textAlign: 'center' },
        width: 100,
        pinned: 'left'
      },
      {
        headerName: "Training Type",
        field: "Training_Type",
        cellStyle: { textAlign: 'center' },
        width: 250,
        pinned: 'left'
      },
      ...organisations.map(org => {
        const cleanField = sanitizeFieldName(org);
        return {
          headerName: org,
          field: cleanField,
          cellStyle: { textAlign: 'center' },
          width: 200
        };
      }),
      {
        headerName: "Total",
        field: "Total",
        cellStyle: { textAlign: 'center', fontWeight: 'bold' },
        width: 150
      }
    ];

    // Step 4: Calculate total for each row
    rowData.forEach(row => {
      let total = 0;
      for (const key in row) {
        if (key !== "Training_Type" && key !== "S.No") {
          const val = Number(row[key]);
          if (!isNaN(val)) total += val;
        }
      }
      row.Total = total;
    });

    // Return to frontend
    res.status(200).json({ columnDefs, rowData });

  } catch (error) {
    console.error("Error in getTrainingDetailsReport:", error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function getContractDetailsReport(req, res) {
  try {
    const conn = await pool;
    const request = conn.request();

    const roleID = req.params.roleID;
    const organisationID = req.params.organisationID;

    request.input("roleID", roleID);
    request.input("organisationID", organisationID);

    const result = await request.query(`
      SELECT 
        org.organisation_id,
        org.organisation_name AS [Organisation],
        cd.financial_year,

        SUM(cd.officers_direct_engagement) AS [Officers - Direct Engagement],
        SUM(cd.officers_retired_from_govt) AS [Officers - Retired from Government],
        SUM(cd.officers_retd_from_own_organ) AS [Officers - Retired from Own Organisation],
        SUM(cd.officers_through_agency) AS [Officers - Through Agency],
        SUM(cd.officers_for_ministry) AS [Officers - For Ministry],
        SUM(cd.official_total) AS [Total Officers - Overall],

        SUM(cd.non_officers_direct_engagement) AS [Non-Officers - Direct Engagement],
        SUM(cd.non_officers_retired_from_govt) AS [Non-Officers - Retired from Government],
        SUM(cd.non_officers_retd_from_own_organ) AS [Non-Officers - Retired from Own Organisation],
        SUM(cd.non_officers_through_agency) AS [Non-Officers - Through Agency],
        SUM(cd.non_officers_for_ministry) AS [Non-Officers - For Ministry],
        SUM(cd.non_off_total) AS [Total Non-Officers - Overall]

      FROM tbl_hr_contract_data cd
      INNER JOIN mmt_organisation org ON cd.organisation_id = org.organisation_id
       ${!(await isWideRole(roleID)) ? "WHERE org.organisation_id = @organisationID" : ""}
      GROUP BY org.organisation_id, org.organisation_name, cd.financial_year
      ORDER BY org.organisation_name, cd.financial_year;
    `);

    const rowData = result.recordset;

    const columnDefs = [
      {
        headerName: 'S.No',
        field: 'S.No',
        valueGetter: 'node.rowIndex + 1',
        width: 90,
        pinned: 'left'
      },
      {
        headerName: 'Organisation',
        field: 'Organisation',
        pinned: 'left',
        width: 350,
      },
       {
        headerName: 'Financial Year',
        field: 'financial_year',
        pinned: 'left',
        width: 350,
      },
      {
        headerName: 'Officers Level',
        headerClass: 'center-header', 
        children: [
          { headerName: 'Direct Engagement', field: 'Officers - Direct Engagement', },
          { headerName: 'Retired from Government', field: 'Officers - Retired from Government',width : 350 },
          { headerName: 'Retired from Own Organisation', field: 'Officers - Retired from Own Organisation',width : 350 },
          { headerName: 'Through Agency', field: 'Officers - Through Agency' },
          { headerName: 'For Ministry', field: 'Officers - For Ministry' },
          { headerName: 'Overall Total', field: 'Total Officers - Overall' },
        ]
      },
      {
        headerName: 'Non Officers Level',
        headerClass: 'center-header',
        children: [
          { headerName: 'Direct Engagement', field: 'Non-Officers - Direct Engagement' },
          { headerName: 'Retired from Government', field: 'Non-Officers - Retired from Government',width : 350 },
          { headerName: 'Retired from Own Organisation', field: 'Non-Officers - Retired from Own Organisation',width : 350 },
          { headerName: 'Through Agency', field: 'Non-Officers - Through Agency' },
          { headerName: 'For Ministry', field: 'Non-Officers - For Ministry' },
          { headerName: 'Overall Total', field: 'Total Non-Officers - Overall' },
        ]
      }
    ];
   
    res.status(200).json({ columnDefs, rowData });

  } catch (error) {
    console.error("Error :", error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

// MIS reports read #hr_post and #hr_contract: live data, or a month's snapshot with ?year&month

function readMisPeriod(req) {
  const { year, month } = req.query ?? {};
  if (year === undefined && month === undefined) return { period: null };
  const y = Number.parseInt(year, 10);
  const m = Number.parseInt(month, 10);
  if (!(y >= 2000 && y <= 2100) || !(m >= 1 && m <= 12)) return { error: "Invalid year or month." };
  return { period: { year: y, month: m } };
}

// 404 unless the month has a usable snapshot (not backfilled)
async function ensureMisSnapshot(conn, period, res) {
  if (!period) return true;
  const result = await conn.request()
    .input("snapYear", sql.Int, period.year)
    .input("snapMonth", sql.Int, period.month)
    .query(`SELECT 1 AS ok FROM tbl_hr_snapshot_run
            WHERE snapshot_year = @snapYear AND snapshot_month = @snapMonth
              AND status = 'SUCCESS' AND source <> 'LOG_BACKFILL'`);
  if (result.recordset.length) return true;
  res.status(404).json({ error: "No HR snapshot is available for that month." });
  return false;
}

// Creates #hr_post and #hr_contract (run in the same batch as the report query)
function misSourceSql(request, period) {
  if (period) {
    request.input("snapYear", sql.Int, period.year);
    request.input("snapMonth", sql.Int, period.month);
    return `
      SELECT organisation_id, department_id, class_id,
             sanctioned_master AS sanctioned_strength, filled_post AS filled,
             ISNULL(filled_male, 0) + ISNULL(filled_female, 0) + ISNULL(filled_transgender, 0) AS employees,
             filled_male AS male, filled_female AS female, filled_transgender AS transgender
      INTO #hr_post
      FROM tbl_hr_strength_snapshot
      WHERE snapshot_year = @snapYear AND snapshot_month = @snapMonth;

      SELECT organisation_id, contract_officers AS officers, contract_non_officers AS non_officers
      INTO #hr_contract
      FROM tbl_hr_contract_snapshot
      WHERE snapshot_year = @snapYear AND snapshot_month = @snapMonth;
    `;
  }
  // Count strength rows per post first; joining before grouping is very slow
  return `
    SELECT p.organisation_id, p.department_id, p.class_id, p.sanctioned_strength,
           ISNULL(s.filled, 0) AS filled, ISNULL(s.employees, 0) AS employees,
           ISNULL(s.male, 0) AS male, ISNULL(s.female, 0) AS female, ISNULL(s.transgender, 0) AS transgender
    INTO #hr_post
    FROM mmt_hr_post p
    LEFT JOIN (
        SELECT ps.post_id,
               COUNT(CASE WHEN ps.vacant_or_filled = 'filled' THEN 1 END) AS filled,
               COUNT(em.emp_master_id) AS employees,
               COUNT(CASE WHEN em.emp_gender = 'Male' THEN 1 END) AS male,
               COUNT(CASE WHEN em.emp_gender = 'Female' THEN 1 END) AS female,
               COUNT(CASE WHEN em.emp_gender = 'Transgender' THEN 1 END) AS transgender
        FROM tbl_hr_post_strength ps
        LEFT JOIN tbl_employee_master em ON em.emp_master_id = ps.emp_master_id
        GROUP BY ps.post_id
    ) s ON s.post_id = p.post_id
    OPTION (MAXDOP 1);

    SELECT organisation_id,
           SUM(ISNULL(officers_direct_engagement,0) + ISNULL(officers_retired_from_govt,0) +
               ISNULL(officers_retd_from_own_organ,0) + ISNULL(officers_through_agency,0) +
               ISNULL(officers_for_ministry,0)) AS officers,
           SUM(ISNULL(non_officers_direct_engagement,0) + ISNULL(non_officers_retired_from_govt,0) +
               ISNULL(non_officers_retd_from_own_organ,0) + ISNULL(non_officers_through_agency,0) +
               ISNULL(non_officers_for_ministry,0)) AS non_officers
    INTO #hr_contract
    FROM tbl_hr_contract_data
    GROUP BY organisation_id;
  `;
}

export default {
  getTotalManpowerClassWiseReport,
  getHRGenderWiseCountMajorReport,
  getTotalManpowerSanctionActual,
  getHRStaffingOverviewReport,
  getTrainingDetailsReport,
  getContractDetailsReport,
  getNonPortStaffingOverview
};
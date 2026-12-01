import { pool } from "../../db.js";
import { isWideRole } from "../../middleware/dataScope.js";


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
async function getTotalManpowerSanctionActual(req, res) {
  const departmentID = parseInt(req.params.departmentID, 10);
  const classID = req.params.classID;
  const orgCategory = req.params.orgCategory;
  const deptCategory = parseInt(req.params.deptCategory, 10);

  const conn = await pool;
  const request = await conn.request();

  request.input("orgCategory", orgCategory);
  request.input("deptCategory", deptCategory);
  if (departmentID !== 0) request.input("departmentID", departmentID);
  if (classID !== 0) request.input("classID", classID);

  try {
    if (Number(orgCategory) === NON_PORT_CATEGORY) {
      return await sendNonPortSanctionActual(conn, Number(classID), res);
    }

    const departmentFilter =
      departmentID != 0 ? `AND p.department_id = @departmentID` : "";
    const classFilter = classID != 0 ? `AND p.class_id = @classID` : "";
    const departmentFilter2 =
      departmentID != 0 ? `AND d.department_id = @departmentID` : "";
    const classFilter2 = classID != 0 ? `AND p.class_id = @classID` : "";

    let query ='';

    if(!deptCategory || deptCategory == 0){
      query = `
        DECLARE @sql NVARCHAR(MAX) = '';
DECLARE @selectCols NVARCHAR(MAX) = '';

;WITH Orgs AS (
    SELECT DISTINCT
        o.organisation_id,
        REPLACE(o.organisation_name, '.', ' ') AS organisation_name_clean
    FROM mmt_organisation o
    JOIN mmt_hr_post p ON o.organisation_id = p.organisation_id
    WHERE o.organisation_category_id = @orgCategory
    ${departmentFilter}
    ${classFilter}
)

SELECT @selectCols = STRING_AGG(CONVERT(NVARCHAR(MAX),
    '(SELECT ISNULL(SUM(sanctioned_strength), 0) FROM mmt_hr_post p2 ' +
    'WHERE p2.department_id = d.department_id AND p2.organisation_id = ' +
    CAST(organisation_id AS VARCHAR) +
    ${classID != 0 ? " ' AND p2.class_id = @classID'" : "''"} +
    ') AS [' + organisation_name_clean + '_Sanctioned], ' +
    'SUM(CASE WHEN o.organisation_id = ' + CAST(organisation_id AS VARCHAR) +
    ' AND ps.vacant_or_filled = ''filled'' THEN 1 ELSE 0 END) AS [' +
    organisation_name_clean + '_Actual]'
), ', ')
FROM Orgs;

SET @sql = '
    SELECT
        d.department_name AS Department,
        ' + @selectCols + '
    FROM mmt_hr_department d
    LEFT JOIN mmt_hr_post p ON d.department_id = p.department_id
    LEFT JOIN mmt_organisation o ON p.organisation_id = o.organisation_id
    LEFT JOIN tbl_hr_post_strength ps ON ps.post_id = p.post_id
    WHERE o.organisation_category_id = @orgCategory AND o.organisation_id != 4
    ${departmentFilter2}
    ${classFilter2}
    GROUP BY d.department_id, d.department_name
    ORDER BY d.department_name;
';

EXEC sp_executesql
    @sql,
    N'@orgCategory INT${departmentID != 0 ? ", @departmentID INT" : ""}${classID != 0 ? ", @classID INT" : ""}',
    @orgCategory = @orgCategory
    ${departmentID != 0 ? ", @departmentID = @departmentID" : ""}
    ${classID != 0 ? ", @classID = @classID" : ""};
        `;
      } else {

        const orgsResult = await conn.request()
  .input("orgCategory", orgCategory)
  .query(`
    SELECT DISTINCT
      o.organisation_id,
      REPLACE(o.organisation_name, '.', ' ') AS organisation_name_clean
    FROM mmt_organisation o
    JOIN mmt_hr_post p ON o.organisation_id = p.organisation_id
    WHERE o.organisation_category_id = @orgCategory
  `);

const orgs = orgsResult.recordset;

if (!orgs.length) {
  return res.status(404).json({ error: "No organisations found for the given category." });
}

// Now dynamically build the @selectCols part
let selectCols = orgs.map((org) => {
  const orgId = org.organisation_id;
  const orgName = org.organisation_name_clean.replace(/]/g, '').replace(/\[/g, ''); // escape square brackets

  const sanctionedCol = `(SELECT ISNULL(SUM(sanctioned_strength), 0)
      FROM mmt_hr_post p2
      JOIN mmt_hr_department d2 ON p2.department_id = d2.department_id
      WHERE d2.department_category_id = d.department_category_id
      AND p2.organisation_id = ${orgId} ${classID != 0 ? "AND p2.class_id = @classID" : ""})
      AS [${orgName}_Sanctioned]`;

  const actualCol = `SUM(CASE WHEN o.organisation_id = ${orgId}
      AND ps.vacant_or_filled = 'filled' THEN 1 ELSE 0 END)
      AS [${orgName}_Actual]`;

  return `${sanctionedCol}, ${actualCol}`;
}).join(',\n');

let dynamicSQL = `
  SELECT
    dc.department_category_name AS Department,
    ${selectCols}
  FROM mmt_hr_department d
  INNER JOIN mmt_hr_department_category dc ON d.department_category_id = dc.department_category_id
  LEFT JOIN mmt_hr_post p ON d.department_id = p.department_id
  LEFT JOIN mmt_organisation o ON p.organisation_id = o.organisation_id
  LEFT JOIN tbl_hr_post_strength ps ON ps.post_id = p.post_id
  WHERE o.organisation_category_id = @orgCategory AND o.organisation_id != 4
  GROUP BY dc.department_category_name, d.department_category_id
  ORDER BY dc.department_category_name;
`;
     query = `
  DECLARE @sql NVARCHAR(MAX);
  SET @sql = N'${dynamicSQL.replace(/'/g, "''")}';
  EXEC sp_executesql @sql, N'@orgCategory INT${classID != 0 ? ", @classID INT" : ""}',
  @orgCategory = @orgCategory ${classID != 0 ? ", @classID = @classID" : ""};
`;

const execRequest = await conn.request();
execRequest.input("orgCategory", orgCategory);
if (classID != 0) execRequest.input("classID", classID);


      }



    const result = await request.query(query);

    const rowData = result.recordset;

    if (!rowData || rowData.length === 0) {
      return res.status(404).json({ error: "No data available" });
    }

    const columnNames = Object.keys(rowData[0]);

    const columnDefs = [
      {
        headerName: "Department",
        field: "Department",
        headerClass: "headerGroup",
        cellStyle: { textAlign: "center" },
        pinned: "left",
      },
    ];

    const orgMap = {};

    columnNames.forEach((col) => {
      if (col !== "Department") {
        const [orgName, type] = col.split("_");
        if (!orgMap[orgName]) {
          orgMap[orgName] = [];
        }
        orgMap[orgName].push({
          headerName: type,
          field: col,
          headerClass: "headerGroup",
          cellStyle: { textAlign: "center" },
        });
      }
    });

    for (const org in orgMap) {
      columnDefs.push({
        headerName: org,
        children: orgMap[org].map((child) => ({
          ...child,
          width: 150,
        })),
      });
    }

    res.json({ columnDefs, rowData });
  } catch (err) {
    console.error("Error occurred while fetching MIS Manpower Report", err);
    res.status(500).json({ error: err });
  }
}

async function getHRGenderWiseCountMajorReport(req, res) {
  const orgCategory = req.params.orgCategory;

  const conn = await pool;
  const request = await conn.request();

  try {
    if (Number(orgCategory) === NON_PORT_CATEGORY) {
      return await sendNonPortGenderWise(conn, res);
    }

    const query = `
            DECLARE @sql NVARCHAR(MAX) = '';
DECLARE @selectCols NVARCHAR(MAX) = '';

SELECT @selectCols = STRING_AGG(QUOTENAME(o.organisation_name), ', ')
FROM (
    SELECT DISTINCT REPLACE(mo.organisation_name, '.', ' ') AS organisation_name
    FROM tbl_employee_master em
    JOIN tbl_hr_post_strength ps ON ps.emp_master_id = em.emp_master_id
    JOIN mmt_hr_post mhp ON mhp.post_id = ps.post_id
    JOIN mmt_hr_department d ON mhp.department_id = d.department_id
    JOIN mmt_organisation mo ON mhp.organisation_id = mo.organisation_id
    WHERE mo.organisation_category_id = ${orgCategory} AND mo.organisation_id != 4
) o;

SET @sql = '
WITH CTE AS (
    SELECT
        mhp.class_id,
        REPLACE(mo.organisation_name, ''.'', '' '') AS organisation_name,
        em.emp_gender,
        COUNT(*) AS CNT
    FROM tbl_employee_master em
    JOIN tbl_hr_post_strength ps ON ps.emp_master_id = em.emp_master_id
    JOIN mmt_hr_post mhp ON mhp.post_id = ps.post_id
    JOIN mmt_hr_department d ON mhp.department_id = d.department_id
    JOIN mmt_organisation mo ON mhp.organisation_id = mo.organisation_id
    WHERE mo.organisation_category_id = ${orgCategory} AND mo.organisation_id != 4
      AND em.emp_gender IN (''Male'', ''Female'', ''Transgender'')
    GROUP BY mhp.class_id, mo.organisation_name, em.emp_gender
),
Classified AS (
    SELECT
        organisation_name,
        CASE class_id
            WHEN 1 THEN ''CLASS 1''
            WHEN 2 THEN ''CLASS 2''
            WHEN 3 THEN ''CLASS 3''
            WHEN 4 THEN ''CLASS 4''
        END AS CLASS,
        emp_gender,
        SUM(CNT) AS emp_count
    FROM CTE
    GROUP BY organisation_name, class_id, emp_gender
),
WithClassTotal AS (
    SELECT * FROM Classified
    UNION ALL
    SELECT
        organisation_name,
        CLASS,
        ''Total'' AS emp_gender,
        SUM(emp_count)
    FROM Classified
    GROUP BY organisation_name, CLASS
),
WithGrandTotal AS (
    SELECT * FROM WithClassTotal
    UNION ALL
    SELECT
        organisation_name,
        ''Total'' AS CLASS,
        emp_gender,
        SUM(emp_count)
    FROM Classified
    GROUP BY organisation_name, emp_gender
    UNION ALL
    SELECT
        organisation_name,
        ''Total'' AS CLASS,
        ''Total'' AS emp_gender,
        SUM(emp_count)
    FROM Classified
    GROUP BY organisation_name
),
Pivoted AS (
    SELECT
        CLASS,
        emp_gender,
        organisation_name,
        emp_count
    FROM WithGrandTotal
),
Final AS (
    SELECT
        CLASS,
        emp_gender,
        ' + @selectCols + ',
        ROW_NUMBER() OVER (PARTITION BY CLASS ORDER BY
            CASE emp_gender
                WHEN ''Male'' THEN 1
                WHEN ''Female'' THEN 2
                WHEN ''Transgender'' THEN 3
                WHEN ''Total'' THEN 4
                ELSE 5 END
        ) AS rn
    FROM Pivoted
    PIVOT (
        SUM(emp_count)
        FOR organisation_name IN (' + @selectCols + ')
    ) AS pvt
)
SELECT
    CASE WHEN rn = 1 THEN CLASS ELSE '''' END AS CLASS,
    emp_gender AS GENDER,
    ' + @selectCols + '
FROM Final
ORDER BY
    CASE CLASS
        WHEN ''CLASS 1'' THEN 1
        WHEN ''CLASS 2'' THEN 2
        WHEN ''CLASS 3'' THEN 3
        WHEN ''CLASS 4'' THEN 4
        WHEN ''Total'' THEN 5
        ELSE 6
    END,
    CASE emp_gender
        WHEN ''Male'' THEN 1
        WHEN ''Female'' THEN 2
        WHEN ''Transgender'' THEN 3
        WHEN ''Total'' THEN 4
        ELSE 5
    END;';

EXEC sp_executesql @sql;
        `;

    const result = await request.query(query);

    const rowData = result.recordset;

    if (!rowData || rowData.length === 0) {
      return res.status(404).json({ error: "No data available" });
    }

    const columnNames = Object.keys(rowData[0]);

    const columnDefs = columnNames.map((columnName) => ({
      headerName: columnName,
      field: columnName,
      headerClass: "headerGroup",
      cellStyle: { textAlign: "center" },
    }));

    res.json({ columnDefs, rowData });
  } catch (err) {
    console.error(
      "Error occurred while fetching MIS Gender Wise Major Port Report",
      err
    );
    res.status(500).json({ error: err });
  }
}

async function getTotalManpowerClassWiseReport(req, res) {
  const orgCategory = req.params.orgCategory;
  const deptCategory = req.params.deptCategory;
  const conn = await pool;
  const request = await conn.request();

  request.input("orgCategory", orgCategory);
  let query;


  try {
    if (Number(orgCategory) === NON_PORT_CATEGORY) {
      return await sendNonPortClassWise(conn, res);
    }

       if(!deptCategory || deptCategory==0){
            query = `
                DECLARE @sql NVARCHAR(MAX) = '';
                DECLARE @selectCols NVARCHAR(MAX) = '';
                ;WITH Orgs AS (
                    SELECT DISTINCT o.organisation_id, REPLACE(o.organisation_name, '.', ' ') AS organisation_name
                    FROM mmt_organisation o
                    JOIN mmt_hr_post p ON o.organisation_id = p.organisation_id
                    WHERE o.organisation_category_id = @orgCategory AND o.organisation_id != 4
                )
                SELECT @selectCols = STRING_AGG(
                    CAST(
                        'SUM(CASE WHEN p.organisation_id = ' + CAST(o.organisation_id AS NVARCHAR) +
                        ' AND p.class_id = 1 AND ps.vacant_or_filled = ''filled'' THEN 1 ELSE 0 END) AS [' + REPLACE(o.organisation_name, ']', ']]') + '_CLASS 1], ' +

                        'SUM(CASE WHEN p.organisation_id = ' + CAST(o.organisation_id AS NVARCHAR) +
                        ' AND p.class_id = 2 AND ps.vacant_or_filled = ''filled'' THEN 1 ELSE 0 END) AS [' + REPLACE(o.organisation_name, ']', ']]') + '_CLASS 2], ' +

                        'SUM(CASE WHEN p.organisation_id = ' + CAST(o.organisation_id AS NVARCHAR) +
                        ' AND p.class_id = 3 AND ps.vacant_or_filled = ''filled'' THEN 1 ELSE 0 END) AS [' + REPLACE(o.organisation_name, ']', ']]') + '_CLASS 3], ' +

                        'SUM(CASE WHEN p.organisation_id = ' + CAST(o.organisation_id AS NVARCHAR) +
                        ' AND p.class_id = 4 AND ps.vacant_or_filled = ''filled'' THEN 1 ELSE 0 END) AS [' + REPLACE(o.organisation_name, ']', ']]') + '_CLASS 4], ' +

                        'SUM(CASE WHEN p.organisation_id = ' + CAST(o.organisation_id AS NVARCHAR) +
                        ' AND p.class_id IN (1, 2, 3, 4) AND ps.vacant_or_filled = ''filled'' THEN 1 ELSE 0 END) AS [' + REPLACE(o.organisation_name, ']', ']]') + '_Total_Filled]'
                    AS NVARCHAR(MAX))
                , ', ')
                FROM Orgs o;
                SET @sql = N'
                    SELECT
                        d.department_name AS Department,
                        ' + ISNULL(@selectCols, 'NULL AS [No_Data]') + '
                    FROM mmt_hr_department d
                    LEFT JOIN mmt_hr_post p ON d.department_id = p.department_id
                    LEFT JOIN mmt_organisation o ON p.organisation_id = o.organisation_id
                    LEFT JOIN tbl_hr_post_strength ps ON ps.post_id = p.post_id
                    WHERE o.organisation_category_id = @orgCategory AND o.organisation_id != 4
                    GROUP BY d.department_id, d.department_name
                    ORDER BY d.department_name;
                ';
                EXEC sp_executesql @sql, N'@orgCategory INT', @orgCategory;
            `;
         }  else {
          query = `
            DECLARE @sql NVARCHAR(MAX) = '';
            DECLARE @selectCols NVARCHAR(MAX) = '';

            ;WITH Orgs AS (
                SELECT DISTINCT o.organisation_id, REPLACE(o.organisation_name, '.', ' ') AS organisation_name
                FROM mmt_organisation o
                JOIN mmt_hr_post p ON o.organisation_id = p.organisation_id
                WHERE o.organisation_category_id = @orgCategory AND o.organisation_id != 4
            )
            SELECT @selectCols = STRING_AGG(
                CAST(
                    'SUM(CASE WHEN p.organisation_id = ' + CAST(o.organisation_id AS NVARCHAR) +
                    ' AND p.class_id = 1 AND ps.vacant_or_filled = ''filled'' THEN 1 ELSE 0 END) AS [' + REPLACE(o.organisation_name, ']', ']]') + '_CLASS 1], ' +

                    'SUM(CASE WHEN p.organisation_id = ' + CAST(o.organisation_id AS NVARCHAR) +
                    ' AND p.class_id = 2 AND ps.vacant_or_filled = ''filled'' THEN 1 ELSE 0 END) AS [' + REPLACE(o.organisation_name, ']', ']]') + '_CLASS 2], ' +

                    'SUM(CASE WHEN p.organisation_id = ' + CAST(o.organisation_id AS NVARCHAR) +
                    ' AND p.class_id = 3 AND ps.vacant_or_filled = ''filled'' THEN 1 ELSE 0 END) AS [' + REPLACE(o.organisation_name, ']', ']]') + '_CLASS 3], ' +

                    'SUM(CASE WHEN p.organisation_id = ' + CAST(o.organisation_id AS NVARCHAR) +
                    ' AND p.class_id = 4 AND ps.vacant_or_filled = ''filled'' THEN 1 ELSE 0 END) AS [' + REPLACE(o.organisation_name, ']', ']]') + '_CLASS 4], ' +

                    'SUM(CASE WHEN p.organisation_id = ' + CAST(o.organisation_id AS NVARCHAR) +
                    ' AND p.class_id IN (1,2,3,4) AND ps.vacant_or_filled = ''filled'' THEN 1 ELSE 0 END) AS [' + REPLACE(o.organisation_name, ']', ']]') + '_Total_Filled]'
                AS NVARCHAR(MAX))
            , ', ')
            FROM Orgs o;

            SET @sql = N'
                SELECT
                    ISNULL(dc.department_category_name, '''') AS Department,
                    ' + ISNULL(@selectCols, 'NULL AS [No_Data]') + '
                FROM mmt_hr_department d
                LEFT JOIN mmt_hr_department_category dc ON d.department_category_id = dc.department_category_id
                LEFT JOIN mmt_hr_post p ON d.department_id = p.department_id
                LEFT JOIN mmt_organisation o ON p.organisation_id = o.organisation_id
                LEFT JOIN tbl_hr_post_strength ps ON ps.post_id = p.post_id
                WHERE o.organisation_category_id = @orgCategory AND o.organisation_id != 4
                GROUP BY dc.department_category_name
                ORDER BY dc.department_category_name;
            ';

            EXEC sp_executesql @sql, N'@orgCategory INT', @orgCategory;
          `;
        }



        const result = await request.query(query);
    const rowData = result.recordset;

    if (!rowData || rowData.length === 0) {
      return res.status(404).json({ error: "No data available" });
    }

    const columnNames = Object.keys(rowData[0]);
    const dynamicCols = columnNames.filter((col) => col !== "Department");

    const groupedColumns = {};

    dynamicCols.forEach((col) => {
      const match = col.match(
        /^(.+?)_(CLASS 1|CLASS 2|CLASS 3|CLASS 4|Total_Filled)$/
      );
      if (match) {
        const orgCode = match[1].replace(/\./g, ' ');  // Remove dots from organization name
        const classType = match[2].replace("_Filled", "");

        if (!groupedColumns[orgCode]) {
          groupedColumns[orgCode] = [];
        }

        groupedColumns[orgCode].push({
          headerName: classType.replace("Total_Filled", "Total"),
          field: col,
          cellStyle: { textAlign: "center" },
        });
      }
    });

    const columnDefs = [
      {
        headerName: "Department",
        field: "Department",
        headerClass: "headerGroup",
        pinned: "left",
        cellStyle: { fontWeight: "bold" },
      },
      ...Object.keys(groupedColumns).map((orgCode) => ({
        headerName: orgCode,
        children: groupedColumns[orgCode],
      })),
    ];

    res.json({ columnDefs, rowData });
  } catch (err) {
    console.error(
      "Error occurred while fetching total manpower class wise report",
      err
    );
    res.status(500).json({ error: err });
  }
}




async function getHRStaffingOverviewReport(req, res) {
  const orgCategory = req.params.orgCategory;

  const conn = await pool;
  const request = await conn.request();

  try {
    const query = `
            SELECT
    ROW_NUMBER() OVER (ORDER BY o.organisation_name) AS [Sl No],
    o.organisation_name AS [Organisation],

    -- Regular Officers
    ISNULL((SELECT SUM(sanctioned_strength)
            FROM mmt_hr_post
            WHERE class_id IN (1,2) AND organisation_id = o.organisation_id), 0) AS [Reg Officers Sanctioned],

    ISNULL((SELECT COUNT(ps.post_code)
            FROM tbl_hr_post_strength ps
            INNER JOIN mmt_hr_post p ON ps.post_id = p.post_id
            WHERE p.class_id IN (1,2) AND ps.vacant_or_filled = 'filled' AND ps.organisation_id = o.organisation_id), 0) AS [Reg Officers Actual],

    -- Regular Non-Officers
    ISNULL((SELECT SUM(sanctioned_strength)
            FROM mmt_hr_post
            WHERE class_id IN (3,4) AND organisation_id = o.organisation_id), 0) AS [Reg Non-Officers Sanctioned],

    ISNULL((SELECT COUNT(ps.post_code)
            FROM tbl_hr_post_strength ps
            INNER JOIN mmt_hr_post p ON ps.post_id = p.post_id
            WHERE p.class_id IN (3,4) AND ps.vacant_or_filled = 'filled' AND ps.organisation_id = o.organisation_id), 0) AS [Reg Non-Officers Actual],

    -- Regular Total
    ISNULL((SELECT SUM(sanctioned_strength)
            FROM mmt_hr_post
            WHERE organisation_id = o.organisation_id), 0) AS [Reg Total Sanctioned],

    ISNULL((SELECT COUNT(post_code)
            FROM tbl_hr_post_strength
            WHERE vacant_or_filled = 'filled' AND organisation_id = o.organisation_id), 0) AS [Reg Total Actual],

    -- Contract Officers
    ISNULL((SELECT
            SUM(ISNULL(officers_direct_engagement,0) + ISNULL(officers_retired_from_govt,0) +
                ISNULL(officers_retd_from_own_organ,0) + ISNULL(officers_through_agency,0) +
                ISNULL(officers_for_ministry,0))
            FROM tbl_hr_contract_data
            WHERE organisation_id = o.organisation_id), 0) AS [Contract Officers],

    -- Contract Non-Officers
    ISNULL((SELECT
            SUM(ISNULL(non_officers_direct_engagement,0) + ISNULL(non_officers_retired_from_govt,0) +
                ISNULL(non_officers_retd_from_own_organ,0) + ISNULL(non_officers_through_agency,0) +
                ISNULL(non_officers_for_ministry,0))
            FROM tbl_hr_contract_data
            WHERE organisation_id = o.organisation_id), 0) AS [Contract Non-Officers],

    -- Contract Total
    ISNULL((SELECT
            SUM(ISNULL(officers_direct_engagement,0) + ISNULL(officers_retired_from_govt,0) +
                ISNULL(officers_retd_from_own_organ,0) + ISNULL(officers_through_agency,0) +
                ISNULL(officers_for_ministry,0))
            FROM tbl_hr_contract_data
            WHERE organisation_id = o.organisation_id), 0)
    +
    ISNULL((SELECT
            SUM(ISNULL(non_officers_direct_engagement,0) + ISNULL(non_officers_retired_from_govt,0) +
                ISNULL(non_officers_retd_from_own_organ,0) + ISNULL(non_officers_through_agency,0) +
                ISNULL(non_officers_for_ministry,0))
            FROM tbl_hr_contract_data
            WHERE organisation_id = o.organisation_id), 0) AS [Contract Total],

    -- Total Officers (Regular + Contract)
    ISNULL((SELECT COUNT(ps.post_code)
            FROM tbl_hr_post_strength ps
            INNER JOIN mmt_hr_post p ON ps.post_id = p.post_id
            WHERE p.class_id IN (1,2) AND ps.vacant_or_filled = 'filled' AND ps.organisation_id = o.organisation_id), 0)
    +
    ISNULL((SELECT
            SUM(ISNULL(officers_direct_engagement,0) + ISNULL(officers_retired_from_govt,0) +
                ISNULL(officers_retd_from_own_organ,0) + ISNULL(officers_through_agency,0) +
                ISNULL(officers_for_ministry,0))
            FROM tbl_hr_contract_data
            WHERE organisation_id = o.organisation_id), 0) AS [Total Officers],

    -- Total Non-Officers (Regular + Contract)
    ISNULL((SELECT COUNT(ps.post_code)
            FROM tbl_hr_post_strength ps
            INNER JOIN mmt_hr_post p ON ps.post_id = p.post_id
            WHERE p.class_id IN (3,4) AND ps.vacant_or_filled = 'filled' AND ps.organisation_id = o.organisation_id), 0)
    +
    ISNULL((SELECT
            SUM(ISNULL(non_officers_direct_engagement,0) + ISNULL(non_officers_retired_from_govt,0) +
                ISNULL(non_officers_retd_from_own_organ,0) + ISNULL(non_officers_through_agency,0) +
                ISNULL(non_officers_for_ministry,0))
            FROM tbl_hr_contract_data
            WHERE organisation_id = o.organisation_id), 0) AS [Total Non-Officers],

    -- Grand Total (All)
    (
        ISNULL((SELECT COUNT(ps.post_code)
                FROM tbl_hr_post_strength ps
                INNER JOIN mmt_hr_post p ON ps.post_id = p.post_id
                WHERE p.class_id IN (1,2) AND ps.vacant_or_filled = 'filled' AND ps.organisation_id = o.organisation_id), 0)
        +
        ISNULL((SELECT COUNT(ps.post_code)
                FROM tbl_hr_post_strength ps
                INNER JOIN mmt_hr_post p ON ps.post_id = p.post_id
                WHERE p.class_id IN (3,4) AND ps.vacant_or_filled = 'filled' AND ps.organisation_id = o.organisation_id), 0)
        +
        ISNULL((SELECT
                SUM(ISNULL(officers_direct_engagement,0) + ISNULL(officers_retired_from_govt,0) +
                    ISNULL(officers_retd_from_own_organ,0) + ISNULL(officers_through_agency,0) +
                    ISNULL(officers_for_ministry,0))
                FROM tbl_hr_contract_data
                WHERE organisation_id = o.organisation_id), 0)
        +
        ISNULL((SELECT
                SUM(ISNULL(non_officers_direct_engagement,0) + ISNULL(non_officers_retired_from_govt,0) +
                    ISNULL(non_officers_retd_from_own_organ,0) + ISNULL(non_officers_through_agency,0) +
                    ISNULL(non_officers_for_ministry,0))
                FROM tbl_hr_contract_data
                WHERE organisation_id = o.organisation_id), 0)
    ) AS [Grand Total]

FROM mmt_organisation o
WHERE o.organisation_category_id = ${orgCategory} AND o.organisation_id != 4
ORDER BY o.organisation_name;
        `;

    const result = await request.query(query);

    const rowData = result.recordset;

    if (!rowData || rowData.length === 0) {
      return res.status(404).json({ error: "No data available" });
    }

    const columnNames = Object.keys(rowData[0]);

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


    res.json({ columnDefs, rowData });
  } catch (err) {
    console.error(
      "Error occurred while fetching MIS Gender Wise Major Port Report",
      err
    );
    res.status(500).json({ error: err });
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

// async function hrAnticipatedReportData(req, res) {
//   const classID = parseInt(req.params.classID, 10);
//   const organisationID = parseInt(req.params.organisationID, 10);
//   const methodOfAppointment = req.params.methodOfAppointment;

//   const conn = await pool;
//   const request = conn.request();

//   const currentYear = new Date().getFullYear();
//   const isAfterMarch = new Date().getMonth() > 2; // April = 3

//   const startYear = isAfterMarch ? currentYear : currentYear - 1;
//   const endYear = startYear + 1;

//   const financialYearStart = `${startYear}-04-01`;
//   const financialYearEnd = `${endYear}-03-31`;// Define fiscalYearEnd for SQL query

//   request.input("classID", classID);
//   request.input("organisationID", organisationID);
//   request.input("methodOfAppointment", methodOfAppointment);
//   request.input("financialYearStart", financialYearStart);
//   request.input("financialYearEnd", financialYearEnd); // Add financialYearEnd as input

//   let activityQuery;
//   let dynamicDateColumns = []; // Array to hold dynamic date columns for columnDefs

//   if (methodOfAppointment == 'Direct Recruitment') {
//     activityQuery = `,CONVERT(VARCHAR, a.A_process_initiated_date, 120) AS [Process started but advertisement yet to be published],
//         CONVERT(VARCHAR, a.A_notification_adv_issued_date,120) AS [Notification/Adv Issued],
//         CONVERT(VARCHAR, a.A_exam_conducted_date,120) AS [Exam Conducted/Selection Process Completed],
//         CONVERT(VARCHAR, a.A_interview_conducted_date,120) AS [Interview Conducted],
//         CONVERT(VARCHAR, a.A_selection_process_completed_date,120) AS [Selection Process Completed],
//         CONVERT(VARCHAR, a.A_result_declared_date,120) AS [Result Declared],
//         CONVERT(VARCHAR, a.A_appointment_letter_issued_date,120) AS [Appointment Letter issued]`;

//     dynamicDateColumns = [
//       {
//         headerName: "Process started but advertisement yet to be published",
//         field: "Process started but advertisement yet to be published",
//         width: 320,
//       },
//       {
//         headerName: "Notification/Adv Issued",
//         field: "Notification/Adv Issued",
//         width: 220,
//       },
//       {
//         headerName: "Exam Conducted/Selection Process Completed",
//         field: "Exam Conducted/Selection Process Completed",
//         width: 350,
//       },
//       {
//         headerName: "Interview Conducted",
//         field: "Interview Conducted",
//         width: 200,
//       },
//       {
//         headerName: "Selection Process Completed",
//         field: "Selection Process Completed",
//         width: 250,
//       },
//       {
//         headerName: "Result Declared",
//         field: "Result Declared",
//         width: 180,
//       },
//       {
//         headerName: "Appointment Letter issued",
//         field: "Appointment Letter issued",
//         width: 220,
//       },
//     ];
//   } else { // Assuming 'Promotion' for any other case based on your previous code
//     activityQuery = `
//         ,CONVERT(VARCHAR, a.A_process_initiated_date, 120) AS [Process initiated vc not received],
//         CONVERT(VARCHAR, a.A_vigilance_clr_received_date,120) AS [Vigilance clearance received],
//         CONVERT(VARCHAR, a.A_dpc_conducted_date,120) AS [DPC Conducted],
//         CONVERT(VARCHAR, a.A_approval_by_ca_date,120) AS [Approval by Competent authority],
//         CONVERT(VARCHAR, a.A_promotion_order_issued_date,120) AS [Promotion order issued]`;

//     dynamicDateColumns = [
//       {
//         headerName: "Process initiated vc not received",
//         field: "Process initiated vc not received",
//         width: 260,
//       },
//       {
//         headerName: "Vigilance clearance received",
//         field: "Vigilance clearance received",
//         width: 220,
//       },
//       {
//         headerName: "DPC Conducted",
//         field: "DPC Conducted",
//         width: 180,
//       },
//       {
//         headerName: "Approval by Competent authority",
//         field: "Approval by Competent authority",
//         width: 280,
//       },
//       {
//         headerName: "Promotion order issued",
//         field: "Promotion order issued",
//         width: 230,
//       },
//     ];
//   }

//   try {
//     const result = await request.query(`
//       SELECT
//         d.department_name AS Department,
//         post.post_name AS 'Name of the Post',
//         ps.post_code,
//         em_sub.emp_name AS 'Current Occupant',
//         CONVERT(VARCHAR, em_sub.emp_dor, 120) AS 'Date of Retirement'
//         ${activityQuery}
//       FROM tbl_hr_post_strength ps
//       LEFT JOIN tbl_hr_anticipated_vacancies_details a ON ps.post_code = a.post_code
//       INNER JOIN mmt_hr_post post ON ps.post_id = post.post_id
//       INNER JOIN mmt_hr_department d ON post.department_id = d.department_id
//       INNER JOIN tbl_employee_master em_sub ON ps.emp_master_id = em_sub.emp_master_id
//       WHERE
//         ps.vacant_or_filled = 'filled'
//         AND LTRIM(RTRIM(LOWER(ps.expected_anticipated_vacancy))) = LOWER(@methodOfAppointment)
//         AND em_sub.emp_status=1
//         AND em_sub.emp_dor BETWEEN @financialYearStart AND @financialYearEnd
//         AND ps.organisation_id != 4
//         AND ps.organisation_id = @organisationID
//         AND post.class_id = @classID
//       GROUP BY
//           d.department_name,
//           post.post_name,
//           ps.post_code,
//           em_sub.emp_name,
//           em_sub.emp_dor
//           ${methodOfAppointment == 'Direct Recruitment'
//             ? `,a.A_process_initiated_date, a.A_notification_adv_issued_date, a.A_exam_conducted_date, a.A_interview_conducted_date, a.A_selection_process_completed_date, a.A_result_declared_date, a.A_appointment_letter_issued_date`
//             : `,a.A_process_initiated_date, a.A_vigilance_clr_received_date, a.A_dpc_conducted_date, a.A_approval_by_ca_date, a.A_promotion_order_issued_date`
//           }
//       ORDER BY post.post_name
//     `);

//     const rowData = result.recordset;

//     if (rowData.length === 0) {
//       return res.status(404).json({ error: "No data available" });
//     }

//     let columnDefs = [
//       {
//         headerName: "Department",
//         field: "Department",
//         width: 150,
//         headerClass: "headerGroup",
//         cellStyle: { textAlign: "center" },
//       },
//       {
//         headerName: "Post Name",
//         field: "Name of the Post",
//         headerClass: "headerGroup",
//         cellStyle: { textAlign: "center" },
//         width: 200,
//       },
//       {
//         headerName: "Post Code",
//         field: "post_code",
//         headerClass: "headerGroup",
//         cellStyle: { textAlign: "center" },
//         width: 120,
//       },
//       {
//         headerName: "Current Occupant",
//         field: "Current Occupant",
//         headerClass: "headerGroup",
//         cellStyle: { textAlign: "center" },
//         width: 180,
//       },
//       {
//         headerName: "Date of Retirement", // Added Date of Retirement
//         field: "Date of Retirement",
//         headerClass: "headerGroup",
//         cellStyle: { textAlign: "center" },
//         width: 180,
//       },
//       {
//         headerName: "Date on which",
//         headerClass: "headercenter",
//         children: dynamicDateColumns, // Dynamically assign children based on methodOfAppointment
//       },
//     ];

//     res.json({ columnDefs, rowData });
//   } catch (err) {
//     console.error(err.message); // Use console.error for errors
//     return res.status(500).json({ error: "Internal Server Error" }); // More descriptive error
//   }
// }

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


export default {
  getTotalManpowerClassWiseReport,
  getHRGenderWiseCountMajorReport,
  getTotalManpowerSanctionActual,
  getHRStaffingOverviewReport,
  getTrainingDetailsReport,
  getContractDetailsReport,
  getNonPortStaffingOverview
};
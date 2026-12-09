import { pool } from "../../db.js";
import multer from 'multer';
import sql from 'mssql';
import fs from 'fs';
import path from 'path';
import { getDataScope } from "../../middleware/dataScope.js";
import {convertIntoVacantPost, getNewEmployeeIDofOrg, safeRollback, resolveReportOrganisation, readListQuery, likePattern, resolveListOrganisation, runPagedQuery, buildPagination} from "../HR/hrHelperFunctions.js";
import { isWideRole, isOrganisationRole } from "../../middleware/dataScope.js";

const uploadDestination = "./fileuploads/HR";

if (!fs.existsSync(uploadDestination)) {
    fs.mkdirSync(uploadDestination, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, callback) => {
        callback(null, "./fileuploads/HR");
    },
    filename: (req, file, callback) => {
        callback(null, file.originalname);
    },
});

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 10000000 }  
});

async function addRevivePost(req, res) {
    const postCode = req.body.postCode;
    let dateOfApproval = req.body.dateOfApproval;
    // const reviveProcessInitiated = req.body.reviveProcessInitiated;

    // const remarks = req.body.remarks;
    const reviveStageID = req.body.reviveStageID;
    const reviveSubmissionDate = req.body.reviveSubmissionDate;

    const rejectRemarksUser = req.body.rejectRemarksUser && req.body.rejectRemarksUser.trim() !== '' ? req.body.rejectRemarksUser : null;
    const processInitiatedDate = req.body.processInitiatedDate && req.body.processInitiatedDate.trim() !== '' ? req.body.processInitiatedDate : null;
    const dateOfDcisionTakenApproved = req.body.dateOfDcisionTakenApproved && req.body.dateOfDcisionTakenApproved.trim() !== '' ? req.body.dateOfDcisionTakenApproved : null;
    const dateOfDcisionTakenRejected = req.body.dateOfDcisionTakenRejected && req.body.dateOfDcisionTakenRejected.trim() !== '' ? req.body.dateOfDcisionTakenRejected : null;


    let approvalOrRejectDate;
    let reviveDecisionByCA = 0;;

    if (!dateOfDcisionTakenApproved == '' || !dateOfDcisionTakenApproved == null) {
        approvalOrRejectDate = dateOfDcisionTakenApproved;
      
    } else if (!dateOfDcisionTakenRejected == '' || !dateOfDcisionTakenRejected == null) {
        approvalOrRejectDate = dateOfDcisionTakenRejected;
    
    }

    const conn = await pool;
    const request = conn.request();

    request.input("postCode", postCode);
    request.input("dateOfApproval", dateOfApproval);
    request.input("reviveStageID", reviveStageID);
    request.input("reviveSubmissionDate", reviveSubmissionDate);
    request.input("rejectRemarksUser", rejectRemarksUser);
    request.input("processInitiatedDate", processInitiatedDate);

    request.input("approvalOrRejectDate", approvalOrRejectDate);


    if (!dateOfApproval || dateOfApproval.trim() === "") {
        dateOfApproval = null;
    }

    try {
        const result = await request.query(`UPDATE tbl_hr_post_strength
        SET revival_process_initiated = @processInitiatedDate,
            revival_remarks = @rejectRemarksUser,
            revival_date = @approvalOrRejectDate,
            revival_stage_id = @reviveStageID,
            revival_submission_date = @reviveSubmissionDate,
            updated_date = GETDATE()
         WHERE post_code = @postCode;`);
        res.json(result.recordset);
    } catch (err) {
        //console.log(err);
        return res.status(500).json({message:"Internal Server Error",error:err});
    }

}

async function getPostStrengthData(req, res) {
    const Id = req.params.Id;

    const conn = await pool;
    const request = conn.request();

    request.input("Id", Id);

    try {
        const result = await request.query(`SELECT * FROM tbl_hr_post_strength WHERE post_code = @Id`);
        res.json(result.recordset);
    } catch (err) {
        //console.log(err);
        return res.status(500).json({message:"Internal Server Error",error:err});
    }
}

async function updateRevivePostApprovalDetails(req, res) {

    const proposalSentToDoeDate = req.body.proposalSentToDoeDate && req.body.proposalSentToDoeDate.trim() !== '' ? req.body.proposalSentToDoeDate : null;
    const approvalDateFromDOE = req.body.approvalDateFromDOE && req.body.approvalDateFromDOE.trim() !== '' ? req.body.approvalDateFromDOE : null;
    const rejectionDateFromDOE = req.body.rejectionDateFromDOE && req.body.rejectionDateFromDOE.trim() !== '' ? req.body.rejectionDateFromDOE : null;
    const orderCreatePostDate = req.body.orderForCreationDate && req.body.orderForCreationDate.trim() !== '' ? req.body.orderForCreationDate : null;;
    const remarksFromDOE = req.body.remarksRejectAdmin && req.body.remarksRejectAdmin.trim() !== '' ? req.body.remarksRejectAdmin : null;;
    const reviveStageID = req.body.reviveStageID;
    const postCode = req.body.postCode;
    const propRejectedDate = req.body.propRejectedDate?req.body.propRejectedDate:'';

    const conn = await pool;
    const request = conn.request();
    request.input("proposalSentToDoeDate", proposalSentToDoeDate);
    request.input("approvalDateFromDOE", approvalDateFromDOE);
    request.input("rejectionDateFromDOE", rejectionDateFromDOE);
    request.input("remarksFromDOE", remarksFromDOE);
    request.input("propRejectedDate", propRejectedDate);
    request.input("orderCreatePostDate", orderCreatePostDate);
    request.input("reviveStageID", reviveStageID);
    request.input("postCode", postCode);


    try {
        let updateQuery;

        if (reviveStageID === 9) {
            updateQuery = `UPDATE tbl_hr_post_strength 
            SET 
                revive_proposal_sent_to_doe_date = @proposalSentToDoeDate,
                revive_approval_date_from_doe = @approvalDateFromDOE,
                revive_rejection_date_from_doe = @rejectionDateFromDOE, 
                revive_remarks_from_doe = @remarksFromDOE, 
                revive_proposal_rejected_by_doe_date = @propRejectedDate,
                order_of_revival_issued_date = @orderCreatePostDate,
                revival_stage_id = @reviveStageID, 
                vacant_or_filled = 'vacant', 
                created_date = created_date, 
                [date_of_arise_in_vacancy] = @orderCreatePostDate,
                [notification_adv_issued_date] = NULL,
                [renotification_adv_issued_date] = NULL,
                [exam_conducted_date] = NULL,
                [result_declared_date] = NULL,
                [appointment_letter_issued_date] = NULL,
                [application_received_date] = NULL,
                [review_application_by_comm] = NULL,
                [approval_received_date] = NULL,
                [order_issued_date] = NULL,
                [process_initiated_date] = NULL,
                [vigilance_clr_received_date] = NULL,
                [dpc_conducted_date] = NULL,
                [promotion_order_issued_date] = NULL,
                [employee_joined_date] = NULL,
                [updated_by] = GETDATE(),
                [updated_date] = NULL
            WHERE post_code = @postCode;`
        }
        else {
            updateQuery = `UPDATE tbl_hr_post_strength
             SET
             revive_proposal_sent_to_doe_date = @proposalSentToDoeDate,
            revive_approval_date_from_doe = @approvalDateFromDOE ,
            revive_rejection_date_from_doe = @rejectionDateFromDOE,
            revive_remarks_from_doe = @remarksFromDOE,
            revive_proposal_rejected_by_doe_date = @propRejectedDate,
            order_of_revival_issued_date = @orderCreatePostDate,
            revival_stage_id = @reviveStageID,
            updated_date = GETDATE()
            WHERE post_code = @postCode;`
        }

        const result = await request.query(updateQuery);

        res.sendStatus(201);
    }
    catch (err) {
        return res.status(500).json({message:"Internal Server Error",error:err});
    }
}

async function getHRAllData(req, res) {
    // Organisation users export their own organisation; ministry users the one requested
    const organisationID = resolveReportOrganisation(req, req.params.organisationID);
    if (!organisationID) return res.status(403).json({ message: "Your account is not linked to an organisation." });
    const conn = await pool;
    const request = conn.request();
    // Typed as int: an untyped (nvarchar) id compared with the int column made this query time out
    request.input("organisationID", sql.Int, organisationID);

    try {
        const result = await request.query(`SELECT o.organisation_name AS ORGANISATION,
            p.post_name AS [POST NAME],
            dp.department_name AS [DEPARTMENT NAME],
            c.class AS [CLASS],
            ps.post_code AS [POST CODE],
            ps.vacant_or_filled AS [VACANT OR FILLED],
            CONVERT(VARCHAR(10), ps.date_of_arise_in_vacancy, 103) AS [DATE OF ARISE IN VACANCY],
            ps.method_of_appointment AS [METHOD OF APPOINTMENT],
            CASE WHEN ps.exception_abolish = 1 THEN 'YES' ELSE 'NO' END AS [WHETHER THE POST NEEDS TO BE EXEMPTED FROM ABOLISHING?],
            CONVERT(VARCHAR(10), ps.employee_joined_date, 103) AS [EMPLOYEE JOINED DATE],
            et.employee_id AS [EMPLOYEE ID],
            et.emp_reference_id AS [REFERENCE NUMBER / PERSONNEL NUMBER],
            em.emp_name AS [EMPLOYEE NAME]
            FROM tbl_hr_post_strength ps
            LEFT JOIN mmt_hr_post p ON p.post_id = ps.post_id
            LEFT JOIN mmt_hr_department dp ON dp.department_id = ps.department_id
            LEFT JOIN mmt_class c ON c.class_id = p.class_id
            LEFT JOIN mmt_organisation o ON o.organisation_id = p.organisation_id
            -- The employee currently holding this post code (one row per post; a post whose holder's
            -- records are all closed is still exported, without an employee)
            LEFT JOIN tbl_employee_transaction_details et ON et.employee_id = ps.employee_id
                AND et.emp_post_code = ps.post_code AND et.emp_post_end_date IS NULL
            LEFT JOIN tbl_employee_master em ON em.emp_master_id = et.emp_master_id
            WHERE ps.organisation_id = @organisationID
            -- Single-threaded: this server's parallel plan for it stalled on CXSYNC_PORT until the 60 s timeout
            OPTION (MAXDOP 1)`);
        res.json(result.recordset);
    } catch (err) {
        //console.log(err);
        return res.status(500).json({message:"Internal Server Error",error:err});
    }
}

async function getHRAllEmployeeData(req, res) {
    try {
        const roleID = parseInt(req.params.roleID, 10);
        const organisationID = req.params.organisationID ? parseInt(req.params.organisationID, 10) : null;

        if ((roleID === 6 || roleID === 7) && !organisationID) {
            return res.status(400).json({
                message: "OrganisationID required for role 6 and 7"
            });
        }

        const isOrgRestricted = (roleID === 6 || roleID === 7) && organisationID;

        const conn = await pool;
        const request = conn.request();
        request.input("orgID", sql.Int, isOrgRestricted ? organisationID : null);

        const query = `
        WITH ranked AS (
            SELECT
                t.transaction_id,
                t.emp_master_id,
                t.employee_id,
                t.emp_post_id,
                t.emp_post_code,
                t.emp_post_name,
                t.emp_department_name,
                t.emp_working_org_id,
                LTRIM(RTRIM(t.method_of_appointment)) AS method_of_appointment,
                LTRIM(RTRIM(t.activity_name))         AS activity_name,
                t.separation_reason,
                t.employee_joining_date,
                t.emp_post_end_date,
                CASE WHEN t.emp_post_end_date IS NULL AND t.emp_post_id IS NOT NULL THEN 1 ELSE 0 END AS is_posted_open,

                -- current transaction: open posting first, then the newest transaction (never the joining date)
                ROW_NUMBER() OVER (PARTITION BY t.emp_master_id
                    ORDER BY CASE WHEN t.emp_post_end_date IS NULL AND t.emp_post_id IS NOT NULL THEN 0 ELSE 1 END,
                             t.transaction_id DESC) AS rn_current,
                -- last posting held anywhere (an open one first)
                ROW_NUMBER() OVER (PARTITION BY t.emp_master_id
                    ORDER BY CASE WHEN t.emp_post_id IS NULL THEN 1 ELSE 0 END,
                             CASE WHEN t.emp_post_end_date IS NULL THEN 0 ELSE 1 END,
                             t.transaction_id DESC) AS rn_post,
                -- latest transaction in each organisation (tells how they left it)
                ROW_NUMBER() OVER (PARTITION BY t.emp_master_id, t.emp_working_org_id
                    ORDER BY CASE WHEN t.emp_post_end_date IS NULL AND t.emp_post_id IS NOT NULL THEN 0 ELSE 1 END,
                             t.transaction_id DESC) AS rn_org,
                -- last posting held in each organisation
                ROW_NUMBER() OVER (PARTITION BY t.emp_master_id, t.emp_working_org_id
                    ORDER BY CASE WHEN t.emp_post_id IS NULL THEN 1 ELSE 0 END,
                             CASE WHEN t.emp_post_end_date IS NULL THEN 0 ELSE 1 END,
                             t.transaction_id DESC) AS rn_org_post
            FROM tbl_employee_transaction_details t WITH (NOLOCK)
        ),
        emp AS (
            SELECT
                em.emp_master_id,
                em.emp_curr_org_id,
                c.transaction_id      AS cur_transaction_id,
                c.employee_id         AS cur_employee_id,
                c.emp_post_id         AS cur_post_id,
                c.emp_working_org_id  AS cur_working_org_id,
                c.method_of_appointment AS cur_method,
                c.activity_name       AS cur_activity,
                c.separation_reason,
                CASE WHEN c.is_posted_open = 1 AND ISNULL(em.emp_status, 1) <> 0 THEN 1 ELSE 0 END AS is_active,

                p.employee_id         AS p_employee_id,
                p.emp_post_id         AS p_post_id,
                p.emp_post_code       AS p_post_code,
                p.emp_post_name       AS p_post_name,
                p.emp_department_name AS p_department_name,
                p.method_of_appointment AS p_method,
                p.employee_joining_date AS p_joining_date,
                p.emp_post_end_date   AS p_end_date,

                o.employee_id         AS o_employee_id,
                o.activity_name       AS o_activity,
                op.employee_id        AS op_employee_id,
                op.emp_post_id        AS op_post_id,
                op.emp_post_code      AS op_post_code,
                op.emp_post_name      AS op_post_name,
                op.emp_department_name AS op_department_name,
                op.method_of_appointment AS op_method,
                op.employee_joining_date AS op_joining_date,
                op.emp_post_end_date  AS op_end_date
            FROM tbl_employee_master em WITH (NOLOCK)
            LEFT JOIN ranked c  ON c.emp_master_id = em.emp_master_id AND c.rn_current = 1
            LEFT JOIN ranked p  ON p.emp_master_id = em.emp_master_id AND p.rn_post = 1 AND p.emp_post_id IS NOT NULL
            LEFT JOIN ranked o  ON o.emp_master_id = em.emp_master_id AND o.emp_working_org_id = @orgID AND o.rn_org = 1
            LEFT JOIN ranked op ON op.emp_master_id = em.emp_master_id AND op.emp_working_org_id = @orgID
                               AND op.rn_org_post = 1 AND op.emp_post_id IS NOT NULL
        ),
        scoped AS (
            SELECT
                x.*,
                -- working here now (all-organisations view: working anywhere)
                CASE
                    WHEN @orgID IS NULL THEN x.is_active
                    WHEN x.is_active = 1 AND x.cur_working_org_id = @orgID THEN 1
                    ELSE 0
                END AS row_active,
                -- left this organisation and not working here now
                CASE
                    WHEN @orgID IS NOT NULL
                     AND NOT (x.is_active = 1 AND x.cur_working_org_id = @orgID)
                     AND x.o_activity IN ('Deputation Out', 'Transfer Out', 'End of Deputation', 'Absorption')
                    THEN 1 ELSE 0
                END AS left_org
            FROM emp x
            WHERE @orgID IS NULL
               OR (x.is_active = 1 AND x.cur_working_org_id = @orgID)
               OR x.o_activity IN ('Deputation Out', 'Transfer Out', 'End of Deputation', 'Absorption')
               OR (x.is_active = 0 AND x.emp_curr_org_id = @orgID)
        ),
        rows_out AS (
            SELECT
                s.emp_master_id,
                s.emp_curr_org_id,
                s.row_active,
                -- "left this organisation" rows show the post and ID held in this organisation
                CASE WHEN s.left_org = 1 THEN COALESCE(s.op_employee_id, s.o_employee_id)
                     ELSE COALESCE(s.cur_employee_id, s.p_employee_id) END                AS employee_id,
                CASE WHEN s.left_org = 1 THEN s.op_post_id         ELSE s.p_post_id         END AS post_id,
                CASE WHEN s.left_org = 1 THEN s.op_post_code       ELSE s.p_post_code       END AS post_code,
                CASE WHEN s.left_org = 1 THEN s.op_post_name       ELSE s.p_post_name       END AS post_name,
                CASE WHEN s.left_org = 1 THEN s.op_department_name ELSE s.p_department_name END AS department_name,
                CASE WHEN s.left_org = 1 THEN s.op_method          ELSE COALESCE(s.p_method, s.cur_method) END AS method_of_appointment,
                CASE WHEN s.left_org = 1 THEN s.op_joining_date    ELSE s.p_joining_date    END AS joining_date,
                CASE WHEN s.left_org = 1 THEN s.op_end_date        ELSE s.p_end_date        END AS post_end_date,
                CASE
                    WHEN s.cur_transaction_id IS NULL THEN 'No Service Record'
                    WHEN s.left_org = 1 THEN s.o_activity
                    WHEN s.row_active = 1 THEN
                        CASE
                            WHEN s.cur_method = 'Deputation In'
                                THEN CASE WHEN s.emp_curr_org_id = s.cur_working_org_id
                                          THEN 'Internal Deputation' ELSE 'Deputation In' END
                            WHEN s.cur_method = 'Deputation Back' THEN 'Deputation Back'
                            WHEN NULLIF(s.cur_method, '') IS NULL THEN 'Method of Appointment Not Provided'
                            ELSE 'General Employee'
                        END
                    WHEN s.cur_activity = 'Separation'
                        THEN CONCAT('Separation - ', COALESCE(s.separation_reason, 'Unknown Reason'))
                    WHEN s.cur_activity IN ('Deputation Out', 'Transfer Out', 'End of Deputation', 'Absorption')
                        THEN s.cur_activity
                    WHEN s.cur_post_id IS NULL AND s.cur_method = 'Deputation In' THEN 'Awaiting Posting - Deputation In'
                    WHEN s.cur_post_id IS NULL AND s.cur_method = 'Transfer In'   THEN 'Awaiting Posting - Transfer In'
                    WHEN s.cur_post_id IS NULL THEN 'Not Posted'
                    ELSE 'Inactive - No Separation Recorded'
                END AS status_detail
            FROM scoped s
        )
        SELECT
            em.emp_reference_id                                   AS [REFERENCE NUMBER / PERSONNEL NUMBER],
            CASE WHEN r.row_active = 1 THEN 'ACTIVE' ELSE 'INACTIVE' END AS [EMPLOYEE STATUS],
            r.employee_id                                         AS [EMPLOYEE ID],
            em.emp_name                                           AS [EMPLOYEE NAME],
            em.emp_gender                                         AS [GENDER],
            TRY_CONVERT(DATE, em.emp_dob)                         AS [DATE OF BIRTH],
            TRY_CONVERT(DATE, em.emp_dor)                         AS [DATE OF RETIREMENT],
            em.emp_aadhar_number                                  AS [AADHAR NUMBER],
            em.emp_religion                                       AS [RELIGION],
            em.emp_ethnic_origin                                  AS [ETHNIC ORIGIN],
            em.emp_disability                                     AS [WHETHER PWBD],
            st.state_name                                         AS [DOMICILE STATE],
            COALESCE(mmo.organisation_name, 'Others')             AS [PARENT ORGANISATION],
            TRY_CONVERT(DATE, em.emp_parent_org_joined_date)      AS [INITIAL DATE OF JOINING PORT SERVICE],
            CASE WHEN em.ex_service_or_not = 1 THEN 'YES' ELSE 'NO' END AS [WHETHER EX-SERVICE PERSONNEL],
            cur.organisation_name                                 AS [CURRENT ORGANISATION],

            ISNULL(r.department_name, '')                         AS [DEPARTMENT],
            ISNULL(r.post_name, '')                               AS [POST NAME],
            ISNULL(r.post_code, '')                               AS [POST CODE],
            cls.class                                             AS [CLASS],
            ps.vacant_or_filled                                   AS [VACANT OR FILLED],
            r.method_of_appointment                               AS [METHOD OF APPOINTMENT],
            TRY_CONVERT(DATE, ps.date_of_arise_in_vacancy)        AS [DATE OF ARISE IN VACANCY],
            TRY_CONVERT(DATE, r.joining_date)                     AS [EMPLOYEE JOINING DATE],
            TRY_CONVERT(DATE, r.post_end_date)                    AS [POST END DATE]

        FROM rows_out r
        JOIN tbl_employee_master em       WITH (NOLOCK) ON em.emp_master_id = r.emp_master_id
        LEFT JOIN mmt_hr_post po          WITH (NOLOCK) ON po.post_id = r.post_id
        LEFT JOIN mmt_class cls           WITH (NOLOCK) ON cls.class_id = po.class_id
        LEFT JOIN mmt_state st            WITH (NOLOCK) ON st.state_id = em.emp_domicile_state
        LEFT JOIN mmt_organisation mmo    WITH (NOLOCK) ON mmo.organisation_id = em.emp_parent_org_id
        LEFT JOIN mmt_organisation cur    WITH (NOLOCK) ON cur.organisation_id = em.emp_curr_org_id
        -- vacancy columns of the post shown on this row (by post code), one row only
        OUTER APPLY (
            SELECT TOP (1) x.vacant_or_filled, x.date_of_arise_in_vacancy
            FROM tbl_hr_post_strength x WITH (NOLOCK)
            WHERE x.post_code = r.post_code
            ORDER BY CASE WHEN x.emp_master_id = r.emp_master_id THEN 0 ELSE 1 END
        ) ps
        ORDER BY [REFERENCE NUMBER / PERSONNEL NUMBER]
        OPTION (MAXDOP 1);
        `;

        const result = await request.query(query);
        return res.json(result.recordset);

    } catch (err) {
        console.error(err);
        return res.status(500).json({
            message: "Internal Server Error",
            error: err.message
        });
    }
}

async function addNewEmployee(req, res) {
    const conn = await pool;
    const request = new sql.Request(conn);

    try {
 
        const employeeName = req.body.employeeName;
        const empReferenceId = req.body.referenceNumber;
        const dateOfBirth = req.body.dateOfBirth;
        const employeeAadhar = req.body.employeeAadhar ?? null;
        const emp_disability = req.body.whethVhorOh;
        const religion = req.body.religion;
        const ethnicOrigin = req.body.ethnicOrigin;
        const empDivisionName = req.body.empDivisionName ?? null;
        const gender = req.body.gender;
        const experience = req.body.experience;
        const empDepartmentId = req.body.department;
        const empDepartmentName = req.body.departmentName;
        // From the login: an organisation user adds employees to their own organisation only
        const empCurrOrgId = resolveReportOrganisation(req, req.body.organisationID);
        if (!empCurrOrgId) return res.status(403).json({ message: "Your account is not linked to an organisation." });
        const empPostId = req.body.empPostId;
        const empPostName = req.body.empPostName;
        const empPostCode = req.body.postCode;
        //  const empPostJoinedDate = req.body.joiningDate;
        const parentOrganisation = req.body.parentOrganisation ? parseInt(req.body.parentOrganisation) || null : null;
        const domicileState = req.body.domicileState;
        const parentOrgJoiningDate = req.body.parentOrgJoiningDate ?? null;
        const retirementDate = req.body.retirementDate;
        const appoinmentMethod = req.body.appoinmentMethod;
        const vacancyAriseDate = req.body.vacancyAriseDate;
        const empPostJoinDate = req.body.empPostJoinDate;
        const currentOrgJoiningDate = req.body.joiningDate;
        const currentPostJoiningDate = req.body.joiningDate;

        const activityName = req.body.activityName ?? null;
        const absorptionDate = req.body.absorptionDate ?? null;
        const transferOutDate = req.body.transferOutDate ?? null;
        const dateOfDeputingOut = req.body.dateOfDeputingOut ?? null;
        const orgIdToBeDeputed = req.body.orgIdToBeDeputed ?? null;
        const deputationStartDate = req.body.deputationStartDate ?? null;
        const deputationEndDate = req.body.deputationEndDate ?? null;
        const separationReason = req.body.separationReason ?? null;
        const separationDate = req.body.separationDate ?? null;
        const promotionDate = req.body.promotionDate ?? null;
        const empPostEndDate = req.body.promotionDate ?? null;
        const otherParentOrg = req.body.otherParentOrg ?? null;
        const empDiscipline = req.body.empDiscipline ?? null;
        const empHighestEdu = req.body.empHighestEdu ?? null;
        const ugCount = req.body.ugCount ?? null;
        const pgCount = req.body.pgCount ?? null;
        const ugDisciplines = req.body.ugDisciplines ?? null;
        const pgDisciplines = req.body.pgDisciplines ?? null;
        const technicalResPerson = req.body.technicalResPerson ?? null;
        const userID = req.user?.userId ?? null; // the logged-in user, not a value from the request
        let employeeId = req.body.employeeId ?? null;
        let empMasterId = req.body.empMasterId ?? null;
        

        const ugDisciplinesStr = Array.isArray(ugDisciplines) ? ugDisciplines.join(',') : (ugDisciplines || '');
        const pgDisciplinesStr = Array.isArray(pgDisciplines) ? pgDisciplines.join(',') : (pgDisciplines || '');

        request.input("activityName", activityName);
        request.input("absorptionDate", absorptionDate);
        request.input("transferOutDate", transferOutDate);
        request.input("dateOfDeputingOut", dateOfDeputingOut);
        request.input("orgIdToBeDeputed", orgIdToBeDeputed);
        request.input("deputationStartDate", deputationStartDate);
        request.input("deputationEndDate", deputationEndDate);
        request.input("separationReason", separationReason);
        request.input("separationDate", separationDate);
        request.input("promotionDate", promotionDate);
        request.input("empPostEndDate", empPostEndDate);
        request.input("empHighestEdu",empHighestEdu);
        request.input("empDiscipline",empDiscipline);
        request.input("employeeName", employeeName);
        request.input("empReferenceId", empReferenceId);
        request.input("dateOfBirth", dateOfBirth);
        request.input("employeeAadhar", employeeAadhar);
        request.input("emp_disability", emp_disability);
        request.input("religion", religion);
        request.input("ethnicOrigin", ethnicOrigin);
        request.input("gender", gender);
        request.input("empDivisionName",empDivisionName);
        request.input("experience", experience);
        request.input("empPostId", empPostId);
        request.input("empPostName", empPostName);
        request.input("empPostCode", empPostCode);
        // request.input("empPostJoinedDate", empPostJoinedDate);
        request.input("empDepartmentId", empDepartmentId);
        request.input("empDepartmentName", empDepartmentName);
        request.input("empCurrOrgId", empCurrOrgId);
        request.input("parentOrganisation", parentOrganisation);
        request.input("domicileState", domicileState);
        request.input("parentOrgJoiningDate", parentOrgJoiningDate);
        request.input("retirementDate", retirementDate);
        // request.input("uniqueFileName", uniqueFileName);
        request.input("appoinmentMethod", appoinmentMethod);
        request.input("vacancyAriseDate", vacancyAriseDate);
        request.input("empPostJoinDate", empPostJoinDate);
        request.input("currentOrgJoiningDate", currentOrgJoiningDate);
        request.input("currentPostJoiningDate", currentPostJoiningDate);
        request.input("otherParentOrg",otherParentOrg);
        request.input("ugCount", ugCount);
        request.input("pgCount", pgCount);
        request.input("technicalResPerson", technicalResPerson);
        request.input("ugDisciplines", ugDisciplinesStr);
        request.input("pgDisciplines", pgDisciplinesStr);
        request.input("userID", userID);
        request.input("empMasterId", empMasterId);

        // Duplicate checks (the legacy page ran them in the browser only). An employee rejoining
        // after a technical resignation is exempt, as before.
        if (Number(technicalResPerson) !== 1) {
            request.input("dupOrgId", sql.Int, Number(empCurrOrgId));
            const dup = await request.query(`SELECT
                CASE WHEN EXISTS (SELECT 1 FROM tbl_employee_transaction_details t
                    JOIN tbl_employee_master m ON m.emp_master_id = t.emp_master_id
                    WHERE m.emp_curr_org_id = @dupOrgId AND t.emp_reference_id = @empReferenceId) THEN 1 ELSE 0 END AS refExists,
                CASE WHEN @employeeAadhar IS NOT NULL AND EXISTS (SELECT 1 FROM tbl_employee_master
                    WHERE emp_aadhar_number = @employeeAadhar) THEN 1 ELSE 0 END AS aadhaarExists`);
            if (dup.recordset[0].refExists) {
                return res.status(409).json({ message: "An employee with this reference / personnel number already exists in your organisation." });
            }
            if (dup.recordset[0].aadhaarExists) {
                return res.status(409).json({ message: "An employee with this Aadhaar number already exists." });
            }
        }

        const createdDate = new Date();
        request.input("createdDate", createdDate);

        let insertEmployeeQuery;

        if(parentOrganisation == 73){
            insertEmployeeQuery = `INSERT INTO tbl_employee_master (
                emp_name, emp_dob, emp_gender, emp_aadhar_number, emp_religion, emp_ethnic_origin, emp_disability, emp_dor, ex_service_or_not, emp_parent_org_id,emp_other_parent_org,
                emp_domicile_state, emp_parent_org_joined_date,emp_division_name,emp_curr_org_id,emp_other_org_name,emp_discipline,emp_highest_edu,created_date, created_by,emp_status,
                ug_count,pg_count,ug_discipline,pg_discipline,technical_resign,emp_curr_org_join_date,emp_reference_id)
                 OUTPUT INSERTED.emp_master_id
                VALUES (@employeeName, @dateOfBirth, @gender, @employeeAadhar, @religion, @ethnicOrigin, @emp_disability, @retirementDate, @experience, @parentOrganisation, @otherParentOrg,
                @domicileState, @parentOrgJoiningDate, @empDivisionName,@parentOrganisation,@otherParentOrg,@empDiscipline,@empHighestEdu,GETDATE(), @userID,1,@ugCount,@pgCount,@ugDisciplines,@pgDisciplines,@technicalResPerson,@currentOrgJoiningDate,@empReferenceId)`;
            employeeId = await getNewEmployeeIDofOrg(73);
            request.input("employeeId", employeeId);
        }else if(technicalResPerson != 1){
            insertEmployeeQuery = `INSERT INTO tbl_employee_master (
                emp_name, emp_dob, emp_gender, emp_aadhar_number, emp_religion, emp_ethnic_origin, emp_disability, emp_dor, ex_service_or_not, emp_parent_org_id,emp_other_parent_org,
                emp_domicile_state, emp_parent_org_joined_date,emp_division_name,emp_curr_org_id,emp_discipline,emp_highest_edu,created_date, created_by,emp_status,ug_count,pg_count,ug_discipline,pg_discipline,technical_resign,emp_curr_org_join_date,emp_reference_id)
                 OUTPUT INSERTED.emp_master_id
                VALUES (@employeeName, @dateOfBirth, @gender, @employeeAadhar, @religion, @ethnicOrigin, @emp_disability, @retirementDate, @experience, @parentOrganisation, @otherParentOrg,
                @domicileState, @parentOrgJoiningDate, @empDivisionName,@empCurrOrgId,@empDiscipline,@empHighestEdu,GETDATE(), @userID,1,@ugCount,@pgCount,@ugDisciplines,@pgDisciplines,@technicalResPerson,@currentOrgJoiningDate,@empReferenceId)`;
            employeeId = await getNewEmployeeIDofOrg(empCurrOrgId);
            request.input("employeeId", employeeId);

        }else if(technicalResPerson == 1){
           employeeId = req.body.employeeId;
            request.input("employeeId", employeeId);
            insertEmployeeQuery = `
            UPDATE tbl_employee_master
                SET 
                emp_status = 1,
                emp_name = @employeeName,
                emp_dob = @dateOfBirth,
                emp_gender = @gender,
                emp_religion = @religion,
                emp_aadhar_number = @employeeAadhar,
                ex_service_or_not = @experience,
                emp_parent_org_id = @parentOrganisation,
                emp_ethnic_origin = @ethnicOrigin,
                emp_domicile_state = @domicileState,
                emp_parent_org_joined_date = @parentOrgJoiningDate,
                emp_other_parent_org = @otherParentOrg,
                emp_division_name = @empDivisionName,
                emp_discipline = @empDiscipline,
                emp_highest_edu = @empHighestEdu,
                ug_count = @ugCount,
                pg_count = @pgCount,
                ug_discipline = @ugDisciplines,
                pg_discipline = @pgDisciplines,
                emp_curr_org_join_date= @currentOrgJoiningDate,
                emp_curr_org_id = @empCurrOrgId
        WHERE emp_master_id = @empMasterId`
        }
        
        const result = await request.query(insertEmployeeQuery);

        if (technicalResPerson != 1) {
            if (result && result.recordset && result.recordset.length > 0) {
                empMasterId = result.recordset[0].emp_master_id;
            } else {
                throw new Error("Failed to insert into tbl_employee_master.");
            }
        }

        const existing = await request.query(`
            SELECT employee_id, emp_working_org_id,emp_reference_id
            FROM tbl_employee_transaction_details
            WHERE employee_id = @employeeId AND emp_working_org_id = @empCurrOrgId
        `);

        let isSameOrg = false;
        let existingEmployeeId = null;

        if (existing.recordset.length > 0) {
            existingEmployeeId = existing.recordset[0].employee_id;
            if (existing.recordset[0].emp_working_org_id == empCurrOrgId) {
                isSameOrg = true; 
            }
        }

        if(technicalResPerson == 1){
            if (isSameOrg) {
                employeeId = existingEmployeeId;

            }else if(!isSameOrg){
                employeeId = await getNewEmployeeIDofOrg(empCurrOrgId);
            }
        } 
        const transReq = new sql.Request(conn);

        transReq.input("employeeId", employeeId);
        transReq.input("empMasterId", empMasterId);
        transReq.input("empReferenceId", empReferenceId);
        transReq.input("currentPostJoiningDate", currentPostJoiningDate);
        transReq.input("empPostEndDate", empPostEndDate);
        transReq.input("appoinmentMethod", appoinmentMethod);
        transReq.input("currentOrgJoiningDate", currentOrgJoiningDate);
        transReq.input("empDepartmentId", empDepartmentId);
        transReq.input("empPostId", empPostId);
        transReq.input("empPostCode", empPostCode);
        transReq.input("empPostName", empPostName);
        transReq.input("empDepartmentName", empDepartmentName);
        transReq.input("empCurrOrgId", empCurrOrgId);
        transReq.input("activityName", activityName);
        transReq.input("absorptionDate", absorptionDate);
        transReq.input("transferOutDate", transferOutDate);
        transReq.input("dateOfDeputingOut", dateOfDeputingOut);
        transReq.input("orgIdToBeDeputed", orgIdToBeDeputed);
        transReq.input("deputationStartDate", deputationStartDate);
        transReq.input("deputationEndDate", deputationEndDate);
        transReq.input("separationReason", separationReason);
        transReq.input("separationDate", separationDate);
        transReq.input("promotionDate", promotionDate);
        transReq.input("createdDate", createdDate);
        transReq.input("userID", userID);

        await transReq.query(`
                INSERT INTO tbl_employee_transaction_details (
                    employee_id,
                    emp_master_id,
                    emp_reference_id,
                    emp_post_join_date,
                    emp_post_end_date,
                    method_of_appointment,
                    employee_joining_date,
                    emp_department_id,
                    emp_post_id,
                    emp_post_code,
                    emp_post_name,
                    emp_department_name,
                    emp_working_org_id,
                    activity_name,
                    absorption_date,
                    transfer_out_date,
                    date_of_deputing_out,
                    org_to_be_deputed,
                    deputation_start_date,
                    deputation_end_date,
                    separation_reason,
                    separation_date,
                    promotion_date,
                    created_date,
                    created_by
                )
                VALUES (
                    @employeeId,
                    @empMasterId,
                    @empReferenceId,
                    @currentPostJoiningDate,
                    @empPostEndDate,
                    @appoinmentMethod,
                    @currentOrgJoiningDate,
                    @empDepartmentId,
                    @empPostId,
                    @empPostCode,
                    @empPostName,
                    @empDepartmentName,
                    @empCurrOrgId,
                    @activityName,
                    @absorptionDate,
                    @transferOutDate,
                    @dateOfDeputingOut,
                    @orgIdToBeDeputed,
                    @deputationStartDate,
                    @deputationEndDate,
                    @separationReason,
                    @separationDate,
                    @promotionDate,
                    GETDATE(),
                    @userID
                );
            `);

        // empMasterId may have just been created above, so it gets its own parameter
        request.input("filledEmpMasterId", empMasterId);
        await request.query(`
            UPDATE tbl_hr_post_strength
            SET vacant_or_filled = 'filled',
                employee_id = @employeeId,
                method_of_appointment = @appoinmentMethod,
                employee_joined_date = @createdDate,
                date_of_arise_in_vacancy = @vacancyAriseDate,
                is_new = 0,
                emp_master_id = @filledEmpMasterId,
                updated_date = GETDATE(),
                updated_by = @userID
            WHERE post_code = @empPostCode
        `);

        return res.status(201).json({
            status: "success",
            employeeId: employeeId,
            empMasterId : empMasterId
        });

    } catch (err) {
        console.error(err);
        return res.status(500).json({message:"Internal Server Error",error:err});
    }
}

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

/**
 * Update an employee's personal details and the reference number / joining date of their current record.
 * PUT /edit-employee-details/:employeeMasterId/:employeeId (React); the legacy page still POSTs the ids
 * in the body as empMasterID / empID. Organisation users may edit only their own organisation's employees.
 */
async function editEmployeeDetails(req, res) {
  const empMasterID = Number.parseInt(req.params.employeeMasterId ?? req.body.empMasterID, 10);
  const empID = String(req.params.employeeId ?? req.body.empID ?? "").trim();
  if (!Number.isInteger(empMasterID) || !empID) {
    return res.status(400).json({ message: "Employee Master ID and Employee ID are required." });
  }

  const {
    employeeName, referenceNumber, empDivisionName, dateOfBirth, gender, religion, employeeAadhar,
    experience, parentOrganisation, whethVhorOh, ethnicOrigin, parentOrgJoiningDate,
    domicileState, empDiscipline, empHighestEdu, otherParentOrg, retirementDate,
    ugCount, pgCount, ugDisciplines, pgDisciplines
  } = req.body;
  // The organisation joining date and the posting's join dates are not editable here (any
  // joiningDate sent, e.g. by the legacy page, is ignored)
  const aadhaar = employeeAadhar ? String(employeeAadhar).replace(/\s+/g, "") : null;
  const reference = referenceNumber ? String(referenceNumber).trim() : null;

  const conn = await pool;
  const transaction = new sql.Transaction(conn);
  try {
    await transaction.begin();

    const check = new sql.Request(transaction);
    check.input("empMasterID", sql.Int, empMasterID);
    check.input("empID", sql.NVarChar(100), empID);
    const current = (await check.query(`
      SELECT m.emp_curr_org_id
      FROM tbl_employee_master m WITH (UPDLOCK)
      JOIN tbl_employee_transaction_details t ON t.emp_master_id = m.emp_master_id
      WHERE m.emp_master_id = @empMasterID AND t.employee_id = @empID AND t.emp_post_end_date IS NULL
    `)).recordset[0];
    if (!current) {
      await transaction.rollback();
      return res.status(404).json({ message: "Employee not found." });
    }
    const { isOrganisation, organisationId } = getDataScope(req.user);
    if (isOrganisation && Number(current.emp_curr_org_id) !== Number(organisationId)) {
      await transaction.rollback();
      return res.status(403).json({ message: "You can edit only your organisation's employees." });
    }

    // Same duplicate rules as Add Employee, ignoring this employee's own record
    check.input("orgId", sql.Int, current.emp_curr_org_id);
    check.input("referenceNumber", sql.NVarChar(100), reference);
    check.input("aadhaar", sql.NVarChar(20), aadhaar);
    const dup = (await check.query(`
      SELECT
        CASE WHEN @referenceNumber IS NOT NULL AND EXISTS (
          SELECT 1 FROM tbl_employee_transaction_details t JOIN tbl_employee_master m ON m.emp_master_id = t.emp_master_id
          WHERE m.emp_curr_org_id = @orgId AND t.emp_reference_id = @referenceNumber AND m.emp_master_id <> @empMasterID
        ) THEN 1 ELSE 0 END AS refExists,
        CASE WHEN @aadhaar IS NOT NULL AND EXISTS (
          SELECT 1 FROM tbl_employee_master WHERE emp_aadhar_number = @aadhaar AND emp_master_id <> @empMasterID
        ) THEN 1 ELSE 0 END AS aadhaarExists
    `)).recordset[0];
    if (dup.refExists || dup.aadhaarExists) {
      await transaction.rollback();
      return res.status(409).json({
        message: dup.refExists
          ? "Another employee in your organisation already has this reference / personnel number."
          : "Another employee already has this Aadhaar number.",
        field: dup.refExists ? "referenceNumber" : "employeeAadhar",
      });
    }

    const master = new sql.Request(transaction);
    master.input("empMasterID", sql.Int, empMasterID);
    master.input("employeeName", sql.NVarChar, employeeName ?? null);
    master.input("referenceNumber", sql.NVarChar, reference);
    master.input("dateOfBirth", sql.Date, dateOfBirth || null);
    master.input("employeeAadhar", sql.NVarChar, aadhaar);
    master.input("whethVhorOh", sql.NVarChar, whethVhorOh ?? null);
    master.input("religion", sql.NVarChar, religion ?? null);
    master.input("ethnicOrigin", sql.NVarChar, ethnicOrigin ?? null);
    master.input("gender", sql.NVarChar, gender ?? null);
    master.input("experience", sql.NVarChar, experience ?? null);
    master.input("parentOrganisation", sql.Int, Number.parseInt(parentOrganisation, 10) || null);
    master.input("parentOrgJoiningDate", sql.Date, parentOrgJoiningDate || null);
    master.input("domicileState", sql.Int, Number.parseInt(domicileState, 10) || null);
    master.input("empDivisionName", sql.NVarChar, empDivisionName ?? null);
    master.input("otherParentOrg", sql.NVarChar, String(otherParentOrg ?? "").trim() || null);
    master.input("empDiscipline", sql.NVarChar, empDiscipline ?? null);
    master.input("empHighestEdu", sql.NVarChar, empHighestEdu ?? null);
    master.input("ugCount", sql.Int, Number.parseInt(ugCount, 10) || null);
    master.input("pgCount", sql.Int, Number.parseInt(pgCount, 10) || null);
    master.input("ugDisciplines", sql.NVarChar(sql.MAX), Array.isArray(ugDisciplines) ? ugDisciplines.join(",") : null);
    master.input("pgDisciplines", sql.NVarChar(sql.MAX), Array.isArray(pgDisciplines) ? pgDisciplines.join(",") : null);
    master.input("retirementDate", sql.Date, retirementDate || null);
    await master.query(`
      UPDATE tbl_employee_master
      SET
        emp_name = @employeeName,
        emp_dob = @dateOfBirth,
        emp_gender = @gender,
        emp_reference_id = @referenceNumber,
        emp_religion = @religion,
        emp_aadhar_number = @employeeAadhar,
        ex_service_or_not = @experience,
        emp_parent_org_id = @parentOrganisation,
        emp_disability = @whethVhorOh,
        emp_ethnic_origin = @ethnicOrigin,
        emp_domicile_state = @domicileState,
        emp_parent_org_joined_date = @parentOrgJoiningDate,
        emp_other_parent_org = @otherParentOrg,
        emp_division_name = @empDivisionName,
        emp_discipline = @empDiscipline,
        emp_highest_edu = @empHighestEdu,
        ug_count = @ugCount,
        pg_count = @pgCount,
        ug_discipline = @ugDisciplines,
        pg_discipline = @pgDisciplines,
        emp_dor = @retirementDate
      WHERE emp_master_id = @empMasterID;
    `);

    const tx = new sql.Request(transaction);
    tx.input("empMasterID", sql.Int, empMasterID);
    tx.input("empID", sql.NVarChar(100), empID);
    tx.input("referenceNumber", sql.NVarChar, reference);
    tx.input("userId", sql.Int, req.user?.userId ?? null);
    await tx.query(`
      UPDATE tbl_employee_transaction_details
      SET
        emp_reference_id = @referenceNumber,
        updated_date = GETDATE(),
        updated_by = @userId
      WHERE emp_master_id = @empMasterID
        AND employee_id = @empID
        AND emp_post_end_date IS NULL;
    `);

    await transaction.commit();
    return res.status(200).json({ message: "Employee details updated successfully" });
  } catch (err) {
    console.error("Error updating employee details:", err);
    await safeRollback(transaction);
    return res.status(500).json({ message: "Internal Server Error" });
  }
}

async function updateActivityData(req, res) {
    const transaction = new sql.Transaction(await pool);

    try {
        await transaction.begin();

        const {
            currentEmployeeId,
            currentEmpMasterId,
            currentReferenceId,
            promotionActivityName,
            departmentValue,
            departmentName,
            promotionPostCode,
            postName,
            promotionPostID,
            promotionOrderDate,
            userID,
            organisationID
        } = req.body;

        let methodOfAppointment = promotionActivityName;

        if (promotionActivityName === "Deputation Back") {
            const selectRequest = new sql.Request(transaction);

            const result = await selectRequest
                .input("empMasterID", currentEmpMasterId)
                .query(`
                    SELECT TOP 1 method_of_appointment
                    FROM tbl_employee_transaction_details
                    WHERE emp_master_id = @empMasterID
                    ORDER BY created_date ASC
                `);

            if (result.recordset.length > 0) {
                methodOfAppointment = result.recordset[0].method_of_appointment;
            }
        }

        const request = new sql.Request(transaction);

        request.input("employeeID", currentEmployeeId);
        request.input("empMasterID", currentEmpMasterId);
        request.input("empReferenceId", currentReferenceId);
        request.input("organisationID", organisationID);
        request.input("promotionActivityName", promotionActivityName);
        request.input("methodOfAppointment", methodOfAppointment);
        request.input("departmentValue", departmentValue);
        request.input("promotionPostCode", promotionPostCode);
        request.input("postName", postName);
        request.input("promotionPostID", promotionPostID);
        request.input("promotionOrderDate", promotionOrderDate);
        request.input("departmentName", departmentName);
        request.input("userID", userID);

        await request.query(`
            INSERT INTO tbl_employee_transaction_details (
                employee_id,
                emp_master_id,
                emp_reference_id,
                emp_post_join_date,
                employee_joining_date,
                promotion_date,
                method_of_appointment,
                activity_date,
                activity_name,
                emp_department_id,
                emp_department_name,
                emp_post_code,
                emp_post_name,
                emp_post_id,
                emp_working_org_id,
                created_date,
                created_by
            )
            VALUES (
                @employeeID,
                @empMasterID,
                @empReferenceId,
                @promotionOrderDate,
                @promotionOrderDate,
                @promotionOrderDate,
                @methodOfAppointment,
                GETDATE(),
                @promotionActivityName, 
                @departmentValue,
                @departmentName,
                @promotionPostCode,
                @postName,
                @promotionPostID,
                @organisationID,
                GETDATE(),
                @userID
            )
        `);

        await request.query(`
            UPDATE tbl_hr_post_strength
            SET 
                vacant_or_filled = 'filled',
                employee_id = @employeeID,
                emp_master_id = @empMasterID,
                employee_joined_date = @promotionOrderDate,
                updated_date = GETDATE(),
                updated_by = @userID,
                organisation_id = @organisationID
            WHERE post_code = @promotionPostCode
        `);

        await request.query(`
            UPDATE tbl_employee_master
            SET emp_status = 1
            WHERE emp_master_id = @empMasterID
        `);

        await transaction.commit();
        res.status(200).json({ message: "Activity updated successfully" });

    } catch (error) {
        await transaction.rollback();
        console.error("Error updating activity:", error);
        res.status(500).json({ error: "Internal Server Error" });
    }
}

async function getDeputationEndEmployees(req, res) {
    const { employeeId, empMasterId, empReferenceId } = req.params;

    try {
        const conn = await pool;
        const request = conn.request();

        request.input("employeeId", employeeId);
        request.input("empMasterId", empMasterId);
        request.input("empReferenceId", empReferenceId);

        const result = await request.query(`
        SELECT TOP 1
            etd.transaction_id,
            etd.employee_id,
            etd.emp_master_id,
            etd.emp_reference_id,
            etd.emp_department_id,
            etd.emp_post_id,
            ISNULL(ps.vacant_or_filled, 'FILLED') AS vacant_or_filled,
            etd.emp_post_code,
            etd.emp_post_name,
            etd.method_of_appointment
        FROM tbl_employee_transaction_details etd
        LEFT JOIN tbl_hr_post_strength ps ON LTRIM(RTRIM(etd.emp_post_id)) = LTRIM(RTRIM(ps.post_id))
                AND LTRIM(RTRIM(etd.emp_post_code)) = LTRIM(RTRIM(ps.post_code))
        WHERE etd.employee_id = @employeeId
            AND etd.emp_master_id = @empMasterId
            AND etd.emp_reference_id = @empReferenceId
            ORDER BY etd.transaction_id ASC
        `);

        if (result.recordset.length === 0) {
            return res.status(404).json({ message: "Employee transactions not found" });
        }

        const data = result.recordset[0];

        // Check if the post is filled
        if (data.vacant_or_filled && data.vacant_or_filled.toUpperCase() === "FILLED") {
            return res.status(200).json({
                status: "FILLED",
                message: "This post already has an employee"
            });
        }

        // Post is vacant, return details
        return res.status(200).json({
            status: "VACANT",
            emp_department_id: data.emp_department_id,
            emp_post_id: data.emp_post_id,
            emp_post_name: data.emp_post_name,
            emp_post_code: data.emp_post_code,
            method_of_appointment: data.method_of_appointment
        });

    } catch (error) {
        console.error(error);
        return res.status(500).json({ error: "Internal Server Error" });
    }
}

// Vacant for 5+ years (not exempted from abolition), or revived (stage 9).
const ABOLISHED_FROM_SQL = `
    FROM tbl_hr_post_strength h
    LEFT JOIN mmt_organisation o ON o.organisation_id = h.organisation_id
    LEFT JOIN mmt_hr_post p ON h.post_id = p.post_id
    LEFT JOIN mmt_hr_department d ON p.department_id = d.department_id
    LEFT JOIN mmt_class c ON p.class_id = c.class_id
    WHERE (
        (h.vacant_or_filled = 'vacant'
         AND (h.exception_abolish IS NULL OR h.exception_abolish = 0)
         AND h.date_of_arise_in_vacancy < DATEADD(YEAR, -5, GETDATE()))
        OR h.revival_stage_id = 9
    )
`;

const ABOLISHED_STATUS_SQL = `CASE
    WHEN h.revival_stage_id = 9 OR h.order_of_revival_issued_date IS NOT NULL THEN 'Approved by Ministry'
    WHEN h.revival_stage_id = 8 OR h.revive_rejection_date_from_doe IS NOT NULL THEN 'Rejected by Ministry'
    WHEN h.revival_stage_id >= 5 OR h.revival_submission_date IS NOT NULL THEN 'Request Sent'
    ELSE 'Request' END`;
const ABOLITION_DATE_SQL = "CONVERT(VARCHAR(10), DATEADD(YEAR, 5, h.date_of_arise_in_vacancy), 105)";

async function listAbolishedPosts(req, res) {
    const scope = resolveListOrganisation(req);
    if (!scope.ok) return res.status(403).json({ message: "Your account is not linked to an organisation." });

    const { page, limit, offset, search } = readListQuery(req.query);

    const bindFilters = (request) => {
        const parts = [];
        if (scope.organisationId) {
            request.input("orgId", sql.Int, scope.organisationId);
            parts.push("h.organisation_id = @orgId");
        }
        // Ids, as the Vacancy Management filters send them
        if (req.query.departmentId) {
            request.input("departmentId", sql.NVarChar(50), String(req.query.departmentId).trim());
            parts.push("LTRIM(RTRIM(p.department_id)) = @departmentId");
        }
        if (req.query.postId) {
            request.input("postId", sql.NVarChar(50), String(req.query.postId).trim());
            parts.push("p.post_id = @postId");
        }
        // Names (older callers)
        [
            ["organisationName", "o.organisation_name"],
            ["departmentName", "d.department_name"],
            ["postName", "p.post_name"],
            ["className", "c.class"],
        ].forEach(([param, column]) => {
            const value = String(req.query[param] || "").trim();
            if (!value) return;
            request.input(param, sql.NVarChar(300), value);
            parts.push(`LTRIM(RTRIM(${column})) = @${param}`);
        });
        if (search) {
            request.input("search", sql.NVarChar(200), likePattern(search));
            parts.push(`(o.organisation_name LIKE @search OR d.department_name LIKE @search OR p.post_name LIKE @search
                OR h.post_code LIKE @search OR ${ABOLITION_DATE_SQL} LIKE @search OR ${ABOLISHED_STATUS_SQL} LIKE @search)`);
        }
        return parts.length ? ` AND ${parts.join(" AND ")}` : "";
    };

    try {
        const conn = await pool;
        const dataRequest = conn.request();
        const dataWhere = bindFilters(dataRequest);
        dataRequest.input("offset", sql.Int, offset);
        dataRequest.input("limit", sql.Int, limit);
        const countQuery = async () => {
            const countRequest = conn.request();
            const countWhere = bindFilters(countRequest);
            return (await countRequest.query(`SELECT COUNT(*) AS total ${ABOLISHED_FROM_SQL} ${countWhere}`)).recordset[0];
        };

        const { rows, total } = await runPagedQuery(dataRequest, `
            SELECT h.organisation_id, o.organisation_name, d.department_name, p.post_name, h.post_code,
                   c.class AS class_name, h.date_of_arise_in_vacancy, h.revival_stage_id, h.updated_date,
                   h.revival_submission_date, h.order_of_revival_issued_date, h.revive_rejection_date_from_doe,
                   COUNT(*) OVER() AS total_count
            ${ABOLISHED_FROM_SQL} ${dataWhere}
            ORDER BY h.revival_stage_id DESC, o.organisation_name, d.department_name, p.post_name, h.post_code
            OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
        `, countQuery, page);

        return res.status(200).json({ data: rows, pagination: buildPagination(total, page, limit) });
    } catch (error) {
        console.error("Error fetching abolished posts:", error);
        return res.status(500).json({ message: "Abolished posts could not be loaded." });
    }
}

/** Dropdown values for the abolished-posts filters, within the user's organisation scope. */
async function listAbolishedPostFilters(req, res) {
    const scope = resolveListOrganisation(req);
    if (!scope.ok) return res.status(403).json({ message: "Your account is not linked to an organisation." });

    try {
        const conn = await pool;
        const request = conn.request();
        let orgSql = "";
        if (scope.organisationId) {
            request.input("orgId", sql.Int, scope.organisationId);
            orgSql = " AND h.organisation_id = @orgId";
        }
        const { recordset } = await request.query(`
            SELECT DISTINCT LTRIM(RTRIM(o.organisation_name)) AS organisation_name,
                            LTRIM(RTRIM(d.department_name)) AS department_name,
                            LTRIM(RTRIM(p.post_name)) AS post_name,
                            LTRIM(RTRIM(c.class)) AS class_name
            ${ABOLISHED_FROM_SQL} ${orgSql}
        `);
        const distinct = (key) => [...new Set(recordset.map((r) => r[key]).filter(Boolean))].sort();
        return res.status(200).json({
            organisations: distinct("organisation_name"),
            departments: distinct("department_name"),
            classes: distinct("class_name"),
            posts: recordset.filter((r) => r.post_name).map((r) => ({ department: r.department_name, post: r.post_name })),
        });
    } catch (error) {
        console.error("Error fetching abolished post filters:", error);
        return res.status(500).json({ message: "Abolished post filters could not be loaded." });
    }
}

// Months that have an HR snapshot, newest first.
// organisationID 0 = every organisation (ministry view).
async function getYearAndMonth(req, res) {
    // Organisation users read their own organisation; ministry users any (0 = all)
    const organisationID = resolveReportOrganisation(req, req.params.organisationID);
    if (organisationID === null) {
        return res.status(403).json({ error: "Your account is not linked to an organisation." });
    }

    try {
        const conn = await pool;
        const request = conn.request();
        request.input("organisationID", sql.Int, organisationID);

        // scope=mis: skip backfilled months (no gender or contract data)
        const misOnly = req.query.scope === "mis";
        const result = await request.query(`
            SELECT r.snapshot_year AS log_year, r.snapshot_month AS log_month
            FROM tbl_hr_snapshot_run r
            WHERE r.status = 'SUCCESS'
              ${misOnly ? "AND r.source <> 'LOG_BACKFILL'" : ""}
              AND (@organisationID = 0 OR EXISTS (
                  SELECT 1 FROM tbl_hr_strength_snapshot s
                  WHERE s.snapshot_year = r.snapshot_year
                    AND s.snapshot_month = r.snapshot_month
                    AND s.organisation_id = @organisationID
                    AND s.sanctioned_strength > 0))
            ORDER BY r.snapshot_year DESC, r.snapshot_month DESC
        `);

        res.status(200).json(result.recordset);

    } catch (error) {
        console.error("Error fetching vacancy log years and months:", error);
        // An Error serialises to {} in JSON, so copy out the fields that explain it.
        return res.status(500).json({
            message: "Error occurred while fetching vacancy log years and months",
            error: {
                name: error.name,
                message: error.message,
                code: error.code,
                number: error.number,
            },
        });
    }
}

export default  {
    addRevivePost,
    getPostStrengthData,
    updateRevivePostApprovalDetails,
    getHRAllData, getHRAllEmployeeData, addNewEmployee, editEmployeeDetails, upload,
    updateActivityData,getDeputationEndEmployees,
    listAbolishedPosts, listAbolishedPostFilters,
    getYearAndMonth
};
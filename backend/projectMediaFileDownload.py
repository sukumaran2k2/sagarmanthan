from dotenv import load_dotenv
import uuid
import os
import shutil
import pyodbc
import smtplib
from datetime import datetime, timedelta
from email.mime.multipart import MIMEMultipart
from email.mime.base import MIMEBase
from email.mime.text import MIMEText
from email import encoders

load_dotenv()

# Now sending the zip file via email
# def send_email(receiver_email, unique_id, log_id):

#     sender_email = os.getenv("SENDER_EMAIL")
#     password = os.getenv("SENDER_PASSWORD")

#     subject = "Project Media Files Download"

#     download_link = f"{os.getenv('BASE_URL')}/project-media-files-download/{unique_id}"

#     body = f"""
# Hello,

# Your project media files are ready for download.

# Download Link:
# {download_link}

# Regards,
# Sagarmanthan
# """

#     msg = MIMEMultipart()
#     msg["From"] = sender_email
#     msg["To"] = receiver_email
#     msg["Subject"] = subject

#     msg.attach(MIMEText(body, "plain"))

# #     try:
# #     with smtplib.SMTP("smtp.gmail.com", 587) as server:
# #         server.ehlo()
# #         server.starttls()
# #         server.ehlo()

# #         server.login(sender_email, password)

# #         server.sendmail(
# #             sender_email,
# #             receiver_email,
# #             msg.as_string()
# #         )

# #     print("EMAIL SUCCESS")
# #     return 1

# # except Exception as e:
# #     print("EMAIL FAILED:", e)
# #     return 0
# try:
#     with smtplib.SMTP("smtp.gmail.com", 587) as server:
#         server.starttls()
#         server.login(sender_email, password)
#         server.sendmail(sender_email, receiver_email, msg.as_string())

#     print("Email sent successfully")

# except Exception as e:
#     print("Error sending email:", e)


def send_email(receiver_email, unique_token):

    sender_email = os.getenv("SENDER_EMAIL")
    password = os.getenv("SENDER_PASSWORD")

    subject = "Project Media Files Download"

    download_link = f"{os.getenv('BASE_URL')}/project-media-files-download/{unique_token}"

    body = f"""
    Hello,

    Your project media files are ready for download.

    Download Link:
    {download_link}

    This download link will expire after 3 hours.

    Regards,
    Sagarmanthan Team
    """

    msg = MIMEMultipart()
    msg["From"] = sender_email
    msg["To"] = receiver_email
    msg["Subject"] = subject

    msg.attach(MIMEText(body, "plain"))

    try:

        with smtplib.SMTP("smtp.office365.com", 587) as server:
            server.starttls()
            server.login(sender_email, password)

            server.sendmail(
                sender_email,
                receiver_email,
                msg.as_string()
            )

        print("Email sent successfully")
        return True

    except Exception as e:

        print("Error sending email:", e)
        return False


def mark_request_failed(log_id):
    # Status 4 = failed. Stops the script from picking the same request
    # again on every run (status 0 rows are retried forever otherwise).
    try:
        cursor.execute("""
            UPDATE tbl_project_folder_download_log
            SET
                status = 4,
                download_token = NULL,
                download_expiry_datetime = NULL
            WHERE log_id = ?
        """, (log_id,))
        conn.commit()
        print(f"Log Id {log_id}: status updated to 4.")
    except Exception as db_error:
        print(f"Error updating status to 4: {db_error}")


def cleanup_download_files():

    print("==========================================")
    print("CHECKING DOWNLOAD FILES")
    print("==========================================")

    try:

        # ======================================================
        # GET STATUS 1 DOWNLOADS
        # ======================================================

        cursor.execute("""
            SELECT log_id, download_token, status, download_expiry_datetime
            FROM tbl_project_folder_download_log
            WHERE status = 1
            AND download_token IS NOT NULL
        """)

        rows = cursor.fetchall()

        if not rows:
            print("No active download files found.")
            return

        # ======================================================
        # LOOP STATUS 1 RECORDS
        # ======================================================

        for row in rows:

            log_id = row.log_id
            download_token = row.download_token
            expiry_datetime = row.download_expiry_datetime

            print("------------------------------------------")
            print(f"Log Id       : {log_id}")
            print(f"Token        : {download_token}")
            print(f"Expiry Date  : {expiry_datetime}")

            # ==================================================
            # ZIP PATH
            # ==================================================

            zip_file = os.path.join(
                "fileuploads",
                "project-media-files-download",
                f"{download_token}.zip"
            )

            print(f"ZIP File Path: {zip_file}")

            # ==================================================
            # EXPIRY DATETIME MISSING
            # ==================================================

            if not expiry_datetime:

                print("Download expiry datetime not found.")

                # ----------------------------------------------
                # DELETE ZIP
                # ----------------------------------------------

                if os.path.exists(zip_file):
                    try:
                        os.remove(zip_file)
                        print("ZIP deleted because expiry datetime is missing.")
                    except Exception as delete_error:
                        print(f"ZIP delete error: {delete_error}")
                        continue

                else:
                    print("ZIP already deleted / not found.")

                # ----------------------------------------------
                # STATUS = 4
                # ----------------------------------------------
                try:
                    cursor.execute("""
                        UPDATE tbl_project_folder_download_log
                        SET
                            status = 4,
                            download_token = NULL,
                            download_expiry_datetime = NULL
                        WHERE log_id = ?
                        AND status = 1
                    """, (log_id,))

                    conn.commit()

                    print("Status updated to 4.")

                except Exception as db_error:
                    print(f"Error updating status to 4: {db_error}")
                continue

            # ==================================================
            # CURRENT TIME
            # ==================================================

            now = datetime.now()
            print(f"Current Time : {now}")
            print(f"Expiry Time  : {expiry_datetime}")

            # ==================================================
            # CHECK 3 HOUR EXPIRY
            # ==================================================
            if now >= expiry_datetime:
                print("DOWNLOAD LINK EXPIRED")

                # ----------------------------------------------
                # DELETE EXPIRED ZIP
                # ----------------------------------------------

                if os.path.exists(zip_file):
                    try:
                        os.remove(zip_file)
                        print(f"Expired ZIP deleted: {zip_file}")
                    except Exception as delete_error:
                        print(f"Expired ZIP delete error: {delete_error}")
                        continue

                else:
                    print("Expired ZIP already deleted / not found.")

                # ----------------------------------------------
                # STATUS = 3
                # ----------------------------------------------

                try:

                    cursor.execute("""
                        UPDATE tbl_project_folder_download_log
                        SET
                            status = 3,
                            download_token = NULL,
                            download_expiry_datetime = NULL
                        WHERE log_id = ?
                        AND status = 1
                    """, (log_id,))

                    conn.commit()

                    print("Download expired. Status updated to 3.")

                except Exception as db_error:
                    print(f"Error updating expired status: {db_error}")
                continue

            # ==================================================
            # ZIP DOES NOT EXIST BEFORE EXPIRY
            # ==================================================

            if not os.path.exists(zip_file):
                print("ZIP file not found.")
                # ----------------------------------------------
                # STATUS = 4
                # ----------------------------------------------
                try:
                    cursor.execute("""
                        UPDATE tbl_project_folder_download_log
                        SET
                            status = 4,
                            download_token = NULL,
                            download_expiry_datetime = NULL
                        WHERE log_id = ?
                        AND status = 1
                    """, (log_id,))

                    conn.commit()

                    print("ZIP missing. Status updated to 4.")

                except Exception as db_error:
                    print(f"Error updating status to 4: {db_error}")
                continue

            # ==================================================
            # CHECK ZIP FILE ACCESS / SIZE
            # ==================================================
            try:
                file_stats = os.stat(zip_file)

                print(f"ZIP Size     : {file_stats.st_size} bytes")
                print("ZIP file is available for download.")

            except Exception as stat_error:
                print(f"Unable to read ZIP file: {stat_error}")

                # ----------------------------------------------
                # DELETE ZIP
                # ----------------------------------------------

                try:

                    if os.path.exists(zip_file):

                        os.remove(zip_file)

                        print("ZIP deleted after file read error.")

                except Exception as delete_error:

                    print(f"ZIP delete error: {delete_error}")

                # ----------------------------------------------
                # STATUS = 4
                # ----------------------------------------------

                try:

                    cursor.execute("""
                        UPDATE tbl_project_folder_download_log
                        SET
                            status = 4,
                            download_token = NULL,
                            download_expiry_datetime = NULL
                        WHERE log_id = ?
                    """, (log_id,))

                    conn.commit()

                    print("File read error. Status updated to 4.")

                except Exception as db_error:

                    print(f"Error updating status to 4: {db_error}")

                continue

        print("------------------------------------------")
        print("DOWNLOAD FILE CLEANUP COMPLETED")
        print("------------------------------------------")

    except Exception as e:

        print(f"Download cleanup error: {e}")


# Database connection
conn = pyodbc.connect("Driver={SQL Server};"
                      f"Server={os.getenv('DB_HOST')};"
                      f"User_Name={os.getenv('DB_USER')};"
                      f"Password={os.getenv('DB_PASSWORD')};"
                      f"Database={os.getenv('DB_NAME')};"
                      "Trusted_Connection=yes;")
cursor = conn.cursor()

# Fetch the rows where status = 0 from tbl_project_folder_download_log
cursor.execute('''SELECT log_id, user_id, email_id, status
        FROM tbl_project_folder_download_log
        WHERE status = 0
        AND download_token IS NULL;''')

log_rows = cursor.fetchall()  # Fetch all rows at once
if not log_rows:
    print("No rows found with status 0. Exiting.")
else:
    # Loop through each log entry with status = 0
    for log_row in log_rows:
        log_id = log_row.log_id
        user_id = log_row.user_id
        receiver_email = log_row.email_id
        unique_token = str(uuid.uuid4())
        
        print(f"User Id: {user_id}")
        print(f"Email Id: {receiver_email}")


        # First, check the role_id of the user
        cursor.execute('''SELECT role_id, email, name FROM tbl_user WHERE user_id = ?;''', (user_id,))
        user_table_row = cursor.fetchone()
        if user_table_row:
            role_id = user_table_row.role_id
            # receiver_email = user_table_row.email
            # receiver_name = user_table_row.name

        else:
            print(f"No role found for user_id {user_id}. Skipping log_id {log_id}.")
            continue

        # print(f"Receiver Name: {receiver_name}")

        if role_id == 2 or role_id == 3 or role_id == 4 or role_id == 5 or role_id == 8:

            # Execute the query to fetch project and sub-project details
            cursor.execute('''
                SELECT 
                    tbl_project.project_id,
                    tbl_sub_project.sub_project_id,
                    project_name,
                    sub_project_name,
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
                        (
                            tbl_sub_project.sub_project_id IS NOT NULL
                            AND tbl_sub_project.sub_status = 1
                        )
                        OR
                        (
                            tbl_sub_project.sub_project_id IS NULL
                            AND tbl_project.status = 1
                        )
                    );
            ''')

            # Loop through projects and sub-projects
            for second_row in cursor:

                # Determine project/sub-project folder ID
                project_folder = (
                    second_row.project_id
                    if second_row.on_sub_project_available == 0
                    else second_row.sub_project_id
                )

                # Create main project folder
                base_folder_path = (
                    f"fileuploads/Project_Media_Files_Temp/"
                    f"{unique_token}/{project_folder}"
                )

                os.makedirs(base_folder_path, exist_ok=True)

                # Create subfolders
                basic_information_folder = (
                    f"{base_folder_path}/Basic Information"
                )

                clearance_folder = (
                    f"{base_folder_path}/Clearance"
                )

                ut_folder = (
                    f"{base_folder_path}/Under Tendering"
                )

                os.makedirs(basic_information_folder, exist_ok=True)
                os.makedirs(clearance_folder, exist_ok=True)
                os.makedirs(ut_folder, exist_ok=True)

                # --------------------------------------------------
                # Basic Information document
                # --------------------------------------------------

                basic_info_document_name = second_row.document_name

                if basic_info_document_name:

                    document_type = second_row.document_type

                    if second_row.on_sub_project_available == 0:
                        file_path = (
                            f"fileuploads/Project_Documents/"
                            f"{document_type}/mainProject/"
                            f"{basic_info_document_name}"
                        )
                    else:
                        file_path = (
                            f"fileuploads/Project_Documents/"
                            f"{document_type}/subProject/"
                            f"{basic_info_document_name}"
                        )

                    if os.path.exists(file_path):

                        dst = (
                            f"{basic_information_folder}/"
                            f"{basic_info_document_name}"
                        )

                        shutil.copyfile(file_path, dst)

                # --------------------------------------------------
                # Clearance document
                # --------------------------------------------------

                clearance_doc_name = second_row.clearance_document

                if clearance_doc_name:

                    clearance_file_path = (
                        f"fileuploads/Clearance_Document/"
                        f"{clearance_doc_name}"
                    )

                    if os.path.exists(clearance_file_path):

                        clea_dst = (
                            f"{clearance_folder}/"
                            f"{clearance_doc_name}"
                        )

                        shutil.copyfile(
                            clearance_file_path,
                            clea_dst
                        )

                # --------------------------------------------------
                # Under Tendering documents
                # --------------------------------------------------

                accept_folder = [
                    "Technical_Sactioned_Obtained",
                    "Tender_Document_Approved",
                    "Tender_Notice_Issued",
                    "Technical_Evaluation_Completed",
                    "Financial_Evaluation_Completed",
                    "Work_Awarded",
                    "Contract_Agreement_Signed"
                ]

                ut_file_name = (
                    f"{second_row.project_id}.pdf"
                    if second_row.on_sub_project_available == 0
                    else f"{second_row.sub_project_id}.pdf"
                )

                for folder in accept_folder:

                    ut_file_path = (
                        f"fileuploads/Project_Documents/"
                        f"{folder}/{ut_file_name}"
                    )

                    if os.path.exists(ut_file_path):

                        ut_dst = (
                            f"{ut_folder}/{folder}.pdf"
                        )

                        shutil.copyfile(
                            ut_file_path,
                            ut_dst
                        )

            # ======================================================
            # CREATE ZIP
            # ======================================================

            zip_name = (
                f"fileuploads/project-media-files-download/"
                f"{unique_token}"
            )

            temp_folder = (
                f"fileuploads/Project_Media_Files_Temp/"
                f"{unique_token}"
            )

            # No projects found -> nothing to zip
            if not os.path.isdir(temp_folder):
                print("No project files found. Nothing to zip.")
                mark_request_failed(log_id)
                continue

            try:

                shutil.make_archive(zip_name,'zip',temp_folder)

                print(f"Zipped the folder to: {zip_name}.zip")

                # Delete temporary folder after ZIP creation
                if os.path.exists(temp_folder):
                    shutil.rmtree(temp_folder)
                    print(f"Deleted temporary folder: {temp_folder}")

            except Exception as e:

                print("ZIP creation failed:",e)

                if os.path.exists(temp_folder):
                    shutil.rmtree(temp_folder)
                mark_request_failed(log_id)
                continue

            # ======================================================
            # UPDATE DOWNLOAD TOKEN AND EXPIRY
            # ======================================================

            download_expiry = (datetime.now() + timedelta(hours=3))

            cursor.execute('''
                UPDATE tbl_project_folder_download_log
                SET
                    download_token = ?,
                    download_expiry_datetime = ?
                WHERE log_id = ?
                AND status = 0
            ''', (
                unique_token,
                download_expiry,
                log_id
            ))

            conn.commit()

            # ======================================================
            # SEND EMAIL
            # ======================================================

            print(f"Receiver Email: {receiver_email}")
            email_sent = send_email(receiver_email,unique_token)

            # ======================================================
            # EMAIL SUCCESS
            # ======================================================

            if email_sent:
                cursor.execute("""
                    UPDATE tbl_project_folder_download_log
                    SET
                        mail_sent_datetime = CURRENT_TIMESTAMP,
                        status = 1
                    WHERE log_id = ?
                """, (log_id,))

                conn.commit()

                print("Mail sent time updated")
                print(f"ZIP kept for download: {zip_name}.zip")

            else:

                zip_file = f"{zip_name}.zip"

                if os.path.exists(zip_file):
                    os.remove(zip_file)
                    print(f"ZIP deleted because email failed: {zip_file}")
                else:
                    print("ZIP already deleted / not found.")

                cursor.execute("""
                    UPDATE tbl_project_folder_download_log
                    SET
                        status = 4,
                        download_token = NULL,
                        download_expiry_datetime = NULL
                    WHERE log_id = ?
                """, (log_id,))

                conn.commit()

                print("Email failed. ZIP deleted. Status updated to 4.")
        # ==========================================================
        # OTHER ROLES
        # ==========================================================

        else:

            # Get organisation_id
            cursor.execute('''
                SELECT organisation_id
                FROM tbl_user
                WHERE user_id = ?;
            ''', (user_id,))

            org_result = cursor.fetchone()

            if org_result:

                organisation_id = org_result.organisation_id

            else:

                print(
                    f"No organisation found for user_id "
                    f"{user_id}. Skipping log_id {log_id}."
                )

                continue

            # ------------------------------------------------------
            # Fetch organisation projects
            # ------------------------------------------------------

            cursor.execute(f'''
                SELECT
                    tbl_project.project_id,
                    tbl_sub_project.sub_project_id,
                    project_name,
                    sub_project_name,
                    tbl_project.on_sub_project_available,
                    document_type,
                    document_name,
                    clearance_document
                FROM tbl_project
                LEFT JOIN tbl_sub_project
                    ON tbl_sub_project.project_id = tbl_project.project_id
                LEFT JOIN tbl_project_document
                    ON tbl_project.project_id = tbl_project_document.project_id
                    OR tbl_sub_project.sub_project_id =
                       tbl_project_document.sub_project_id
                LEFT JOIN tbl_project_clearances
                    ON tbl_project.project_id =
                       tbl_project_clearances.project_id
                    OR tbl_sub_project.sub_project_id =
                       tbl_project_clearances.sub_project_id
                WHERE
                    (
                        (
                            tbl_sub_project.sub_project_id IS NOT NULL
                            AND tbl_sub_project.sub_status = 1
                        )
                        OR
                        (
                            tbl_sub_project.sub_project_id IS NULL
                            AND tbl_project.status = 1
                        )
                    )
                    AND ISNULL(
                        tbl_sub_project.sub_organisation_id,
                        tbl_project.organisation_id
                    ) = {organisation_id}
            ''')

            # ------------------------------------------------------
            # Create folders and copy files
            # ------------------------------------------------------

            for second_row in cursor:

                project_folder = (
                    second_row.project_id
                    if second_row.on_sub_project_available == 0
                    else second_row.sub_project_id
                )

                base_folder_path = (
                    f"fileuploads/Project_Media_Files_Temp/"
                    f"{unique_token}/{project_folder}"
                )

                os.makedirs(base_folder_path, exist_ok=True)

                basic_information_folder = (f"{base_folder_path}/Basic Information")

                clearance_folder = (f"{base_folder_path}/Clearance")

                ut_folder = (f"{base_folder_path}/Under Tendering")

                os.makedirs(basic_information_folder,exist_ok=True)

                os.makedirs(clearance_folder,exist_ok=True)

                os.makedirs(ut_folder,exist_ok=True)

                # --------------------------------------------------
                # Basic Information
                # --------------------------------------------------

                basic_info_document_name = (second_row.document_name)

                if basic_info_document_name:

                    document_type = (second_row.document_type)

                    if second_row.on_sub_project_available == 0:

                        file_path = (
                            f"fileuploads/Project_Documents/"
                            f"{document_type}/mainProject/"
                            f"{basic_info_document_name}"
                        )

                    else:

                        file_path = (
                            f"fileuploads/Project_Documents/"
                            f"{document_type}/subProject/"
                            f"{basic_info_document_name}"
                        )

                    if os.path.exists(file_path):

                        dst = (
                            f"{basic_information_folder}/"
                            f"{basic_info_document_name}"
                        )

                        shutil.copyfile(
                            file_path,
                            dst
                        )

                # --------------------------------------------------
                # Clearance
                # --------------------------------------------------

                clearance_doc_name = (
                    second_row.clearance_document
                )

                if clearance_doc_name:

                    clearance_file_path = (
                        f"fileuploads/Clearance_Document/"
                        f"{clearance_doc_name}"
                    )

                    if os.path.exists(
                        clearance_file_path
                    ):

                        clea_dst = (
                            f"{clearance_folder}/"
                            f"{clearance_doc_name}"
                        )

                        shutil.copyfile(
                            clearance_file_path,
                            clea_dst
                        )

                # --------------------------------------------------
                # Under Tendering
                # --------------------------------------------------

                accept_folder = [
                    "Technical_Sactioned_Obtained",
                    "Tender_Document_Approved",
                    "Tender_Notice_Issued",
                    "Technical_Evaluation_Completed",
                    "Financial_Evaluation_Completed",
                    "Work_Awarded",
                    "Contract_Agreement_Signed"
                ]

                ut_file_name = (
                    f"{second_row.project_id}.pdf"
                    if second_row.on_sub_project_available == 0
                    else f"{second_row.sub_project_id}.pdf"
                )

                for folder in accept_folder:

                    ut_file_path = (
                        f"fileuploads/Project_Documents/"
                        f"{folder}/{ut_file_name}"
                    )

                    if os.path.exists(ut_file_path):

                        ut_dst = (
                            f"{ut_folder}/{folder}.pdf"
                        )

                        shutil.copyfile(
                            ut_file_path,
                            ut_dst
                        )

            # ======================================================
            # CREATE ZIP
            # ======================================================

            zip_name = (
                f"fileuploads/project-media-files-download/"
                f"{unique_token}"
            )

            temp_folder = (
                f"fileuploads/Project_Media_Files_Temp/"
                f"{unique_token}"
            )

            # No projects found -> nothing to zip
            if not os.path.isdir(temp_folder):
                print("No project files found. Nothing to zip.")
                mark_request_failed(log_id)
                continue

            try:

                shutil.make_archive(
                    zip_name,
                    'zip',
                    temp_folder
                )

                print(
                    f"Zipped the folder to: {zip_name}.zip"
                )

                # Delete temporary folder after ZIP creation
                if os.path.exists(temp_folder):

                    shutil.rmtree(temp_folder)

                    print(
                        f"Deleted temporary folder: {temp_folder}"
                    )

            except Exception as e:

                print("ZIP creation failed:",e)
                if os.path.exists(temp_folder):
                    shutil.rmtree(temp_folder)
                mark_request_failed(log_id)
                continue

            # ======================================================
            # UPDATE TOKEN AND EXPIRY
            # ======================================================

            download_expiry = (datetime.now() + timedelta(hours=3))

            cursor.execute('''
                UPDATE tbl_project_folder_download_log
                SET
                    download_token = ?,
                    download_expiry_datetime = ?
                WHERE log_id = ?
                AND status = 0
            ''', (
                unique_token,
                download_expiry,
                log_id
            ))

            conn.commit()

            # ======================================================
            # SEND EMAIL
            # ======================================================

            print(f"Receiver Email: {receiver_email}")

            email_sent = send_email(receiver_email,unique_token)

            # ======================================================
            # EMAIL SUCCESS
            # ======================================================

            if email_sent:

                cursor.execute("""
                    UPDATE tbl_project_folder_download_log
                    SET
                        mail_sent_datetime = CURRENT_TIMESTAMP,
                        status = 1
                    WHERE log_id = ?
                """, (log_id,))

                conn.commit()

                print("Mail sent time updated")
                print(f"ZIP kept for download: {zip_name}.zip")

            else:

                zip_file = f"{zip_name}.zip"

                if os.path.exists(zip_file):
                    os.remove(zip_file)
                    print(f"ZIP deleted because email failed: {zip_file}")
                else:
                    print("ZIP already deleted / not found.")

                cursor.execute("""
                    UPDATE tbl_project_folder_download_log
                    SET
                        status = 4,
                        download_token = NULL,
                        download_expiry_datetime = NULL
                    WHERE log_id = ?
                """, (log_id,))

                conn.commit()

                print("Email failed. ZIP deleted. Status updated to 4.")
# ==========================================================
# CLEANUP EXPIRED / INVALID DOWNLOAD FILES
# ==========================================================

cleanup_download_files()

# ==========================================================
# CLOSE DATABASE
# ==========================================================


# Close the cursor and connection
cursor.close()
conn.close()
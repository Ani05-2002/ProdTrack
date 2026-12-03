
const db = require("../../config/db");
const recruitmentConfig = require(
    "../../config/recruitmentConfig"
);

const {
    processRecruitmentFileCleanup,
} = require("../../services/recruitmentFileCleanupService");

// ======================================================
// VALIDATE APPLICATION ID
// ======================================================

function isValidApplicationId(value) {
    const applicationId = String(value || "");

    return (
        /^[1-9]\d{0,19}$/.test(applicationId) &&
        BigInt(applicationId) <= 18446744073709551615n
    );
}

// ======================================================
// REUSABLE CANDIDATE DELETION FUNCTION
// ======================================================

const deleteCandidateData = async (
    applicationId,
    { automatic = false } = {}
) => {
    let connection;

    try {
        if (!isValidApplicationId(applicationId)) {
            const error = new Error(
                "Invalid application ID."
            );

            error.statusCode = 400;

            throw error;
        }

        applicationId = String(applicationId);

        // ==================================================
        // START DATABASE TRANSACTION
        // ==================================================

        connection = await db.getConnection();

        await connection.beginTransaction();

        // ==================================================
        // CHECK AND LOCK CANDIDATE APPLICATION
        // ==================================================

        const [applicationRows] =
            await connection.query(
                `
                SELECT
                    application_id,
                    application_ref,
                    candidate_name,
                    form_id,
                    status

                FROM recruitment_application

                WHERE application_id = ?

                FOR UPDATE
                `,
                [applicationId]
            );

        if (applicationRows.length === 0) {
            const error = new Error(
                "Candidate application not found."
            );

            error.statusCode = 404;

            throw error;
        }


// ======================================================
// AUTOMATIC RETENTION SAFETY CHECKS
// ======================================================

if (automatic) {

    const skipDeletion = async (reason) => {
        await connection.rollback();

        return {
            application_id: applicationId,
            skipped: true,
            reason,
            files_queued: 0,
            file_paths: [],
            file_cleanup_pending: false,
        };
    };

    // Check global server configuration.

    if (
        recruitmentConfig.autoCleanupEnabled !== true
    ) {
        return await skipDeletion(
            "Server automatic cleanup is disabled."
        );
    }

    // Lock the recruitment form settings.

    const [retentionRows] =
        await connection.query(
            `
            SELECT
                form_id,
                auto_cleanup_enabled

            FROM recruitment_form

            WHERE form_id = ?

            FOR UPDATE
            `,
            [applicationRows[0].form_id]
        );

    if (
        retentionRows.length === 0 ||
        Number(
            retentionRows[0].auto_cleanup_enabled
        ) !== 1
    ) {
        return await skipDeletion(
            "Automatic cleanup is disabled for this form."
        );
    }

    // Recheck candidate eligibility while locked.

    const [eligibleRows] =
        await connection.query(
            `
            SELECT application_id

            FROM recruitment_application

            WHERE application_id = ?

            AND status <> 'SELECTED'

            AND expires_at IS NOT NULL

            AND expires_at <= NOW()

            FOR UPDATE
            `,
            [applicationId]
        );

    if (eligibleRows.length === 0) {
        return await skipDeletion(
            "Candidate is not eligible for automatic cleanup."
        );
    }
}


        // ==================================================
        // GET UPLOADED DOCUMENT PATHS
        // ==================================================

        const [fileRows] =
            await connection.query(
                `
                SELECT
                    answer_id,
                    file_path

                FROM recruitment_answer

                WHERE application_id = ?

                AND file_path IS NOT NULL

                AND file_path <> ''

                FOR UPDATE
                `,
                [applicationId]
            );

        // Remove duplicate file paths.

        const filePaths = [
            ...new Set(
                fileRows.map(
                    (file) => String(file.file_path)
                )
            ),
        ];

        // ==================================================
        // ADD UPLOADED FILES TO CLEANUP QUEUE
        // ==================================================

        for (const filePath of filePaths) {
            await connection.query(
                `
                INSERT INTO recruitment_file_cleanup
                (
                    file_path,
                    cleanup_status,
                    attempts,
                    last_error
                )

                VALUES (?, 'PENDING', 0, NULL)

                ON DUPLICATE KEY UPDATE
                    cleanup_id = cleanup_id
                `,
                [filePath]
            );
        }

        // ==================================================
        // DELETE CANDIDATE APPLICATION
        // ==================================================

        const [deleteResult] =
            await connection.query(
                `
                DELETE FROM recruitment_application

                WHERE application_id = ?
                `,
                [applicationId]
            );

        if (deleteResult.affectedRows !== 1) {
            throw new Error(
                "Unable to delete candidate application."
            );
        }

        // Submitted answers and interview feedback are
        // automatically deleted through ON DELETE CASCADE.

        // ==================================================
        // COMMIT DATABASE TRANSACTION
        // ==================================================

        await connection.commit();

        // ==================================================
        // RETURN DELETION RESULT
        // ==================================================

        return {
            application_id: applicationId,

            application_ref:
                applicationRows[0].application_ref,

            form_id:
                applicationRows[0].form_id,

            files_queued:
                filePaths.length,

            file_paths:
                filePaths,

            file_cleanup_pending:
                filePaths.length > 0,
        };
    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();

            } catch (rollbackError) {
                console.error(
                    "Candidate deletion rollback error:",
                    rollbackError
                );
            }
        }

        throw error;

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

// ======================================================
// DELETE CANDIDATE APPLICATION API
// ======================================================

const deleteCandidateApplication = async (req, res) => {
    try {
        // ==================================================
        // VALIDATE AUTHENTICATED HR USER
        // ==================================================

        if (!req.user?.id) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        // ==================================================
        // VALIDATE APPLICATION ID
        // ==================================================

        const applicationId = String(
            req.params.applicationId || ""
        );

        if (!isValidApplicationId(applicationId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid application ID.",
            });
        }

        // ==================================================
        // DELETE CANDIDATE DATA
        // ==================================================

        const result = await deleteCandidateData(
            applicationId
        );
        // ==================================================
        // PROCESS UPLOADED FILE CLEANUP
        // ==================================================

        let cleanupResult = null;

        let pendingFiles = result.files_queued;

        if (result.files_queued > 0) {
            try {
                cleanupResult =
                    await processRecruitmentFileCleanup(50);

                // Verify whether this candidate's files
                // are still present in the cleanup queue.

                const [rows] = await db.query(
                    `
            SELECT COUNT(*) AS pending_count

            FROM recruitment_file_cleanup

            WHERE file_path IN (?)
            `,
                    [result.file_paths]
                );

                pendingFiles = Number(
                    rows[0]?.pending_count || 0
                );

            } catch (cleanupError) {
                console.error(
                    "Candidate file cleanup error:",
                    cleanupError
                );
            }
        }
        // ==================================================
        // SUCCESS RESPONSE
        // ==================================================

        return res.status(200).json({
            success: true,

            message:
                pendingFiles > 0
                    ? "Candidate records deleted successfully. Remaining uploaded documents are queued for secure removal."
                    : "Candidate application deleted successfully.",

            application_id:
                result.application_id,

            files_queued:
                result.files_queued,

            files_cleaned:
                result.files_queued - pendingFiles,

            pending_files:
                pendingFiles,

            file_cleanup_pending:
                pendingFiles > 0,
        });
    } catch (error) {
        console.error(
            "Recruitment candidate deletion error:",
            error
        );

        if (error.statusCode === 400) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        if (error.statusCode === 404) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        return res.status(500).json({
            success: false,

            message:
                "Unable to delete candidate application.",
        });
    }
};

// ======================================================
// EXPORT CONTROLLER FUNCTIONS
// ======================================================

module.exports = {
    deleteCandidateApplication,
    deleteCandidateData,
};

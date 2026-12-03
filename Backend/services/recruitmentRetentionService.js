
const db = require("../config/db");

const recruitmentConfig = require(
    "../config/recruitmentConfig"
);

const {
    deleteCandidateData,
} = require(
    "../controllers/HR/recruitmentDeletionController"
);

const {
    processRecruitmentFileCleanup,
} = require("./recruitmentFileCleanupService");

// ======================================================
// RETENTION CLEANUP CONFIGURATION
// ======================================================

const DEFAULT_BATCH_SIZE = 50;

const MAX_BATCH_SIZE = 200;

const LOCK_NAME = "prodtrack_recruitment_retention";

let retentionCleanupRunning = false;

// ======================================================
// GET EXPIRED CANDIDATES
// ======================================================

const getExpiredCandidates = async (
    batchSize = DEFAULT_BATCH_SIZE
) => {

    const safeBatchSize = Math.min(
        MAX_BATCH_SIZE,
        Math.max(
            1,
            Math.floor(
                Number(batchSize) ||
                DEFAULT_BATCH_SIZE
            )
        )
    );

    const [rows] = await db.query(
        `
        SELECT
            CAST(a.application_id AS CHAR)
                AS application_id,

            a.form_id,
            a.status,
            a.expires_at

        FROM recruitment_application a

        INNER JOIN recruitment_form f
            ON a.form_id = f.form_id

        WHERE f.auto_cleanup_enabled = 1

        AND a.expires_at IS NOT NULL

        AND a.expires_at <= NOW()

        AND a.status <> 'SELECTED'

        ORDER BY
            a.expires_at ASC,
            a.application_id ASC

        LIMIT ?
        `,
        [safeBatchSize]
    );

    return rows;
};

// ======================================================
// GET RETENTION CLEANUP SUMMARY
// ======================================================

const getRetentionCleanupSummary = async () => {

    const [rows] = await db.query(
        `
        SELECT
            COUNT(*) AS total_candidates,

            COALESCE(
                SUM(
                    a.expires_at IS NOT NULL
                    AND a.expires_at <= NOW()
                ),
                0
            ) AS expired_candidates,

            COALESCE(
                SUM(
                    a.status = 'SELECTED'
                ),
                0
            ) AS protected_candidates,

            COALESCE(
                SUM(
                    f.auto_cleanup_enabled = 1
                    AND a.status <> 'SELECTED'
                    AND a.expires_at IS NOT NULL
                    AND a.expires_at <= NOW()
                ),
                0
            ) AS eligible_candidates

        FROM recruitment_application a

        INNER JOIN recruitment_form f
            ON a.form_id = f.form_id
        `
    );

    const result = rows[0] || {};

    const serverEnabled =
        recruitmentConfig.autoCleanupEnabled === true;

    return {
        server_cleanup_enabled: serverEnabled,

        total_candidates:
            Number(result.total_candidates || 0),

        expired_candidates:
            Number(result.expired_candidates || 0),

        protected_candidates:
            Number(result.protected_candidates || 0),

        eligible_candidates:
            Number(result.eligible_candidates || 0),

        effective_eligible_candidates:
            serverEnabled
                ? Number(result.eligible_candidates || 0)
                : 0,
    };
};

// ======================================================
// PROCESS AUTOMATIC RETENTION CLEANUP
// ======================================================

const processRecruitmentRetentionCleanup = async (
    batchSize = DEFAULT_BATCH_SIZE
) => {

    const summary = {
        success: true,
        skipped: false,
        processed: 0,
        deleted: 0,
        protected_or_skipped: 0,
        failed: 0,
        files_queued: 0,
        file_cleanup: null,
    };

    // Global safety switch.

    if (
        recruitmentConfig.autoCleanupEnabled !== true
    ) {
        return {
            ...summary,
            skipped: true,
            message:
                "Server automatic recruitment cleanup is disabled.",
        };
    }

    // Prevent same-process overlapping jobs.

    if (retentionCleanupRunning) {
        return {
            ...summary,
            skipped: true,
            message:
                "Recruitment retention cleanup is already running.",
        };
    }

    retentionCleanupRunning = true;

    let lockConnection;
    let lockAcquired = false;

    try {

        // ==============================================
        // ACQUIRE DATABASE LOCK
        // ==============================================

        lockConnection = await db.getConnection();

        const [lockRows] =
            await lockConnection.query(
                `
                SELECT GET_LOCK(?, 0) AS acquired
                `,
                [LOCK_NAME]
            );

        lockAcquired =
            Number(lockRows[0]?.acquired) === 1;

        if (!lockAcquired) {
            return {
                ...summary,
                skipped: true,
                message:
                    "Another retention cleanup job is running or the lock is unavailable.",
            };
        }

        // ==============================================
        // RETRIEVE ELIGIBLE EXPIRED CANDIDATES
        // ==============================================

        const candidates =
            await getExpiredCandidates(batchSize);

        // ==============================================
        // PROCESS CANDIDATES INDIVIDUALLY
        // ==============================================

        for (const candidate of candidates) {

            summary.processed += 1;

            try {

                const result =
                    await deleteCandidateData(
                        candidate.application_id,
                        {
                            automatic: true,
                        }
                    );

                // Eligibility may have changed.

                if (result.skipped) {
                    summary.protected_or_skipped += 1;
                    continue;
                }

                summary.deleted += 1;

                summary.files_queued += Number(
                    result.files_queued || 0
                );

            } catch (error) {

                // Candidate may have been manually deleted.

                if (error.statusCode === 404) {
                    summary.protected_or_skipped += 1;
                    continue;
                }

                summary.failed += 1;

                console.error(
                    "Recruitment retention deletion failed:",
                    {
                        application_id:
                            candidate.application_id,

                        error:
                            error.code ||
                            "Candidate cleanup failed.",
                    }
                );
            }
        }

        // ==============================================
        // CLEAN UP UPLOADED DOCUMENTS
        // ==============================================

        if (summary.files_queued > 0) {

            summary.file_cleanup =
                await processRecruitmentFileCleanup(200);

        }

        summary.success =
            summary.failed === 0 &&
            (
                !summary.file_cleanup ||
                summary.file_cleanup.success === true
            );

        return summary;

    } catch (error) {

        console.error(
            "Recruitment retention cleanup error:",
            error.code || error.message
        );

        return {
            ...summary,
            success: false,
            message:
                "Unable to complete recruitment retention cleanup.",
        };

    } finally {

        // Release database lock.

        if (lockConnection) {

            if (lockAcquired) {

                try {

                    const [releaseRows] =
                        await lockConnection.query(
                            `
                            SELECT RELEASE_LOCK(?)
                                AS released
                            `,
                            [LOCK_NAME]
                        );

                    if (
                        Number(
                            releaseRows[0]?.released
                        ) !== 1
                    ) {
                        lockConnection.destroy();
                        lockConnection = null;
                    }

                } catch (error) {

                    console.error(
                        "Unable to release recruitment cleanup lock:",
                        error.code || error.message
                    );

                    lockConnection.destroy();
                    lockConnection = null;
                }
            }

            if (lockConnection) {
                lockConnection.release();
            }
        }

        retentionCleanupRunning = false;
    }
};

// ======================================================
// EXPORT SERVICE FUNCTIONS
// ======================================================

module.exports = {
    getExpiredCandidates,
    getRetentionCleanupSummary,
    processRecruitmentRetentionCleanup,
};

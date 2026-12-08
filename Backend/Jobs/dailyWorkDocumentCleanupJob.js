
const db = require("../config/db");

const fs = require("node:fs").promises;

const path = require("node:path");
const {
    beginDocumentDeletion
} = require("../utils/dailyWorkDocumentGuard");

const {
    cleanupTemporaryDocuments
} = require("../utils/dailyWorkDocumentTempCleanup");

const {
    cleanupOrphanDocuments
} = require("../utils/dailyWorkDocumentOrphanCleanup");

const {
    UPLOAD_DIR
} = require("../middleware/dailyWorkDocumentUpload");

// ======================================================
// CLEANUP CONFIGURATION
// ======================================================

const CLEANUP_INTERVAL_MINUTES = Number(
    process.env.DAILY_WORK_DOCUMENT_CLEANUP_INTERVAL_MINUTES || 60
);

if (
    !Number.isSafeInteger(CLEANUP_INTERVAL_MINUTES) ||
    CLEANUP_INTERVAL_MINUTES <= 0
) {
    throw new Error("Invalid document cleanup interval.");
}

const MAX_BATCHES = 10;

const LOCK_NAME = "prodtrack.daily_work_documents.cleanup";

let cleanupRunning = false;

// ======================================================
// CLEANUP EXPIRED DAILY WORK DOCUMENTS
// ======================================================

const cleanupExpiredDailyWorkDocuments = async ({
    dryRun = true
} = {}) => {

    if (cleanupRunning) {

        return {
            skipped: true,
            reason: "Cleanup already running."
        };

    }

    cleanupRunning = true;

    let connection;

    let lockAcquired = false;

    const summary = {

        dryRun,

        expiredDocuments: 0,

        deletedFiles: 0,

        missingFiles: 0,

        deletedRecords: 0,

        failedDocuments: 0,

        skippedActiveDocuments: 0
    };

    try {

        connection = await db.getConnection();

        // Prevent multiple backend processes
        // from running cleanup simultaneously.

        const [locks] = await connection.query(
            "SELECT GET_LOCK(?, 0) AS acquired",
            [LOCK_NAME]
        );

        if (Number(locks[0]?.acquired) !== 1) {

            return {
                skipped: true,
                reason: "Another cleanup process is running."
            };

        }

        lockAcquired = true;

        let lastDocumentId = "0";

        // Process expired documents in small batches.

        for (
            let batch = 0;
            batch < MAX_BATCHES;
            batch++
        ) {

            const [documents] = await connection.execute(
                `
                SELECT

                    CAST(d.document_id AS CHAR)
                        AS documentId,

                    d.stored_name AS storedName

                FROM daily_work_documents d

                WHERE d.expires_at_utc <= UTC_TIMESTAMP(3)

                    AND d.document_id > ?

                ORDER BY d.document_id ASC

                LIMIT 100
                `,
                [lastDocumentId]
            );

            if (!documents.length) {
                break;
            }

            for (const document of documents) {

                let releaseDeletion = null;

                lastDocumentId = document.documentId;

                summary.expiredDocuments++;

                try {

                    // Validate the internal UUID filename.

                    if (
                        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                            document.storedName
                        )
                    ) {

                        throw new Error(
                            "Invalid document storage name."
                        );

                    }

                    const filePath = path.join(
                        UPLOAD_DIR,
                        document.storedName
                    );

                    // Dry run does not delete anything.

                    if (dryRun) {
                        continue;
                    }

                    // Do not delete documents during active downloads.

                    releaseDeletion = beginDocumentDeletion(
                        document.storedName
                    );

                    if (!releaseDeletion) {

                        summary.skippedActiveDocuments++;

                        continue;

                    }
                    // ==================================
                    // DELETE PHYSICAL FILE FIRST
                    // ==================================

                    try {

                        await fs.unlink(filePath);

                        summary.deletedFiles++;

                    } catch (error) {

                        if (error.code === "ENOENT") {

                            // File has already been removed.

                            summary.missingFiles++;

                        } else {

                            // Keep metadata if deletion fails.

                            throw error;

                        }

                    }

                    // ==================================
                    // DELETE DATABASE RECORD
                    // ==================================

                    const [result] =
                        await connection.execute(
                            `
                            DELETE FROM daily_work_documents

                            WHERE document_id = ?

                                AND stored_name = ?

                                AND expires_at_utc
                                    <= UTC_TIMESTAMP(3)
                            `,
                            [
                                document.documentId,
                                document.storedName
                            ]
                        );

                    summary.deletedRecords +=
                        result.affectedRows;

                } catch (error) {

                    summary.failedDocuments++;

                    console.error(

                        "[DOCUMENT CLEANUP] Failed document:",

                        document.documentId,

                        error.code || error.message

                    );

                } finally {

                    if (releaseDeletion) {

                        releaseDeletion();

                    }

                }

            }

            if (documents.length < 100) {
                break;
            }

        }

        console.log(
            "[DOCUMENT CLEANUP]",
            summary
        );

        return summary;

    } finally {

        if (connection) {

            let reusableConnection = true;

            if (lockAcquired) {

                try {

                    const [locks] =
                        await connection.query(
                            "SELECT RELEASE_LOCK(?) AS released",
                            [LOCK_NAME]
                        );

                    if (
                        Number(locks[0]?.released) !== 1
                    ) {
                        reusableConnection = false;
                    }

                } catch (error) {

                    reusableConnection = false;

                    console.error(
                        "[DOCUMENT CLEANUP] Lock release failed:",
                        error.code || error.message
                    );

                }

            }

            if (reusableConnection) {

                connection.release();

            } else {

                connection.destroy();

            }

        }

        cleanupRunning = false;

    }

};

// ======================================================
// AUTOMATIC DOCUMENT CLEANUP SCHEDULER
// ======================================================

let cleanupTimer = null;

const startDailyWorkDocumentCleanupJob = () => {

    const enabled =
        String(
            process.env.DAILY_WORK_DOCUMENT_AUTO_CLEANUP || "false"
        ).toLowerCase() === "true";

    if (!enabled) {

        console.log(
            "[DOCUMENT CLEANUP] Automatic cleanup disabled."
        );

        return;

    }

    // Prevent duplicate scheduler registration.

    if (cleanupTimer) {
        return;
    }



    const runCleanup = async () => {

        // Cleanup expired uploaded documents.

        try {

            await cleanupExpiredDailyWorkDocuments({
                dryRun: false
            });

        } catch (error) {

            console.error(
                "[DOCUMENT CLEANUP] Scheduler failed:",
                error.code || error.message
            );

        }

        // Cleanup abandoned temporary uploads.

        try {

            await cleanupTemporaryDocuments({
                dryRun: false
            });

        } catch (error) {

            console.error(
                "[TEMP DOCUMENT CLEANUP] Scheduler failed:",
                error.code || error.message
            );

        }

        // Cleanup orphaned permanent documents.

        try {

            await cleanupOrphanDocuments({
                dryRun: false
            });

        } catch (error) {

            console.error(
                "[ORPHAN DOCUMENT CLEANUP] Scheduler failed:",
                error.code || error.message
            );

        }

    };


    // Run cleanup when the backend starts.

    void runCleanup();

    // Run cleanup at the configured interval.

    cleanupTimer = setInterval(
        runCleanup,
        CLEANUP_INTERVAL_MINUTES * 60 * 1000
    );

    console.log(
        `[DOCUMENT CLEANUP] Automatic cleanup enabled. ` +
        `Interval: ${CLEANUP_INTERVAL_MINUTES} minutes.`
    );

};


// ======================================================
// EXPORTS
// ======================================================

module.exports = {

    cleanupExpiredDailyWorkDocuments,

    CLEANUP_INTERVAL_MINUTES,

    startDailyWorkDocumentCleanupJob

};
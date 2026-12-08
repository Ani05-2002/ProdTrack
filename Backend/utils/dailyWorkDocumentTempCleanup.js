
const fs = require("node:fs").promises;

const path = require("node:path");

const {
    INCOMING_DIR,
    hasActiveDocumentUploads
} = require("../middleware/dailyWorkDocumentUpload");

// ======================================================
// CONFIGURATION
// ======================================================

const TEMP_RETENTION_HOURS = Number(
    process.env.DAILY_WORK_DOCUMENT_TEMP_RETENTION_HOURS || 24
);

if (
    !Number.isSafeInteger(TEMP_RETENTION_HOURS) ||
    TEMP_RETENTION_HOURS <= 0
) {

    throw new Error(
        "Invalid temporary document retention configuration."
    );

}

const MAX_AGE_MS =
    TEMP_RETENTION_HOURS * 60 * 60 * 1000;

const MAX_DELETIONS_PER_RUN = 100;

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cleanupRunning = false;

// ======================================================
// CLEANUP ABANDONED TEMPORARY FILES
// ======================================================

const cleanupTemporaryDocuments = async ({
    dryRun = true
} = {}) => {

    if (cleanupRunning) {

        return {
            skipped: true,
            reason: "Temporary cleanup already running."
        };

    }

    if (hasActiveDocumentUploads()) {

        return {
            skipped: true,
            reason: "Document uploads are currently active."
        };

    }

    cleanupRunning = true;

    const summary = {

        dryRun,

        expiredTemporaryFiles: 0,

        deletedTemporaryFiles: 0,

        releasedBytes: 0,

        failedFiles: 0,

        interruptedByUpload: false

    };

    try {

        const cutoff = Date.now() - MAX_AGE_MS;

        // Read directory entries incrementally.

        const directory = await fs.opendir(
            INCOMING_DIR
        );

        for await (const entry of directory) {

            // Avoid interfering with active uploads.

            if (hasActiveDocumentUploads()) {

                summary.interruptedByUpload = true;

                break;

            }

            if (
                !entry.isFile() ||
                !UUID_PATTERN.test(entry.name)
            ) {

                continue;

            }

            const filePath = path.join(
                INCOMING_DIR,
                entry.name
            );

            try {

                const stats = await fs.lstat(
                    filePath
                );

                // Ignore directories, symbolic links
                // and recently modified files.

                if (
                    !stats.isFile() ||
                    stats.mtimeMs > cutoff
                ) {

                    continue;

                }

                summary.expiredTemporaryFiles++;

                if (dryRun) {

                    continue;

                }

                // Recheck upload activity before deletion.

                if (hasActiveDocumentUploads()) {

                    summary.interruptedByUpload = true;

                    break;

                }

                await fs.unlink(filePath);

                summary.deletedTemporaryFiles++;

                summary.releasedBytes += stats.size;

                if (
                    summary.deletedTemporaryFiles >=
                    MAX_DELETIONS_PER_RUN
                ) {

                    break;

                }

            } catch (error) {

                if (error.code === "ENOENT") {

                    continue;

                }

                summary.failedFiles++;

                console.error(
                    "[TEMP DOCUMENT CLEANUP] File error:",
                    entry.name,
                    error.code || error.message
                );

            }

        }

        console.log(
            "[TEMP DOCUMENT CLEANUP]",
            summary
        );

        return summary;

    } finally {

        cleanupRunning = false;

    }

};

// ======================================================
// EXPORTS
// ======================================================

module.exports = {

    cleanupTemporaryDocuments

};

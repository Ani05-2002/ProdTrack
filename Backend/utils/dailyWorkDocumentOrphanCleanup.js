
const db = require("../config/db");

const fs = require("node:fs").promises;

const path = require("node:path");

const {
    UPLOAD_DIR,
    hasActiveDocumentUploads
} = require("../middleware/dailyWorkDocumentUpload");

const {
    beginDocumentDeletion
} = require("./dailyWorkDocumentGuard");

// ======================================================
// CONFIGURATION
// ======================================================

const ORPHAN_RETENTION_HOURS = Number(
    process.env.DAILY_WORK_DOCUMENT_ORPHAN_RETENTION_HOURS || 24
);

if (
    !Number.isSafeInteger(ORPHAN_RETENTION_HOURS) ||
    ORPHAN_RETENTION_HOURS <= 0
) {

    throw new Error(
        "Invalid orphan document retention configuration."
    );

}

const MAX_AGE_MS =
    ORPHAN_RETENTION_HOURS * 60 * 60 * 1000;

const BATCH_SIZE = 100;

const MAX_DELETIONS_PER_RUN = 100;

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cleanupRunning = false;

// ======================================================
// CLEANUP ORPHANED PERMANENT DOCUMENTS
// ======================================================

const cleanupOrphanDocuments = async ({
    dryRun = true
} = {}) => {

    if (cleanupRunning || hasActiveDocumentUploads()) {

        return {
            skipped: true,
            reason: "Cleanup or document uploads are active."
        };

    }

    cleanupRunning = true;

    const summary = {

        dryRun,

        checkedFiles: 0,

        registeredFiles: 0,

        orphanFiles: 0,

        deletedOrphanFiles: 0,

        releasedBytes: 0,

        failedFiles: 0,

        skippedActiveFiles: 0,

        interruptedByUpload: false

    };

    const cutoff = Date.now() - MAX_AGE_MS;

    // ==================================================
    // PROCESS FILES IN BATCHES
    // ==================================================

    const processBatch = async (files) => {

        if (!files.length) return true;

        if (hasActiveDocumentUploads()) {

            summary.interruptedByUpload = true;

            return false;

        }

        const names = files.map(file => file.name);

        const placeholders = names
            .map(() => "?")
            .join(", ");

        // Verify database records before deleting files.
        // If this query fails, no files in this batch
        // will be deleted.

        const [records] = await db.execute(
            `
            SELECT stored_name AS storedName

            FROM daily_work_documents

            WHERE stored_name IN (${placeholders})
            `,
            names
        );

        const registeredNames = new Set(
            records.map(record =>
                String(record.storedName).toLowerCase()
            )
        );

        for (const file of files) {

            if (hasActiveDocumentUploads()) {

                summary.interruptedByUpload = true;

                return false;

            }

            summary.checkedFiles++;

            if (
                registeredNames.has(
                    file.name.toLowerCase()
                )
            ) {

                summary.registeredFiles++;

                continue;

            }

            summary.orphanFiles++;

            if (dryRun) continue;

            let releaseDeletion = null;

            try {

                releaseDeletion = beginDocumentDeletion(
                    file.name
                );

                if (!releaseDeletion) {

                    summary.skippedActiveFiles++;

                    continue;

                }

                // Recheck physical file information.

                const stats = await fs.lstat(
                    file.filePath
                );

                if (
                    !stats.isFile() ||
                    stats.mtimeMs > cutoff
                ) {

                    continue;

                }

                if (hasActiveDocumentUploads()) {

                    summary.interruptedByUpload = true;

                    return false;

                }

                await fs.unlink(file.filePath);

                summary.deletedOrphanFiles++;

                summary.releasedBytes += stats.size;

                if (
                    summary.deletedOrphanFiles >=
                    MAX_DELETIONS_PER_RUN
                ) {

                    return false;

                }

            } catch (error) {

                if (error.code !== "ENOENT") {

                    summary.failedFiles++;

                    console.error(
                        "[ORPHAN DOCUMENT CLEANUP] File error:",
                        file.name,
                        error.code || error.message
                    );

                }

            } finally {

                if (releaseDeletion) {

                    releaseDeletion();

                }

            }

        }

        return true;

    };

    // ==================================================
    // SCAN PRIVATE DOCUMENT STORAGE
    // ==================================================

    try {

        let batch = [];

        let continueProcessing = true;

        const directory = await fs.opendir(
            UPLOAD_DIR
        );

        for await (const entry of directory) {

            if (hasActiveDocumentUploads()) {

                summary.interruptedByUpload = true;

                continueProcessing = false;

                break;

            }

            // Ignore directories, symbolic links
            // and files without valid UUID names.

            if (
                !entry.isFile() ||
                !UUID_PATTERN.test(entry.name)
            ) {

                continue;

            }

            const filePath = path.join(
                UPLOAD_DIR,
                entry.name
            );

            let stats;

            try {

                stats = await fs.lstat(filePath);

            } catch (error) {

                if (error.code !== "ENOENT") {

                    summary.failedFiles++;

                    console.error(
                        "[ORPHAN DOCUMENT CLEANUP] Scan error:",
                        entry.name,
                        error.code || error.message
                    );

                }

                continue;

            }

            // Only check files older than the grace period.

            if (
                !stats.isFile() ||
                stats.mtimeMs > cutoff
            ) {

                continue;

            }

            batch.push({

                name: entry.name,

                filePath

            });

            if (batch.length >= BATCH_SIZE) {

                continueProcessing =
                    await processBatch(batch);

                batch = [];

                if (!continueProcessing) {

                    break;

                }

            }

        }

        // Process remaining files.

        if (continueProcessing && batch.length) {

            await processBatch(batch);

        }

        console.log(
            "[ORPHAN DOCUMENT CLEANUP]",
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

    cleanupOrphanDocuments

};

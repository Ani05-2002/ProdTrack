
const fs = require("fs").promises;
const path = require("path");

const db = require("../config/db");

const recruitmentConfig = require(
    "../config/recruitmentConfig"
);

// ======================================================
// CLEANUP CONFIGURATION
// ======================================================

const DEFAULT_BATCH_SIZE = 50;

const MAX_BATCH_SIZE = 200;

let cleanupRunning = false;

// ======================================================
// VALIDATE RECRUITMENT FILENAME
// ======================================================

function isValidRecruitmentFilename(filename) {
    if (typeof filename !== "string") {
        return false;
    }

    if (path.basename(filename) !== filename) {
        return false;
    }

    return /^candidate-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(pdf|docx)$/i.test(
        filename
    );
}

// ======================================================
// CHECK WHETHER FILE IS INSIDE UPLOAD DIRECTORY
// ======================================================

function isInsideDirectory(directory, filename) {
    const relative = path.relative(
        directory,
        filename
    );

    return (
        relative !== "" &&
        relative !== ".." &&
        !relative.startsWith(`..${path.sep}`) &&
        !path.isAbsolute(relative)
    );
}

// ======================================================
// CHECK ACTIVE FILE REFERENCES
// ======================================================

async function hasActiveFileReference(filename) {
    const [rows] = await db.query(
        `
        SELECT answer_id

        FROM recruitment_answer

        WHERE file_path = ?

        LIMIT 1
        `,
        [filename]
    );

    return rows.length > 0;
}

// ======================================================
// SECURELY DELETE PHYSICAL RESUME FILE
// ======================================================

async function deletePhysicalFile(filename) {
    // Validate generated recruitment filename.

    if (!isValidRecruitmentFilename(filename)) {
        throw new Error(
            "Invalid recruitment filename."
        );
    }

    // Protect files belonging to active candidates.

    const hasReference =
        await hasActiveFileReference(filename);

    if (hasReference) {
        throw new Error(
            "File is still referenced by an active candidate application."
        );
    }

    // Resolve configured private upload directory.

    const uploadDirectory = path.resolve(
        recruitmentConfig.uploadDirectory
    );

    const realUploadDirectory =
        await fs.realpath(uploadDirectory);

    const directoryStats =
        await fs.stat(realUploadDirectory);

    if (!directoryStats.isDirectory()) {
        throw new Error(
            "Recruitment upload directory is invalid."
        );
    }

    // Construct absolute file path.

    const absoluteFilePath = path.resolve(
        realUploadDirectory,
        filename
    );

    if (
        !isInsideDirectory(
            realUploadDirectory,
            absoluteFilePath
        )
    ) {
        throw new Error(
            "File is outside the recruitment upload directory."
        );
    }

    // Check whether physical file exists.

    let fileStats;

    try {
        fileStats = await fs.lstat(
            absoluteFilePath
        );

    } catch (error) {
        if (error.code === "ENOENT") {
            return {
                deleted: false,
                already_missing: true,
            };
        }

        throw error;
    }

    // Prevent symbolic link deletion.

    if (fileStats.isSymbolicLink()) {
        throw new Error(
            "Symbolic links are not allowed."
        );
    }

    // Only delete regular files.

    if (!fileStats.isFile()) {
        throw new Error(
            "The specified path is not a regular file."
        );
    }

    // Verify the resolved file location.

    const realFilePath = await fs.realpath(
        absoluteFilePath
    );

    if (
        !isInsideDirectory(
            realUploadDirectory,
            realFilePath
        )
    ) {
        throw new Error(
            "Resolved file path is outside the upload directory."
        );
    }

    // Physically remove the resume file.

    try {
        await fs.unlink(absoluteFilePath);

    } catch (error) {
        if (error.code === "ENOENT") {
            return {
                deleted: false,
                already_missing: true,
            };
        }

        throw error;
    }

    return {
        deleted: true,
        already_missing: false,
    };
}

// ======================================================
// REMOVE SUCCESSFUL CLEANUP QUEUE RECORD
// ======================================================

async function removeCleanupRecord(cleanupId) {
    await db.query(
        `
        DELETE FROM recruitment_file_cleanup

        WHERE cleanup_id = ?
        `,
        [cleanupId]
    );
}

// ======================================================
// RECORD FAILED CLEANUP ATTEMPT
// ======================================================

async function recordCleanupFailure(
    cleanupId,
    error
) {
    const errorMessage = String(
        error.code ||
        error.message ||
        "Unknown file cleanup error."
    ).slice(0, 500);

    await db.query(
        `
        UPDATE recruitment_file_cleanup

        SET
            cleanup_status = 'FAILED',
            attempts = LEAST(
                attempts + 1,
                4294967295
            ),
            last_error = ?,
            updated_at = NOW()

        WHERE cleanup_id = ?
        `,
        [
            errorMessage,
            cleanupId,
        ]
    );
}

// ======================================================
// PROCESS FILE CLEANUP QUEUE
// ======================================================

const processRecruitmentFileCleanup = async (
    batchSize = DEFAULT_BATCH_SIZE
) => {
    // Prevent overlapping cleanup jobs
    // within the same Node.js process.

    if (cleanupRunning) {
        return {
            success: true,
            skipped: true,
            message: "File cleanup is already running.",
        };
    }

    cleanupRunning = true;

    const summary = {
        success: true,
        skipped: false,
        processed: 0,
        deleted: 0,
        already_missing: 0,
        failed: 0,
    };

    try {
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

        // Retrieve pending files and failed files
        // eligible for another cleanup attempt.

        const [queueRows] = await db.query(
            `
            SELECT
                CAST(cleanup_id AS CHAR)
                    AS cleanup_id,

                file_path,
                cleanup_status,
                attempts

            FROM recruitment_file_cleanup

            WHERE
                cleanup_status = 'PENDING'

                OR (
                    cleanup_status = 'FAILED'

                    AND updated_at <=
                        DATE_SUB(
                            NOW(),
                            INTERVAL 10 MINUTE
                        )
                )

            ORDER BY
                updated_at ASC,
                cleanup_id ASC

            LIMIT ?
            `,
            [safeBatchSize]
        );

        // Process files individually.

        for (const queueItem of queueRows) {
            summary.processed += 1;

            try {
                const result =
                    await deletePhysicalFile(
                        queueItem.file_path
                    );

                // File was deleted or was already missing.

                await removeCleanupRecord(
                    queueItem.cleanup_id
                );

                if (result.deleted) {
                    summary.deleted += 1;
                }

                if (result.already_missing) {
                    summary.already_missing += 1;
                }

            } catch (error) {
                summary.failed += 1;

                console.error(
                    "Recruitment file cleanup failed:",
                    {
                        cleanup_id:
                            queueItem.cleanup_id,

                        error:
                            error.code ||
                            error.message,
                    }
                );

                try {
                    await recordCleanupFailure(
                        queueItem.cleanup_id,
                        error
                    );

                } catch (updateError) {
                    console.error(
                        "Unable to update cleanup queue:",
                        updateError.code ||
                        updateError.message
                    );
                }
            }
        }

        summary.success = summary.failed === 0;

        return summary;

    } catch (error) {
        console.error(
            "Recruitment file cleanup service error:",
            error
        );

        return {
            ...summary,
            success: false,
            message:
                "Unable to process recruitment file cleanup.",
        };

    } finally {
        cleanupRunning = false;
    }
};

// ======================================================
// GET CLEANUP QUEUE SUMMARY
// ======================================================

const getRecruitmentCleanupSummary = async () => {
    const [rows] = await db.query(
        `
        SELECT
            COUNT(*) AS total_files,

            COALESCE(
                SUM(cleanup_status = 'PENDING'),
                0
            ) AS pending_files,

            COALESCE(
                SUM(cleanup_status = 'FAILED'),
                0
            ) AS failed_files

        FROM recruitment_file_cleanup
        `
    );

    return {
        total_files: Number(
            rows[0]?.total_files || 0
        ),

        pending_files: Number(
            rows[0]?.pending_files || 0
        ),

        failed_files: Number(
            rows[0]?.failed_files || 0
        ),
    };
};

// ======================================================
// EXPORT SERVICE FUNCTIONS
// ======================================================

module.exports = {
    processRecruitmentFileCleanup,
    getRecruitmentCleanupSummary,
};

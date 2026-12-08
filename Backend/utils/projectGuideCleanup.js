
const db = require("../config/db");

const fs = require("node:fs/promises");

const path = require("node:path");

// ======================================================
// GUIDE STORAGE DIRECTORY
// ======================================================

const GUIDE_UPLOAD_DIR = path.resolve(
    __dirname,
    "..",
    "uploads",
    "guides"
);

// ======================================================
// VALIDATE STORED GUIDE PATH
// ======================================================

const getGuideFilename = (storedPath) => {

    const value = String(storedPath || "");

    const match = value.match(
        /^uploads\/guides\/([a-zA-Z0-9][a-zA-Z0-9._-]*\.[pP][dD][fF])$/
    );

    if (!match) {

        throw new Error(
            "Invalid or unsupported guide file path"
        );

    }

    return match[1];

};

// ======================================================
// CLEAN UP DELETED PROJECT GUIDE FILES
// ======================================================

const cleanupProjectGuideFiles = async (
    projectId = null
) => {

    const summary = {
        deleted: 0,
        missing: 0,
        shared: 0,
        failed: 0
    };

    const [records] = await db.execute(
        `
        SELECT
            cleanup_id,
            project_id,
            file_path

        FROM project_guide_cleanup

        ${projectId !== null
            ? "WHERE project_id = ?"
            : ""}

        ORDER BY cleanup_id
        `,
        projectId !== null
            ? [projectId]
            : []
    );

    if (!records.length) {

        return summary;

    }

    // Confirm that the physical guide directory exists.

    const rootInfo = await fs.lstat(
        GUIDE_UPLOAD_DIR
    );

    if (
        !rootInfo.isDirectory() ||
        rootInfo.isSymbolicLink()
    ) {

        throw new Error(
            "Invalid guide storage directory"
        );

    }

    const guideRoot = await fs.realpath(
        GUIDE_UPLOAD_DIR
    );

    for (const record of records) {

        try {

            const filename = getGuideFilename(
                record.file_path
            );

            // Protect files still referenced by
            // any surviving guide version.

            const [references] = await db.query(
                `
                SELECT DISTINCT file_path
                FROM guide_version
                WHERE file_path IS NOT NULL
                  AND TRIM(file_path) <> ''
                `
            );

            const isShared = references.some(
                reference =>
                    getGuideFilename(
                        reference.file_path
                    ).toLowerCase() ===
                    filename.toLowerCase()
            );

            if (isShared) {

                summary.shared++;

            } else {

                const filePath = path.join(
                    guideRoot,
                    filename
                );

                let fileMissing = false;

                try {

                    const info = await fs.lstat(
                        filePath
                    );

                    if (
                        !info.isFile() ||
                        info.isSymbolicLink()
                    ) {

                        throw new Error(
                            "Unsafe guide file"
                        );

                    }

                    await fs.unlink(filePath);

                } catch (error) {

                    if (error.code === "ENOENT") {

                        fileMissing = true;

                    } else {

                        throw error;

                    }

                }

                if (fileMissing) {

                    summary.missing++;

                } else {

                    summary.deleted++;

                }

            }

            // Remove completed cleanup records.

            await db.execute(
                `
                DELETE FROM project_guide_cleanup
                WHERE cleanup_id = ?
                `,
                [record.cleanup_id]
            );

        } catch (error) {

            summary.failed++;

            console.error(
                "Project Guide Cleanup Error:",
                record.cleanup_id,
                error.message
            );

            // Preserve failed records for retry.

            await db.execute(
                `
                UPDATE project_guide_cleanup

                SET last_error = ?

                WHERE cleanup_id = ?
                `,
                [
                    String(error.message).slice(0, 500),
                    record.cleanup_id
                ]
            );

        }

    }

    return summary;

};

module.exports = {
    getGuideFilename,
    cleanupProjectGuideFiles
};

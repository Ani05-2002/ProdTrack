
const db = require("../../config/db");

const recruitmentConfig = require(
    "../../config/recruitmentConfig"
);

// ======================================================
// RETENTION CONFIGURATION
// ======================================================

const ALLOWED_RETENTION_DAYS = [
    30,
    60,
    90,
    180,
    365,
];

// ======================================================
// VALIDATE FORM ID
// ======================================================

function isValidFormId(value) {
    const formId = String(value || "");

    return (
        /^[1-9]\d{0,9}$/.test(formId) &&
        Number(formId) <= 4294967295
    );
}

// ======================================================
// GET RECRUITMENT RETENTION SETTINGS
// ======================================================

const getRetentionSettings = async (req, res) => {
    try {
        const formId = req.params.formId;

        if (!isValidFormId(formId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid recruitment form ID.",
            });
        }

        const [rows] = await db.query(
            `
            SELECT
                form_id,
                title,
                status,
                retention_days,
                auto_cleanup_enabled

            FROM recruitment_form

            WHERE form_id = ?
            `,
            [formId]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Recruitment form not found.",
            });
        }

        const form = rows[0];

        const serverCleanupEnabled =
            recruitmentConfig.autoCleanupEnabled === true;

        const formCleanupEnabled =
            Number(form.auto_cleanup_enabled) === 1;

        return res.status(200).json({
            success: true,

            settings: {
                form_id: form.form_id,

                title: form.title,

                status: form.status,

                retention_days:
                    Number(form.retention_days),

                auto_cleanup_enabled:
                    formCleanupEnabled,

                server_cleanup_enabled:
                    serverCleanupEnabled,

                effective_auto_cleanup:
                    serverCleanupEnabled &&
                    formCleanupEnabled,

                allowed_retention_days:
                    ALLOWED_RETENTION_DAYS,

                preserve_existing_expiry: true,

                exclude_selected_candidates: true,
            },
        });

    } catch (error) {
        console.error(
            "Get recruitment retention settings error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Unable to retrieve retention settings.",
        });
    }
};

// ======================================================
// UPDATE RECRUITMENT RETENTION SETTINGS
// ======================================================

const updateRetentionSettings = async (req, res) => {
    let connection;

    try {
        const formId = req.params.formId;

        if (!isValidFormId(formId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid recruitment form ID.",
            });
        }

        const {
            retention_days,
            auto_cleanup_enabled,
        } = req.body || {};

        // Validate retention period.

        if (
            !Number.isInteger(retention_days) ||
            !ALLOWED_RETENTION_DAYS.includes(
                retention_days
            )
        ) {
            return res.status(400).json({
                success: false,

                message:
                    "Retention period must be 30, 60, 90, 180 or 365 days.",
            });
        }

        // Validate automatic cleanup setting.

        if (
            typeof auto_cleanup_enabled !== "boolean"
        ) {
            return res.status(400).json({
                success: false,

                message:
                    "Automatic cleanup must be true or false.",
            });
        }

        // Start database transaction.

        connection = await db.getConnection();

        await connection.beginTransaction();

        // Verify and lock recruitment form.

        const [formRows] =
            await connection.query(
                `
                SELECT
                    form_id,
                    title,
                    status

                FROM recruitment_form

                WHERE form_id = ?

                FOR UPDATE
                `,
                [formId]
            );

        if (formRows.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,

                message:
                    "Recruitment form not found.",
            });
        }

        // Update retention settings only.
        // Existing application expiry dates remain unchanged.

        await connection.query(
            `
            UPDATE recruitment_form

            SET
                retention_days = ?,
                auto_cleanup_enabled = ?,
                updated_at = NOW()

            WHERE form_id = ?
            `,
            [
                retention_days,

                auto_cleanup_enabled ? 1 : 0,

                formId,
            ]
        );

        await connection.commit();

        const serverCleanupEnabled =
            recruitmentConfig.autoCleanupEnabled === true;

        return res.status(200).json({
            success: true,

            message:
                "Retention settings updated successfully.",

            settings: {
                form_id: formRows[0].form_id,

                title: formRows[0].title,

                status: formRows[0].status,

                retention_days,

                auto_cleanup_enabled,

                server_cleanup_enabled:
                    serverCleanupEnabled,

                effective_auto_cleanup:
                    serverCleanupEnabled &&
                    auto_cleanup_enabled,

                allowed_retention_days:
                    ALLOWED_RETENTION_DAYS,

                preserve_existing_expiry: true,

                exclude_selected_candidates: true,
            },
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();

            } catch (rollbackError) {
                console.error(
                    "Retention settings rollback error:",
                    rollbackError
                );
            }
        }

        console.error(
            "Update recruitment retention settings error:",
            error
        );

        return res.status(500).json({
            success: false,

            message:
                "Unable to update retention settings.",
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

// ======================================================
// EXPORT CONTROLLER FUNCTIONS
// ======================================================

module.exports = {
    getRetentionSettings,
    updateRetentionSettings,
};

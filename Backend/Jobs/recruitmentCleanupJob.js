
const cron = require("node-cron");

const recruitmentConfig = require(
    "../config/recruitmentConfig"
);

const {
    processRecruitmentRetentionCleanup,
} = require("../services/recruitmentRetentionService");

const {
    processRecruitmentFileCleanup,
} = require("../services/recruitmentFileCleanupService");

// ======================================================
// SCHEDULER CONFIGURATION
// ======================================================

const TIMEZONE = "Asia/Kolkata";

let schedulerStarted = false;

// ======================================================
// START RECRUITMENT CLEANUP JOBS
// ======================================================

const startRecruitmentCleanupJobs = () => {

    if (schedulerStarted) {
        return;
    }

    schedulerStarted = true;

    // ==================================================
    // JOB 1: AUTOMATIC EXPIRED CANDIDATE CLEANUP
    // EVERY DAY AT 2:00 AM IST
    // ==================================================

    if (recruitmentConfig.autoCleanupEnabled === true) {

        cron.schedule(
            "0 2 * * *",

            async () => {

                try {

                    console.log(
                        "[Recruitment] Starting daily retention cleanup..."
                    );

                    const result =
                        await processRecruitmentRetentionCleanup(50);

                    console.log(
                        "[Recruitment] Retention cleanup result:",
                        result
                    );

                } catch (error) {

                    console.error(
                        "[Recruitment] Retention cleanup failed:",
                        error.message
                    );

                }

            },

            {
                timezone: TIMEZONE,
                noOverlap: true,
                name: "recruitment-retention-cleanup",
            }
        );

        console.log(
            "[Recruitment] Automatic candidate cleanup scheduled daily at 2:00 AM IST."
        );

    } else {

        console.log(
            "[Recruitment] Automatic candidate deletion is disabled."
        );

    }

    // ==================================================
    // JOB 2: PENDING AND FAILED RESUME FILE CLEANUP
    // EVERY 10 MINUTES
    // ==================================================

    cron.schedule(
        "*/10 * * * *",

        async () => {

            try {

                const result =
                    await processRecruitmentFileCleanup(50);

                // Only log when files were processed
                // or the cleanup operation failed.

                if (
                    result.processed > 0 ||
                    result.success === false
                ) {

                    console.log(
                        "[Recruitment] File cleanup result:",
                        result
                    );

                }

            } catch (error) {

                console.error(
                    "[Recruitment] File cleanup job failed:",
                    error.message
                );

            }

        },

        {
            timezone: TIMEZONE,
            noOverlap: true,
            name: "recruitment-file-cleanup",
        }
    );

    console.log(
        "[Recruitment] Resume file cleanup scheduled every 10 minutes."
    );

};

// ======================================================
// EXPORT SCHEDULER
// ======================================================

module.exports = {
    startRecruitmentCleanupJobs,
};

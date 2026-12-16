
const express = require("express");

const router = express.Router();

const authenticate = require(
    "../middleware/authMiddleware"
);

const {
    getBreakConfiguration,
    saveBreakConfiguration,
    saveBulkBreakConfiguration,
    getBulkExistingBreaks,
    deactivateBulkBreaks,

    getMyTimerStatus,
    startWork,
    stopWork,

    getMyBreaks,
    startBreak,
    endBreak,
    getManageableIndexers,
    getDailyWorkReport,
    getEmployeeWorkHistory,

} = require("../controllers/workTimeController");

// Authentication required.

router.use(authenticate);

// List Indexers available for break management.

router.get(
    "/indexers",
    getManageableIndexers
);
// Daily work and break reports.

router.get(
    "/reports/daily",
    getDailyWorkReport
);
// Individual employee work and break history.

router.get(
    "/reports/employee/:userId",
    getEmployeeWorkHistory
);
// ======================================================
// BREAK CONFIGURATION — MANAGEMENT
// ======================================================

// Bulk break configuration.

router.post(
    "/break-config/bulk",
    saveBulkBreakConfiguration
);

// Get existing break configurations.

router.post(
    "/break-config/bulk/existing",
    getBulkExistingBreaks
);

// Remove selected break configurations.

router.post(
    "/break-config/bulk/deactivate",
    deactivateBulkBreaks
);

router.get(
    "/break-config/:userId",
    getBreakConfiguration
);

router.put(
    "/break-config/:userId",
    saveBreakConfiguration
);

// ======================================================
// WORK TIMER — INDEXER
// ======================================================

router.get("/my/status", getMyTimerStatus);

router.post("/my/start", startWork);

router.post("/my/stop", stopWork);

// ======================================================
// BREAK TIMER — INDEXER
// ======================================================

router.get("/my/breaks", getMyBreaks);

router.post("/my/break/start", startBreak);

router.post("/my/break/end", endBreak);

module.exports = router;

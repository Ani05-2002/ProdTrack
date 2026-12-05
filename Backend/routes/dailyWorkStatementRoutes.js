
const express = require("express");

// Existing authentication middleware.
const authenticate = require(
  "../middleware/authMiddleware"
);

// Existing role permission middleware.
const allowRoles = require(
  "../middleware/roleMiddleware"
);

// Daily Work Statement controller functions.
const {
  getMyStatement,
  saveMyStatement,
  getStatementReports,
  getSubmittedStatement,
} = require(
  "../controllers/dailyWorkStatementController"
);

const router = express.Router();

// ============================================================
// ALL EMPLOYEE ROLES — GET OWN DAILY WORK STATEMENT
// Role permissions are validated inside the controller.
// ============================================================

router.get(
  "/my",
  authenticate,
  getMyStatement
);

// ============================================================
// ALL EMPLOYEE ROLES — SAVE OWN DAILY WORK STATEMENT
// Admin can save drafts but cannot submit statements.
// ============================================================

router.post(
  "/my",
  authenticate,
  saveMyStatement
);
// ============================================================
// MANAGEMENT — DAILY WORK STATEMENT REPORTS
//
// Team Lead: Assigned Indexers.
// Manager: Existing Core Team permissions.
// Administrator: All Indexers.
// ============================================================

router.get(
  "/reports",
  authenticate,
  allowRoles(
    "teamLead",
    "coreTeam",
    "administrator"
  ),
  getStatementReports
);

// ============================================================
// MANAGEMENT — VIEW SUBMITTED WORKBOOK
//
// Opens the Indexer's submitted workbook inside Reports.
// Workbook is displayed using Univer Sheets in read-only mode.
// ============================================================

router.get(
  "/reports/:id",
  authenticate,
  allowRoles(
    "teamLead",
    "coreTeam",
    "administrator"
  ),
  getSubmittedStatement
);

// ============================================================
// EXPORT ROUTER
// ============================================================

module.exports = router;

// Import Express for HR API routes.
const express = require("express");

// Import the existing authentication middleware.
const authenticate = require("../../middleware/authMiddleware");

// Import the existing role authorization middleware.
const allowRoles = require("../../middleware/roleMiddleware");

// Import the HR Our Team controller using the correct relative path.
const { getOurTeam } = require("../../controllers/HR/ourTeamController");

const {
    getHRDashboard,
} = require("../../controllers/HR/dashboardController");
// Import the HR leave approval controller.
// Import all HR leave approval actions.
const {
    getPendingLeaveRequests,
    getReviewedLeaveRequests,
    approveLeaveRequest,
    rejectLeaveRequest,
} = require("../../controllers/HR/leaveApprovalController");

// Create the HR router.
const router = express.Router();
// Require login for all HR routes.
router.use(authenticate);

// HR, Admin and all managers can manage attendance and leave.
const attendanceRoles = allowRoles(
    "hr",
    "administrator",
    "coreTeam"
);

// Attendance dashboard statistics.
router.get(
    "/dashboard",
    attendanceRoles,
    getHRDashboard
);

// Keep the existing Our Team access restricted to HR.
router.get(
    "/our-team",
    allowRoles("hr"),
    getOurTeam
);

// View pending leave requests.
router.get(
    "/leave-requests",
    attendanceRoles,
    getPendingLeaveRequests
);

// View approved and rejected leave history.
router.get(
    "/leave-requests/history",
    attendanceRoles,
    getReviewedLeaveRequests
);

// Approve leave requests.
router.post(
    "/leave-requests/:id/approve",
    attendanceRoles,
    approveLeaveRequest
);

// Reject leave requests.
router.post(
    "/leave-requests/:id/reject",
    attendanceRoles,
    rejectLeaveRequest
);

module.exports = router;
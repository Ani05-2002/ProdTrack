const express = require("express");

// Existing authentication middleware.
const authenticate = require("../middleware/authMiddleware");

// Existing role authorization middleware.
const allowRoles = require("../middleware/roleMiddleware");

const {
    exportRecruitmentCandidates,
} = require("../controllers/HR/recruitmentExportController");

const {
    deleteCandidateApplication,
} = require("../controllers/HR/recruitmentDeletionController");

const {
    getRetentionSettings,
    updateRetentionSettings,
} = require("../controllers/HR/recruitmentRetentionController");

// Recruitment form controller.
const {
    getForms,
    getFormById,
    createForm,
    updateForm,
    publishForm,
    closeForm,
    deleteForm,
} = require("../controllers/HR/recruitmentFormController");

const {
    getApplications,
    getApplicationById,
    viewCandidateDocument,
    updateApplicationStatus,
    markApplicationAsRead,
    saveInterviewFeedback,
    getInterviewDetails,
    getRecruitmentNotificationCount,
} = require("../controllers/HR/recruitmentCandidateController");

const router = express.Router();

// Allow only authenticated HR users.
router.use(authenticate);
router.use(allowRoles("hr"));

// Prevent caching of sensitive recruitment data.
router.use((req, res, next) => {
    res.setHeader(
        "Cache-Control",
        "private, no-store, max-age=0"
    );

    res.setHeader("Pragma", "no-cache");

    res.setHeader(
        "X-Content-Type-Options",
        "nosniff"
    );

    next();
});

// Get all recruitment forms.
router.get("/forms", getForms);

// Get a single form with its questions.
router.get("/forms/:id", getFormById);

// Create a new recruitment form.
router.post("/forms", createForm);

// Update a recruitment form and its questions.
router.put("/forms/:id", updateForm);

// Publish a recruitment form.
router.post("/forms/:id/publish", publishForm);

// Close a recruitment form.
router.post("/forms/:id/close", closeForm);

// ======================================================
// RECRUITMENT DATA RETENTION SETTINGS
// ======================================================

router.get(
    "/forms/:formId/retention",
    getRetentionSettings
);

router.put(
    "/forms/:formId/retention",
    updateRetentionSettings
);

// Delete an eligible recruitment form.
router.delete("/forms/:id", deleteForm);




// ======================================================
// CANDIDATE MANAGEMENT ROUTES — HR ONLY
// ======================================================
// ======================================================
// RECRUITMENT NOTIFICATION COUNT
// ======================================================

router.get(
    "/notifications/count",
    getRecruitmentNotificationCount
);

// Get all candidate applications.
router.get(
    "/applications",
    getApplications
);

// ======================================================
// EXPORT RECRUITMENT CANDIDATES TO EXCEL
// ======================================================

router.get(
    "/applications/export",
    exportRecruitmentCandidates
);

// Get individual candidate details.
router.get(
    "/applications/:applicationId",
    getApplicationById
);

// View candidate resume inside ProdTrack.
router.get(
    "/applications/:applicationId/documents/:answerId/view",
    viewCandidateDocument
);

// Update candidate recruitment status.
router.put(
    "/applications/:applicationId/status",
    updateApplicationStatus
);

// Mark candidate application as read.
router.put(
    "/applications/:applicationId/read",
    markApplicationAsRead
);


// ======================================================
// SINGLE HR INTERVIEW ROUTES
// ======================================================

// Get existing HR interview details.
router.get(
    "/applications/:applicationId/interview",
    getInterviewDetails
);

// Create or update single HR interview feedback.
router.put(
    "/applications/:applicationId/interview",
    saveInterviewFeedback
);

router.delete(
    "/applications/:applicationId",
    deleteCandidateApplication
);
module.exports = router;
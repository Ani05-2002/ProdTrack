
const express = require("express");

const router = express.Router();

const authenticate = require(
    "../middleware/authMiddleware"
);

const {
    receiveDailyWorkDocument
} = require(
    "../middleware/dailyWorkDocumentUpload"
);

const {
    requireDocumentUploader,
    uploadDocument,
    getDocuments,
    getMyDocuments,
    downloadDocument,
    downloadAllDocuments
} = require(
    "../controllers/dailyWorkDocumentController"
);

router.use(authenticate);

// MANAGEMENT DOCUMENT REPORTS

router.get(
    "/",
    getDocuments
);

// PERSONAL UPLOADED DOCUMENTS

router.get(
    "/my",
    getMyDocuments
);

// DOCUMENT UPLOADING

router.post(
    "/upload",
    requireDocumentUploader,
    receiveDailyWorkDocument,
    uploadDocument
);

// BULK ZIP DOWNLOAD

router.get(
    "/download-all",
    downloadAllDocuments
);

// INDIVIDUAL DOWNLOAD

router.get(
    "/:documentId/download",
    downloadDocument
);

module.exports = router;

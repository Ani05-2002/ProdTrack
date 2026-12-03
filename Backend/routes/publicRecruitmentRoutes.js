
const express = require("express");
const multer = require("multer");

const {
  getPublicForm,
  submitApplication,
} = require("../controllers/public/publicRecruitmentController");

const recruitmentUpload = require(
  "../middleware/recruitmentUploadMiddleware"
);

const {
  recruitmentFormLimiter,
  recruitmentSubmitLimiter,
} = require("../middleware/recruitmentRateLimitMiddleware");

const router = express.Router();

// Handle candidate file uploads.
const handleUpload = (req, res, next) => {
  recruitmentUpload.any()(req, res, (error) => {
    if (error) {
      if (error instanceof multer.MulterError) {
        let message = "File upload failed.";

        if (error.code === "LIMIT_FILE_SIZE") {
          message = "Uploaded file exceeds the allowed size.";
        } else if (error.code === "LIMIT_FILE_COUNT") {
          message = "A maximum of 3 files is allowed.";
        } else if (error.code === "LIMIT_UNEXPECTED_FILE") {
          message = "Unexpected file upload.";
        }

        return res.status(400).json({
          success: false,
          message,
        });
      }

      return res.status(error.status || 500).json({
        success: false,
        message: error.status === 400
          ? error.message
          : "Unable to upload files.",
      });
    }

    next();
  });
};

// Public form access without login.
router.get(
  "/:slug",
  recruitmentFormLimiter,
  getPublicForm
);

// Public candidate application submission.
router.post(
  "/:slug/submit",
  recruitmentSubmitLimiter,
  handleUpload,
  submitApplication
);

module.exports = router;

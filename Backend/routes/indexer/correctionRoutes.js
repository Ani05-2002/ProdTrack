const express = require("express");

const authenticate = require(
  "../../middleware/authMiddleware"
);

const allowRoles = require(
  "../../middleware/roleMiddleware"
);

const {
  createCorrectionRequest,
  getMyCorrectionRequests,
  getLockedEntries,
} = require(
  "../../controllers/indexer/correctionController"
);

const router = express.Router();

// Get the user's locked personal daily entries.

router.get(
  "/locked-entries",
  authenticate,
  allowRoles("indexer", "teamLead"),
  getLockedEntries
);

// Get the user's own correction requests.

router.get(
  "/my",
  authenticate,
  allowRoles("indexer", "teamLead"),
  getMyCorrectionRequests
);

// Submit a correction request for a locked personal entry.

router.post(
  "/",
  authenticate,
  allowRoles("indexer", "teamLead"),
  createCorrectionRequest
);

module.exports = router;
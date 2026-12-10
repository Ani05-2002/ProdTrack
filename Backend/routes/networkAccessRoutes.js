const express = require("express");

const authenticate = require(
    "../middleware/authMiddleware"
);

const {
    requireNetworkAdmin,
    getNetworkAccess,
    addNetwork,
    updateNetwork,
    deleteNetwork,
    updateNetworkSettings
} = require(
    "../controllers/networkAccessController"
);

const router = express.Router();

// Authentication required.
router.use(authenticate);

// Administrator access only.
router.use(requireNetworkAdmin);

// Get network settings.
router.get("/", getNetworkAccess);

// Update global network settings.
router.put("/settings", updateNetworkSettings);

// Add authorized network.
router.post("/networks", addNetwork);

// Update authorized network.
router.put("/networks/:networkId", updateNetwork);

// Delete authorized network.
router.delete("/networks/:networkId", deleteNetwork);

module.exports = router;
const express = require("express");

const { rateLimit } = require("express-rate-limit");

const {
  login,
  forgotPassword,
  verifyOtp,
  resendOtp,
} = require("../controllers/authController");

const authenticate = require(
  "../middleware/authMiddleware"
);

const allowRoles = require(
  "../middleware/roleMiddleware"
);

const router = express.Router();

// ============================================================
// LOGIN RATE LIMIT
// ============================================================

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 300,

  standardHeaders: "draft-7",

  legacyHeaders: false,

  message: {
    success: false,
    message:
      "Too many login requests. Please try again later.",
  },
});

// ============================================================
// OTP RATE LIMIT
// ============================================================

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 600,

  standardHeaders: "draft-7",

  legacyHeaders: false,

  message: {
    success: false,
    message:
      "Too many verification requests. Please try again later.",
  },
});

// ============================================================
// AUTHENTICATION ROUTES
// ============================================================

// Normal login and Indexer OTP generation.

router.post(
  "/login",
  loginLimiter,
  login
);

// Verify Indexer OTP.

router.post(
  "/verify-otp",
  otpLimiter,
  verifyOtp
);

// Resend Indexer OTP.

router.post(
  "/resend-otp",
  otpLimiter,
  resendOtp
);

// Forgot password.

router.post(
  "/forgot-password",
  forgotPassword
);

// ============================================================
// EXISTING AUTHENTICATION TEST ROUTES
// ============================================================

router.get(
  "/profile-test",
  authenticate,
  (req, res) => {
    res.json({
      success: true,
      message: "Authentication successful",
      user: req.user,
    });
  }
);

router.get(
  "/indexer-test",
  authenticate,
  allowRoles("indexer"),
  (req, res) => {
    res.json({
      success: true,
      message: "Indexer access granted",
    });
  }
);

router.get(
  "/admin-test",
  authenticate,
  allowRoles("administrator"),
  (req, res) => {
    res.json({
      success: true,
      message: "Administrator access granted",
    });
  }
);

module.exports = router;
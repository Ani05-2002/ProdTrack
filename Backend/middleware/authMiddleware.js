const jwt = require("jsonwebtoken");

const {
  checkNetworkAccess
} = require("../utils/networkAccess");

const authenticate = async (req, res, next) => {
  try {
    if (!process.env.JWT_SECRET) {
      return res.status(500).json({
        success: false,
        message: "Server auth is misconfigured",
      });
    }

    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const token = authHeader.slice(7);

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    const userId = Number(decoded.id);

    if (
      !Number.isSafeInteger(userId) ||
      userId <= 0
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid user session",
      });
    }

    // ==================================================
    // VERIFY ACCOUNT STATUS AND OFFICE NETWORK ACCESS
    // ==================================================

    const networkAccess = await checkNetworkAccess(
      req,
      userId
    );

    if (!networkAccess.allowed) {

      res.set("Cache-Control", "no-store");

      return res.status(
        networkAccess.status
      ).json({
        success: false,
        code: networkAccess.code,
        message: networkAccess.message,
      });
    }

    // Continue existing authenticated request.

    req.user = decoded;

    next();

  } catch (error) {

    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired token",
      });
    }

    console.error("Authentication Error:", error);

    return res.status(500).json({
      success: false,
      message: "Authentication failed",
    });
  }
};

module.exports = authenticate;
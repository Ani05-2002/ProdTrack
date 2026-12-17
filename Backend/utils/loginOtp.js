const crypto = require("crypto");

// ============================================================
// OTP CONFIGURATION
// ============================================================

const readInteger = (name, defaultValue, min, max) => {
  const value = Number(
    process.env[name] || defaultValue
  );

  if (
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(`Invalid OTP configuration: ${name}`);
  }

  return value;
};

const getOtpConfig = () => ({
  expiryMinutes: readInteger(
    "LOGIN_OTP_EXPIRY_MINUTES", 5, 1, 10
  ),

  maxAttempts: readInteger(
    "LOGIN_OTP_MAX_ATTEMPTS", 5, 1, 10
  ),

  resendCooldownSeconds: readInteger(
    "LOGIN_OTP_RESEND_COOLDOWN_SECONDS", 60, 30, 300
  ),

  maxResends: readInteger(
    "LOGIN_OTP_MAX_RESENDS", 3, 0, 5
  ),

  challengeMinutes: readInteger(
    "LOGIN_OTP_CHALLENGE_MINUTES", 20, 10, 30
  ),
});

// ============================================================
// OTP SECRET
// ============================================================

const getOtpSecret = () => {
  const secret = String(
    process.env.LOGIN_OTP_SECRET || ""
  );

  if (!/^[a-fA-F0-9]{64}$/.test(secret)) {
    throw new Error(
      "LOGIN_OTP_SECRET is missing or invalid"
    );
  }

  return Buffer.from(secret, "hex");
};

// ============================================================
// GENERATE SECURE SIX-DIGIT OTP
// ============================================================

const generateOtp = () => {
  return crypto
    .randomInt(0, 1000000)
    .toString()
    .padStart(6, "0");
};

// ============================================================
// GENERATE UNIQUE CHALLENGE ID
// ============================================================

const generateChallengeId = () => {
  return crypto.randomBytes(32).toString("hex");
};

// ============================================================
// PROTECT OTP USING HMAC SHA-256
// ============================================================

const createOtpDigest = ({
  userId,
  challengeId,
  otp,
}) => {
  return crypto
    .createHmac("sha256", getOtpSecret())
    .update(
      JSON.stringify([
        "login-otp",
        String(userId),
        challengeId,
        String(otp),
      ])
    )
    .digest();
};

// ============================================================
// BIND OTP TO CURRENT USER CREDENTIALS
// ============================================================

const createCredentialDigest = (user) => {
  return crypto
    .createHmac("sha256", getOtpSecret())
    .update(
      JSON.stringify([
        "login-credentials",
        String(user.user_id),
        user.email || "",
        user.password_hash || "",
        user.role_code || "",
        user.auth_method || "",
        user.status || "",
        Boolean(user.deleted_at),
      ])
    )
    .digest();
};

// ============================================================
// SECURE DIGEST COMPARISON
// ============================================================

const digestMatches = (storedDigest, newDigest) => {
  if (
    !Buffer.isBuffer(storedDigest) ||
    !Buffer.isBuffer(newDigest) ||
    storedDigest.length !== newDigest.length
  ) {
    return false;
  }

  return crypto.timingSafeEqual(
    storedDigest,
    newDigest
  );
};

// ============================================================
// MASK EMAIL FOR LOGIN SCREEN
// ============================================================

const maskEmail = (email) => {
  const value = String(email || "").trim();

  const separator = value.lastIndexOf("@");

  if (separator <= 0) {
    return "Registered email";
  }

  const username = value.slice(0, separator);
  const domain = value.slice(separator + 1);

  return `${username.charAt(0)}****@${domain}`;
};

// ============================================================
// EXPORT FUNCTIONS
// ============================================================

module.exports = {
  getOtpConfig,
  generateOtp,
  generateChallengeId,
  createOtpDigest,
  createCredentialDigest,
  digestMatches,
  maskEmail,
};
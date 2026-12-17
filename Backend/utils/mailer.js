const nodemailer = require("nodemailer");
const fs = require("fs");
const path = require("path");

// ============================================================
// SMTP CONFIGURATION
// ============================================================

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,

  port: Number(process.env.SMTP_PORT || 587),

  secure:
    String(process.env.SMTP_SECURE) === "true",

  requireTLS: true,

  name: process.env.SMTP_HELO_NAME || undefined,

  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// ============================================================
// ESCAPE HTML VALUES
// ============================================================

const escapeHtml = (value) => {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
};

// ============================================================
// SEND PASSWORD EMAIL
// ============================================================

const sendPasswordEmail = async ({
  name,
  username = "",
  email,
  password,
  passwordSource = "Password Reset",
  subject,
}) => {

  // Load HTML email template

  const templatePath = path.join(
    __dirname,
    "../templates/passwordChanged.html"
  );

  let html = await fs.promises.readFile(
    templatePath,
    "utf8"
  );

  // ==========================================================
  // DATE AND TIME IN IST
  // ==========================================================

  const now = new Date();

  const datePart = now.toLocaleDateString(
    "en-GB",
    {
      day: "2-digit",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    }
  );

  const timePart = now.toLocaleTimeString(
    "en-US",
    {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: "Asia/Kolkata",
    }
  );

  const formattedDate =
    `${datePart}, ${timePart}`;

  const displayUsername =
    username || "Use your registered email";

  // ==========================================================
  // REPLACE HTML TEMPLATE PLACEHOLDERS
  // ==========================================================

  const templateValues = {
    name: name,
    username: displayUsername,
    email: email,
    newPassword: password,
    passwordSource: passwordSource,
    formattedDate: formattedDate,
  };

  html = html.replace(
    /\{\{(name|username|email|newPassword|passwordSource|formattedDate)\}\}/g,
    (_, key) => escapeHtml(templateValues[key])
  );

  // ==========================================================
  // PLAIN TEXT EMAIL
  // ==========================================================

  const plainText = [
    `Dear ${name},`,
    "",
    "Your ProdTrack login credentials are provided below.",
    "",
    `Username: ${displayUsername}`,
    `Password: ${password}`,
    `Registered Email: ${email}`,
    `Account Activity: ${passwordSource}`,
    `Date and Time: ${formattedDate}`,
    "",
    "Access ProdTrack:",
    "https://prod.kavyaconsultancy.com",
    "",
    "Please keep your login credentials confidential.",
    "If you have received an initial or reset password, change it after signing in.",
    "",
    "If you did not expect this email or require assistance,",
    "please contact your administrator.",
    "",
    "Regards,",
    "ProdTrack Support Team",
    "Kavya Consultancy",
    "support@kavyaconsultancy.com",
  ].join("\n");

  // ==========================================================
  // SEND EMAIL
  // ==========================================================

  return transporter.sendMail({
    from:
      process.env.MAIL_FROM ||
      process.env.SMTP_USER,

    to: email,

    subject:
      subject ||
      "Your ProdTrack account details",

    text: plainText,

    html,
  });
};

// ============================================================
// SEND LOGIN OTP EMAIL
// ============================================================

const sendLoginOtpEmail = async ({
  name,
  email,
  otp,
  expiryMinutes = 5,
}) => {

  const otpCode = String(otp);

  if (!email || !/^\d{6}$/.test(otpCode)) {
    throw new Error("Invalid login OTP email parameters");
  }

  // Load the OTP email template.

  const templatePath = path.join(
    __dirname,
    "../templates/loginOtp.html"
  );

  let html = await fs.promises.readFile(
    templatePath,
    "utf8"
  );

  // Replace template placeholders.

  const templateValues = {
    name,
    otp: otpCode,
    expiryMinutes,
  };

  html = html.replace(
    /\{\{(name|otp|expiryMinutes)\}\}/g,
    (_, key) => escapeHtml(templateValues[key])
  );

  // Plain-text version of the OTP email.

  const plainText = [
    `Dear ${name},`,
    "",
    "Please use the following verification code",
    "to complete your ProdTrack login.",
    "",
    `Your One-Time Password: ${otpCode}`,
    "",
    `This code is valid for ${expiryMinutes} minutes.`,
    "",
    "This verification code can only be used once.",
    "Do not share it with anyone.",
    "",
    "If you did not attempt to log in,",
    "please contact your administrator.",
    "",
    "Regards,",
    "ProdTrack Support Team",
    "Kavya Consultancy",
    "support@kavyaconsultancy.com",
  ].join("\n");

  // Send OTP through existing Rediffmail SMTP.

  return transporter.sendMail({
    from:
      process.env.MAIL_FROM ||
      process.env.SMTP_USER,

    to: email,

    subject: "ProdTrack - Login Verification Code",

    text: plainText,

    html,
  });
};

// ============================================================
// EXPORT FUNCTIONS
// ============================================================

module.exports = {
  sendPasswordEmail,
  sendLoginOtpEmail,
};
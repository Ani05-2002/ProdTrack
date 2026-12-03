const path = require("path");

const backendRoot = path.resolve(__dirname, "..");

const positiveInteger = (value, fallback) => {
  const number = Number(value);

  return Number.isSafeInteger(number) && number > 0
    ? number
    : fallback;
};

const publicUrl = (
  process.env.RECRUITMENT_PUBLIC_URL ||
  "http://localhost:5173"
).replace(/\/+$/, "");

const maxFileSizeMB = positiveInteger(
  process.env.RECRUITMENT_MAX_FILE_SIZE_MB,
  5
);

const retentionDays = positiveInteger(
  process.env.RECRUITMENT_RETENTION_DAYS,
  90
);

const autoCleanupEnabled =
  process.env.RECRUITMENT_AUTO_CLEANUP === "true";

const privacyNoticeVersion =
  process.env.RECRUITMENT_PRIVACY_NOTICE_VERSION || "1.0";

const uploadDirectory = path.resolve(
  backendRoot,
  process.env.RECRUITMENT_PRIVATE_UPLOAD_DIR ||
    "private_uploads/recruitment"
);

const questionTypes = [
  "SHORT_TEXT",
  "LONG_TEXT",
  "NUMBER",
  "EMAIL",
  "PHONE",
  "RADIO",
  "CHECKBOX",
  "DROPDOWN",
  "DATE",
  "FILE",
];

const applicationStatuses = [
  "NEW",
  "UNDER_REVIEW",
  "SHORTLISTED",
  "INTERVIEWED",
  "SELECTED",
  "REJECTED",
  "ON_HOLD",
];

module.exports = {
  publicUrl,
  maxFileSizeMB,
  maxFileSizeBytes: maxFileSizeMB * 1024 * 1024,
  retentionDays,
  autoCleanupEnabled,
  privacyNoticeVersion,
  uploadDirectory,
  questionTypes,
  applicationStatuses,
};
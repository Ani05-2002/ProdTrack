
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { randomUUID } = require("crypto");

const recruitmentConfig = require(
  "../config/recruitmentConfig"
);

const uploadDirectory = recruitmentConfig.uploadDirectory;

// Automatically create private recruitment folder.
fs.mkdirSync(uploadDirectory, {
  recursive: true,
  mode: 0o700,
});

// Configure disk storage.
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDirectory);
  },

  filename: (req, file, cb) => {
    const extension = path
      .extname(file.originalname)
      .toLowerCase();

    const filename =
      `candidate-${randomUUID()}${extension}`;

    cb(null, filename);
  },
});

// Allowed resume file types.
const allowedTypes = {
  ".pdf": [
    "application/pdf",
  ],

  ".docx": [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
};

// Validate file extension and MIME type.

// Validate file field name, extension and MIME type.
const fileFilter = (req, file, cb) => {

  // Only accept dynamic recruitment file fields.
  if (
    typeof file.fieldname !== "string" ||
    !/^file_[1-9]\d{0,9}$/.test(file.fieldname)
  ) {
    const error = new Error(
      "Invalid recruitment file upload field."
    );

    error.status = 400;

    return cb(error);
  }

  // Validate question ID range.
  const questionId = Number(
    file.fieldname.slice(5)
  );

  if (
    !Number.isSafeInteger(questionId) ||
    questionId > 4294967295
  ) {
    const error = new Error(
      "Invalid recruitment question ID."
    );

    error.status = 400;

    return cb(error);
  }

  // Validate original filename.
  if (
    typeof file.originalname !== "string" ||
    !file.originalname.trim() ||
    file.originalname.length > 255
  ) {
    const error = new Error(
      "Invalid document filename."
    );

    error.status = 400;

    return cb(error);
  }

  // Validate file extension.
  const extension = path
    .extname(file.originalname)
    .toLowerCase();

  const allowedMimeTypes =
    allowedTypes[extension];

  // Validate extension and MIME type.
  if (
    !allowedMimeTypes ||
    !allowedMimeTypes.includes(file.mimetype)
  ) {
    const error = new Error(
      "Only PDF and DOCX files are allowed."
    );

    error.status = 400;

    return cb(error);
  }

  return cb(null, true);
};


// Configure recruitment upload limits.
const recruitmentUpload = multer({
  storage,
  fileFilter,

  limits: {
    fileSize: recruitmentConfig.maxFileSizeBytes,
    files: 3,
    fields: 100,
    fieldSize: 256 * 1024,
    parts: 103,
  },
});

module.exports = recruitmentUpload;

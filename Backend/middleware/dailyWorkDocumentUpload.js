
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { randomUUID } = require("crypto");

// ======================================================
// CONFIGURATION
// ======================================================

const readPositiveInteger = (key, fallback) => {

    const value = Number(process.env[key] ?? fallback);

    if (!Number.isSafeInteger(value) || value <= 0) {
        throw new Error(`Invalid configuration: ${key}`);
    }

    return value;
};

const UPLOAD_DIR = path.resolve(
    __dirname,
    "..",
    process.env.DAILY_WORK_DOCUMENT_UPLOAD_DIR ||
    "./private_uploads/daily_work_documents"
);

const INCOMING_DIR = path.join(UPLOAD_DIR, ".incoming");

const MAX_FILE_SIZE_MB = readPositiveInteger(
    "DAILY_WORK_DOCUMENT_MAX_FILE_SIZE_MB",
    200
);

const MAX_USER_UPLOADS = readPositiveInteger(
    "DAILY_WORK_DOCUMENT_MAX_CONCURRENT_UPLOADS",
    2
);

const MAX_SERVER_UPLOADS = readPositiveInteger(
    "DAILY_WORK_DOCUMENT_MAX_SERVER_UPLOADS",
    8
);

const MIN_FREE_DISK_MB = readPositiveInteger(
    "DAILY_WORK_DOCUMENT_MIN_FREE_DISK_MB",
    1024
);

const MAX_FILE_BYTES =
    MAX_FILE_SIZE_MB * 1024 * 1024;

// ======================================================
// CREATE PRIVATE STORAGE
// ======================================================

fs.mkdirSync(INCOMING_DIR, {
    recursive: true
});

// ======================================================
// ALLOWED FILE EXTENSIONS
// ======================================================

const ALLOWED_EXTENSIONS = new Set([
    ".pdf",
    ".docx",
    ".xlsx",
    ".jpg",
    ".jpeg",
    ".png",
    ".tif",
    ".tiff"
]);

// ======================================================
// DISK STORAGE
// ======================================================

const storage = multer.diskStorage({

    destination: (req, file, callback) => {

        callback(null, INCOMING_DIR);

    },

    filename: (req, file, callback) => {

        callback(null, randomUUID());

    }

});

// ======================================================
// FILE VALIDATION
// ======================================================

const fileFilter = (req, file, callback) => {

    const extension = path
        .extname(file.originalname)
        .toLowerCase();

    if (!ALLOWED_EXTENSIONS.has(extension)) {

        const error = new Error(
            "This file type is not allowed."
        );

        error.httpStatus = 400;

        return callback(error);

    }

    callback(null, true);

};

// ======================================================
// MULTER CONFIGURATION
// ======================================================

const upload = multer({

    storage,

    defParamCharset: "utf8",

    fileFilter,

    limits: {
        fileSize: MAX_FILE_BYTES + 1,
        files: 1,
        fields: 1,
        fieldSize: 2048,
        parts: 3
    }

}).single("file");

// ======================================================
// CONCURRENT UPLOAD PROTECTION
// ======================================================

const activeUploads = new Map();

let totalActiveUploads = 0;

// ======================================================
// RECEIVE DOCUMENT
// ======================================================

const receiveDailyWorkDocument = async (req, res, next) => {

    const userId = Number(req.user?.id);

    if (!Number.isSafeInteger(userId) || userId <= 0) {

        return res.status(401).json({
            success: false,
            message: "Authentication required."
        });

    }

    const userUploads = activeUploads.get(userId) || 0;

    if (
        userUploads >= MAX_USER_UPLOADS ||
        totalActiveUploads >= MAX_SERVER_UPLOADS
    ) {

        res.set("Retry-After", "5");

        return res.status(429).json({
            success: false,
            message: "Upload queue is busy. Please retry shortly."
        });

    }

    activeUploads.set(userId, userUploads + 1);

    totalActiveUploads++;

    let released = false;

    const release = () => {

        if (released) return;

        released = true;

        const remaining =
            (activeUploads.get(userId) || 1) - 1;

        if (remaining <= 0) {

            activeUploads.delete(userId);

        } else {

            activeUploads.set(userId, remaining);

        }

        totalActiveUploads = Math.max(
            0,
            totalActiveUploads - 1
        );

    };

    res.once("finish", release);
    res.once("close", release);

    try {

        // Check available disk space.

        const disk = await fs.promises.statfs(
            INCOMING_DIR,
            { bigint: true }
        );

        const availableBytes =
            disk.bavail * disk.bsize;

        const requiredBytes =
            BigInt(MIN_FREE_DISK_MB) *
            1024n * 1024n +
            BigInt(MAX_FILE_BYTES) *
            BigInt(totalActiveUploads);

        if (res.destroyed) {
            release();
            return;
        }

        if (availableBytes < requiredBytes) {

            return res.status(507).json({
                success: false,
                message: "Insufficient server storage. Contact administrator."
            });

        }

        // Stream the file directly to disk.

        upload(req, res, (error) => {

            if (error) {

                if (error.code === "LIMIT_FILE_SIZE") {

                    return res.status(413).json({
                        success: false,
                        message: `Maximum file size is ${MAX_FILE_SIZE_MB} MB.`
                    });

                }

                if (error instanceof multer.MulterError) {

                    return res.status(400).json({
                        success: false,
                        message: "Invalid file upload request."
                    });

                }

                if (error.httpStatus) {

                    return res.status(error.httpStatus).json({
                        success: false,
                        message: error.message
                    });

                }

                console.error(
                    "Document upload error:",
                    error.code || error.name
                );

                return res.status(500).json({
                    success: false,
                    message: "Unable to upload document."
                });

            }

            if (!req.file) {

                return res.status(400).json({
                    success: false,
                    message: "Please select a document."
                });

            }

            next();

        });

    } catch (error) {

        console.error(
            "Document storage error:",
            error.code || error.name
        );

        return res.status(500).json({
            success: false,
            message: "Unable to verify document storage."
        });

    }

};

// ======================================================
// EXPORTS
// ======================================================

// ======================================================
// CHECK ACTIVE DOCUMENT UPLOADS
// ======================================================

const hasActiveDocumentUploads = () => {

    return totalActiveUploads > 0;

};

// ======================================================
// EXPORTS
// ======================================================

module.exports = {

    receiveDailyWorkDocument,

    UPLOAD_DIR,

    INCOMING_DIR,

    MAX_FILE_SIZE_MB,

    ALLOWED_EXTENSIONS,

    hasActiveDocumentUploads

};

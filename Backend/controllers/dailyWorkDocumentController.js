
const db = require("../config/db");

const fs = require("fs").promises;
const path = require("path");

const {
    UPLOAD_DIR,
    INCOMING_DIR,
    MAX_FILE_SIZE_MB
} = require("../middleware/dailyWorkDocumentUpload");
const archiver = require("archiver");

const { createReadStream } = require("node:fs");

const { pipeline } = require("node:stream/promises");

const { once } = require("node:events");
const {
    holdDocumentsForDownload
} = require("../utils/dailyWorkDocumentGuard");

// ======================================================
// CONFIGURATION
// ======================================================

const RETENTION_DAYS = Number(
    process.env.DAILY_WORK_DOCUMENT_RETENTION_DAYS || 7
);

const MAX_FILE_BYTES =
    MAX_FILE_SIZE_MB * 1024 * 1024;

if (
    !Number.isSafeInteger(RETENTION_DAYS) ||
    RETENTION_DAYS <= 0
) {
    throw new Error("Invalid document retention configuration.");
}

// ======================================================
// ALLOWED FILE TYPES
// ======================================================

const ALLOWED_FILE_TYPES = {

    ".pdf": ["pdf"],

    ".docx": ["docx"],

    ".xlsx": ["xlsx"],

    ".jpg": ["jpg"],

    ".jpeg": ["jpg", "jpeg"],

    ".png": ["png"],

    ".tif": ["tif", "tiff"],

    ".tiff": ["tif", "tiff"]

};

// ======================================================
// ERROR HANDLING
// ======================================================

const fail = (status, message) => {

    const error = new Error(message);

    error.httpStatus = status;

    throw error;

};

const handleError = (res, error) => {

    if (res.destroyed || res.headersSent) {
        return;
    }

    if (error.httpStatus) {

        return res.status(error.httpStatus).json({
            success: false,
            message: error.message
        });

    }

    console.error(
        "Daily Work Document Error:",
        error.code || error.name
    );

    return res.status(500).json({
        success: false,
        message: "Unable to process document request."
    });

};

// ======================================================
// GET AUTHENTICATED USER
// ======================================================

const getActor = async (req) => {

    const userId = Number(req.user?.id);

    if (
        !Number.isSafeInteger(userId) ||
        userId <= 0
    ) {
        fail(401, "Authentication required.");
    }

    const [users] = await db.execute(
        `
        SELECT
            u.user_id,
            u.emp_code,
            u.full_name,
            u.team_lead_id,
            u.status,
            CASE LOWER(TRIM(r.code))
    WHEN 'administrator' THEN 'admin'
    WHEN 'team_lead' THEN 'lead'
    WHEN 'teamlead' THEN 'lead'
    ELSE LOWER(TRIM(r.code))
END AS role_code

        FROM users u

        JOIN role r
            ON r.role_id = u.role_id

        WHERE u.user_id = ?

        LIMIT 1
        `,
        [userId]
    );

    if (
        !users.length ||
        users[0].status !== "active"
    ) {
        fail(403, "Your account is not active.");
    }

    return users[0];

};


const DOCUMENT_UPLOAD_ROLES = new Set([
    "indexer",
    "lead",
    "assistant_manager",
    "manager",
    "operations_manager"
]);

const DOCUMENT_MANAGER_ROLES = new Set([
    "assistant_manager",
    "manager",
    "operations_manager"
]);

// ======================================================
// INDEXER UPLOAD PERMISSION
// RUN BEFORE MULTER
// ======================================================

const requireDocumentUploader = async (
    req,
    res,
    next
) => {

    try {

        const actor = await getActor(req);

        if (!DOCUMENT_UPLOAD_ROLES.has(actor.role_code)) {

            fail(
                403,
                "You are not authorized to upload daily work documents."
            );

        }

        req.documentActor = actor;

        next();

    } catch (error) {

        return handleError(res, error);

    }

};

// ======================================================
// REMOVE FAILED UPLOAD FILE
// ======================================================

const removeFile = async (filePath) => {

    if (!filePath) return;

    try {

        await fs.unlink(filePath);

    } catch (error) {

        if (error.code !== "ENOENT") {

            console.error(
                "Document cleanup error:",
                error.code || error.name
            );

        }

    }

};

// ======================================================
// VALIDATE ORIGINAL FILENAME
// ======================================================

const validateOriginalName = (name) => {

    if (
        typeof name !== "string" ||
        !name.trim() ||
        Array.from(name).length > 255 ||
        /[\/\\\x00-\x1F\x7F]/.test(name) ||
        name === "." ||
        name === ".."
    ) {

        fail(
            400,
            "Invalid document filename."
        );

    }

    const extension = path
        .extname(name)
        .toLowerCase();

    if (
        !Object.hasOwn(
            ALLOWED_FILE_TYPES,
            extension
        )
    ) {

        fail(
            415,
            "This document format is not allowed."
        );

    }

    // Return the original name without renaming it.

    return {
        originalName: name,
        extension
    };

};

// ======================================================
// VALIDATE ACTUAL FILE CONTENT
// ======================================================

const validateFileContent = async (
    filePath,
    extension
) => {

    // Dynamic import because file-type is an ESM package.

    const { fileTypeFromFile } = await import(
        "file-type"
    );

    let detectedType;

    try {

        detectedType = await fileTypeFromFile(
            filePath
        );

    } catch (error) {

        console.error(
            "Document validation error:",
            error.code || error.name
        );

        fail(
            415,
            "The document could not be validated."
        );

    }

    const allowedTypes =
        ALLOWED_FILE_TYPES[extension];

    if (
        !detectedType ||
        !allowedTypes.includes(detectedType.ext)
    ) {

        fail(
            415,
            "The document content does not match its file extension."
        );

    }

    return detectedType.mime;

};

// ======================================================
// UPLOAD DAILY WORK DOCUMENT
// ======================================================

const uploadDocument = async (req, res) => {

    let temporaryPath = null;

    let finalPath = null;

    let databaseSaved = false;

    let insertAttempted = false;

    res.set("Cache-Control", "no-store");

    try {

        const file = req.file;

        if (!file) {
            fail(400, "Please select a document.");
        }

        // Verify the internally generated storage name.

        const storedName = file.filename;

        if (
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                storedName
            )
        ) {

            fail(400, "Invalid internal filename.");

        }

        temporaryPath = path.join(
            INCOMING_DIR,
            storedName
        );

        // Verify permission again before saving.

        const actor = await getActor(req);

        if (!DOCUMENT_UPLOAD_ROLES.has(actor.role_code)) {

            fail(
                403,
                "You are not authorized to upload daily work documents."
            );
        }

        if (req.aborted || res.destroyed) {

            fail(400, "Upload cancelled.");

        }

        // Verify actual file size on disk.

        const stats = await fs.stat(
            temporaryPath
        );

        if (
            !stats.isFile() ||
            stats.size <= 0
        ) {

            fail(
                400,
                "Empty or invalid documents are not allowed."
            );

        }

        if (stats.size > MAX_FILE_BYTES) {

            fail(
                413,
                `Maximum file size is ${MAX_FILE_SIZE_MB} MB.`
            );

        }

        // Preserve original filename and extension.

        const {
            originalName,
            extension
        } = validateOriginalName(
            file.originalname
        );

        // Detect file type from actual file content.

        const mimeType = await validateFileContent(
            temporaryPath,
            extension
        );

        if (req.aborted || res.destroyed) {

            fail(400, "Upload cancelled.");

        }

        // Move the validated document into private storage.

        const destination = path.join(
            UPLOAD_DIR,
            storedName
        );

        await fs.rename(
            temporaryPath,
            destination
        );

        finalPath = destination;

        // Save metadata only in the existing database.
        // Recheck the user's role and active status
        // inside the INSERT statement.

        insertAttempted = true;

        const [result] = await db.execute(
            `
            INSERT INTO daily_work_documents (

                user_id,
                uploader_role,
                employee_code,
                employee_name,
                original_name,
                stored_name,
                file_size,
                mime_type,
                work_date,
                uploaded_at_utc,
                expires_at_utc

            )

            SELECT

                u.user_id,
                CASE LOWER(TRIM(r.code))
                WHEN 'team_lead' THEN 'lead'
                WHEN 'teamlead' THEN 'lead'
                ELSE LOWER(TRIM(r.code))
                END,
                u.emp_code,
                u.full_name,
                ?,
                ?,
                ?,
                ?,

                DATE(
                    DATE_ADD(
                        UTC_TIMESTAMP(3),
                        INTERVAL 330 MINUTE
                    )
                ),

                UTC_TIMESTAMP(3),

                DATE_ADD(
                    UTC_TIMESTAMP(3),
                    INTERVAL ? DAY
                )

            FROM users u

            JOIN role r
                ON r.role_id = u.role_id

            WHERE u.user_id = ?
                AND u.status = 'active'
               AND LOWER(TRIM(r.code)) IN (
                    'indexer',
                    'lead',
                    'team_lead',
                    'teamlead',
                    'assistant_manager',
                    'manager',
                    'operations_manager'
                )
            `,
            [
                originalName,
                storedName,
                stats.size,
                mimeType,
                RETENTION_DAYS,
                actor.user_id
            ]
        );

        if (result.affectedRows !== 1) {

            insertAttempted = false;

            fail(
                403,
                "You are no longer authorized to upload documents."
            );

        }

        databaseSaved = true;

        return res.status(201).json({

            success: true,

            message: "Document uploaded successfully.",

            document: {

                documentId: String(
                    result.insertId
                ),

                originalName,

                fileSize: stats.size,

                mimeType,

                retentionDays: RETENTION_DAYS

            }

        });

    } catch (error) {

        if (!databaseSaved) {

            await removeFile(temporaryPath);

            if (!insertAttempted) {

                await removeFile(finalPath);

            } else if (finalPath) {

                // Check whether MySQL saved the metadata
                // before removing the physical file.

                try {

                    const [records] = await db.execute(
                        `
                        SELECT document_id

                        FROM daily_work_documents

                        WHERE stored_name = ?

                        LIMIT 1
                        `,
                        [path.basename(finalPath)]
                    );

                    if (!records.length) {

                        await removeFile(finalPath);

                    }

                } catch (cleanupError) {

                    // Keep the file for later orphan cleanup
                    // if database state cannot be verified.

                    console.error(
                        "Document reconciliation required:",
                        path.basename(finalPath)
                    );

                }

            }

        }

        return handleError(res, error);

    }

};


// ======================================================
// DOCUMENT MANAGEMENT ROLES
// ======================================================

const DOCUMENT_MANAGEMENT_ROLES = new Set([
    "admin",
    "lead",
    "manager",
    "assistant_manager",
    "operations_manager"
]);

// ======================================================
// BUILD DOCUMENT ACCESS PERMISSIONS
// ======================================================

const buildDocumentScope = (actor) => {

    const conditions = [
        "d.expires_at_utc > UTC_TIMESTAMP(3)"
    ];

    const params = [];

    // Administrator can access documents
    // uploaded by all authorized roles.

    if (actor.role_code === "admin") {

        return {
            conditions,
            params
        };

    }

    // Team Lead can access only documents
    // uploaded by their assigned Indexers.

    if (actor.role_code === "lead") {

        conditions.push(
            "LOWER(TRIM(d.uploader_role)) = 'indexer'"
        );

        conditions.push(`
            EXISTS (
                SELECT 1
                FROM users employee
                WHERE employee.user_id = d.user_id
                AND employee.team_lead_id = ?
            )
        `);

        params.push(actor.user_id);

        return {
            conditions,
            params
        };

    }

    // All managers can access Indexer and Team Lead documents.

    if (DOCUMENT_MANAGER_ROLES.has(actor.role_code)) {

        conditions.push(
            "LOWER(TRIM(d.uploader_role)) IN ('indexer', 'lead', 'team_lead', 'teamlead')"
        );

        return {
            conditions,
            params
        };

    }

    // Indexers, HR and unauthorized roles
    // cannot access management document reports.

    fail(
        403,
        "You are not authorized to access document reports."
    );

};


// ======================================================
// GET UPLOADED DOCUMENTS
// ======================================================

// ======================================================
// BUILD COMMON DOCUMENT FILTERS
// ======================================================

const buildDocumentFilters = (
    req,
    actor,
    ownOnly = false
) => {

    if (
        ownOnly &&
        !DOCUMENT_UPLOAD_ROLES.has(actor.role_code)
    ) {

        fail(
            403,
            "You are not authorized to access personal documents."
        );

    }

    const {
        conditions,
        params
    } = ownOnly

            ? {
                conditions: [
                    "d.expires_at_utc > UTC_TIMESTAMP(3)",
                    "d.user_id = ?"
                ],
                params: [actor.user_id]
            }

            : buildDocumentScope(actor);

    // ==============================================
    // DATE FILTER
    // ==============================================

    const workDate = String(
        req.query.date || ""
    ).trim();

    if (workDate) {

        if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) {

            fail(400, "Invalid document date.");

        }

        const parsedDate = new Date(
            `${workDate}T00:00:00Z`
        );

        if (
            Number.isNaN(parsedDate.getTime()) ||
            parsedDate.toISOString().slice(0, 10)
            !== workDate
        ) {

            fail(400, "Invalid document date.");

        }

        conditions.push("d.work_date = ?");

        params.push(workDate);

    }

    // ==============================================
    // EMPLOYEE FILTER
    // ==============================================

    if (req.query.userId !== undefined) {

        const userId = Number(req.query.userId);

        if (
            !Number.isSafeInteger(userId) ||
            userId <= 0 ||
            userId > 4294967295
        ) {

            fail(400, "Invalid employee ID.");

        }

        conditions.push("d.user_id = ?");

        params.push(userId);

    }

    // ==============================================
    // SEARCH FILTER
    // ==============================================

    const search = String(
        req.query.search || ""
    ).trim();

    if (search.length > 150) {

        fail(400, "Search text is too long.");

    }

    if (search) {

        conditions.push(`
            (
                LOCATE(?, d.original_name) > 0

                OR LOCATE(?, d.employee_name) > 0

                OR LOCATE(
                    ?,
                    COALESCE(d.employee_code, '')
                ) > 0
            )
        `);

        params.push(
            search,
            search,
            search
        );

    }

    return {
        conditions,
        params
    };

};

// ======================================================
// GET UPLOADED DOCUMENTS
// ======================================================

const listDocuments = async (
    req,
    res,
    ownOnly = false
) => {

    res.set("Cache-Control", "no-store");

    try {

        const actor = await getActor(req);

        // Reuse common document access and filters.

        const {
            conditions,
            params
        } = buildDocumentFilters(
            req,
            actor,
            ownOnly
        );

        // ==============================================
        // PAGINATION
        // ==============================================

        const page = Number(
            req.query.page || 1
        );

        const pageSize = Number(
            req.query.pageSize || 10
        );

        if (
            !Number.isSafeInteger(page) ||
            page < 1 ||
            page > 100000
        ) {

            fail(400, "Invalid page number.");

        }

        if (
            !Number.isSafeInteger(pageSize) ||
            pageSize < 1 ||
            pageSize > 100
        ) {

            fail(400, "Invalid page size.");

        }

        const offset =
            (page - 1) * pageSize;

        const whereClause =
            conditions.join(" AND ");

        // ==============================================
        // FETCH DOCUMENT METADATA ONLY
        // ==============================================

        const [records] = await db.execute(
            `
            SELECT

                CAST(d.document_id AS CHAR)
                    AS documentId,

                d.user_id AS userId,

                d.employee_code AS employeeCode,

                d.employee_name AS employeeName,

                d.original_name AS originalName,

                d.file_size AS fileSize,

                d.mime_type AS mimeType,

                DATE_FORMAT(
                    d.work_date,
                    '%Y-%m-%d'
                ) AS workDate,

                DATE_FORMAT(
                    d.uploaded_at_utc,
                    '%Y-%m-%dT%H:%i:%sZ'
                ) AS uploadedAtUtc,

                DATE_FORMAT(
                    d.expires_at_utc,
                    '%Y-%m-%dT%H:%i:%sZ'
                ) AS expiresAtUtc

            FROM daily_work_documents d

            WHERE ${whereClause}

            ORDER BY d.document_id DESC

            LIMIT ? OFFSET ?
            `,
            [
                ...params,
                String(pageSize + 1),
                String(offset)
            ]
        );

        const hasMore =
            records.length > pageSize;

        const documents = records
            .slice(0, pageSize)
            .map(document => ({

                ...document,

                fileSize: Number(
                    document.fileSize
                )

            }));

        return res.status(200).json({

            success: true,

            page,

            pageSize,

            hasMore,

            documents

        });

    } catch (error) {

        return handleError(res, error);

    }

};

// ======================================================
// MANAGEMENT AND PERSONAL DOCUMENT LISTS
// ======================================================

const getDocuments = (req, res) =>
    listDocuments(req, res, false);

const getMyDocuments = (req, res) =>
    listDocuments(req, res, true);

// ======================================================
// FIND AUTHORIZED DOCUMENT
// ======================================================

const findAccessibleDocument = async (
    req,
    documentId
) => {

    const actor = await getActor(req);

    const {
        conditions,
        params
    } = buildDocumentScope(actor);

    const id = String(documentId || "");

    if (
        !/^[1-9]\d{0,19}$/.test(id) ||
        BigInt(id) > 18446744073709551615n
    ) {

        fail(400, "Invalid document ID.");

    }

    conditions.push("d.document_id = ?");

    params.push(id);

    const [records] = await db.execute(
        `
        SELECT

            CAST(d.document_id AS CHAR)
                AS documentId,

            d.original_name AS originalName,

            d.stored_name AS storedName,

            d.file_size AS fileSize,

            d.mime_type AS mimeType

        FROM daily_work_documents d

        WHERE ${conditions.join(" AND ")}

        LIMIT 1
        `,
        params
    );

    if (!records.length) {

        fail(
            404,
            "Document not found, expired or unavailable."
        );

    }

    return records[0];

};

// ======================================================
// DOWNLOAD INDIVIDUAL DOCUMENT
// ======================================================

const downloadDocument = async (req, res) => {

    let releaseDownload = null;

    res.set("Cache-Control", "no-store");
    try {

        // Verify role and document access.

        const document = await findAccessibleDocument(
            req,
            req.params.documentId
        );

        // Validate internal storage filename.

        if (
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                document.storedName
            )
        ) {

            fail(
                500,
                "Invalid document storage information."
            );

        }

        const filePath = path.join(
            UPLOAD_DIR,
            document.storedName
        );

        // Protect the document during downloading.

        releaseDownload = holdDocumentsForDownload([
            document.storedName
        ]);

        if (!releaseDownload) {

            fail(
                409,
                "Document is currently being removed."
            );

        }

        res.once("finish", releaseDownload);

        res.once("close", releaseDownload);

        if (res.destroyed) {

            releaseDownload();

            return;

        }

        // Verify that the physical file exists.

        let stats;

        try {

            stats = await fs.stat(filePath);

        } catch (error) {

            if (error.code === "ENOENT") {

                fail(
                    404,
                    "Document file is no longer available."
                );

            }

            throw error;

        }

        if (!stats.isFile()) {

            fail(
                404,
                "Document file is no longer available."
            );

        }

        // Stream the document directly from disk.
        // Preserve the exact original filename.

        if (res.destroyed) {

            releaseDownload();

            return;

        }

        return res.download(
            filePath,
            document.originalName,
            {
                headers: {
                    "Cache-Control": "no-store",
                    "X-Content-Type-Options": "nosniff",
                    "Content-Type": "application/octet-stream"
                }
            },
            (error) => {

                if (!error) return;

                console.error(
                    "Document download error:",
                    error.code || error.name
                );

                if (res.destroyed) return;

                if (res.headersSent) {

                    res.destroy();

                    return;

                }

                res.removeHeader("Content-Disposition");

                if (
                    error.code === "ENOENT" ||
                    error.status === 404
                ) {

                    return res.status(404).json({
                        success: false,
                        message: "Document file is no longer available."
                    });

                }

                return res.status(500).json({
                    success: false,
                    message: "Unable to download document."
                });

            }
        );

    } catch (error) {

        if (releaseDownload) {

            releaseDownload();

        }

        return handleError(res, error);

    }
};


// ======================================================
// BULK DOWNLOAD CONFIGURATION
// ======================================================

const MAX_BULK_DOWNLOADS = Number(
    process.env.DAILY_WORK_DOCUMENT_MAX_BULK_DOWNLOADS || 1
);

if (
    !Number.isSafeInteger(MAX_BULK_DOWNLOADS) ||
    MAX_BULK_DOWNLOADS <= 0
) {
    throw new Error("Invalid bulk download configuration.");
}

let activeBulkDownloads = 0;

// ======================================================
// SAFE ZIP FOLDER NAME
// ======================================================

const safeFolderName = (value) => {

    return String(value || "Unknown")
        .replace(/[<>:"/\\|?*\x00-\x1F\x7F]/g, "_")
        .trim()
        .slice(0, 60)
        .replace(/[. ]+$/g, "") || "Unknown";

};

// ======================================================
// DOWNLOAD ALL DOCUMENTS AS ZIP
// ======================================================
const downloadAllDocuments = async (req, res) => {

    let releaseDocuments = null;

    let slotAcquired = false;

    let archive = null;

    let activeSource = null;

    let transfer = null;

    const abortController = new AbortController();

    const handleClose = () => {

        if (!res.writableFinished) {

            abortController.abort();

        }

    };

    res.once("close", handleClose);

    res.set("Cache-Control", "no-store");

    try {

        // ==============================================
        // CHECK MANAGEMENT PERMISSION
        // ==============================================

        const actor = await getActor(req);

        if (
            !DOCUMENT_MANAGEMENT_ROLES.has(
                actor.role_code
            )
        ) {

            fail(
                403,
                "You are not allowed to bulk download documents."
            );

        }

        // ==============================================
        // CONTROL SIMULTANEOUS ZIP DOWNLOADS
        // ==============================================

        if (activeBulkDownloads >= MAX_BULK_DOWNLOADS) {

            res.set("Retry-After", "10");

            fail(
                429,
                "Another bulk download is in progress. Please try again shortly."
            );

        }

        activeBulkDownloads++;

        slotAcquired = true;

        // ==============================================
        // APPLY EXISTING ACCESS RULES AND FILTERS
        // ==============================================

        const {
            conditions,
            params
        } = buildDocumentFilters(req, actor);

        // No pagination for bulk downloads.

        const [documents] = await db.execute(
            `
            SELECT

                CAST(d.document_id AS CHAR)
                    AS documentId,

                d.user_id AS userId,

                d.employee_name AS employeeName,

                d.employee_code AS employeeCode,

                d.original_name AS originalName,

                d.stored_name AS storedName,

                d.file_size AS fileSize,

                DATE_FORMAT(
                    d.work_date,
                    '%Y-%m-%d'
                ) AS workDate

            FROM daily_work_documents d

            WHERE ${conditions.join(" AND ")}

            ORDER BY
                d.user_id ASC,
                d.work_date ASC,
                d.document_id ASC
            `,
            params
        );

        if (!documents.length) {

            fail(
                404,
                "No documents are available for download."
            );

        }

        // Protect all selected documents until ZIP
        // generation and downloading are completed.

        abortController.signal.throwIfAborted();

        releaseDocuments = holdDocumentsForDownload(
            documents.map(document => document.storedName)
        );

        if (!releaseDocuments) {

            fail(
                409,
                "Some documents are currently being removed. Please refresh and retry."
            );

        }

        // ==============================================
        // PREPARE SAFE ZIP ENTRIES
        // ==============================================

        const entries = [];

        const usedNames = new Set();

        for (const document of documents) {

            abortController.signal.throwIfAborted();

            // Verify internal storage filename.

            if (
                !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                    document.storedName
                )
            ) {

                fail(
                    500,
                    "Invalid document storage information."
                );

            }

            const filePath = path.join(
                UPLOAD_DIR,
                document.storedName
            );

            // Verify original filename.

            const { originalName } =
                validateOriginalName(
                    document.originalName
                );

            // Reject unsafe archive filenames rather
            // than silently changing original filenames.

            if (
                /[<>:"|?*]/.test(originalName) ||
                /[. ]$/.test(originalName) ||
                /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(
                    originalName
                )
            ) {

                fail(
                    409,
                    "A document has an unsupported archive filename."
                );

            }

            // Check that the actual file exists.

            let stats;

            try {

                stats = await fs.lstat(filePath);

            } catch (error) {

                if (error.code === "ENOENT") {

                    fail(
                        409,
                        "A document is no longer available. Refresh the document list."
                    );

                }

                throw error;

            }

            if (
                !stats.isFile() ||
                stats.size !== Number(document.fileSize)
            ) {

                fail(
                    409,
                    "A document is missing or its size has changed."
                );

            }

            // Employee-wise folder.
            // Include ID to avoid employees with matching names.

            const employeeId =
                document.userId ??
                `deleted_${document.documentId}`;

            const employeeFolder =
                `Employee_${employeeId}_` +
                `${safeFolderName(document.employeeName)}_` +
                `${safeFolderName(document.employeeCode)}`;

            if (
                !/^\d{4}-\d{2}-\d{2}$/.test(
                    document.workDate
                )
            ) {

                fail(500, "Invalid document work date.");

            }

            const baseFolder =
                `${employeeFolder}/${document.workDate}`;

            let archiveName =
                `${baseFolder}/${originalName}`;

            let normalizedName = archiveName
                .normalize("NFC")
                .toLowerCase();

            // If the same employee uploads identical
            // filenames, use a separate subfolder.
            // Never rename the actual document.

            if (usedNames.has(normalizedName)) {

                archiveName =
                    `${baseFolder}/Duplicate_${document.documentId}/${originalName}`;

                normalizedName = archiveName
                    .normalize("NFC")
                    .toLowerCase();

            }

            usedNames.add(normalizedName);

            entries.push({
                filePath,
                archiveName
            });

        }

        abortController.signal.throwIfAborted();

        // ==============================================
        // PREPARE STREAMING ZIP RESPONSE
        // ==============================================

        const selectedDate = String(
            req.query.date || ""
        ).trim();

        const zipName = selectedDate
            ? `Daily_Work_Documents_${selectedDate}.zip`
            : "Daily_Work_Documents.zip";
        res.status(200);

        res.set({
            "Content-Type": "application/zip",

            "Content-Disposition":
                `attachment; filename="${zipName}"`,

            "Cache-Control": "no-store",

            "X-Content-Type-Options": "nosniff",

            "X-Accel-Buffering": "no"
        });

        archive = archiver("zip", {

            // Avoid unnecessary CPU-intensive compression.

            store: true,

            // Support archives larger than 4 GB.

            forceZip64: true

        });

        // Do not silently skip missing files.

        archive.on("warning", (error) => {

            archive.destroy(error);

        });

        // Stream directly to the browser.

        transfer = pipeline(
            archive,
            res,
            {
                signal: abortController.signal
            }
        );

        // Stop pending work if the transfer fails.

        transfer.catch(() => {

            abortController.abort();

        });

        // ==============================================
        // STREAM DOCUMENTS ONE AT A TIME
        // ==============================================

        for (const entry of entries) {

            abortController.signal.throwIfAborted();

            activeSource = createReadStream(
                entry.filePath,
                {
                    highWaterMark: 64 * 1024
                }
            );

            activeSource.once("error", (error) => {

                archive.destroy(error);

            });

            const entryCompleted = once(
                archive,
                "entry",
                {
                    signal: abortController.signal
                }
            );

            entryCompleted.catch(() => { });

            archive.append(
                activeSource,
                {
                    name: entry.archiveName,
                    store: true
                }
            );

            await entryCompleted;

            activeSource = null;

        }

        // Complete ZIP generation and response.

        await Promise.all([
            archive.finalize(),
            transfer
        ]);

    } catch (error) {

        abortController.abort();

        if (activeSource) {

            activeSource.destroy();

        }

        if (archive) {

            archive.abort();

            archive.destroy();

        }

        if (transfer) {

            await transfer.catch(() => { });

        }

        if (res.destroyed) return;

        if (res.headersSent) {

            res.destroy();

            return;

        }

        res.removeHeader("Content-Disposition");
        res.removeHeader("Content-Type");

        return handleError(res, error);

    } finally {

        // Release document protection.

        if (releaseDocuments) {

            releaseDocuments();

        }

        res.removeListener("close", handleClose);

        if (slotAcquired) {

            activeBulkDownloads = Math.max(
                0,
                activeBulkDownloads - 1
            );

        }

    }

};


// ======================================================
// EXPORTS
// ======================================================
module.exports = {

    requireDocumentUploader,

    uploadDocument,

    getDocuments,

    getMyDocuments,

    downloadDocument,

    downloadAllDocuments

};
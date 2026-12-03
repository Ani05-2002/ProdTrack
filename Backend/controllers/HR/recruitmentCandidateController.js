
const db = require("../../config/db");
const fs = require("fs");
const path = require("path");

const recruitmentConfig = require(
    "../../config/recruitmentConfig"
);

// ======================================================
// ALLOWED APPLICATION STATUSES
// ======================================================

const APPLICATION_STATUSES = [
    "NEW",
    "UNDER_REVIEW",
    "SHORTLISTED",
    "INTERVIEWED",
    "SELECTED",
    "REJECTED",
    "ON_HOLD",
];

// ======================================================
// ALLOWED HR INTERVIEW RESULTS
// ======================================================

const INTERVIEW_RESULTS = [
    "PENDING",
    "SELECTED",
    "REJECTED",
    "ON_HOLD",
];
// ======================================================
// GET ALL CANDIDATE APPLICATIONS
// ======================================================

const getApplications = async (req, res) => {
    try {
        const {
            form_id,
            status,
            search,
            from_date,
            to_date,
            unread_only,
        } = req.query;

        // ==================================================
        // PAGINATION
        // ==================================================

        const page = Math.max(
            1,
            parseInt(req.query.page, 10) || 1
        );

        const limit = Math.min(
            100,
            Math.max(
                1,
                parseInt(req.query.limit, 10) || 20
            )
        );

        const offset = (page - 1) * limit;

        if (!Number.isSafeInteger(offset)) {
            return res.status(400).json({
                success: false,
                message: "Invalid page number.",
            });
        }

        // ==================================================
        // DYNAMIC FILTERS
        // ==================================================

        const conditions = [];
        const params = [];

        // FILTER BY RECRUITMENT FORM

        if (form_id) {
            const formId = Number(form_id);

            if (
                !Number.isSafeInteger(formId) ||
                formId <= 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid recruitment form ID.",
                });
            }

            conditions.push("a.form_id = ?");
            params.push(formId);
        }

        // FILTER BY APPLICATION STATUS

        if (status && status !== "ALL") {
            const normalizedStatus =
                String(status).toUpperCase();

            if (
                !APPLICATION_STATUSES.includes(
                    normalizedStatus
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid application status.",
                });
            }

            conditions.push("a.status = ?");
            params.push(normalizedStatus);
        }

        // SEARCH CANDIDATES

        if (search && String(search).trim()) {
            const searchTerm =
                `%${String(search).trim().slice(0, 150)}%`;

            conditions.push(`
        (
          a.candidate_name LIKE ?
          OR a.email LIKE ?
          OR a.mobile_number LIKE ?
          OR a.application_ref LIKE ?
        )
      `);

            params.push(
                searchTerm,
                searchTerm,
                searchTerm,
                searchTerm
            );
        }

        // VALIDATE DATE FILTERS

        const isValidDate = (value) => {
            if (
                typeof value !== "string" ||
                !/^\d{4}-\d{2}-\d{2}$/.test(value)
            ) {
                return false;
            }

            const date = new Date(`${value}T00:00:00Z`);

            return (
                !Number.isNaN(date.getTime()) &&
                date.toISOString().slice(0, 10) === value
            );
        };

        if (
            (from_date && !isValidDate(from_date)) ||
            (to_date && !isValidDate(to_date))
        ) {
            return res.status(400).json({
                success: false,
                message: "Dates must use YYYY-MM-DD format.",
            });
        }

        if (
            from_date &&
            to_date &&
            from_date > to_date
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "From date cannot be after To date.",
            });
        }

        // FILTER FROM DATE

        if (from_date) {
            conditions.push("a.submitted_at >= ?");
            params.push(from_date);
        }

        // FILTER TO DATE

        if (to_date) {
            conditions.push(`
        a.submitted_at < DATE_ADD(?, INTERVAL 1 DAY)
      `);

            params.push(to_date);
        }

        // FILTER UNREAD APPLICATIONS

        if (
            unread_only === "true" ||
            unread_only === "1"
        ) {
            conditions.push("a.is_read = 0");
        }

        const whereClause =
            conditions.length > 0
                ? `WHERE ${conditions.join(" AND ")}`
                : "";

        // ==================================================
        // GET TOTAL MATCHING APPLICATIONS
        // ==================================================

        const [countRows] = await db.query(
            `
        SELECT COUNT(*) AS total
        FROM recruitment_application a
        ${whereClause}
      `,
            params
        );

        const total = Number(
            countRows[0]?.total || 0
        );

        // ==================================================
        // GET CANDIDATE APPLICATIONS
        // ==================================================

        const [applications] = await db.query(
            `
        SELECT
          a.application_id,
          a.application_ref,
          a.form_id,
          a.form_title,
          a.form_version,

          a.candidate_name,
          a.email,
          a.mobile_number,

          a.status,
          a.is_read,
          a.consent_accepted,

          a.reviewed_by,
          a.reviewed_at,

          a.submitted_at,
          a.updated_at,
          a.expires_at,

          f.status AS form_status,

          (
            SELECT COUNT(*)
            FROM recruitment_answer ra
            WHERE
              ra.application_id = a.application_id
              AND ra.question_type = 'FILE'
              AND ra.file_path IS NOT NULL
              AND ra.file_path <> ''
          ) AS file_count,

          (
            SELECT COUNT(*)
            FROM recruitment_interview ri
            WHERE
              ri.application_id = a.application_id
          ) AS interview_count

        FROM recruitment_application a

        LEFT JOIN recruitment_form f
          ON f.form_id = a.form_id

        ${whereClause}

        ORDER BY
          a.submitted_at DESC,
          a.application_id DESC

        LIMIT ? OFFSET ?
      `,
            [...params, limit, offset]
        );

        // ==================================================
        // GET DASHBOARD SUMMARY
        // ==================================================

        const summaryConditions = [];
        const summaryParams = [];

        if (form_id) {
            summaryConditions.push("form_id = ?");
            summaryParams.push(Number(form_id));
        }

        const summaryWhere =
            summaryConditions.length > 0
                ? `WHERE ${summaryConditions.join(" AND ")}`
                : "";

        const [summaryRows] = await db.query(
            `
        SELECT
          COUNT(*) AS total_candidates,

          COALESCE(
            SUM(is_read = 0), 0
          ) AS unread_applications,

          COALESCE(
            SUM(status = 'NEW'), 0
          ) AS new_applications,

          COALESCE(
            SUM(status = 'UNDER_REVIEW'), 0
          ) AS under_review,

          COALESCE(
            SUM(status = 'SHORTLISTED'), 0
          ) AS shortlisted,

          COALESCE(
            SUM(status = 'INTERVIEWED'), 0
          ) AS interviewed,

          COALESCE(
            SUM(status = 'SELECTED'), 0
          ) AS selected,

          COALESCE(
            SUM(status = 'REJECTED'), 0
          ) AS rejected,

          COALESCE(
            SUM(status = 'ON_HOLD'), 0
          ) AS on_hold

        FROM recruitment_application

        ${summaryWhere}
      `,
            summaryParams
        );

        const summary = Object.fromEntries(
            Object.entries(
                summaryRows[0] || {}
            ).map(([key, value]) => [
                key,
                Number(value || 0),
            ])
        );

        // ==================================================
        // SUCCESS RESPONSE
        // ==================================================

        return res.status(200).json({
            success: true,

            applications,

            summary,

            pagination: {
                page,
                limit,
                total,
                total_pages: Math.ceil(total / limit),
            },
        });

    } catch (error) {
        console.error(
            "Get recruitment applications error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Unable to retrieve candidate applications.",
        });
    }
};


// ======================================================
// GET INDIVIDUAL CANDIDATE APPLICATION DETAILS
// ======================================================

const getApplicationById = async (req, res) => {
    try {
        const applicationId = String(
            req.params.applicationId || ""
        );

        // ==================================================
        // VALIDATE APPLICATION ID
        // ==================================================

        if (
            !/^[1-9]\d{0,19}$/.test(applicationId) ||
            BigInt(applicationId) > 18446744073709551615n
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid application ID.",
            });
        }

        // ==================================================
        // GET CANDIDATE PERSONAL DETAILS
        // ==================================================

        const [applicationRows] = await db.query(
            `
        SELECT
          a.application_id,
          a.application_ref,

          a.form_id,
          a.form_title,
          a.form_version,

          a.candidate_name,
          a.email,
          a.mobile_number,

          a.status,
          a.is_read,

          a.consent_accepted,
          a.privacy_notice_version,

          a.reviewed_by,
          a.reviewed_at,

          a.submitted_at,
          a.updated_at,
          a.expires_at,

          f.status AS form_status

        FROM recruitment_application a

        LEFT JOIN recruitment_form f
          ON f.form_id = a.form_id

        WHERE a.application_id = ?

        LIMIT 1
      `,
            [applicationId]
        );

        if (applicationRows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Candidate application not found.",
            });
        }

        const application = applicationRows[0];

        // ==================================================
        // GET ALL DYNAMIC QUESTION ANSWERS
        // ==================================================

        const [answerRows] = await db.query(
            `
        SELECT
          answer_id,
          application_id,
          question_id,

          question_text,
          question_type,
          question_options_json,
          question_sort_order,

          answer_text,
          answer_json,

          original_filename,
          file_mime_type,
          file_size_bytes,

          CASE
            WHEN file_path IS NOT NULL
              AND file_path <> ''
            THEN 1
            ELSE 0
          END AS has_file,

          created_at

        FROM recruitment_answer

        WHERE application_id = ?

        ORDER BY
          question_sort_order ASC,
          answer_id ASC
      `,
            [applicationId]
        );

        // ==================================================
        // NORMALIZE JSON VALUES
        // ==================================================

        const parseJSON = (value, fallback = null) => {
            if (value === null || value === undefined) {
                return fallback;
            }

            if (typeof value !== "string") {
                return value;
            }

            try {
                return JSON.parse(value);
            } catch {
                return fallback;
            }
        };

        const answers = answerRows.map((answer) => ({
            ...answer,

            question_options_json: parseJSON(
                answer.question_options_json,
                []
            ),

            answer_json: parseJSON(
                answer.answer_json
            ),

            has_file: Number(answer.has_file) === 1,
        }));

        // ==================================================
        // GET CANDIDATE INTERVIEW HISTORY
        // ==================================================

        const [interviews] = await db.query(
            `
        SELECT
          interview_id,
          application_id,
          interviewer_id,

          interview_round,
          interview_date,

          feedback,
          rating,
          result,

          created_at,
          updated_at

        FROM recruitment_interview

        WHERE application_id = ?

        ORDER BY
          interview_date DESC,
          interview_id DESC
      `,
            [applicationId]
        );

        // ==================================================
        // GET UPLOADED DOCUMENT INFORMATION
        // ==================================================

        const documents = answers
            .filter((answer) => answer.has_file)
            .map((answer) => ({
                answer_id: answer.answer_id,
                question_id: answer.question_id,
                question_text: answer.question_text,

                original_filename:
                    answer.original_filename,

                file_mime_type:
                    answer.file_mime_type,

                file_size_bytes:
                    answer.file_size_bytes,

                uploaded_at: answer.created_at,
            }));

        // ==================================================
        // SUCCESS RESPONSE
        // ==================================================

        return res.status(200).json({
            success: true,

            application,

            answers,

            documents,

            interviews,

            summary: {
                total_answers: answers.length,
                total_documents: documents.length,
                total_interviews: interviews.length,
            },
        });

    } catch (error) {
        console.error(
            "Get candidate application details error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Unable to retrieve candidate application details.",
        });
    }
};


// ======================================================
// VIEW CANDIDATE DOCUMENT INSIDE PRODTRACK
// ======================================================

const viewCandidateDocument = async (req, res) => {
    try {
        const applicationId = String(
            req.params.applicationId || ""
        );

        const answerId = String(
            req.params.answerId || ""
        );

        // ==================================================
        // VALIDATE APPLICATION AND DOCUMENT IDs
        // ==================================================

        const isValidId = (value) =>
            /^[1-9]\d{0,19}$/.test(value) &&
            BigInt(value) <= 18446744073709551615n;

        if (
            !isValidId(applicationId) ||
            !isValidId(answerId)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid application or document ID.",
            });
        }

        // ==================================================
        // GET DOCUMENT INFORMATION FROM DATABASE
        // ==================================================

        const [rows] = await db.query(
            `
            SELECT
                answer_id,
                application_id,
                original_filename,
                file_path,
                file_mime_type,
                file_size_bytes

            FROM recruitment_answer

            WHERE application_id = ?
                AND answer_id = ?
                AND question_type = 'FILE'
                AND file_path IS NOT NULL
                AND file_path <> ''

            LIMIT 1
            `,
            [applicationId, answerId]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Candidate document not found.",
            });
        }

        const document = rows[0];

        // ==================================================
        // VALIDATE STORED FILE NAME
        // ==================================================

        const storedFilename = String(
            document.file_path
        );

        if (
            storedFilename !== path.basename(storedFilename) ||
            !/^candidate-[a-f0-9-]+\.(pdf|docx)$/i.test(
                storedFilename
            )
        ) {
            return res.status(403).json({
                success: false,
                message: "Invalid document storage reference.",
            });
        }

        // ==================================================
        // RESOLVE PRIVATE UPLOAD DIRECTORY
        // ==================================================

        const uploadDirectory = path.resolve(
            recruitmentConfig.uploadDirectory
        );

        const absoluteFilePath = path.resolve(
            uploadDirectory,
            storedFilename
        );

        const relativePath = path.relative(
            uploadDirectory,
            absoluteFilePath
        );

        // Prevent access outside the private directory.

        if (
            relativePath.startsWith("..") ||
            path.isAbsolute(relativePath)
        ) {
            return res.status(403).json({
                success: false,
                message: "Document access denied.",
            });
        }

        // ==================================================
        // VERIFY PHYSICAL FILE
        // ==================================================

        let fileStats;

        try {
            fileStats = await fs.promises.lstat(
                absoluteFilePath
            );

        } catch (error) {
            if (error.code === "ENOENT") {
                return res.status(404).json({
                    success: false,
                    message:
                        "The uploaded document is no longer available.",
                });
            }

            throw error;
        }

        if (
            !fileStats.isFile() ||
            fileStats.isSymbolicLink()
        ) {
            return res.status(403).json({
                success: false,
                message: "Invalid document file.",
            });
        }

        // ==================================================
        // VERIFY REAL FILE LOCATION
        // ==================================================

        const realDirectory = await fs.promises.realpath(
            uploadDirectory
        );

        const realFilePath = await fs.promises.realpath(
            absoluteFilePath
        );

        const realRelativePath = path.relative(
            realDirectory,
            realFilePath
        );

        if (
            realRelativePath.startsWith("..") ||
            path.isAbsolute(realRelativePath)
        ) {
            return res.status(403).json({
                success: false,
                message: "Document access denied.",
            });
        }

        // ==================================================
        // IDENTIFY DOCUMENT TYPE
        // ==================================================

        const extension = path
            .extname(storedFilename)
            .toLowerCase();

        const contentType =
            extension === ".pdf"
                ? "application/pdf"
                : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

        // ==================================================
        // SECURE RESPONSE HEADERS
        // ==================================================

        res.setHeader(
            "Content-Type",
            contentType
        );

        res.setHeader(
            "Content-Disposition",
            "inline"
        );

        res.setHeader(
            "Cache-Control",
            "private, no-store, max-age=0"
        );

        res.setHeader(
            "Pragma",
            "no-cache"
        );

        res.setHeader(
            "X-Content-Type-Options",
            "nosniff"
        );

        // ==================================================
        // SEND DOCUMENT FOR INTERNAL VIEWING
        // ==================================================

        return res.sendFile(
            realFilePath,
            {
                cacheControl: false,
                lastModified: false,
            },
            (error) => {
                if (error) {
                    console.error(
                        "Candidate document view failed:",
                        error.code || "VIEW_ERROR"
                    );

                    if (!res.headersSent) {
                        res.removeHeader("Content-Type");
                        res.removeHeader("Content-Disposition");
                        res.removeHeader("Content-Length");
                        res.removeHeader("Content-Range");

                        return res.status(500).json({
                            success: false,
                            message:
                                "Unable to view candidate document.",
                        });
                    }

                    if (!res.writableEnded) {
                        res.destroy();
                    }
                }
            }
        );

    } catch (error) {
        console.error(
            "Candidate document view error:",
            error.code || "DOCUMENT_ERROR"
        );

        if (!res.headersSent) {
            return res.status(500).json({
                success: false,
                message:
                    "Unable to view candidate document.",
            });
        }

        if (!res.writableEnded) {
            res.destroy();
        }
    }
};



// ======================================================
// UPDATE CANDIDATE APPLICATION STATUS
// ======================================================

const updateApplicationStatus = async (req, res) => {
    let connection;

    try {
        const applicationId = String(
            req.params.applicationId || ""
        );

        const status = String(
            req.body?.status || ""
        )
            .trim()
            .toUpperCase();

        const reviewedBy = req.user?.id;

        // ==================================================
        // VALIDATE APPLICATION ID
        // ==================================================

        if (
            !/^[1-9]\d{0,19}$/.test(applicationId) ||
            BigInt(applicationId) > 18446744073709551615n
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid application ID.",
            });
        }

        // ==================================================
        // VALIDATE APPLICATION STATUS
        // ==================================================

        if (!APPLICATION_STATUSES.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid application status.",
            });
        }

        // ==================================================
        // VALIDATE AUTHENTICATED HR USER
        // ==================================================

        if (!reviewedBy) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        // ==================================================
        // ALLOWED MANUAL STATUSES
        // ==================================================

        const MANUAL_STATUSES = [
            "NEW",
            "UNDER_REVIEW",
            "SHORTLISTED",
            "REJECTED",
            "ON_HOLD",
        ];

        // ==================================================
        // START DATABASE TRANSACTION
        // ==================================================

        connection = await db.getConnection();

        await connection.beginTransaction();

        // ==================================================
        // CHECK AND LOCK CANDIDATE APPLICATION
        // ==================================================

        const [applicationRows] = await connection.query(
            `
            SELECT
                application_id,
                application_ref,
                candidate_name,
                status,
                is_read

            FROM recruitment_application

            WHERE application_id = ?

            FOR UPDATE
            `,
            [applicationId]
        );

        if (applicationRows.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Candidate application not found.",
            });
        }

        // ==================================================
        // CHECK EXISTING HR INTERVIEW
        // ==================================================

        const [interviewRows] = await connection.query(
            `
            SELECT
                interview_id,
                result

            FROM recruitment_interview

            WHERE application_id = ?

            LIMIT 1

            FOR UPDATE
            `,
            [applicationId]
        );

        // ==================================================
        // RESTRICT MANUAL STATUS AFTER INTERVIEW
        // ==================================================

        if (interviewRows.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message:
                    "HR interview feedback already exists. Please update the interview decision to change the candidate status.",

                interview_exists: true,

                current_status:
                    applicationRows[0].status,

                interview_result:
                    interviewRows[0].result,
            });
        }

        // ==================================================
        // RESTRICT INTERVIEW-DEPENDENT STATUSES
        // ==================================================

        if (!MANUAL_STATUSES.includes(status)) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message:
                    "This status can only be assigned through HR interview feedback.",

                allowed_statuses: MANUAL_STATUSES,
            });
        }

        // ==================================================
        // UPDATE APPLICATION STATUS
        // ==================================================

        await connection.query(
            `
            UPDATE recruitment_application

            SET
                status = ?,
                is_read = 1,
                reviewed_by = ?,
                reviewed_at = NOW(),
                updated_at = NOW()

            WHERE application_id = ?
            `,
            [
                status,
                reviewedBy,
                applicationId,
            ]
        );

        // ==================================================
        // GET UPDATED APPLICATION
        // ==================================================

        const [updatedRows] = await connection.query(
            `
            SELECT
                application_id,
                application_ref,
                candidate_name,
                status,
                is_read,
                reviewed_by,
                reviewed_at,
                updated_at

            FROM recruitment_application

            WHERE application_id = ?

            LIMIT 1
            `,
            [applicationId]
        );

        // ==================================================
        // COMMIT DATABASE TRANSACTION
        // ==================================================

        await connection.commit();

        // ==================================================
        // SUCCESS RESPONSE
        // ==================================================

        return res.status(200).json({
            success: true,

            message:
                "Candidate status updated successfully.",

            application: updatedRows[0],
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();

            } catch (rollbackError) {
                console.error(
                    "Candidate status rollback error:",
                    rollbackError
                );
            }
        }

        console.error(
            "Update candidate application status error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Unable to update candidate status.",
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

// ======================================================
// MARK CANDIDATE APPLICATION AS READ
// ======================================================

const markApplicationAsRead = async (req, res) => {
    try {
        const applicationId = String(
            req.params.applicationId || ""
        );

        // ==================================================
        // VALIDATE APPLICATION ID
        // ==================================================

        if (
            !/^[1-9]\d{0,19}$/.test(applicationId) ||
            BigInt(applicationId) > 18446744073709551615n
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid application ID.",
            });
        }

        if (!req.user?.id) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        // ==================================================
        // MARK APPLICATION AS READ
        // ==================================================

        await db.query(
            `
            UPDATE recruitment_application

            SET
                is_read = 1

            WHERE application_id = ?
                AND is_read = 0
            `,
            [applicationId]
        );

        // ==================================================
        // VERIFY APPLICATION EXISTS
        // ==================================================

        const [rows] = await db.query(
            `
            SELECT
                application_id,
                status,
                is_read

            FROM recruitment_application

            WHERE application_id = ?

            LIMIT 1
            `,
            [applicationId]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Candidate application not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Application marked as read.",
            application: rows[0],
        });

    } catch (error) {
        console.error(
            "Mark candidate application as read error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Unable to mark application as read.",
        });
    }
};


// ======================================================
// SAVE OR UPDATE SINGLE HR INTERVIEW FEEDBACK
// ======================================================

const saveInterviewFeedback = async (req, res) => {
    let connection;

    try {
        const applicationId = String(
            req.params.applicationId || ""
        );

        const interviewerId = req.user?.id;

        const {
            interview_date,
            feedback,
            rating,
            result,
        } = req.body || {};

        // ==================================================
        // VALIDATE APPLICATION ID
        // ==================================================

        if (
            !/^[1-9]\d{0,19}$/.test(applicationId) ||
            BigInt(applicationId) > 18446744073709551615n
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid application ID.",
            });
        }

        // ==================================================
        // VALIDATE AUTHENTICATED HR USER
        // ==================================================

        if (!interviewerId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        // ==================================================
        // VALIDATE INTERVIEW DATE
        // ==================================================

        const interviewDate =
            typeof interview_date === "string"
                ? interview_date.trim()
                : "";

        const isValidDate = (value) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
                return false;
            }

            const date = new Date(
                `${value}T00:00:00Z`
            );

            return (
                !Number.isNaN(date.getTime()) &&
                date.toISOString().slice(0, 10) === value
            );
        };

        if (!isValidDate(interviewDate)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid interview date.",
            });
        }

        // ==================================================
        // VALIDATE INTERVIEW FEEDBACK
        // ==================================================

        const interviewFeedback =
            typeof feedback === "string"
                ? feedback.trim()
                : "";

        if (!interviewFeedback) {
            return res.status(400).json({
                success: false,
                message: "Interview feedback is required.",
            });
        }

        if (interviewFeedback.length > 10000) {
            return res.status(400).json({
                success: false,
                message:
                    "Feedback cannot exceed 10000 characters.",
            });
        }

        // ==================================================
        // VALIDATE RATING
        // ==================================================

        const interviewRating = Number(rating);

        if (
            !["number", "string"].includes(typeof rating) ||
            !Number.isInteger(interviewRating) ||
            interviewRating < 1 ||
            interviewRating > 5
        ) {
            return res.status(400).json({
                success: false,
                message: "Rating must be between 1 and 5.",
            });
        }

        // ==================================================
        // VALIDATE FINAL INTERVIEW RESULT
        // ==================================================

        const interviewResult = String(
            result || "PENDING"
        )
            .trim()
            .toUpperCase();

        if (!INTERVIEW_RESULTS.includes(interviewResult)) {
            return res.status(400).json({
                success: false,
                message: "Invalid interview result.",
            });
        }

        // ==================================================
        // MAP INTERVIEW RESULT TO APPLICATION STATUS
        // ==================================================

        const statusMap = {
            PENDING: "INTERVIEWED",
            SELECTED: "SELECTED",
            REJECTED: "REJECTED",
            ON_HOLD: "ON_HOLD",
        };

        const applicationStatus =
            statusMap[interviewResult];

        // ==================================================
        // START DATABASE TRANSACTION
        // ==================================================

        connection = await db.getConnection();

        await connection.beginTransaction();

        // ==================================================
        // VERIFY AND LOCK CANDIDATE APPLICATION
        // ==================================================

        const [applicationRows] = await connection.query(
            `
            SELECT
                application_id,
                candidate_name,
                status

            FROM recruitment_application

            WHERE application_id = ?

            FOR UPDATE
            `,
            [applicationId]
        );

        if (applicationRows.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Candidate application not found.",
            });
        }

        // ==================================================
        // CHECK EXISTING HR INTERVIEW
        // ==================================================

        const [existingInterviews] =
            await connection.query(
                `
                SELECT
                    interview_id,
                    interviewer_id

                FROM recruitment_interview

                WHERE application_id = ?

                LIMIT 1
                `,
                [applicationId]
            );

        let interviewId;

        const isUpdate =
            existingInterviews.length > 0;

        // ==================================================
        // UPDATE EXISTING HR INTERVIEW
        // ==================================================

        if (isUpdate) {
            interviewId =
                existingInterviews[0].interview_id;

            await connection.query(
                `
                UPDATE recruitment_interview

                SET
                    interview_date = ?,
                    feedback = ?,
                    rating = ?,
                    result = ?,
                    updated_at = NOW()

                WHERE interview_id = ?
                `,
                [
                    interviewDate,
                    interviewFeedback,
                    interviewRating,
                    interviewResult,
                    interviewId,
                ]
            );

        } else {

            // ==============================================
            // CREATE SINGLE HR INTERVIEW RECORD
            // ==============================================

            const [insertResult] =
                await connection.query(
                    `
                    INSERT INTO recruitment_interview
                    (
                        application_id,
                        interviewer_id,
                        interview_round,
                        interview_date,
                        feedback,
                        rating,
                        result
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    `,
                    [
                        applicationId,
                        interviewerId,
                        "HR Round",
                        interviewDate,
                        interviewFeedback,
                        interviewRating,
                        interviewResult,
                    ]
                );

            interviewId = insertResult.insertId;
        }

        // ==================================================
        // AUTOMATICALLY UPDATE CANDIDATE STATUS
        // ==================================================

        await connection.query(
            `
            UPDATE recruitment_application

            SET
                status = ?,
                is_read = 1,
                reviewed_by = ?,
                reviewed_at = NOW(),
                updated_at = NOW()

            WHERE application_id = ?
            `,
            [
                applicationStatus,
                interviewerId,
                applicationId,
            ]
        );

        // ==================================================
        // GET SAVED INTERVIEW DETAILS
        // ==================================================

        const [interviewRows] = await connection.query(
            `
            SELECT
                interview_id,
                application_id,
                interviewer_id,
                interview_round,
                interview_date,
                feedback,
                rating,
                result,
                created_at,
                updated_at

            FROM recruitment_interview

            WHERE interview_id = ?
            `,
            [interviewId]
        );

        // ==================================================
        // COMMIT TRANSACTION
        // ==================================================

        await connection.commit();

        return res.status(isUpdate ? 200 : 201).json({
            success: true,

            message: isUpdate
                ? "HR interview feedback updated successfully."
                : "HR interview feedback saved successfully.",

            interview: interviewRows[0],

            application_status: applicationStatus,

            is_update: isUpdate,
        });

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error(
                    "Interview rollback error:",
                    rollbackError.code
                );
            }
        }

        console.error(
            "Save HR interview feedback error:",
            error.code || "INTERVIEW_ERROR"
        );

        return res.status(500).json({
            success: false,
            message: "Unable to save HR interview feedback.",
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};



// ======================================================
// GET SINGLE HR INTERVIEW DETAILS
// ======================================================

const getInterviewDetails = async (req, res) => {
    try {
        const applicationId = String(
            req.params.applicationId || ""
        );

        // ==================================================
        // VALIDATE APPLICATION ID
        // ==================================================

        if (
            !/^[1-9]\d{0,19}$/.test(applicationId) ||
            BigInt(applicationId) > 18446744073709551615n
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid application ID.",
            });
        }

        // ==================================================
        // VERIFY CANDIDATE APPLICATION
        // ==================================================

        const [applicationRows] = await db.query(
            `
            SELECT
                application_id,
                application_ref,
                candidate_name,
                status

            FROM recruitment_application

            WHERE application_id = ?

            LIMIT 1
            `,
            [applicationId]
        );

        if (applicationRows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Candidate application not found.",
            });
        }

        // ==================================================
        // GET HR INTERVIEW DETAILS
        // ==================================================

        const [interviewRows] = await db.query(
            `
            SELECT
                interview_id,
                application_id,
                interviewer_id,
                interview_round,
                interview_date,
                feedback,
                rating,
                result,
                created_at,
                updated_at

            FROM recruitment_interview

            WHERE application_id = ?

            LIMIT 1
            `,
            [applicationId]
        );

        const interview =
            interviewRows[0] || null;

        // ==================================================
        // SUCCESS RESPONSE
        // ==================================================

        return res.status(200).json({
            success: true,

            application: applicationRows[0],

            has_interview: Boolean(interview),

            interview,
        });

    } catch (error) {
        console.error(
            "Get HR interview details error:",
            error.code || "INTERVIEW_DETAILS_ERROR"
        );

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve HR interview details.",
        });
    }
};

// ======================================================
// GET RECRUITMENT NOTIFICATION COUNT
// ======================================================

const getRecruitmentNotificationCount = async (req, res) => {
    try {
        const [rows] = await db.query(
            `
            SELECT
                COUNT(*) AS unread_count

            FROM recruitment_application

            WHERE is_read = 0
            `
        );

        return res.status(200).json({
            success: true,

            unread_count: Number(
                rows[0]?.unread_count || 0
            ),
        });

    } catch (error) {
        console.error(
            "Recruitment notification count error:",
            error
        );

        return res.status(500).json({
            success: false,

            message:
                "Unable to retrieve recruitment notification count.",
        });
    }
};
// ======================================================
// EXPORT CONTROLLER FUNCTIONS
// ======================================================

module.exports = {
    getApplications,
    getApplicationById,
    viewCandidateDocument,
    updateApplicationStatus,
    markApplicationAsRead,
    saveInterviewFeedback,
    getInterviewDetails,
    getRecruitmentNotificationCount,
};
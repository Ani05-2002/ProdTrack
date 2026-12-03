
const ExcelJS = require("exceljs");
const db = require("../../config/db");

// ======================================================
// EXPORT CONFIGURATION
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

const MAX_EXPORT_CANDIDATES = 2000;
const MAX_DYNAMIC_COLUMNS = 200;
const MAX_EXPORT_CELLS = 200000;
const MAX_EXPORT_ANSWERS = 100000;

// ======================================================
// STATUS COLORS
// ======================================================

const STATUS_COLORS = {
    NEW: {
        background: "E2E8F0",
        font: "334155",
    },

    UNDER_REVIEW: {
        background: "DBEAFE",
        font: "1D4ED8",
    },

    SHORTLISTED: {
        background: "E9D5FF",
        font: "6B21A8",
    },

    INTERVIEWED: {
        background: "CFFAFE",
        font: "155E75",
    },

    SELECTED: {
        background: "C6EFCE",
        font: "006100",
    },

    REJECTED: {
        background: "FFC7CE",
        font: "9C0006",
    },

    ON_HOLD: {
        background: "FFEB9C",
        font: "9C6500",
    },

    PENDING: {
        background: "F1F5F9",
        font: "475569",
    },
};

// ======================================================
// COMMON CELL BORDER
// ======================================================

const CELL_BORDER = {
    top: {
        style: "thin",
        color: { argb: "FF000000" },
    },

    left: {
        style: "thin",
        color: { argb: "FF000000" },
    },

    bottom: {
        style: "thin",
        color: { argb: "FF000000" },
    },

    right: {
        style: "thin",
        color: { argb: "FF000000" },
    },
};

// ======================================================
// FORMAT SAFE EXCEL TEXT
// ======================================================

function safeText(value) {
    if (value === null || value === undefined) {
        return "";
    }

    return String(value)
        .replace(
            /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,
            ""
        )
        .slice(0, 32767);
}

// ======================================================
// FORMAT STATUS LABEL
// ======================================================

function formatStatus(value) {
    if (!value) return "";

    return String(value)
        .toLowerCase()
        .split("_")
        .map(
            (word) =>
                word.charAt(0).toUpperCase() +
                word.slice(1)
        )
        .join(" ");
}

// ======================================================
// VALIDATE DATE
// ======================================================

function isValidDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00Z`);

    return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
    );
}

// ======================================================
// FORMAT APPLICATION DATE IN IST
// ======================================================

function formatDateTime(value) {
    if (!value) return "";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return safeText(value);
    }

    return date.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });
}

// ======================================================
// FORMAT INTERVIEW DATE
// ======================================================

function formatInterviewDate(value) {
    if (!value) return "";

    const text = String(value);

    if (/^\d{4}-\d{2}-\d{2}( |$)/.test(text)) {
        return text.slice(0, 10);
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return safeText(value);
    }

    return date.toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    });
}

// ======================================================
// FORMAT DYNAMIC QUESTION ANSWER
// ======================================================

function formatAnswer(answer) {
    if (answer.question_type === "FILE") {
        return Number(answer.has_file) === 1
            ? "Uploaded"
            : "Not Uploaded";
    }

    let json = answer.answer_json;

    if (typeof json === "string") {
        try {
            json = JSON.parse(json);
        } catch {
            // Keep the original string.
        }
    }

    if (Array.isArray(json)) {
        return safeText(json.join(", "));
    }

    if (
        answer.answer_text !== null &&
        answer.answer_text !== undefined &&
        answer.answer_text !== ""
    ) {
        return safeText(answer.answer_text);
    }

    if (json !== null && json !== undefined) {
        return safeText(
            typeof json === "object"
                ? JSON.stringify(json)
                : json
        );
    }

    return "";
}

// ======================================================
// APPLY STATUS CELL COLOR
// ======================================================

function applyStatusColor(cell, status) {
    const colors = STATUS_COLORS[status];

    if (!colors) return;

    cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
            argb: `FF${colors.background}`,
        },
    };

    cell.font = {
        name: "Calibri",
        size: 11,
        bold: true,
        color: {
            argb: `FF${colors.font}`,
        },
    };

    cell.alignment = {
        vertical: "middle",
        horizontal: "center",
        wrapText: true,
    };
}

// ======================================================
// EXPORT RECRUITMENT CANDIDATES
// ======================================================

const exportRecruitmentCandidates = async (req, res) => {
    let connection;

    try {
        // ==================================================
        // VALIDATE AUTHENTICATED USER
        // ==================================================

        if (!req.user?.id) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        // ==================================================
        // READ EXPORT FILTERS
        // ==================================================

        const formId = String(
            req.query.form_id || ""
        ).trim();

        const status = String(
            req.query.status || ""
        )
            .trim()
            .toUpperCase();

        const search = String(
            req.query.search || ""
        ).trim();

        const fromDate = String(
            req.query.from_date || ""
        ).trim();

        const toDate = String(
            req.query.to_date || ""
        ).trim();

        const unreadOnly = ["true", "1"].includes(
            String(req.query.unread_only || "")
                .toLowerCase()
        );

        // ==================================================
        // VALIDATE FILTERS
        // ==================================================

        if (
            formId &&
            formId !== "ALL" &&
            (
                !/^[1-9]\d{0,9}$/.test(formId) ||
                Number(formId) > 4294967295
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid recruitment form ID.",
            });
        }

        if (
            status &&
            status !== "ALL" &&
            !APPLICATION_STATUSES.includes(status)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid candidate status.",
            });
        }

        if (search.length > 200) {
            return res.status(400).json({
                success: false,
                message:
                    "Search cannot exceed 200 characters.",
            });
        }

        if (fromDate && !isValidDate(fromDate)) {
            return res.status(400).json({
                success: false,
                message: "Invalid From Date.",
            });
        }

        if (toDate && !isValidDate(toDate)) {
            return res.status(400).json({
                success: false,
                message: "Invalid To Date.",
            });
        }

        if (
            fromDate &&
            toDate &&
            fromDate > toDate
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "From Date cannot be after To Date.",
            });
        }

        // ==================================================
        // BUILD FILTER CONDITIONS
        // ==================================================

        const conditions = [];
        const params = [];

        if (formId && formId !== "ALL") {
            conditions.push("a.form_id = ?");
            params.push(formId);
        }

        if (status && status !== "ALL") {
            conditions.push("a.status = ?");
            params.push(status);
        }

        if (search) {
            const searchValue = `%${search}%`;

            conditions.push(`
                (
                    a.candidate_name LIKE ?
                    OR a.email LIKE ?
                    OR a.mobile_number LIKE ?
                    OR a.application_ref LIKE ?
                )
            `);

            params.push(
                searchValue,
                searchValue,
                searchValue,
                searchValue
            );
        }

        if (fromDate) {
            conditions.push(
                "a.submitted_at >= ?"
            );

            params.push(
                `${fromDate} 00:00:00`
            );
        }

        if (toDate) {
            conditions.push(
                "DATE(a.submitted_at) <= ?"
            );

            params.push(toDate);
        }

        if (unreadOnly) {
            conditions.push("a.is_read = 0");
        }

        const whereClause =
            conditions.length > 0
                ? `WHERE ${conditions.join(" AND ")}`
                : "";

        // ==================================================
        // GET CONSISTENT REPORT DATA
        // ==================================================

        connection = await db.getConnection();

        await connection.query(
            "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ"
        );

        await connection.beginTransaction();

        // ==================================================
        // GET CANDIDATE APPLICATIONS AND INTERVIEW DETAILS
        // ==================================================

        const [applications] =
            await connection.query(
                `
                SELECT
                    CAST(a.application_id AS CHAR)
                        AS application_id,

                    a.application_ref,
                    a.form_id,
                    a.form_title,
                    a.form_version,
                    a.candidate_name,
                    a.email,
                    a.mobile_number,
                    a.status,
                    a.submitted_at,
                    a.is_read,

                    i.interview_id,
                    i.interview_date,
                    i.rating AS interview_rating,
                    i.feedback AS interview_feedback,
                    i.result AS interview_result

                FROM recruitment_application a

                LEFT JOIN recruitment_interview i
                    ON i.application_id =
                        a.application_id

                ${whereClause}

                ORDER BY
                    a.submitted_at DESC,
                    a.application_id DESC

                LIMIT ?
                `,
                [
                    ...params,
                    MAX_EXPORT_CANDIDATES + 1,
                ]
            );

        // ==================================================
        // CHECK EXPORT LIMIT
        // ==================================================

        if (
            applications.length >
            MAX_EXPORT_CANDIDATES
        ) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message:
                    "Too many candidates to export. Please select a recruitment form or a smaller date range.",
            });
        }

        if (applications.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message:
                    "No candidate applications found for the selected filters.",
            });
        }

        // ==================================================
        // GET DYNAMIC QUESTION ANSWERS
        // ==================================================

        const applicationIds = applications.map(
            (application) =>
                application.application_id
        );

        const placeholders = applicationIds
            .map(() => "?")
            .join(",");

        const [answers] =
            await connection.query(
                `
                SELECT
                    CAST(r.application_id AS CHAR)
                        AS application_id,

                    r.question_id,
                    r.question_text,
                    r.question_type,
                    r.question_sort_order,
                    r.answer_text,
                    r.answer_json,

                    CASE
                        WHEN r.file_path IS NOT NULL
                            AND r.file_path <> ''
                        THEN 1
                        ELSE 0
                    END AS has_file

                FROM recruitment_answer r

                WHERE r.application_id
                    IN (${placeholders})

                ORDER BY
                    r.question_sort_order ASC,
                    r.question_id ASC

                LIMIT ?
                `,
                [
                    ...applicationIds,
                    MAX_EXPORT_ANSWERS + 1,
                ]
            );

        await connection.commit();

        connection.release();
        connection = null;

        if (
            answers.length > MAX_EXPORT_ANSWERS
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "The selected applications contain too many answers. Please narrow your export filters.",
            });
        }

        // ==================================================
        // CREATE APPLICATION LOOKUP
        // ==================================================

        const applicationLookup = new Map();

        applications.forEach((application) => {
            applicationLookup.set(
                String(application.application_id),
                application
            );
        });

        // ==================================================
        // COLLECT DYNAMIC QUESTION COLUMNS
        // ==================================================

        const questionMap = new Map();

        const candidateAnswers = new Map();

        const resumeAvailability = new Set();

        answers.forEach((answer) => {
            const applicationId = String(
                answer.application_id
            );

            const application =
                applicationLookup.get(applicationId);

            if (!application) return;

            // Separate questions by form and question ID
            // to preserve historical form versions.

            const questionKey =
                `${application.form_id}_${answer.question_id}`;

            if (!questionMap.has(questionKey)) {
                questionMap.set(questionKey, {
                    key: questionKey,

                    questionId:
                        answer.question_id,

                    formId:
                        application.form_id,

                    formTitle:
                        application.form_title,

                    formVersion:
                        application.form_version,

                    questionText:
                        answer.question_text,

                    questionType:
                        answer.question_type,

                    sortOrder: Number(
                        answer.question_sort_order || 0
                    ),
                });
            }

            if (
                !candidateAnswers.has(applicationId)
            ) {
                candidateAnswers.set(
                    applicationId,
                    new Map()
                );
            }

            candidateAnswers
                .get(applicationId)
                .set(
                    questionKey,
                    formatAnswer(answer)
                );

            if (
                answer.question_type === "FILE" &&
                Number(answer.has_file) === 1
            ) {
                resumeAvailability.add(
                    applicationId
                );
            }
        });

        // ==================================================
        // SORT DYNAMIC QUESTIONS
        // ==================================================

        const dynamicQuestions =
            Array.from(questionMap.values()).sort(
                (a, b) =>
                    Number(a.formId) -
                        Number(b.formId) ||

                    Number(a.formVersion) -
                        Number(b.formVersion) ||

                    a.sortOrder -
                        b.sortOrder ||

                    Number(a.questionId) -
                        Number(b.questionId)
            );

        // ==================================================
        // VALIDATE REPORT SIZE
        // ==================================================

        if (
            dynamicQuestions.length >
                MAX_DYNAMIC_COLUMNS ||

            applications.length *
                (dynamicQuestions.length + 15) >
                MAX_EXPORT_CELLS
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "The Excel report is too large. Please export a specific recruitment form or smaller date range.",
            });
        }

        // ==================================================
        // CREATE EXCEL WORKBOOK
        // ==================================================

        const workbook = new ExcelJS.Workbook();

        workbook.creator = "ProdTrack";

        workbook.created = new Date();

        workbook.modified = new Date();

        const worksheet = workbook.addWorksheet(
            "Recruitment Candidates",
            {
                views: [
                    {
                        state: "frozen",
                        ySplit: 1,
                    },
                ],
            }
        );

        // ==================================================
        // STATIC EXCEL COLUMNS
        // ==================================================

        const columns = [
            {
                header: "Sr. No.",
                key: "serial_number",
                width: 10,
            },
            {
                header: "Application Reference",
                key: "application_ref",
                width: 32,
            },
            {
                header: "Candidate Name",
                key: "candidate_name",
                width: 28,
            },
            {
                header: "Email Address",
                key: "email",
                width: 35,
            },
            {
                header: "Mobile Number",
                key: "mobile_number",
                width: 20,
            },
            {
                header: "Recruitment Form",
                key: "form_title",
                width: 35,
            },
            {
                header: "Form Version",
                key: "form_version",
                width: 15,
            },
            {
                header: "Application Date (IST)",
                key: "submitted_at",
                width: 26,
            },
            {
                header: "Candidate Status",
                key: "status",
                width: 22,
            },
        ];

        // ==================================================
        // ADD DYNAMIC QUESTION COLUMNS
        // ==================================================

        const multipleForms =
            new Set(
                applications.map(
                    (application) =>
                        application.form_id
                )
            ).size > 1;

        const multipleVersions =
            new Set(
                applications.map(
                    (application) =>
                        `${application.form_id}_${application.form_version}`
                )
            ).size > 1;

        dynamicQuestions.forEach((question) => {
            let header = question.questionText;

            if (multipleForms) {
                header =
                    `${question.formTitle} - ${header}`;
            }

            if (multipleVersions) {
                header =
                    `${header} (V${question.formVersion})`;
            }

            columns.push({
                header: safeText(header),

                key: `question_${question.key}`,

                width:
                    question.questionType === "LONG_TEXT"
                        ? 50
                        : 30,
            });
        });

        // ==================================================
        // ADD RESUME AND INTERVIEW COLUMNS
        // ==================================================

        columns.push(
            {
                header: "Resume / Document Availability",
                key: "resume_available",
                width: 28,
            },
            {
                header: "Interview Status",
                key: "interview_status",
                width: 20,
            },
            {
                header: "Interview Date",
                key: "interview_date",
                width: 20,
            },
            {
                header: "Interview Rating (Out of 5)",
                key: "interview_rating",
                width: 24,
            },
            {
                header: "HR Interview Feedback",
                key: "interview_feedback",
                width: 60,
            },
            {
                header: "Interview Decision",
                key: "interview_result",
                width: 22,
            }
        );

        worksheet.columns = columns;

        // ==================================================
        // FORMAT HEADER ROW
        // ==================================================

        const headerRow = worksheet.getRow(1);

        headerRow.height = 45;

        headerRow.eachCell((cell) => {
            cell.font = {
                name: "Calibri",
                size: 11,
                bold: true,
                color: {
                    argb: "FFFFFFFF",
                },
            };

            cell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: {
                    argb: "FF17365D",
                },
            };

            cell.alignment = {
                horizontal: "center",
                vertical: "middle",
                wrapText: true,
            };

            cell.border = CELL_BORDER;
        });

        // ==================================================
        // ADD CANDIDATE DATA ROWS
        // ==================================================

        applications.forEach(
            (application, index) => {
                const applicationId = String(
                    application.application_id
                );

                const hasInterview = Boolean(
                    application.interview_id
                );

                const rowData = {
                    serial_number:
                        index + 1,

                    application_ref:
                        safeText(
                            application.application_ref
                        ),

                    candidate_name:
                        safeText(
                            application.candidate_name
                        ),

                    email:
                        safeText(application.email),

                    mobile_number:
                        safeText(
                            application.mobile_number
                        ),

                    form_title:
                        safeText(
                            application.form_title
                        ),

                    form_version:
                        `V${application.form_version}`,

                    submitted_at:
                        formatDateTime(
                            application.submitted_at
                        ),

                    status:
                        formatStatus(
                            application.status
                        ),

                    resume_available:
                        resumeAvailability.has(
                            applicationId
                        )
                            ? "Available"
                            : "Not Uploaded",

                    interview_status:
                        hasInterview
                            ? "Recorded"
                            : "Pending",

                    interview_date:
                        formatInterviewDate(
                            application.interview_date
                        ),

                    interview_rating:
                        application.interview_rating != null
                            ? Number(
                                application.interview_rating
                            )
                            : "",

                    interview_feedback:
                        safeText(
                            application.interview_feedback
                        ),

                    interview_result:
                        formatStatus(
                            application.interview_result
                        ),
                };

                // Add submitted dynamic answers.

                const answerMap =
                    candidateAnswers.get(
                        applicationId
                    );

                dynamicQuestions.forEach(
                    (question) => {
                        rowData[
                            `question_${question.key}`
                        ] =
                            answerMap?.get(
                                question.key
                            ) ?? "";
                    }
                );

                const row = worksheet.addRow(
                    rowData
                );

                // ==========================================
                // FORMAT ALL DATA CELLS
                // ==========================================

                let estimatedLines = 1;

                row.eachCell(
                    { includeEmpty: true },
                    (cell, columnNumber) => {
                        cell.font = {
                            name: "Calibri",
                            size: 11,
                            color: {
                                argb: "FF1E293B",
                            },
                        };

                        cell.alignment = {
                            vertical: "middle",
                            horizontal: "left",
                            wrapText: true,
                        };

                        cell.border = CELL_BORDER;

                        cell.fill = {
                            type: "pattern",
                            pattern: "solid",

                            fgColor: {
                                argb:
                                    index % 2 === 0
                                        ? "FFFFFFFF"
                                        : "FFF1F5F9",
                            },
                        };

                        // Estimate row height for wrapped text.

                        const text = String(
                            cell.value ?? ""
                        );

                        const width =
                            worksheet.getColumn(
                                columnNumber
                            ).width || 20;

                        const lines = text
                            .split("\n")
                            .reduce(
                                (total, line) =>
                                    total +
                                    Math.max(
                                        1,
                                        Math.ceil(
                                            line.length /
                                            Math.max(
                                                10,
                                                width - 4
                                            )
                                        )
                                    ),
                                0
                            );

                        estimatedLines = Math.max(
                            estimatedLines,
                            lines
                        );
                    }
                );

                row.height = Math.min(
                    400,

                    Math.max(
                        30,
                        estimatedLines * 16
                    )
                );

                // Keep mobile numbers as text.

                row.getCell(
                    "mobile_number"
                ).numFmt = "@";

                row.getCell(
                    "serial_number"
                ).alignment = {
                    horizontal: "center",
                    vertical: "middle",
                };

                // ==========================================
                // APPLY CANDIDATE STATUS COLOR
                // ==========================================

                applyStatusColor(
                    row.getCell("status"),
                    application.status
                );

                // ==========================================
                // APPLY INTERVIEW RESULT COLOR
                // ==========================================

                applyStatusColor(
                    row.getCell(
                        "interview_result"
                    ),
                    application.interview_result
                );

                // ==========================================
                // RESUME AVAILABILITY COLOR
                // ==========================================

                applyStatusColor(
                    row.getCell(
                        "resume_available"
                    ),

                    resumeAvailability.has(
                        applicationId
                    )
                        ? "SELECTED"
                        : "PENDING"
                );

                // ==========================================
                // INTERVIEW STATUS COLOR
                // ==========================================

                applyStatusColor(
                    row.getCell(
                        "interview_status"
                    ),

                    hasInterview
                        ? "SELECTED"
                        : "ON_HOLD"
                );

                row.getCell(
                    "interview_rating"
                ).alignment = {
                    horizontal: "center",
                    vertical: "middle",
                };
            }
        );

        // ==================================================
        // ENABLE EXCEL HEADER FILTERS
        // ==================================================

        worksheet.autoFilter = {
            from: {
                row: 1,
                column: 1,
            },

            to: {
                row: 1,
                column: columns.length,
            },
        };

        // ==================================================
        // GENERATE EXCEL FILE
        // ==================================================

        const buffer =
            await workbook.xlsx.writeBuffer();

        // ==================================================
        // GENERATE DOWNLOAD FILENAME
        // ==================================================

        const dateParts =
            new Intl.DateTimeFormat("en-CA", {
                timeZone: "Asia/Kolkata",
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
            }).formatToParts(new Date());

        const year = dateParts.find(
            (part) => part.type === "year"
        ).value;

        const month = dateParts.find(
            (part) => part.type === "month"
        ).value;

        const day = dateParts.find(
            (part) => part.type === "day"
        ).value;

        const filename =
            `Recruitment_Candidates_${year}-${month}-${day}.xlsx`;

        // ==================================================
        // SEND EXCEL DOWNLOAD RESPONSE
        // ==================================================

        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );

        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${filename}"`
        );

        res.setHeader(
            "Cache-Control",
            "private, no-store"
        );

        res.setHeader(
            "X-Content-Type-Options",
            "nosniff"
        );

        return res.status(200).send(
            Buffer.from(buffer)
        );

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();

            } catch (rollbackError) {
                console.error(
                    "Recruitment export rollback error:",
                    rollbackError
                );
            }
        }

        console.error(
            "Recruitment Excel export error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Unable to export recruitment candidates.",
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

// ======================================================
// EXPORT CONTROLLER FUNCTIONS
// ======================================================

module.exports = {
    exportRecruitmentCandidates,
};

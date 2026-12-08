
const db = require("../../config/db");
const config = require("../../config/recruitmentConfig");

const fs = require("fs").promises;
const path = require("path");
const { randomUUID } = require("crypto");

// ======================================================
// HELPERS
// ======================================================

const createError = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

const handleError = (res, error) => {
  if (!error.status) {
    console.error("Public Recruitment Error:", error);
  }

  return res.status(error.status || 500).json({
    success: false,
    message: error.status
      ? error.message
      : "Unable to process your application. Please try again.",
  });
};

const parseOptions = (value) => {
  if (!value) return [];

  if (Array.isArray(value)) {
    return value;
  }

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const generateApplicationReference = () => {
  return `APP-${randomUUID().toUpperCase()}`;
};

const validateEmail = (value) => {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
};

const validatePhone = (value) => {
  const digits = value.replace(/\D/g, "");

  return (
    /^[+\d\s()-]+$/.test(value) &&
    digits.length >= 7 &&
    digits.length <= 15 &&
    value.length <= 20
  );
};

// Remove uploaded files if submission fails.
const cleanupFiles = async (files = []) => {
  await Promise.all(
    files.map(async (file) => {
      if (!file.filename) return;

      const filePath = path.join(
        config.uploadDirectory,
        path.basename(file.filename)
      );

      try {
        await fs.unlink(filePath);
      } catch (error) {
        if (error.code !== "ENOENT") {
          console.error(
            "Recruitment file cleanup failed:",
            error.message
          );
        }
      }
    })
  );
};

// Preliminary file signature validation.
const validateFileSignature = async (file) => {
  const filePath = path.join(
    config.uploadDirectory,
    path.basename(file.filename)
  );

  const extension = path.extname(file.filename).toLowerCase();

  const handle = await fs.open(filePath, "r");

  try {
    const buffer = Buffer.alloc(5);

    const { bytesRead } = await handle.read(
      buffer,
      0,
      buffer.length,
      0
    );

    if (extension === ".pdf") {
      if (
        bytesRead < 5 ||
        buffer.toString("ascii") !== "%PDF-"
      ) {
        throw createError("Invalid PDF file.");
      }
    } else if (extension === ".docx") {
      if (
        bytesRead < 4 ||
        buffer[0] !== 0x50 ||
        buffer[1] !== 0x4b ||
        buffer[2] !== 0x03 ||
        buffer[3] !== 0x04
      ) {
        throw createError("Invalid DOCX file.");
      }
    } else {
      throw createError("Unsupported file format.");
    }
  } finally {
    await handle.close();
  }
};

// ======================================================
// GET PUBLIC RECRUITMENT FORM
// ======================================================

const getPublicForm = async (req, res) => {
  let connection;

  try {
    const slug = String(req.params.slug || "").trim();

    if (!slug || slug.length > 100) {
      throw createError("Invalid recruitment form.", 404);
    }

    connection = await db.getConnection();

    await connection.beginTransaction();

    const [forms] = await connection.query(
      `
      SELECT
        form_id,
        title,
        description,
        form_slug,
        version_no

      FROM recruitment_form

      WHERE form_slug = ?
      AND status = 'PUBLISHED'

      LOCK IN SHARE MODE
      `,
      [slug]
    );

    if (!forms.length) {
      throw createError(
        "This recruitment form is unavailable or closed.",
        404
      );
    }

    const form = forms[0];

    const [questions] = await connection.query(
      `
      SELECT
        question_id,
        question_text,
        question_type,
        options_json,
        placeholder,
        is_required,
        sort_order

      FROM recruitment_question

      WHERE form_id = ?
      AND is_active = 1

      ORDER BY sort_order ASC, question_id ASC
      `,
      [form.form_id]
    );

    await connection.commit();

    res.set("Cache-Control", "no-store");

    return res.json({
      success: true,

      form: {
        title: form.title,
        description: form.description,
        form_slug: form.form_slug,
        version_no: form.version_no,
      },

      questions: questions.map((question) => ({
        ...question,
        options_json: parseOptions(
          question.options_json
        ),
      })),

      configuration: {
        max_file_size_mb: config.maxFileSizeMB,

        allowed_file_types: [
          ".pdf",
          ".docx",
        ],

        privacy_notice_version:
          config.privacyNoticeVersion,
      },
    });

  } catch (error) {
    if (connection) {
      await connection.rollback().catch(console.error);
    }

    return handleError(res, error);

  } finally {
    if (connection) {
      connection.release();
    }
  }
};

// ======================================================
// VALIDATE DYNAMIC QUESTION ANSWERS
// ======================================================

const validateAnswer = (question, value) => {
  const isRequired = Number(question.is_required) === 1;

  const questionName = question.question_text;

  const type = question.question_type;

  const isEmpty =
    value === undefined ||
    value === null ||
    (typeof value === "string" && !value.trim()) ||
    (Array.isArray(value) && value.length === 0);

  if (isEmpty) {
    if (isRequired) {
      throw createError(`${questionName} is required.`);
    }

    return {
      answer_text: null,
      answer_json: null,
    };
  }

  const options = parseOptions(question.options_json);

  // Checkbox questions support multiple answers.
  if (type === "CHECKBOX") {
    if (!Array.isArray(value)) {
      throw createError(
        `Invalid selection for ${questionName}.`
      );
    }

    const selected = [
      ...new Set(value),
    ];

    if (
      selected.some(
        (option) =>
          typeof option !== "string" ||
          !options.includes(option)
      )
    ) {
      throw createError(
        `Invalid selection for ${questionName}.`
      );
    }

    return {
      answer_text: null,
      answer_json: JSON.stringify(selected),
    };
  }

  if (
    typeof value !== "string" &&
    typeof value !== "number"
  ) {
    throw createError(
      `Invalid answer for ${questionName}.`
    );
  }

  const text = String(value).trim();

  if (text.length > 5000) {
    throw createError(
      `Answer is too long for ${questionName}.`
    );
  }

  switch (type) {
    case "SHORT_TEXT":
      if (text.length > 500) {
        throw createError(
          `${questionName} must not exceed 500 characters.`
        );
      }
      break;

    case "EMAIL":
      if (text.length > 160 || !validateEmail(text)) {
        throw createError(
          `Enter a valid email for ${questionName}.`
        );
      }
      break;

    case "PHONE":
      if (!validatePhone(text)) {
        throw createError(
          `Enter a valid phone number for ${questionName}.`
        );
      }
      break;

    case "NUMBER":
      if (!Number.isFinite(Number(text))) {
        throw createError(
          `Enter a valid number for ${questionName}.`
        );
      }
      break;

    case "RADIO":
    case "DROPDOWN":
      if (!options.includes(text)) {
        throw createError(
          `Invalid option for ${questionName}.`
        );
      }
      break;

    case "DATE": {
      const validFormat = /^\d{4}-\d{2}-\d{2}$/.test(text);

      const date = new Date(`${text}T00:00:00.000Z`);

      if (
        !validFormat ||
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== text
      ) {
        throw createError(
          `Enter a valid date for ${questionName}.`
        );
      }

      break;
    }

    case "LONG_TEXT":
      break;

    default:
      throw createError(
        `Unsupported question type for ${questionName}.`
      );
  }

  return {
    answer_text: text,
    answer_json: null,
  };
};

// ======================================================
// SUBMIT CANDIDATE APPLICATION
// ======================================================

const submitApplication = async (req, res) => {
  let connection;
  let committed = false;

  const uploadedFiles = Array.isArray(req.files)
    ? req.files
    : [];

  try {
    const slug = String(req.params.slug || "").trim();

    if (!slug || slug.length > 100) {
      throw createError("Invalid recruitment form.", 404);
    }

    const body = req.body || {};

    const candidateName = String(
      body.candidate_name ?? ""
    ).trim();

    const email = String(
      body.email ?? ""
    ).trim().toLowerCase();

    const mobileNumber = String(
      body.mobile_number ?? ""
    ).trim();

    const formVersion = Number(body.form_version);

    const consentAccepted =
      body.consent_accepted === true ||
      body.consent_accepted === "true";

    // Validate candidate information.
    if (!candidateName || candidateName.length > 150) {
      throw createError(
        "Please enter a valid candidate name."
      );
    }

    if (
      !email ||
      email.length > 160 ||
      !validateEmail(email)
    ) {
      throw createError(
        "Please enter a valid email address."
      );
    }

    if (!validatePhone(mobileNumber)) {
      throw createError(
        "Please enter a valid mobile number."
      );
    }

    if (!consentAccepted) {
      throw createError(
        "You must accept the privacy notice."
      );
    }

    if (
      body.privacy_notice_version !==
      config.privacyNoticeVersion
    ) {
      throw createError(
        "The privacy notice has changed. Reload the form.",
        409
      );
    }

    if (
      !Number.isSafeInteger(formVersion) ||
      formVersion < 1
    ) {
      throw createError("Invalid form version.");
    }

    // Parse dynamic answers.
    let answers;

    try {
      answers =
        typeof body.answers === "string"
          ? JSON.parse(body.answers)
          : body.answers ?? {};
    } catch {
      throw createError("Invalid answer data.");
    }

    if (
      !answers ||
      typeof answers !== "object" ||
      Array.isArray(answers)
    ) {
      throw createError("Invalid answer data.");
    }

    if (Object.keys(answers).length > 50) {
      throw createError("Too many answers.");
    }

    // Validate uploaded file signatures.
    for (const file of uploadedFiles) {
      await validateFileSignature(file);
    }

    connection = await db.getConnection();

    await connection.beginTransaction();

    // Lock the form during submission.
    const [forms] = await connection.query(
      `
      SELECT *
      FROM recruitment_form
      WHERE form_slug = ?
      FOR UPDATE
      `,
      [slug]
    );

    if (
      !forms.length ||
      forms[0].status !== "PUBLISHED"
    ) {
      throw createError(
        "This recruitment form is no longer accepting applications.",
        404
      );
    }

    const form = forms[0];

    if (Number(form.version_no) !== formVersion) {
      throw createError(
        "This form has been updated. Please reload and submit again.",
        409
      );
    }

    // Retrieve active questions.
    const [questions] = await connection.query(
      `
      SELECT *
      FROM recruitment_question

      WHERE form_id = ?
      AND is_active = 1

      ORDER BY sort_order ASC, question_id ASC
      `,
      [form.form_id]
    );

    const validAnswerIds = new Set(
      questions
        .filter((q) => q.question_type !== "FILE")
        .map((q) => String(q.question_id))
    );

    for (const key of Object.keys(answers)) {
      if (!validAnswerIds.has(key)) {
        throw createError("Unknown question answer.");
      }
    }

    const validFileFields = new Set(
      questions
        .filter((q) => q.question_type === "FILE")
        .map((q) => `file_${q.question_id}`)
    );

    const fileMap = new Map();

    for (const file of uploadedFiles) {
      if (!validFileFields.has(file.fieldname)) {
        throw createError("Invalid file upload field.");
      }

      if (fileMap.has(file.fieldname)) {
        throw createError(
          "Only one file is allowed per question."
        );
      }

      fileMap.set(file.fieldname, file);
    }

    const validatedAnswers = [];

    // Validate all dynamic questions.
    for (const question of questions) {
      let answerText = null;
      let answerJson = null;
      let uploadedFile = null;

      if (question.question_type === "FILE") {
        uploadedFile =
          fileMap.get(`file_${question.question_id}`) ||
          null;

        if (
          Number(question.is_required) === 1 &&
          !uploadedFile
        ) {
          throw createError(
            `${question.question_text} is required.`
          );
        }
      } else {
        const result = validateAnswer(
          question,
          answers[String(question.question_id)]
        );

        answerText = result.answer_text;
        answerJson = result.answer_json;
      }

      validatedAnswers.push({
        question,
        answerText,
        answerJson,
        uploadedFile,
      });
    }

    const applicationRef =
      generateApplicationReference();

    const retentionDays = Number(form.retention_days);

    if (
      !Number.isInteger(retentionDays) ||
      retentionDays < 1 ||
      retentionDays > 3650
    ) {
      throw createError(
        "Recruitment form configuration is invalid.",
        500
      );
    }

    // Insert candidate application.
    const [applicationResult] = await connection.query(
      `
      INSERT INTO recruitment_application (
        form_id,
        application_ref,
        form_version,
        form_title,
        candidate_name,
        email,
        mobile_number,
        status,
        consent_accepted,
        privacy_notice_version,
        is_read,
        expires_at
      )

      VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        'NEW', 1, ?, 0,
        DATE_ADD(NOW(), INTERVAL ? DAY)
      )
      `,
      [
        form.form_id,
        applicationRef,
        form.version_no,
        form.title,
        candidateName,
        email,
        mobileNumber,
        config.privacyNoticeVersion,
        retentionDays,
      ]
    );

    const applicationId =
      applicationResult.insertId;

    // Save dynamic answers and question snapshots.
    for (const item of validatedAnswers) {
      const question = item.question;
      const file = item.uploadedFile;

      await connection.query(
        `
        INSERT INTO recruitment_answer (
          application_id,
          question_id,
          question_text,
          question_type,
          question_options_json,
          question_sort_order,
          answer_text,
          answer_json,
          file_path,
          original_filename,
          file_mime_type,
          file_size_bytes
        )

        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          applicationId,

          question.question_id,

          question.question_text,

          question.question_type,

          question.options_json
            ? JSON.stringify(
                parseOptions(question.options_json)
              )
            : null,

          question.sort_order,

          item.answerText,

          item.answerJson,

          file
            ? path.basename(file.filename)
            : null,

          file
            ? path.basename(file.originalname).slice(0, 255)
            : null,

          file
            ? file.mimetype
            : null,

          file
            ? file.size
            : null,
        ]
      );
    }

    await connection.commit();

    committed = true;

    res.set("Cache-Control", "no-store");

    return res.status(201).json({
      success: true,

      message:
        "Your application has been submitted successfully.",

      application_ref: applicationRef,
    });

  } catch (error) {
    if (connection && !committed) {
      await connection.rollback().catch(console.error);
    }

    if (!committed) {
      await cleanupFiles(uploadedFiles);
    }

    return handleError(res, error);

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
  getPublicForm,
  submitApplication,
};

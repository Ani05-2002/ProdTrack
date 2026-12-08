
const db = require("../../config/db");
const { randomUUID } = require("crypto");
const config = require("../../config/recruitmentConfig");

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
    console.error("Recruitment Form Error:", error);
  }

  return res.status(error.status || 500).json({
    success: false,
    message: error.status
      ? error.message
      : "Something went wrong while managing the form.",
  });
};

// Generate a unique and stable public form slug.
const generateSlug = (title) => {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .substring(0, 50);

  return `${slug || "interview"}-${randomUUID()}`;
};

// Generate the candidate registration URL.
const getPublicLink = (slug) => {
  return `${config.publicUrl}/apply/${slug}`;
};

// Safely parse JSON returned by MySQL.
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

// Validate a form ID.
const validateId = (value) => {
  const id = Number(value);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw createError("Invalid form ID.");
  }

  return id;
};

// ======================================================
// VALIDATE FORM DATA
// ======================================================

const validateForm = (body = {}) => {
  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim();

  if (!title || title.length > 200) {
    throw createError(
      "Form title is required and must not exceed 200 characters."
    );
  }

  if (description.length > 10000) {
    throw createError("Form description is too long.");
  }

  const retentionDays = Number(
    body.retention_days ?? config.retentionDays
  );

  if (
    !Number.isInteger(retentionDays) ||
    retentionDays < 1 ||
    retentionDays > 3650
  ) {
    throw createError("Invalid retention period.");
  }

  if (
    body.questions !== undefined &&
    !Array.isArray(body.questions)
  ) {
    throw createError("Questions must be an array.");
  }

  const questions = body.questions || [];

  if (questions.length > 50) {
    throw createError(
      "A maximum of 50 questions is allowed per form."
    );
  }

  const validatedQuestions = questions.map((question, index) => {
    if (!question || typeof question !== "object") {
      throw createError(`Invalid question ${index + 1}.`);
    }

    const text = String(
      question.question_text ?? ""
    ).trim();

    const type = String(
      question.question_type || "SHORT_TEXT"
    ).toUpperCase();

    const placeholder = String(
      question.placeholder ?? ""
    ).trim();

    if (!text || text.length > 500) {
      throw createError(
        `Invalid question text at question ${index + 1}.`
      );
    }

    if (!config.questionTypes.includes(type)) {
      throw createError(
        `Invalid question type at question ${index + 1}.`
      );
    }

    if (placeholder.length > 200) {
      throw createError(
        `Placeholder is too long at question ${index + 1}.`
      );
    }

    let options = [];

    const optionTypes = [
      "RADIO",
      "CHECKBOX",
      "DROPDOWN",
    ];

    if (optionTypes.includes(type)) {
      if (!Array.isArray(question.options_json)) {
        throw createError(
          `Options are required for question ${index + 1}.`
        );
      }

      options = [
        ...new Set(
          question.options_json
            .map((option) => String(option ?? "").trim())
            .filter(Boolean)
        ),
      ];

      if (
        options.length < 2 ||
        options.length > 50 ||
        options.some((option) => option.length > 200)
      ) {
        throw createError(
          `Question ${index + 1} must have 2 to 50 valid options.`
        );
      }
    }

    return {
      question_text: text,
      question_type: type,
      options_json: options.length
        ? JSON.stringify(options)
        : null,
      placeholder: placeholder || null,
      is_required:
        question.is_required === true ||
        question.is_required === 1
          ? 1
          : 0,
      sort_order: index + 1,
    };
  });

  const fileQuestions = validatedQuestions.filter(
    (question) => question.question_type === "FILE"
  );

  if (fileQuestions.length > 3) {
    throw createError(
      "A maximum of 3 file upload questions is allowed."
    );
  }

  return {
    title,
    description,
    retention_days: retentionDays,
    questions: validatedQuestions,
  };
};

// ======================================================
// INSERT FORM QUESTIONS
// ======================================================

const insertQuestions = async (
  connection,
  formId,
  questions
) => {
  for (const question of questions) {
    await connection.query(
      `
      INSERT INTO recruitment_question (
        form_id,
        question_text,
        question_type,
        options_json,
        placeholder,
        is_required,
        sort_order,
        is_active
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
      `,
      [
        formId,
        question.question_text,
        question.question_type,
        question.options_json,
        question.placeholder,
        question.is_required,
        question.sort_order,
      ]
    );
  }
};

// ======================================================
// GET ALL RECRUITMENT FORMS
// ======================================================

const getForms = async (req, res) => {
  try {
    const [forms] = await db.query(`
      SELECT
        f.*,

        (
          SELECT COUNT(*)
          FROM recruitment_question q
          WHERE q.form_id = f.form_id
          AND q.is_active = 1
        ) AS question_count,

        (
          SELECT COUNT(*)
          FROM recruitment_application a
          WHERE a.form_id = f.form_id
        ) AS application_count,

        (
          SELECT COUNT(*)
          FROM recruitment_application a
          WHERE a.form_id = f.form_id
          AND a.is_read = 0
        ) AS unread_count

      FROM recruitment_form f

      ORDER BY f.created_at DESC, f.form_id DESC
    `);

    return res.json({
      success: true,

      forms: forms.map((form) => ({
        ...form,

        public_link: getPublicLink(
          form.form_slug
        ),
      })),
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// ======================================================
// GET SINGLE FORM WITH QUESTIONS
// ======================================================

const getFormById = async (req, res) => {
  let connection;

  try {
    const formId = validateId(req.params.id);

    connection = await db.getConnection();

    await connection.beginTransaction();

    const [forms] = await connection.query(
      `
      SELECT *
      FROM recruitment_form
      WHERE form_id = ?
      LOCK IN SHARE MODE
      `,
      [formId]
    );

    if (!forms.length) {
      throw createError("Form not found.", 404);
    }

    const [questions] = await connection.query(
      `
      SELECT *
      FROM recruitment_question

      WHERE form_id = ?
      AND is_active = 1

      ORDER BY sort_order ASC, question_id ASC
      `,
      [formId]
    );

    await connection.commit();

    return res.json({
      success: true,

      form: {
        ...forms[0],

        public_link: getPublicLink(
          forms[0].form_slug
        ),
      },

      questions: questions.map((question) => ({
        ...question,

        options_json: parseOptions(
          question.options_json
        ),
      })),
    });
  } catch (error) {
    if (connection) {
      await connection.rollback();
    }

    return handleError(res, error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
};

// ======================================================
// CREATE RECRUITMENT FORM
// ======================================================

const createForm = async (req, res) => {
  let connection;

  try {
    const form = validateForm(req.body);

    const createdBy = req.user.id;

    const slug = generateSlug(form.title);

    connection = await db.getConnection();

    await connection.beginTransaction();

    const [result] = await connection.query(
      `
      INSERT INTO recruitment_form (
        title,
        description,
        form_slug,
        status,
        version_no,
        retention_days,
        auto_cleanup_enabled,
        created_by
      )
      VALUES (?, ?, ?, 'DRAFT', 1, ?, 0, ?)
      `,
      [
        form.title,
        form.description || null,
        slug,
        form.retention_days,
        createdBy,
      ]
    );

    const formId = result.insertId;

    await insertQuestions(
      connection,
      formId,
      form.questions
    );

    await connection.commit();

    return res.status(201).json({
      success: true,

      message:
        "Recruitment form created successfully.",

      form_id: formId,

      version_no: 1,

      form_slug: slug,

      public_link: getPublicLink(slug),
    });

  } catch (error) {
    if (connection) {
      await connection.rollback();
    }

    return handleError(res, error);

  } finally {
    if (connection) {
      connection.release();
    }
  }
};

// ======================================================
// UPDATE RECRUITMENT FORM
// ======================================================

const updateForm = async (req, res) => {
  let connection;

  try {
    const formId = validateId(req.params.id);

    // Updates require the complete question list.
    if (!Array.isArray(req.body?.questions)) {
      throw createError("Complete question list is required.");
    }

    const form = validateForm(req.body);

    const expectedVersion = Number(req.body.version_no);

    if (
      !Number.isInteger(expectedVersion) ||
      expectedVersion < 1
    ) {
      throw createError("Form version is required.");
    }

    connection = await db.getConnection();

    await connection.beginTransaction();

    const [existingForms] = await connection.query(
      `
      SELECT *
      FROM recruitment_form
      WHERE form_id = ?
      FOR UPDATE
      `,
      [formId]
    );

    if (!existingForms.length) {
      throw createError("Form not found.", 404);
    }

    const existingForm = existingForms[0];

    if (Number(existingForm.version_no) !== expectedVersion) {
      throw createError(
        "This form has changed. Reload it before editing.",
        409
      );
    }

    // Published forms must be closed before editing.
    if (existingForm.status === "PUBLISHED") {
      throw createError(
        "Close the published form before editing."
      );
    }

    // Update the form without changing its public URL.
    await connection.query(
      `
      UPDATE recruitment_form

      SET
        title = ?,
        description = ?,
        retention_days = ?,
        version_no = version_no + 1,
        updated_at = CURRENT_TIMESTAMP

      WHERE form_id = ?
      `,
      [
        form.title,
        form.description || null,
        form.retention_days,
        formId,
      ]
    );

    // Deactivate old questions to preserve candidate history.
    await connection.query(
      `
      UPDATE recruitment_question
      SET is_active = 0
      WHERE form_id = ?
      AND is_active = 1
      `,
      [formId]
    );

    // Add updated questions.
    await insertQuestions(
      connection,
      formId,
      form.questions
    );

    await connection.commit();

    return res.json({
      success: true,

      message:
        "Recruitment form updated successfully.",

      form_id: formId,

      version_no: expectedVersion + 1,

      public_link: getPublicLink(
        existingForm.form_slug
      ),
    });

  } catch (error) {
    if (connection) {
      await connection.rollback();
    }

    return handleError(res, error);

  } finally {
    if (connection) {
      connection.release();
    }
  }
};

// ======================================================
// PUBLISH RECRUITMENT FORM
// ======================================================

const publishForm = async (req, res) => {
  let connection;

  try {
    const formId = validateId(req.params.id);

    connection = await db.getConnection();

    await connection.beginTransaction();

    const [forms] = await connection.query(
      `
      SELECT *
      FROM recruitment_form
      WHERE form_id = ?
      FOR UPDATE
      `,
      [formId]
    );

    if (!forms.length) {
      throw createError("Form not found.", 404);
    }

    const [questions] = await connection.query(
      `
      SELECT COUNT(*) AS total
      FROM recruitment_question
      WHERE form_id = ?
      AND is_active = 1
      `,
      [formId]
    );

    if (Number(questions[0].total) === 0) {
      throw createError(
        "Add at least one question before publishing."
      );
    }

    if (forms[0].status !== "PUBLISHED") {
      await connection.query(
        `
        UPDATE recruitment_form

        SET
          status = 'PUBLISHED',
          published_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP

        WHERE form_id = ?
        `,
        [formId]
      );
    }

    await connection.commit();

    return res.json({
      success: true,

      message:
        "Recruitment form published successfully.",

      public_link: getPublicLink(
        forms[0].form_slug
      ),
    });

  } catch (error) {
    if (connection) {
      await connection.rollback();
    }

    return handleError(res, error);

  } finally {
    if (connection) {
      connection.release();
    }
  }
};

// ======================================================
// CLOSE RECRUITMENT FORM
// ======================================================

const closeForm = async (req, res) => {
  try {
    const formId = validateId(req.params.id);

    const [result] = await db.query(
      `
      UPDATE recruitment_form

      SET
        status = 'CLOSED',
        updated_at = CURRENT_TIMESTAMP

      WHERE form_id = ?
      `,
      [formId]
    );

    if (!result.affectedRows) {
      const [forms] = await db.query(
        "SELECT form_id FROM recruitment_form WHERE form_id = ?",
        [formId]
      );

      if (!forms.length) {
        throw createError("Form not found.", 404);
      }
    }

    return res.json({
      success: true,

      message:
        "Recruitment form closed successfully.",
    });

  } catch (error) {
    return handleError(res, error);
  }
};

// ======================================================
// DELETE RECRUITMENT FORM
// ======================================================

const deleteForm = async (req, res) => {
  let connection;

  try {
    const formId = validateId(req.params.id);

    connection = await db.getConnection();

    await connection.beginTransaction();

    const [forms] = await connection.query(
      `
      SELECT *
      FROM recruitment_form
      WHERE form_id = ?
      FOR UPDATE
      `,
      [formId]
    );

    if (!forms.length) {
      throw createError("Form not found.", 404);
    }

    if (forms[0].status === "PUBLISHED") {
      throw createError(
        "Close the form before deleting it."
      );
    }

    // Protect existing candidate applications.
    const [applications] = await connection.query(
      `
      SELECT COUNT(*) AS total
      FROM recruitment_application
      WHERE form_id = ?
      `,
      [formId]
    );

    if (Number(applications[0].total) > 0) {
      throw createError(
        "This form contains candidate applications. Close the form instead of deleting it."
      );
    }

    // Delete questions first because of foreign keys.
    await connection.query(
      `
      DELETE FROM recruitment_question
      WHERE form_id = ?
      `,
      [formId]
    );

    // Delete the recruitment form.
    await connection.query(
      `
      DELETE FROM recruitment_form
      WHERE form_id = ?
      `,
      [formId]
    );

    await connection.commit();

    return res.json({
      success: true,

      message:
        "Recruitment form deleted successfully.",
    });

  } catch (error) {
    if (connection) {
      await connection.rollback();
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
  getForms,
  getFormById,
  createForm,
  updateForm,
  publishForm,
  closeForm,
  deleteForm,
};

// Imports the shared MySQL database connection pool.
const db = require("../config/db");
const {
  getGuideFilename,
  cleanupProjectGuideFiles
} = require("../utils/projectGuideCleanup");
const { TEAM_LEAD_ROLE_SQL, INDEXER_ROLE_SQL } = require("../utils/roleSql");


// ============================================================
// 1. GET ALL PROJECTS
// ============================================================

// Gets all projects for the Core Team Project Master screen.
const getAllProjects = async (req, res) => {
  try {
    // Loads projects with reporting category and calculated assigned team size.
    const [projects] = await db.query(
      `
      SELECT
        p.project_id AS id,
        p.project_code,
        p.project_name,
        p.client_name,

        p.category_id,
        rc.name AS reporting_category,

        p.auto_lock_time,
        p.grace_minutes,
        p.daily_target,


        DATE_FORMAT(
          p.start_date,
          '%Y-%m-%d'
        ) AS start_date,

        DATE_FORMAT(
          p.end_date,
          '%Y-%m-%d'
        ) AS end_date,

        p.status,

        COUNT(
          DISTINCT pa.user_id
        ) AS team_size

      FROM project p

      LEFT JOIN reporting_category rc
        ON rc.category_id = p.category_id

      LEFT JOIN project_assignment pa
        ON pa.project_id = p.project_id

      GROUP BY
        p.project_id,
        p.project_code,
        p.project_name,
        p.client_name,
        p.category_id,
        rc.name,
        p.auto_lock_time,
        p.grace_minutes,
        p.daily_target,
        p.start_date,
        p.end_date,
        p.status

      ORDER BY p.project_id ASC
      `
    );

    // Converts calculated MySQL values into normal JavaScript numbers.
    const [categoryMappings] = await db.query(`
  SELECT project_id, category_id
  FROM project_reporting_category
`);

    const categoryIdsByProject = new Map();

    categoryMappings.forEach(({ project_id, category_id }) => {
      const projectId = Number(project_id);

      if (!categoryIdsByProject.has(projectId)) {
        categoryIdsByProject.set(projectId, []);
      }

      categoryIdsByProject.get(projectId).push(Number(category_id));
    });

    const formattedProjects = projects.map((project) => ({
      ...project,
      team_size: Number(project.team_size),
      category_ids: categoryIdsByProject.get(Number(project.id)) || [],
    }));

    // Returns all projects to the frontend.
    return res.status(200).json({
      success: true,
      count: formattedProjects.length,
      projects: formattedProjects,
    });
  } catch (error) {
    // Logs project loading errors in the backend terminal.
    console.error("Get All Projects Error:", error);

    // Returns an error when projects cannot be loaded.
    return res.status(500).json({
      success: false,
      message: "Failed to load projects",
      error: error.message,
    });
  }
};


// ============================================================
// 2. GET TEAM LEADS
// ============================================================

// Gets all active Team Leads for the Project Master dropdown.
const getTeamLeads = async (req, res) => {
  try {
    // Loads active users whose normalized role code is lead.
    const [teamLeads] = await db.query(
      `
      SELECT
        u.user_id AS id,
        u.emp_code AS employee_id,
        u.full_name AS name,
        u.email

      FROM users u

      INNER JOIN role r
        ON r.role_id = u.role_id

      WHERE ${TEAM_LEAD_ROLE_SQL}
        AND u.status = 'active'

      ORDER BY u.full_name ASC
      `
    );

    // Returns Team Lead dropdown values.
    return res.status(200).json({
      success: true,
      count: teamLeads.length,
      teamLeads,
    });
  } catch (error) {
    // Logs Team Lead loading errors.
    console.error("Get Team Leads Error:", error);

    // Returns an error when Team Leads cannot be loaded.
    return res.status(500).json({
      success: false,
      message: "Failed to load Team Leads",
      error: error.message,
    });
  }
};


// ============================================================
// 3. GET REPORTING CATEGORIES
// ============================================================

// Gets reporting categories for the Project Master category dropdown.
const getReportingCategories = async (req, res) => {
  try {
    // Loads all available reporting categories.
    const [categories] = await db.query(
      `
    SELECT
      category_id,
      name,
      role_type
    FROM reporting_category
    ORDER BY role_type ASC, name ASC
  `
    );

    // Returns category dropdown data.
    return res.status(200).json({
      success: true,
      count: categories.length,
      categories,
    });
  } catch (error) {
    // Logs reporting-category loading errors.
    console.error(
      "Get Reporting Categories Error:",
      error
    );

    // Returns an error when categories cannot be loaded.
    return res.status(500).json({
      success: false,
      message: "Failed to load reporting categories",
      error: error.message,
    });
  }
};


// ============================================================
// 4. CREATE PROJECT
// ============================================================

// Creates a new project from the Core Team Project Master screen.
const createProject = async (req, res) => {
  // Stores the MySQL connection used for the transaction.
  let connection;

  try {
    // Reads project details submitted by the frontend or Postman.
    const {
      projectCode,
      projectName,
      clientName,
      categoryId,
      categoryIds,
      autoLockTime,
      graceMinutes,
      dailyTarget,
      teamLeadId,
      startDate,
      endDate,
      status = "active",
    } = req.body;

    // Validates the required project fields.
    if (
      !projectCode ||
      !projectName ||
      !status ||
      (
        !categoryId &&
        (!Array.isArray(categoryIds) || categoryIds.length === 0)
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Project code, project name, reporting category and status are required",
      });
    }
    // Use the first selected category as the primary category
    // for compatibility with the existing project table.
    const primaryCategoryId =
      Array.isArray(categoryIds) && categoryIds.length > 0
        ? Number(categoryIds[0])
        : Number(categoryId);

    // Validates the project status supported by the database.
    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be active or inactive",
      });
    }


    // Validates the optional project-wide daily target.
    if (
      dailyTarget !== undefined &&
      dailyTarget !== null &&
      dailyTarget !== "" &&
      (
        !Number.isSafeInteger(Number(dailyTarget)) ||
        Number(dailyTarget) < 0 ||
        Number(dailyTarget) > 4294967295
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Daily target must be a valid non-negative whole number",
      });
    }

    const normalizedDailyTarget =
      dailyTarget === undefined ||
        dailyTarget === null ||
        dailyTarget === ""
        ? null
        : Number(dailyTarget);
    // Converts the project code into its normalized uppercase form.


    const normalizedProjectCode =
      projectCode.trim().toUpperCase();

    // Checks whether another project already uses this project code.
    const [existingProjects] = await db.query(
      `
      SELECT project_id

      FROM project

      WHERE project_code = ?

      LIMIT 1
      `,
      [normalizedProjectCode]
    );

    // Prevents duplicate project codes.
    if (existingProjects.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Project code already exists",
      });
    }

    // Checks whether the selected reporting category exists.
    const [categoryRows] = await db.query(
      `
      SELECT category_id

      FROM reporting_category

      WHERE category_id = ?

      LIMIT 1
      `,
      [primaryCategoryId]
    );

    // Stops project creation when the category is invalid.
    if (categoryRows.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid reporting category",
      });
    }

    // Validates the selected Team Lead when one is supplied.
    if (
      teamLeadId !== undefined &&
      teamLeadId !== null &&
      teamLeadId !== ""
    ) {
      const [teamLeadRows] = await db.query(
        `
        SELECT
          u.user_id

        FROM users u

        INNER JOIN role r
          ON r.role_id = u.role_id

        WHERE u.user_id = ?
          AND ${TEAM_LEAD_ROLE_SQL}
          AND u.status = 'active'

        LIMIT 1
        `,
        [teamLeadId]
      );

      // Stops project creation when the Team Lead is invalid.
      if (teamLeadRows.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Selected Team Lead is invalid",
        });
      }
    }

    // Gets one database connection for the complete transaction.
    connection = await db.getConnection();

    // Starts the project creation transaction.
    await connection.beginTransaction();

    // Inserts the new project using the official project table.
    const [result] = await connection.query(
      `
      INSERT INTO project (
  project_code,
  project_name,
  client_name,
  category_id,
  status,
  start_date,
  end_date,
  auto_lock_time,
  grace_minutes,
  daily_target
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        normalizedProjectCode,
        projectName.trim(),
        clientName?.trim() || null,
        primaryCategoryId,
        status,
        startDate || null,
        endDate || null,
        autoLockTime || null,
        Number(graceMinutes) || 0,
        normalizedDailyTarget,
      ]
    );

    // Stores the ID generated by MySQL for the new project.
    const newProjectId = result.insertId;
    // Save multiple reporting categories for this project.
    const selectedCategoryIds =
      Array.isArray(categoryIds) && categoryIds.length > 0
        ? [...new Set(categoryIds.map(Number))]
        : [primaryCategoryId];

    // Validate all selected categories.
    if (
      selectedCategoryIds.some(
        (id) => !Number.isInteger(id) || id <= 0
      )
    ) {
      const error = new Error("Invalid reporting category IDs");
      error.status = 400;
      throw error;
    }

    const [validCategories] = await connection.query(
      `SELECT category_id
   FROM reporting_category
   WHERE category_id IN (?)`,
      [selectedCategoryIds]
    );

    if (validCategories.length !== selectedCategoryIds.length) {
      const error = new Error("One or more reporting categories do not exist");
      error.status = 400;
      throw error;
    }

    for (const selectedCategoryId of selectedCategoryIds) {
      await connection.query(
        `INSERT INTO project_reporting_category
       (project_id, category_id)
     VALUES (?, ?)`,
        [newProjectId, selectedCategoryId]
      );
    }

    // Assigns the selected Team Lead to the new project when supplied.
    if (
      teamLeadId !== undefined &&
      teamLeadId !== null &&
      teamLeadId !== ""
    ) {
      await connection.query(
        `
        INSERT INTO project_assignment (
          user_id,
          project_id,
          assigned_by
        )
        VALUES (?, ?, ?)
        `,
        [
          Number(teamLeadId),
          newProjectId,
          req.user?.id || null,
        ]
      );

      await connection.query(
        `
        INSERT INTO project_assignment (
          user_id,
          project_id,
          assigned_by
        )
        SELECT
          u.user_id,
          ?,
          ?
        FROM users u
        INNER JOIN role r
          ON r.role_id = u.role_id
        WHERE u.team_lead_id = ?
          AND u.status = 'active'
          AND ${INDEXER_ROLE_SQL}
        ON DUPLICATE KEY UPDATE
          assigned_by = VALUES(assigned_by)
        `,
        [
          newProjectId,
          req.user?.id || null,
          Number(teamLeadId),
        ]
      );
    }

    // Loads the newly created project for the API response.
    const [newProjectRows] = await connection.query(
      `
      SELECT
        p.project_id AS id,
        p.project_code,
        p.project_name,
        p.client_name,

        p.category_id,
        rc.name AS reporting_category,

        p.auto_lock_time,
        p.grace_minutes,

        DATE_FORMAT(
          p.start_date,
          '%Y-%m-%d'
        ) AS start_date,

        DATE_FORMAT(
          p.end_date,
          '%Y-%m-%d'
        ) AS end_date,

        p.status,

        COUNT(
          DISTINCT pa.user_id
        ) AS team_size

      FROM project p

      LEFT JOIN reporting_category rc
        ON rc.category_id = p.category_id

      LEFT JOIN project_assignment pa
        ON pa.project_id = p.project_id

      WHERE p.project_id = ?

      GROUP BY
        p.project_id,
        p.project_code,
        p.project_name,
        p.client_name,
        p.category_id,
        rc.name,
        p.auto_lock_time,
        p.grace_minutes,
        p.start_date,
        p.end_date,
        p.status

      LIMIT 1
      `,
      [newProjectId]
    );

    // Saves the project and optional Team Lead assignment.
    await connection.commit();

    // Formats the calculated team size as a JavaScript number.
    const createdProject = {
      ...newProjectRows[0],
      team_size: Number(
        newProjectRows[0]?.team_size || 0
      ),
      category_ids: selectedCategoryIds,
    };

    // Returns the newly created project.
    return res.status(201).json({
      success: true,
      message: "Project created successfully",
      project: createdProject,
    });
  } catch (error) {
    // Rolls back all creation changes when an error occurs.
    if (connection) {
      await connection.rollback();
    }

    // Logs the complete project creation error.
    console.error("Create Project Error:", error);

    // Returns the project creation error.
    return res.status(error.status || 500).json({
      success: false,
      message: error.status === 400
        ? error.message
        : "Failed to create project",
      error: error.message,
    });
  } finally {
    // Releases the database connection after the request finishes.
    if (connection) {
      connection.release();
    }
  }
};


// ============================================================
// 5. UPDATE PROJECT
// ============================================================

// Updates an existing project from the Core Team Project Master screen.
const updateProject = async (req, res) => {
  // Stores the MySQL connection used for the transaction.
  let connection;

  try {
    // Gets the project ID directly from the PATCH route.
    const projectId = req.params.id;

    // Reads all editable project fields from the request body.
    const {
      projectCode,
      projectName,
      clientName,
      categoryId,
      categoryIds,
      autoLockTime,
      graceMinutes,
      dailyTarget,
      teamLeadId,
      startDate,
      endDate,
      status,
    } = req.body;

    // Validates the project-wide daily target when provided.
    if (
      dailyTarget !== undefined &&
      dailyTarget !== null &&
      dailyTarget !== "" &&
      (
        !Number.isSafeInteger(Number(dailyTarget)) ||
        Number(dailyTarget) < 0 ||
        Number(dailyTarget) > 4294967295
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Daily target must be a valid non-negative whole number",
      });
    }

    // Converts an empty target to NULL (Not Set).
    const normalizedDailyTarget =
      dailyTarget === undefined ||
        dailyTarget === null ||
        dailyTarget === ""
        ? null
        : Number(dailyTarget);
    // Checks whether the requested project exists.
    const [projectRows] = await db.query(
      `
      SELECT project_id

      FROM project

      WHERE project_id = ?

      LIMIT 1
      `,
      [projectId]
    );

    // Stops when the requested project does not exist.
    if (projectRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
      });
    }

    // Validates status only when the frontend sends it.
    if (
      status !== undefined &&
      !["active", "inactive"].includes(status)
    ) {
      return res.status(400).json({
        success: false,
        message: "Status must be active or inactive",
      });
    }

    // Checks for duplicate project codes when projectCode is supplied.
    if (projectCode) {
      // Converts the supplied project code into uppercase.
      const normalizedProjectCode =
        projectCode.trim().toUpperCase();

      // Searches for another project using the same code.
      const [duplicateRows] = await db.query(
        `
        SELECT project_id

        FROM project

        WHERE project_code = ?
          AND project_id <> ?

        LIMIT 1
        `,
        [
          normalizedProjectCode,
          projectId,
        ]
      );

      // Prevents another project from using the same code.
      if (duplicateRows.length > 0) {
        return res.status(400).json({
          success: false,
          message: "Project code already exists",
        });
      }
    }
    // Determine the primary category when multiple categories are selected.
    const primaryCategoryId =
      Array.isArray(categoryIds) && categoryIds.length > 0
        ? Number(categoryIds[0])
        : categoryId !== undefined && categoryId !== null
          ? Number(categoryId)
          : null;
    // Validates categoryId only when it is supplied.
    if (primaryCategoryId !== null) {
      const [categoryRows] = await db.query(
        `
        SELECT category_id

        FROM reporting_category

        WHERE category_id = ?

        LIMIT 1
        `,
        [primaryCategoryId]
      );

      // Stops the update when the reporting category is invalid.
      if (categoryRows.length === 0) {
        return res.status(400).json({
          success: false,
          message:
            "Selected reporting category is invalid",
        });
      }
    }

    // Validates Team Lead only when a non-empty Team Lead ID is supplied.
    if (
      teamLeadId !== undefined &&
      teamLeadId !== null &&
      teamLeadId !== ""
    ) {
      const [teamLeadRows] = await db.query(
        `
        SELECT
          u.user_id

        FROM users u

        INNER JOIN role r
          ON r.role_id = u.role_id

        WHERE u.user_id = ?
          AND ${TEAM_LEAD_ROLE_SQL}
          AND u.status = 'active'

        LIMIT 1
        `,
        [teamLeadId]
      );

      // Stops the update when the selected Team Lead is invalid.
      if (teamLeadRows.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Selected Team Lead is invalid",
        });
      }
    }

    // Gets one database connection for the update transaction.
    connection = await db.getConnection();

    // Starts the transaction.
    await connection.beginTransaction();

    // Updates the project fields supplied in the PATCH request.
    await connection.query(
      `
      UPDATE project

      SET
        project_code =
          COALESCE(?, project_code),

        project_name =
          COALESCE(?, project_name),

        client_name =
          COALESCE(?, client_name),

        category_id =
          COALESCE(?, category_id),

        auto_lock_time =
          COALESCE(?, auto_lock_time),

        grace_minutes =
           COALESCE(?, grace_minutes),

        daily_target =
          CASE
          WHEN ? = 0 THEN daily_target
          ELSE ?
          END,

        start_date =
          COALESCE(?, start_date),

        end_date =
          COALESCE(?, end_date),

        status =
          COALESCE(?, status)

      WHERE project_id = ?
      `,
      [
        projectCode
          ? projectCode.trim().toUpperCase()
          : null,

        projectName
          ? projectName.trim()
          : null,

        clientName ?? null,

        primaryCategoryId,

        autoLockTime ?? null,

        graceMinutes ?? null,

        dailyTarget === undefined ? 0 : 1,
        normalizedDailyTarget,

        startDate ?? null,

        endDate ?? null,

        status ?? null,

        projectId,
      ]
    );

    // Update multiple reporting categories only when supplied.
    if (categoryIds !== undefined || categoryId !== undefined) {
      if (
        categoryIds !== undefined &&
        (!Array.isArray(categoryIds) || categoryIds.length === 0)
      ) {
        const error = new Error("Select at least one reporting category");
        error.status = 400;
        throw error;
      }

      const selectedCategoryIds =
        categoryIds !== undefined
          ? [...new Set(categoryIds.map(Number))]
          : [Number(categoryId)];

      if (
        selectedCategoryIds.some(
          (id) => !Number.isInteger(id) || id <= 0
        )
      ) {
        const error = new Error("Invalid reporting category IDs");
        error.status = 400;
        throw error;
      }

      const [validCategories] = await connection.query(
        `SELECT category_id
     FROM reporting_category
     WHERE category_id IN (?)`,
        [selectedCategoryIds]
      );

      if (validCategories.length !== selectedCategoryIds.length) {
        const error = new Error("One or more reporting categories do not exist");
        error.status = 400;
        throw error;
      }

      // Replace this project's category assignments.
      await connection.query(
        `DELETE FROM project_reporting_category
     WHERE project_id = ?`,
        [projectId]
      );

      for (const selectedCategoryId of selectedCategoryIds) {
        await connection.query(
          `INSERT INTO project_reporting_category
         (project_id, category_id)
       VALUES (?, ?)`,
          [projectId, selectedCategoryId]
        );
      }
    }

    // Updates Team Lead assignment only when teamLeadId is included in the request.
    if (teamLeadId !== undefined) {
      // Removes any existing Team Lead assignment for this project.
      await connection.query(
        `
        DELETE pa

        FROM project_assignment pa

        INNER JOIN users u
          ON u.user_id = pa.user_id

        INNER JOIN role r
          ON r.role_id = u.role_id

        WHERE pa.project_id = ?
          AND ${TEAM_LEAD_ROLE_SQL}
        `,
        [projectId]
      );

      // Adds the newly selected Team Lead when a valid ID is supplied.
      if (
        teamLeadId !== null &&
        teamLeadId !== ""
      ) {
        await connection.query(
          `
          INSERT INTO project_assignment (
            user_id,
            project_id,
            assigned_by
          )
          VALUES (?, ?, ?)
          `,
          [
            Number(teamLeadId),
            projectId,
            req.user?.id || null,
          ]
        );
      }
    }

    // Saves the project update and Team Lead changes.
    await connection.commit();

    // Loads the latest version of the updated project.
    const [updatedProjectRows] = await db.query(
      `
      SELECT
        p.project_id AS id,
        p.project_code,
        p.project_name,
        p.client_name,

        p.category_id,
        rc.name AS reporting_category,

        p.auto_lock_time,
        p.grace_minutes,
        p.daily_target,

        DATE_FORMAT(
          p.start_date,
          '%Y-%m-%d'
        ) AS start_date,

        DATE_FORMAT(
          p.end_date,
          '%Y-%m-%d'
        ) AS end_date,

        p.status,

        COUNT(
          DISTINCT pa.user_id
        ) AS team_size

      FROM project p

      LEFT JOIN reporting_category rc
        ON rc.category_id = p.category_id

      LEFT JOIN project_assignment pa
        ON pa.project_id = p.project_id

      WHERE p.project_id = ?

      GROUP BY
        p.project_id,
        p.project_code,
        p.project_name,
        p.client_name,
        p.category_id,
        rc.name,
        p.auto_lock_time,
        p.grace_minutes,
        p.start_date,
        p.end_date,
        p.status

      LIMIT 1
      `,
      [projectId]
    );

    // Formats the updated project's team size as a number.
    // Fetch all reporting categories assigned to this project.
    const [assignedCategories] = await db.query(
      `SELECT category_id
   FROM project_reporting_category
   WHERE project_id = ?
   ORDER BY category_id`,
      [projectId]
    );

    const updatedProject = {
      ...updatedProjectRows[0],
      team_size: Number(
        updatedProjectRows[0]?.team_size || 0
      ),
      category_ids: assignedCategories.map(
        (category) => Number(category.category_id)
      ),
    };

    // Returns the successfully updated project.
    return res.status(200).json({
      success: true,
      message: "Project updated successfully",
      project: updatedProject,
    });
  } catch (error) {
    // Rolls back the update when an error occurs.
    if (connection) {
      await connection.rollback();
    }

    // Logs the complete update error.
    console.error("Update Project Error:", error);

    // Returns the update failure to Postman or the frontend.
    return res.status(error.status || 500).json({
      success: false,
      message: error.status === 400
        ? error.message
        : "Failed to update project",
      error: error.message,
    });
  } finally {
    // Releases the database connection after the request finishes.
    if (connection) {
      connection.release();
    }
  }
};

// ============================================================
// 6. GET PROJECT FIELDS
// ============================================================

// Gets all dynamic Daily Entry fields configured for one project.
const getProjectFields = async (req, res) => {
  try {
    // Converts the project ID from the URL into a number.
    const projectId = Number(req.params.id);

    // Rejects an invalid project ID before querying the database.
    if (!Number.isInteger(projectId) || projectId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });
    }

    // Checks whether the requested project exists.
    const [projectRows] = await db.query(
      `
      SELECT
        project_id,
        project_code,
        project_name

      FROM project

      WHERE project_id = ?

      LIMIT 1
      `,
      [projectId]
    );

    // Returns 404 when the requested project does not exist.
    if (projectRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
      });
    }

    // Loads the dynamic fields configured for the selected project.
    const [fields] = await db.query(
      `
      SELECT
        field_id AS id,
        project_id,
        field_key,
        label,
        data_type,
        is_mandatory,
        sort_order

      FROM project_field

      WHERE project_id = ?

      ORDER BY
        sort_order ASC,
        field_id ASC
      `,
      [projectId]
    );

    // Converts MySQL numeric values into normal JavaScript values.
    const formattedFields = fields.map((field) => ({
      id: field.id,
      project_id: field.project_id,
      field_key: field.field_key,
      label: field.label,
      data_type: field.data_type,

      // Converts MySQL TINYINT 0/1 into a frontend-friendly boolean.
      is_mandatory: Boolean(field.is_mandatory),

      sort_order: Number(field.sort_order),
    }));

    // Returns the project and its configured dynamic fields.
    return res.status(200).json({
      success: true,

      project: {
        id: projectRows[0].project_id,
        project_code: projectRows[0].project_code,
        project_name: projectRows[0].project_name,
      },

      count: formattedFields.length,
      fields: formattedFields,
    });
  } catch (error) {
    // Logs the complete error in the backend terminal for debugging.
    console.error(
      "Get Project Fields Error:",
      error
    );

    // Returns a safe API error response.
    return res.status(500).json({
      success: false,
      message: "Failed to load project fields",
      error: error.message,
    });
  }
};

// ============================================================
// 7. PERMANENTLY DELETE PROJECT — ADMINISTRATOR ONLY
// ============================================================

const deleteProject = async (req, res) => {

  let connection;
  let transactionStarted = false;
  let commitAttempted = false;

  try {

    // Validate the selected project ID.

    const projectId = Number(req.params.id);

    if (
      !/^[1-9]\d*$/.test(String(req.params.id)) ||
      !Number.isSafeInteger(projectId) ||
      projectId <= 0
    ) {

      return res.status(400).json({
        success: false,
        message: "Invalid project ID",
      });

    }

    // Require explicit permanent deletion confirmation.

    if (req.body?.confirmation !== "DELETE") {

      return res.status(400).json({
        success: false,
        message: "Permanent deletion confirmation is required",
      });

    }

    connection = await db.getConnection();

    await connection.beginTransaction();

    transactionStarted = true;

    // Verify the Administrator's current database role.

    const [actors] = await connection.query(
      `
      SELECT
        u.user_id,
        CASE LOWER(TRIM(r.code))
    WHEN 'administrator' THEN 'admin'
    ELSE LOWER(TRIM(r.code))
END AS role_code
      FROM users u
      INNER JOIN role r
        ON r.role_id = u.role_id
      WHERE u.user_id = ?
        AND u.status = 'active'
      FOR UPDATE
      `,
      [req.user?.id || 0]
    );

    if (
      !actors.length ||
      actors[0].role_code !== "admin"
    ) {

      const error = new Error(
        "Only Administrator can delete projects"
      );

      error.status = 403;

      throw error;

    }

    // Lock the selected project during deletion.

    const [projects] = await connection.query(
      `
      SELECT
        project_id,
        project_code,
        project_name
      FROM project
      WHERE project_id = ?
      FOR UPDATE
      `,
      [projectId]
    );

    if (!projects.length) {

      const error = new Error("Project not found");

      error.status = 404;

      throw error;

    }

    const project = projects[0];

    // Lock guide records belonging to this project.

    await connection.query(
      `
      SELECT guide_id
      FROM guide
      WHERE project_id = ?
      FOR UPDATE
      `,
      [projectId]
    );

    // Identify physical guide files before database deletion.

    const [guideFiles] = await connection.query(
      `
      SELECT
        gv.version_id,
        gv.file_path
      FROM guide_version gv
      INNER JOIN guide g
        ON g.guide_id = gv.guide_id
      WHERE g.project_id = ?
        AND gv.file_path IS NOT NULL
        AND TRIM(gv.file_path) <> ''
      FOR UPDATE
      `,
      [projectId]
    );

    // TEMPORARY SAFETY CHECK.
    // Removed only after physical guide cleanup is implemented.

    // Register guide files for cleanup before
    // deleting their database records.

    const uniqueGuidePaths = [
      ...new Set(
        guideFiles.map(file => file.file_path)
      )
    ];

    for (const filePath of uniqueGuidePaths) {

      // Reject unexpected or unsafe paths.

      try {

        getGuideFilename(filePath);

      } catch {

        const error = new Error(
          "Project contains an unsupported guide file path"
        );

        error.status = 409;

        throw error;

      }

      await connection.execute(
        `
        INSERT INTO project_guide_cleanup (
            project_id,
            file_path
        )
        VALUES (?, ?)
        `,
        [
          projectId,
          filePath
        ]
      );

    }

    // Protect against inconsistent cross-project references.

    const [crossProjectCorrections] =
      await connection.query(
        `
        SELECT cr.entry_id
        FROM correction_request cr
        INNER JOIN daily_entry de
          ON de.entry_id = cr.entry_id
        WHERE de.project_id = ?
          AND NOT (cr.project_id <=> de.project_id)
        LIMIT 1
        FOR UPDATE
        `,
        [projectId]
      );

    if (crossProjectCorrections.length > 0) {

      const error = new Error(
        "Cross-project correction references detected"
      );

      error.status = 409;

      throw error;

    }

    // ================================================
    // 1. DELETE PROJECT CORRECTION REQUESTS
    // ================================================

    const [corrections] = await connection.query(
      `
      DELETE FROM correction_request
      WHERE project_id = ?
      `,
      [projectId]
    );

    // ================================================
    // 2. DELETE PROJECT DAILY ENTRIES
    // ================================================

    // Automatically removes:
    // daily_entry_value
    // daily_entry_indexer_category

    const [entries] = await connection.query(
      `
      DELETE FROM daily_entry
      WHERE project_id = ?
      `,
      [projectId]
    );

    // ================================================
    // 3. DELETE PROJECT CATEGORY MAPPINGS
    // ================================================

    const [categories] = await connection.query(
      `
      DELETE FROM project_reporting_category
      WHERE project_id = ?
      `,
      [projectId]
    );

    // ================================================
    // 4. PERMANENTLY DELETE PROJECT
    // ================================================

    // MySQL CASCADE automatically removes:
    //
    // announcement
    // guide
    // guide_version
    // guide_section
    // guide_acknowledgement
    // production_target
    // project_assignment
    // project_field

    const [result] = await connection.query(
      `
      DELETE FROM project
      WHERE project_id = ?
      `,
      [projectId]
    );

    if (result.affectedRows !== 1) {

      throw new Error("Project deletion failed");

    }

    // ================================================
    // 5. RECORD ADMINISTRATOR AUDIT LOG
    // ================================================

    await connection.query(
      `
      INSERT INTO audit_log (
        user_id,
        action,
        entity_type,
        entity_ref,
        detail
      )
      VALUES (?, ?, ?, ?, ?)
      `,
      [
        actors[0].user_id,
        "Deleted project",
        "project",
        String(projectId),
        `Permanently deleted project ${project.project_code}. ` +
        `Daily entries: ${entries.affectedRows}, ` +
        `Corrections: ${corrections.affectedRows}, ` +
        `Category mappings: ${categories.affectedRows}`,
      ]
    );

    // Save all database deletions together.

    commitAttempted = true;

    await connection.commit();

    transactionStarted = false;

    // Release the transaction connection before file cleanup.

    connection.release();

    connection = null;

    // Clean up physical guide files only after
    // successful database deletion.

    let guideCleanup = null;

    let guideCleanupPending = false;

    try {

      guideCleanup = await cleanupProjectGuideFiles(
        projectId
      );

      guideCleanupPending =
        guideCleanup.failed > 0;

    } catch (cleanupError) {

      guideCleanupPending = true;

      console.error(
        "Project Guide Cleanup Pending:",
        cleanupError
      );

    }

    return res.status(200).json({

      success: true,

      message: guideCleanupPending

        ? "Project deleted. Guide file cleanup is pending."

        : "Project deleted permanently",

      deletedProjectId: projectId,

      guideCleanupPending,

      guideCleanup,

      deletedRecords: {
        dailyEntries: entries.affectedRows,
        corrections: corrections.affectedRows,
        categoryMappings: categories.affectedRows
      }

    });

  } catch (error) {

    if (connection && transactionStarted) {

      try {

        await connection.rollback();

      } catch (rollbackError) {

        console.error(
          "Project Deletion Rollback Error:",
          rollbackError
        );

      }

    }

    console.error("Delete Project Error:", error);

    if (commitAttempted) {

      return res.status(500).json({
        success: false,
        message:
          "Deletion result could not be confirmed. " +
          "Refresh Project Master before trying again.",
      });

    }

    return res.status(error.status || 500).json({

      success: false,

      message:
        error.status
          ? error.message
          : "Failed to delete project. No confirmed deletion.",

    });

  } finally {

    if (connection) {

      connection.release();

    }

  }

};

// ============================================================
// EXPORTS
// ============================================================

// Exports all Project Master controller functions for the routes file.
module.exports = {
  getAllProjects,
  createProject,
  updateProject,
  deleteProject,
  getTeamLeads,
  getReportingCategories,
  getProjectFields,
};

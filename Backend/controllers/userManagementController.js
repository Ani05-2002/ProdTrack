const db = require("../config/db");
const {
  TEAM_LEAD_ROLE_SQL,
  normalizeRoleCode,
} = require("../utils/roleSql");
const bcrypt = require("bcryptjs");
const {
  sendPasswordEmail,
} = require("../utils/mailer");
const {
  saveBreaksForUser,
} = require("./workTimeController");



// ============================================================
// USER MASTER ERROR RESPONSES
// ============================================================

const getAccountConflictMessage = (rows) => {
  if (rows.length === 0) return null;

  if (rows.every((row) => row.deleted_at != null)) {
    return "These account details belong to a previously deleted user. Please contact the Administrator.";
  }

  const usernameExists = rows.some(
    (row) => Number(row.username_match) === 1
  );

  const emailExists = rows.some(
    (row) => Number(row.email_match) === 1
  );

  if (usernameExists && emailExists) {
    return "Username and email already exist.";
  }

  if (usernameExists) {
    return "Username already exists.";
  }

  if (emailExists) {
    return "Email address already exists.";
  }

  return "User already exists.";
};

const sendUserSaveError = (res, error, action) => {
  if (error.httpStatus) {
    return res.status(error.httpStatus).json({
      success: false,
      message: error.message,
    });
  }

  console.error(`${action} User Error:`, error);

  let status = 500;
  let message =
    "Unable to save user details. Please contact the Administrator.";

  switch (error.code) {
    case "ER_DUP_ENTRY": {
      status = 409;

      const match = String(
        error.sqlMessage || error.message || ""
      ).match(/for key ['`"]([^'`"]+)['`"]\s*$/i);

      const key = (match?.[1] || "")
        .split(".")
        .pop()
        .toLowerCase();

      if (key === "username") {
        message = "Username already exists.";
      } else if (key === "email") {
        message = "Email address already exists.";
      } else if (key === "emp_code") {
        message = action === "Create"
          ? "Employee ID already exists. Please try creating the user again."
          : "Employee ID already exists.";
      } else {
        message =
          "A record with the same details already exists. Please check the entered details.";
      }

      break;
    }

    case "ER_NO_REFERENCED_ROW_2":
    case "ER_NO_REFERENCED_ROW":
      status = 400;
      message =
        "Selected user details are no longer valid. Please refresh and check the role, department, shift, Team Lead or projects.";
      break;

    case "ER_DATA_TOO_LONG":
    case "ER_WARN_DATA_OUT_OF_RANGE":
    case "ER_TRUNCATED_WRONG_VALUE_FOR_FIELD":
      status = 400;
      message =
        "One or more entered values are invalid or too long. Please check the form.";
      break;

    case "ER_LOCK_DEADLOCK":
    case "ER_LOCK_WAIT_TIMEOUT":
      status = 503;
      message =
        "The system is busy saving another change. Please try again.";
      break;

    default:
      break;
  }

  return res.status(status).json({
    success: false,
    message,
  });
};

// ============================================================
// SHIFT MANAGEMENT
// ============================================================
// Indexers and Team Leaders require shifts.

const requiresShift = (roleCode) =>
  ["indexer", "lead"].includes(
    normalizeRoleCode(roleCode)
  );


const validateUserShift = async (
  roleCode,
  shiftId,
  required = false
) => {

  // Other roles do not require shifts.

  if (!requiresShift(roleCode)) {
    return { shiftId: null };
  }

  // Preserve existing shifts during partial user updates.

  if (shiftId === undefined && !required) {
    return { shiftId: undefined };
  }

  // Validate the selected shift ID.

  if (
    !["number", "string"].includes(typeof shiftId) ||
    !/^[1-9]\d*$/.test(String(shiftId)) ||
    !Number.isSafeInteger(Number(shiftId))
  ) {
    return {
      error: "Please select a valid shift",
    };
  }

  // Check whether the shift exists in Shift Master.

  const [rows] = await db.query(
    `
    SELECT shift_id
    FROM shift_master
    WHERE shift_id = ?
    LIMIT 1
    `,
    [Number(shiftId)]
  );

  return rows.length
    ? { shiftId: Number(rows[0].shift_id) }
    : { error: "Selected shift does not exist" };
};


// ============================================================
// GET ALL SHIFTS FOR DROPDOWN
// ============================================================

const getUserShifts = async (req, res) => {
  try {
    const [shifts] = await db.query(`
      SELECT
        shift_id AS id,
        shift_name,

        TIME_FORMAT(
          shift_start_time,
          '%H:%i:%s'
        ) AS shift_start_time,

        TIME_FORMAT(
          shift_end_time,
          '%H:%i:%s'
        ) AS shift_end_time,

        TIME_FORMAT(
          submission_time,
          '%H:%i:%s'
        ) AS submission_time,

        submission_day_offset

      FROM shift_master
      ORDER BY shift_id ASC
    `);

    return res.status(200).json({
      success: true,
      shifts,
    });
  } catch (error) {
    console.error("Get User Shifts Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load shifts",
    });
  }
};



// ============================================================
// HELPER - GENERATE NEXT EMPLOYEE CODE
// ============================================================

const generateEmployeeCode = async (connection) => {
  const [rows] = await connection.query(`
    SELECT emp_code
    FROM users
    WHERE emp_code REGEXP '^EMP-[0-9]+$'
    ORDER BY CAST(
      SUBSTRING(emp_code, 5) AS UNSIGNED
    ) DESC
    LIMIT 1
  `);

  if (rows.length === 0) {
    return "EMP-0001";
  }

  const lastNumber = Number(
    rows[0].emp_code.replace("EMP-", "")
  );

  return `EMP-${String(lastNumber + 1).padStart(4, "0")}`;
};


// ============================================================
// 1. GET ALL USERS
// ============================================================


const getAllUsers = async (req, res) => {
  try {
    const [users] = await db.query(`
      SELECT
        u.user_id AS id,
        u.emp_code AS employee_id,
        u.full_name AS name,
        u.username,
        u.email,

        u.department_id,
        d.name AS department,

        u.designation,

        u.role_id,
        r.code AS role,

        u.team_lead_id,
        tl.full_name AS team_lead_name,

        u.shift_id,
        sm.shift_name,

        TIME_FORMAT(
          sm.submission_time,
          '%H:%i:%s'
        ) AS submission_time,

        sm.submission_day_offset,

        u.status,
        u.last_login_at,
        u.created_at,

        GROUP_CONCAT(
          DISTINCT p.project_name
          ORDER BY p.project_name
          SEPARATOR ', '
        ) AS projects,

        GROUP_CONCAT(
          DISTINCT p.project_id
          ORDER BY p.project_id
          SEPARATOR ','
        ) AS project_ids

      FROM users u

      INNER JOIN role r
        ON r.role_id = u.role_id

      LEFT JOIN department d
        ON d.department_id = u.department_id

      LEFT JOIN users tl
        ON tl.user_id = u.team_lead_id

      LEFT JOIN shift_master sm
        ON sm.shift_id = u.shift_id

      LEFT JOIN project_assignment pa
        ON pa.user_id = u.user_id

      LEFT JOIN project p
        ON p.project_id = pa.project_id
       
        WHERE u.deleted_at IS NULL

      GROUP BY
        u.user_id,
        u.emp_code,
        u.full_name,
        u.username,
        u.email,
        u.department_id,
        d.name,
        u.designation,
        u.role_id,
        r.code,
        u.team_lead_id,
        tl.full_name,

        u.shift_id,
        sm.shift_name,
        sm.submission_time,
        sm.submission_day_offset,

        u.status,
        u.last_login_at,
        u.created_at

      ORDER BY u.full_name ASC
    `);

    const formattedUsers = users.map((user) => ({
      id: user.id,
      employee_id: user.employee_id,
      name: user.name,
      username: user.username,
      email: user.email,

      department_id: user.department_id,
      department: user.department,

      designation: user.designation,

      role_id: user.role_id,
      role: user.role,

      team_lead_id: user.team_lead_id,
      team_lead_name: user.team_lead_name,

      shift_id: user.shift_id,
      shift_name: user.shift_name,
      submission_time: user.submission_time,
      submission_day_offset: user.submission_day_offset,

      status: user.status,
      last_login_at: user.last_login_at,
      created_at: user.created_at,

      projects: user.projects
        ? user.projects.split(", ")
        : [],

      project_ids: user.project_ids
        ? user.project_ids
          .split(",")
          .map(Number)
        : [],
    }));

    return res.status(200).json({
      success: true,
      count: formattedUsers.length,
      users: formattedUsers,
    });

  } catch (error) {
    console.error("Get Users Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load users",
      error: error.message,
    });
  }
};



// ============================================================
// 2. GET TEAM LEADS
// ============================================================

const getUserTeamLeads = async (req, res) => {
  try {
    const [teamLeads] = await db.query(`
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
    `);

    return res.status(200).json({
      success: true,
      count: teamLeads.length,
      teamLeads,
    });

  } catch (error) {
    console.error(
      "Get User Team Leads Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to load Team Leads",
      error: error.message,
    });
  }
};


// ============================================================
// 3. GET PROJECTS FOR DROPDOWN
// ============================================================

const getUserProjects = async (req, res) => {
  try {
    const [projects] = await db.query(`
      SELECT
        project_id AS id,
        project_code,
        project_name

      FROM project

      WHERE status = 'active'

      ORDER BY project_name ASC
    `);

    return res.status(200).json({
      success: true,
      count: projects.length,
      projects,
    });

  } catch (error) {
    console.error(
      "Get User Projects Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to load projects",
      error: error.message,
    });
  }
};

// ============================================================
// GET DEPARTMENTS FOR DROPDOWN
// ============================================================

// Loads departments directly from the department table for the User Master dropdown.
const getUserDepartments = async (req, res) => {
  try {
    // Gets all departments from the database in alphabetical order.
    const [departments] = await db.query(`
      SELECT
        department_id AS id,
        name

      FROM department

      ORDER BY name ASC
    `);

    // Returns the department list to the frontend.
    return res.status(200).json({
      success: true,
      count: departments.length,
      departments,
    });
  } catch (error) {
    // Logs the database error for backend debugging.
    console.error(
      "Get User Departments Error:",
      error
    );

    // Returns a safe error response when departments cannot be loaded.
    return res.status(500).json({
      success: false,
      message: "Failed to load departments",
      error: error.message,
    });
  }
};

// ============================================================
// 4. CREATE USER
// ============================================================

const createUser = async (req, res) => {

  let connection;

  try {
    const createStartedAt = Date.now();

    const {
      name,
      username,
      email,
      password,
      roleId,
      departmentId,
      designation,
      teamLeadId,
      shiftId,
      projectIds = [],
      status = "active",
    } = req.body;



    // --------------------------------------------------------
    // Required fields
    // --------------------------------------------------------

    // if (
    //   !name ||
    //   !username ||
    //   !email ||
    //   !password ||
    //   !roleId
    // ) {
    //   return res.status(400).json({
    //     success: false,
    //     message:
    //       "Name, username, email, password and role are required",
    //   });
    // }

    // Require the common account fields.
    if (
      !name?.trim() ||
      !username?.trim() ||
      !password ||
      !roleId
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Name, username, password and role are required",
      });
    }

    if (
      !["active", "inactive"].includes(status)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid user status",
      });
    }


    // --------------------------------------------------------
    // Validate role
    // --------------------------------------------------------

    const [roleRows] = await db.query(
      `
      SELECT role_id, code
      FROM role
      WHERE role_id = ?
      LIMIT 1
      `,
      [roleId]
    );

    if (roleRows.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid role",
      });
    }

    // if (
    //   !name ||
    //   !username ||
    //   !email ||
    //   !password ||
    //   !roleId
    // ) {
    //   return res.status(400).json({
    //     success: false,
    //     message:
    //       "Name, username, email, password and role are required",
    //   });
    // }

    // Check whether the new user is an Indexer.
    const isIndexer =
      String(roleRows[0].code).toLowerCase() === "indexer";


    // Validate the shift for Indexers and Team Leaders.

    const shiftResult = await validateUserShift(
      roleRows[0].code,
      shiftId,
      true
    );

    if (shiftResult.error) {
      return res.status(400).json({
        success: false,
        message: shiftResult.error,
      });
    }

    const selectedShiftId =
      shiftResult.shiftId ?? null;


    // Check whether the logged-in user is an Administrator.
    const isAdministrator =
      String(req.user?.role || "").toLowerCase() ===
      "administrator";

    // Convert an empty email address to null.
    const normalizedEmail =
      String(email || "").trim().toLowerCase() || null;

    // Allow only Administrators to create Indexers without email.
    // A registered email is mandatory for every new user.
    if (!normalizedEmail) {
      return res.status(400).json({
        success: false,
        message: "Email is required for this account",
      });
    }

    // Validate the registered email address.
    if (
      normalizedEmail.length > 160 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address",
      });
    }

    // Validate the supplied username.
    if (!/^[a-zA-Z0-9._-]{3,60}$/.test(username)) {
      return res.status(400).json({
        success: false,
        message: "Invalid username format",
      });
    }

    // Use the supplied password for bcrypt hashing.
    // const actualPassword = String(password);

    const actualPassword =
      String(password);
    // --------------------------------------------------------
    // Check duplicate username/email
    // --------------------------------------------------------

    // const [existingUsers] = await db.query(
    //   `
    //   SELECT user_id
    //   FROM users
    //   WHERE email = ?
    //      OR username = ?
    //   LIMIT 1
    //   `,
    //   [email, username]
    // );

    // if (existingUsers.length > 0) {
    //   return res.status(400).json({
    //     success: false,
    //     message:
    //       "Email or username already exists",
    //   });
    // }
    // Check whether the username or supplied email already exists.
    // Check active, inactive and previously deleted users.
    const [existingUsers] = await db.query(
      `
  SELECT
    deleted_at,
    (username = ?) AS username_match,
    (? IS NOT NULL AND email = ?) AS email_match
  FROM users
  WHERE username = ?
     OR (? IS NOT NULL AND email = ?)
  `,
      [
        username,
        normalizedEmail,
        normalizedEmail,
        username,
        normalizedEmail,
        normalizedEmail,
      ]
    );

    const conflictMessage =
      getAccountConflictMessage(existingUsers);

    if (conflictMessage) {
      return res.status(409).json({
        success: false,
        message: conflictMessage,
      });
    }

    // --------------------------------------------------------
    // Validate Team Lead
    // --------------------------------------------------------

    if (teamLeadId) {
      const [teamLeadRows] = await db.query(
        `
        SELECT u.user_id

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

      if (teamLeadRows.length === 0) {
        return res.status(400).json({
          success: false,
          message:
            "Selected Team Lead is invalid",
        });
      }
    }


    // --------------------------------------------------------
    // Validate projects
    // --------------------------------------------------------

    const uniqueProjectIds = [
      ...new Set(
        (Array.isArray(projectIds)
          ? projectIds
          : []
        ).map(Number)
      ),
    ].filter(Number.isInteger);


    if (uniqueProjectIds.length > 0) {
      const placeholders =
        uniqueProjectIds
          .map(() => "?")
          .join(",");

      const [validProjects] =
        await db.query(
          `
          SELECT project_id
          FROM project
          WHERE project_id IN (${placeholders})
          `,
          uniqueProjectIds
        );

      if (
        validProjects.length !==
        uniqueProjectIds.length
      ) {
        return res.status(400).json({
          success: false,
          message:
            "One or more selected projects are invalid",
        });
      }
    }


    // --------------------------------------------------------
    // Start transaction
    // --------------------------------------------------------

    connection = await db.getConnection();

    await connection.beginTransaction();

    // Measure the time required to generate an employee code.
    const employeeCodeStartedAt = Date.now();

    const employeeCode = await generateEmployeeCode(connection);

    console.log(
      "[PERF] Employee code generation:",
      Date.now() - employeeCodeStartedAt,
      "ms"
    );


    // Measure the time required to hash the password.
    const passwordHashStartedAt = Date.now();

    const passwordHash = await bcrypt.hash(actualPassword, 10);

    console.log(
      "[PERF] Password hashing:",
      Date.now() - passwordHashStartedAt,
      "ms"
    );


    // --------------------------------------------------------
    // Insert user
    // --------------------------------------------------------


    const [result] = await connection.query(
      `
      INSERT INTO users
      (
        emp_code,
        full_name,
        username,
        email,
        password_hash,
        auth_method,
        department_id,
        designation,
        role_id,
        team_lead_id,
        shift_id,
        status
      )

      VALUES
      (?, ?, ?, ?, ?, 'password', ?, ?, ?, ?, ?, ?)
      `,
      [
        employeeCode,
        name,
        username,
        normalizedEmail,
        passwordHash,
        departmentId || null,
        designation || null,
        roleId,
        teamLeadId || null,
        selectedShiftId,
        status,
      ]
    );



    const userId = result.insertId;


    // --------------------------------------------------------
    // Assign projects
    // --------------------------------------------------------
    // Start measuring the time required to assign projects.
    const assignmentsStartedAt = Date.now();

    // Assign each selected project to the newly created user.
    for (const projectId of uniqueProjectIds) {
      await connection.query(
        `
    INSERT INTO project_assignment
    (
      user_id,
      project_id,
      assigned_by
    )
    VALUES (?, ?, ?)
    `,
        [
          userId,
          projectId,
          req.user?.id || null,
        ]
      );
    }

    // Log the duration and number of project assignments.
    console.log(
      "[PERF] Project assignments:",
      Date.now() - assignmentsStartedAt,
      "ms | Count:",
      uniqueProjectIds.length
    );


    // Save break configuration for the newly created Indexer.

    if (req.body.breaks !== undefined) {
      await saveBreaksForUser(
        connection,
        req,
        userId,
        req.body.breaks
      );
    }
    await connection.commit();

    // let emailSent = false;

    // try {
    //   await sendPasswordEmail({
    //     name,
    //     email,
    //     password: actualPassword,
    //     passwordSource: "New User",
    //     subject:
    //       "Your ProdTrack account password",
    //   });

    //   emailSent = true;
    // } catch (emailError) {
    //   console.error(
    //     "Create User Email Error:",
    //     emailError.message
    //   );
    // }
    // Track whether credentials were delivered by email.
    // Track whether the password email was sent successfully.
    // Track whether an email address is available for delivery.
    let emailSent = false;

    // Start sending the password email only when an address exists.
    if (normalizedEmail) {
      // Send the email without making the API wait for SMTP.
      void sendPasswordEmail({
        name,
        username,
        email: normalizedEmail,
        password: actualPassword,
        passwordSource: "New User",
        subject: "Welcome to ProdTrack - Your Login Credentials",
      })
        .then(() => {
          // Log successful email delivery after the operation finishes.
          emailSent = true;
          console.log("[EMAIL] Password email sent successfully.");
        })
        .catch((emailError) => {
          // Log email failure without undoing the created account.
          console.error(
            "[EMAIL] Password email failed:",
            emailError.message
          );
        });
    }
    // return res.status(201).json({
    //   success: true,

    //   message: emailSent
    //     ? "User created and password emailed successfully"
    //     : "User created, but password email could not be sent",

    //   emailSent,

    //   user: {
    //     id: userId,
    //     employee_id: employeeCode,
    //     name,
    //     username,
    //     email,
    //   },
    // });

    // Return the created account without exposing its password.
    return res.status(201).json({
      success: true,

      // Explain how the account credentials will be delivered.
      // Explain the email status at the time the response is returned.
      message: !normalizedEmail
        ? "User created. Admin must provide login credentials."
        : "User created successfully. Password email is being sent.",

      // Null means email delivery has not yet been confirmed.
      emailSent: normalizedEmail ? null : false,

      // Expose the current email-delivery state explicitly.
      emailStatus: normalizedEmail ? "sending" : "not_required",

      // Return the new user's basic details.

      user: {
        id: userId,
        employee_id: employeeCode,
        name,
        username,
        email: normalizedEmail,
        shift_id: selectedShiftId,
      },

    });

  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error(
          "Create User Rollback Error:",
          rollbackError
        );
      }
    }

    return sendUserSaveError(res, error, "Create");

  } finally {
    if (connection) {
      connection.release();
    }
  }
};

// ============================================================
// 5. UPDATE USER
// ============================================================

const updateUser = async (req, res) => {
  let connection;

  try {
    const userId = Number(req.params.id);

    const {
      employeeId,
      name,
      username,
      email,
      password,
      roleId,
      departmentId,
      designation,
      teamLeadId,
      shiftId,
      projectIds,
      status,
    } = req.body;


    if (!Number.isInteger(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID",
      });
    }
    // Prevents Core Team or any other role from changing Employee ID.
    // Identify whether the logged-in user is an Administrator.
    const isAdministrator =
      String(req.user?.role || "").toLowerCase() === "administrator";

    // Prevent non-Administrators from changing Employee ID.
    if (employeeId !== undefined && !isAdministrator) {
      return res.status(403).json({
        success: false,
        message: "Only Administrator can change Employee ID",
      });
    }

    // Prevent non-Administrators from changing Username.
    if (username !== undefined && !isAdministrator) {
      return res.status(403).json({
        success: false,
        message: "Only Administrator can change Username",
      });
    }

    // Normalize the supplied username before validating or saving it.
    const normalizedUsername =
      username === undefined ? undefined : String(username).trim();

    // Validate the username when the request includes it.
    if (
      normalizedUsername !== undefined &&
      !/^[a-zA-Z0-9._-]{3,60}$/.test(normalizedUsername)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Username must contain 3–60 letters, numbers, dots, underscores or hyphens.",
      });
    }

    // --------------------------------------------------------
    // Check user exists
    // --------------------------------------------------------


    const [existingUser] = await db.query(
      `
  SELECT
    u.user_id,
    r.code AS role_code

  FROM users u

  INNER JOIN role r
    ON r.role_id = u.role_id

  WHERE u.user_id = ?

  LIMIT 1
  `,
      [userId]
    );


    if (existingUser.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Validates Employee ID only when Administrator is changing it.
    if (employeeId !== undefined) {
      const normalizedEmployeeId = String(employeeId).trim();

      // Employee ID cannot be empty.
      if (!normalizedEmployeeId) {
        return res.status(400).json({
          success: false,
          message: "Employee ID is required",
        });
      }

      // Checks whether another user already has this Employee ID.
      const [duplicateEmployeeId] = await db.query(
        `
        SELECT user_id
        FROM users
        WHERE emp_code = ?
          AND user_id <> ?
        LIMIT 1
        `,
        [normalizedEmployeeId, userId]
      );

      // Prevents duplicate Employee IDs.
      if (duplicateEmployeeId.length > 0) {
        return res.status(409).json({
          success: false,
          message: "Employee ID already exists.",
        });
      }
    }


    // --------------------------------------------------------
    // Check duplicate username/email
    // --------------------------------------------------------

    // Check whether another user already has the supplied email or username.
    // Check duplicate username and email when updating a user.
    const emailToCheck =
      email === undefined || email === null
        ? null
        : String(email).trim() || null;

    const usernameToCheck =
      normalizedUsername ?? null;

    if (
      emailToCheck !== null ||
      usernameToCheck !== null
    ) {
      const [duplicateRows] = await db.query(
        `
    SELECT
      deleted_at,
      (? IS NOT NULL AND username = ?) AS username_match,
      (? IS NOT NULL AND email = ?) AS email_match
    FROM users
    WHERE user_id <> ?
      AND (
        (? IS NOT NULL AND username = ?)
        OR (? IS NOT NULL AND email = ?)
      )
    `,
        [
          usernameToCheck,
          usernameToCheck,
          emailToCheck,
          emailToCheck,
          userId,
          usernameToCheck,
          usernameToCheck,
          emailToCheck,
          emailToCheck,
        ]
      );

      const conflictMessage =
        getAccountConflictMessage(duplicateRows);

      if (conflictMessage) {
        return res.status(409).json({
          success: false,
          message: conflictMessage,
        });
      }
    }

    // --------------------------------------------------------
    // Validate role
    // --------------------------------------------------------
    // Debug the role ID received from the User Master frontend.
    console.log("UPDATE USER - Received roleId:", roleId);

    // Debug the data type of the received role ID.
    console.log("UPDATE USER - Role ID type:", typeof roleId);

    let effectiveRoleCode =
      existingUser[0].role_code;

    if (roleId !== undefined) {
      const [roleRows] = await db.query(
        `
    SELECT role_id, code
    FROM role
    WHERE role_id = ?
    LIMIT 1
    `,
        [roleId]
      );

      if (roleRows.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Invalid role",
        });
      }

      effectiveRoleCode = roleRows[0].code;
    }


    // Validate the shift for Indexers and Team Leaders.

    const shiftResult = await validateUserShift(
      effectiveRoleCode,
      shiftId,

      // Require a shift when moving to a shift-based role.
      requiresShift(effectiveRoleCode) &&
      !requiresShift(existingUser[0].role_code)
    );

    if (shiftResult.error) {
      return res.status(400).json({
        success: false,
        message: shiftResult.error,
      });
    }



    // --------------------------------------------------------
    // Validate Team Lead
    // --------------------------------------------------------

    if (
      teamLeadId !== undefined &&
      teamLeadId !== null
    ) {
      const [teamLeadRows] =
        await db.query(
          `
          SELECT u.user_id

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

      if (teamLeadRows.length === 0) {
        return res.status(400).json({
          success: false,
          message:
            "Selected Team Lead is invalid",
        });
      }
    }


    // --------------------------------------------------------
    // Validate project IDs
    // --------------------------------------------------------

    let uniqueProjectIds = null;

    if (projectIds !== undefined) {
      if (!Array.isArray(projectIds)) {
        return res.status(400).json({
          success: false,
          message:
            "projectIds must be an array",
        });
      }

      uniqueProjectIds = [
        ...new Set(
          projectIds.map(Number)
        ),
      ].filter(Number.isInteger);


      if (uniqueProjectIds.length > 0) {
        const placeholders =
          uniqueProjectIds
            .map(() => "?")
            .join(",");

        const [validProjects] =
          await db.query(
            `
            SELECT project_id
            FROM project
            WHERE project_id IN (${placeholders})
            `,
            uniqueProjectIds
          );

        if (
          validProjects.length !==
          uniqueProjectIds.length
        ) {
          return res.status(400).json({
            success: false,
            message:
              "One or more selected projects are invalid",
          });
        }
      }
    }


    // --------------------------------------------------------
    // Build UPDATE dynamically
    // --------------------------------------------------------

    const fields = [];
    const values = [];

    // Updates Employee ID only when it was supplied by Administrator.
    if (employeeId !== undefined) {
      fields.push("emp_code = ?");
      values.push(String(employeeId).trim());
    }


    if (name !== undefined) {
      fields.push("full_name = ?");
      values.push(name);
    }


    // Save the validated username only when it was supplied.
    if (normalizedUsername !== undefined) {
      fields.push("username = ?");
      values.push(normalizedUsername);
    }


    if (email !== undefined) {
      const normalizedEmail =
        email === null ? null : String(email).trim();

      fields.push("email = ?");
      values.push(normalizedEmail || null);
    }


    if (departmentId !== undefined) {
      fields.push("department_id = ?");
      values.push(departmentId || null);
    }


    if (designation !== undefined) {
      fields.push("designation = ?");
      values.push(designation || null);
    }


    if (roleId !== undefined) {
      fields.push("role_id = ?");
      values.push(roleId);
    }


    // Save or update the assigned Indexer shift.

    if (
      (shiftId !== undefined || roleId !== undefined) &&
      shiftResult.shiftId !== undefined
    ) {
      fields.push("shift_id = ?");
      values.push(shiftResult.shiftId);
    }



    if (teamLeadId !== undefined) {
      fields.push("team_lead_id = ?");
      values.push(teamLeadId || null);
    }


    if (status !== undefined) {
      if (
        !["active", "inactive"].includes(status)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid user status",
        });
      }

      fields.push("status = ?");
      values.push(status);
    }


    if (password) {
      const passwordHash =
        await bcrypt.hash(password, 10);

      fields.push("password_hash = ?");
      values.push(passwordHash);

      fields.push("auth_method = ?");
      values.push("password");
    }


    // --------------------------------------------------------
    // Transaction
    // --------------------------------------------------------

    connection = await db.getConnection();

    await connection.beginTransaction();


    if (fields.length > 0) {
      values.push(userId);

      await connection.query(
        `
        UPDATE users
        SET ${fields.join(", ")}
        WHERE user_id = ?
        `,
        values
      );
    }


    // --------------------------------------------------------
    // Replace project assignments only when projectIds
    // was explicitly provided.
    // --------------------------------------------------------

    if (uniqueProjectIds !== null) {

      await connection.query(
        `
        DELETE FROM project_assignment
        WHERE user_id = ?
        `,
        [userId]
      );


      for (const projectId of uniqueProjectIds) {
        await connection.query(
          `
          INSERT INTO project_assignment
          (
            user_id,
            project_id,
            assigned_by
          )

          VALUES (?, ?, ?)
          `,
          [
            userId,
            projectId,
            req.user?.id || null,
          ]
        );
      }
    }

    // ============================================================
    // VALIDATE INDEXER EMAIL FOR MANDATORY OTP LOGIN
    // ============================================================

    const [updatedUserRows] = await connection.query(
      `
  SELECT
    u.email,
    r.code AS role_code
  FROM users u
  INNER JOIN role r
    ON r.role_id = u.role_id
  WHERE u.user_id = ?
  LIMIT 1
  `,
      [userId]
    );

    const updatedUser = updatedUserRows[0];

    if (
      updatedUser &&
      String(updatedUser.role_code).toLowerCase() === "indexer"
    ) {
      const registeredEmail = String(
        updatedUser.email || ""
      ).trim();

      if (
        !registeredEmail ||
        registeredEmail.length > 160 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registeredEmail)
      ) {
        await connection.rollback();

        return res.status(400).json({
          success: false,
          message:
            "A valid email address is mandatory for Indexer OTP login.",
        });
      }
    }

    // Update break configuration only when supplied.

    if (req.body.breaks !== undefined) {
      await saveBreaksForUser(
        connection,
        req,
        userId,
        req.body.breaks
      );
    }
    // Fetch the updated employee details only
    // when a new password has been supplied.

    let passwordEmailUser = null;

    if (password) {
      const [updatedUsers] = await connection.query(
        `
    SELECT
      full_name,
      username,
      email
    FROM users
    WHERE user_id = ?
    LIMIT 1
    `,
        [userId]
      );

      passwordEmailUser = updatedUsers[0] || null;
    }

    await connection.commit();

    // Send email only when the administrator
    // has changed the employee's password.

    let emailSent = null;

    if (password) {
      emailSent = false;

      if (passwordEmailUser?.email) {
        try {
          const result = await sendPasswordEmail({
            name: passwordEmailUser.full_name,
            username: passwordEmailUser.username,
            email: passwordEmailUser.email,
            password,
            passwordSource: "Administrator Reset",
            subject: "Your ProdTrack account password was reset",
          });

          emailSent = result.accepted?.length > 0;

          console.log(
            "[EMAIL] Admin password reset:",
            emailSent ? "Accepted" : "Not accepted",
            result.messageId
          );
        } catch (emailError) {
          console.error(
            "[EMAIL] Admin password reset email failed:",
            emailError.message
          );
        }
      }
    }

    return res.status(200).json({
      success: true,

      message: password
        ? emailSent
          ? "User updated successfully. Password email sent."
          : "User updated successfully, but password email could not be sent."
        : "User updated successfully",

      emailSent,
    });

  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error(
          "Update User Rollback Error:",
          rollbackError
        );
      }
    }

    return sendUserSaveError(res, error, "Update");

  } finally {
    if (connection) {
      connection.release();
    }
  }
};


const validateShiftData = (body = {}) => {
  const shiftName = String(
    body.shift_name ?? ""
  ).trim();

  const startTime = String(
    body.shift_start_time ?? ""
  ).trim();

  const endTime = String(
    body.shift_end_time ?? ""
  ).trim();

  const submissionTime = String(
    body.submission_time ?? ""
  ).trim();

  const rawOffset = body.submission_day_offset;
  const dayOffset = Number(rawOffset);

  const timePattern =
    /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

  const normalizeTime = (time) =>
    time.length === 5 ? `${time}:00` : time;

  if (
    shiftName.length < 2 ||
    shiftName.length > 50
  ) {
    return {
      error: "Shift name must be 2 to 50 characters.",
    };
  }

  // Working hours are optional for existing shifts
  // until the Administrator configures them.
  if (Boolean(startTime) !== Boolean(endTime)) {
    return {
      error: "Enter both shift start and end times.",
    };
  }

  if (
    startTime &&
    !timePattern.test(startTime)
  ) {
    return {
      error: "Invalid shift start time.",
    };
  }

  if (
    endTime &&
    !timePattern.test(endTime)
  ) {
    return {
      error: "Invalid shift end time.",
    };
  }

  if (!timePattern.test(submissionTime)) {
    return {
      error: "Invalid submission opening time.",
    };
  }

  if (
    ![0, 1, "0", "1"].includes(rawOffset) ||
    ![0, 1].includes(dayOffset)
  ) {
    return {
      error: "Select Same Day or Next Day.",
    };
  }

  return {
    values: {
      shift_name: shiftName,

      shift_start_time: startTime
        ? normalizeTime(startTime)
        : null,

      shift_end_time: endTime
        ? normalizeTime(endTime)
        : null,

      submission_time: normalizeTime(
        submissionTime
      ),

      submission_day_offset: dayOffset,
    },
  };
};


// ============================================================
// ADMIN — CREATE SHIFT
// ============================================================

const createShift = async (req, res) => {
  try {
    const validation = validateShiftData(req.body);

    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    const shift = validation.values;

    const [existing] = await db.query(
      `
        SELECT shift_id
        FROM shift_master
        WHERE LOWER(TRIM(shift_name)) = LOWER(?)
        LIMIT 1
      `,
      [shift.shift_name]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Shift name already exists.",
      });
    }

    const [result] = await db.query(
      `
        INSERT INTO shift_master (
          shift_name,
          shift_start_time,
          shift_end_time,
          submission_time,
          submission_day_offset
        )
        VALUES (?, ?, ?, ?, ?)
      `,
      [
        shift.shift_name,
        shift.shift_start_time,
        shift.shift_end_time,
        shift.submission_time,
        shift.submission_day_offset,
      ]
    );

    return res.status(201).json({
      success: true,
      message: "Shift added successfully.",
      shift: {
        id: result.insertId,
        ...shift,
      },
    });
  } catch (error) {
    console.error("Create Shift Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to add shift.",
    });
  }
};


// ============================================================
// ADMIN — UPDATE EXISTING SHIFT
// ============================================================

const updateShift = async (req, res) => {
  try {
    const shiftId = Number(req.params.shiftId);

    if (
      !Number.isSafeInteger(shiftId) ||
      shiftId <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid shift ID.",
      });
    }

    const validation = validateShiftData(req.body);

    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    const shift = validation.values;

    const [existingShift] = await db.query(
      `
        SELECT shift_id
        FROM shift_master
        WHERE shift_id = ?
        LIMIT 1
      `,
      [shiftId]
    );

    if (existingShift.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Shift not found.",
      });
    }

    const [duplicate] = await db.query(
      `
        SELECT shift_id
        FROM shift_master
        WHERE LOWER(TRIM(shift_name)) = LOWER(?)
          AND shift_id <> ?
        LIMIT 1
      `,
      [shift.shift_name, shiftId]
    );

    if (duplicate.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Shift name already exists.",
      });
    }

    await db.query(
      `
        UPDATE shift_master
        SET
          shift_name = ?,
          shift_start_time = ?,
          shift_end_time = ?,
          submission_time = ?,
          submission_day_offset = ?
        WHERE shift_id = ?
      `,
      [
        shift.shift_name,
        shift.shift_start_time,
        shift.shift_end_time,
        shift.submission_time,
        shift.submission_day_offset,
        shiftId,
      ]
    );

    return res.status(200).json({
      success: true,
      message: "Shift updated successfully.",
      shift: {
        id: shiftId,
        ...shift,
      },
    });
  } catch (error) {
    console.error("Update Shift Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update shift.",
    });
  }
};

///// User Deletion 

const deleteUser = async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const adminId = Number(req.user?.id);

    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID.",
      });
    }

    // Prevent Administrator from deleting their own account.
    if (userId === adminId) {
      return res.status(403).json({
        success: false,
        message: "You cannot delete your own account.",
      });
    }

    const [result] = await db.query(
      `
        UPDATE users
        SET
          status = 'inactive',
          deleted_at = NOW()
        WHERE user_id = ?
          AND deleted_at IS NULL
      `,
      [userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found or already deleted.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "User deleted successfully.",
    });
  } catch (error) {
    console.error("Delete User Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete user.",
    });
  }
};


// ============================================================
// EXPORTS
// ============================================================


module.exports = {
  getAllUsers,
  getUserTeamLeads,
  getUserProjects,
  getUserDepartments,
  getUserShifts,
  createShift,
  updateShift,
  createUser,
  updateUser,
  deleteUser,
};
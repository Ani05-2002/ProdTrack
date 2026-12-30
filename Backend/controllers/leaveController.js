const db = require("../config/db");

const {
  ROLE_CODE_SQL,
  ADMIN_ROLE_SQL,
  CORE_TEAM_ROLE_SQL,
} = require("../utils/roleSql");

const validDate = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

// Creates a pending leave request
const createLeaveRequest = async (req, res) => {
  let connection;
  let transactionStarted = false;

  try {
    const userId = req.user.id;

    const {
      leaveType,
      startDate,
      endDate,
      reason,
    } = req.body || {};

    if (
      typeof leaveType !== "string" ||
      !leaveType.trim() ||
      typeof reason !== "string" ||
      !reason.trim() ||
      !validDate(startDate) ||
      !validDate(endDate)
    ) {
      return res.status(400).json({
        success: false,
        message: "Leave type, valid dates and reason are required",
      });
    }

    if (startDate > endDate) {
      return res.status(400).json({
        success: false,
        message: "Start date cannot be after end date",
      });
    }

    if (reason.trim().length > 500) {
      return res.status(400).json({
        success: false,
        message: "Reason cannot exceed 500 characters",
      });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const reject = (httpStatus, message) => {
      throw Object.assign(new Error(message), {
        httpStatus,
      });
    };

    // Validate leave type using attendance status settings
    const [types] = await connection.query(
      `
     SELECT code, name
      FROM attendance_status
      WHERE is_leave = 1
        AND (code = ? OR name = ?)
      LIMIT 1
      `,
      [leaveType.trim(), leaveType.trim()]
    );

    if (types.length === 0) {
      reject(400, "Invalid leave type");
    }
    // Half Day leave is allowed for a single date only.
    if (
      String(types[0].code).trim().toLowerCase() === "half_day" &&
      startDate !== endDate
    ) {
      reject(400, "Half Day leave must be for a single date.");
    }

    // Find the employee and assigned Team Lead
    // Find the employee submitting the leave request.
    const [users] = await connection.query(
      `
        SELECT
          full_name
        FROM users
        WHERE user_id = ?
          AND status = 'active'
        LIMIT 1
        FOR UPDATE
        `,
      [userId]
    );
    if (users.length === 0) {
      reject(404, "User not found");
    }

    // Prevent overlapping pending or approved leave requests.

    const [existingLeaves] = await connection.query(
      `
  SELECT leave_request_id, status
  FROM leave_request
  WHERE user_id = ?
    AND status IN ('PENDING', 'APPROVED')
    AND start_date <= ?
    AND end_date >= ?
  LIMIT 1
  FOR UPDATE
  `,
      [
        userId,
        endDate,
        startDate,
      ]
    );

    if (existingLeaves.length > 0) {
      reject(
        409,
        "You already have an approved or pending leave request for the selected dates."
      );
    }

    // Save request as pending
    const [result] = await connection.query(
      `
      INSERT INTO leave_request
      (
        user_id,
        leave_type,
        start_date,
        end_date,
        reason,
        status
      )
      VALUES (?, ?, ?, ?, ?, 'PENDING')
      `,
      [
        userId,
        types[0].name,
        startDate,
        endDate,
        reason.trim(),
      ]
    );

    // Find all active users authorized to review leave.
    const [reviewers] = await connection.query(
      `
        SELECT u.user_id
        FROM users u
        JOIN role r ON r.role_id = u.role_id
        WHERE u.status = 'active'
          AND u.deleted_at IS NULL
          AND (
              ${ROLE_CODE_SQL} = 'hr'
              OR ${ADMIN_ROLE_SQL}
              OR ${CORE_TEAM_ROLE_SQL}
          )
        `
    );

    // Send leave request notifications to all authorized reviewers.
    for (const reviewer of reviewers) {
      await connection.query(
        `
            INSERT INTO notification
            (
                user_id,
                type_id,
                title,
                body,
                is_read
            )
            VALUES (
                ?,
                (
                    SELECT type_id
                    FROM notification_type
                    WHERE code = 'leave_request'
                ),
                ?,
                ?,
                0
            )
            `,
        [
          reviewer.user_id,
          "New leave request",
          `${users[0].full_name} submitted leave request #${result.insertId} for ${startDate} to ${endDate}.`,
        ]
      );
    }
    // Commit the leave request and HR notifications together.
    await connection.commit();

    // Mark the transaction as completed.
    transactionStarted = false;

    return res.status(201).json({
      success: true,
      message: "Leave request submitted successfully",
      leaveRequestId: result.insertId,
      status: "PENDING",
    });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error(
          "Leave rollback error:",
          rollbackError
        );
      }
    }

    console.error(
      "Create Leave Request Error:",
      error
    );

    return res.status(error.httpStatus || 500).json({
      success: false,
      message: error.httpStatus
        ? error.message
        : "Failed to submit leave request",
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
};

// Gets the logged-in user's leave requests
const getMyLeaveRequests = async (req, res) => {
  try {
    const userId = req.user.id;

    const [requests] = await db.query(
      `
      SELECT
        leave_request_id AS id,
        leave_request_id,
        leave_type,
        DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
        DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
        reason,
        status,
        reviewed_by,
        review_comment,
        reviewed_at,
        created_at,
        modified_at
      FROM leave_request
      WHERE user_id = ?
      ORDER BY
        created_at DESC,
        leave_request_id DESC
      `,
      [userId]
    );

    return res.status(200).json({
      success: true,
      count: requests.length,
      requests,
    });
  } catch (error) {
    console.error(
      "Get Leave Requests Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to load leave requests",
    });
  }
};

module.exports = {
  createLeaveRequest,
  getMyLeaveRequests,
};
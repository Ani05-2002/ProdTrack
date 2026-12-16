const db = require("../../config/db");

const {
  INDEXER_ROLE_SQL,
} = require("../../utils/roleSql");
// ============================================================
// IST DATE HELPERS
// ============================================================

const getTodayIST = () => {
    return new Date(
        Date.now() + 330 * 60000
    ).toISOString().slice(0, 10);
};

const getPreviousDate = (date, days) => {
    const result = new Date(`${date}T00:00:00Z`);

    result.setUTCDate(result.getUTCDate() - days);

    return result.toISOString().slice(0, 10);
};

// ============================================================
// ATTENDANCE STATUS HELPERS
// ============================================================

const createAttendanceSummary = () => ({
    present: 0,
    absent: 0,
    leave: 0,
    halfDay: 0,
    training: 0,
    notMarked: 0,
    other: 0,
});

const getAttendanceCategory = (row) => {
    if (!row || !row.status_code) {
        return "notMarked";
    }

    const code = String(row.status_code)
        .trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, "");

    if (code === "halfday" || code === "halfdayleave") {
        return "halfDay";
    }

    if (code === "present") {
        return "present";
    }

    if (code === "absent") {
        return "absent";
    }

    if (Number(row.is_leave) === 1) {
        return "leave";
    }

    if (code === "training") {
        return "training";
    }

    return "other";
};

// ============================================================
// HR DASHBOARD
// ============================================================

const getHRDashboard = async (req, res) => {
    try {
        const today = getTodayIST();

        const weekStart = getPreviousDate(today, 6);

        // Include all employee roles in HR attendance statistics.
        const attendanceRoleCondition = "1 = 1";

        // ========================================================
        // 1. FETCH ACTIVE EMPLOYEES
        // ========================================================

        const [employees] = await db.query(`
      SELECT
        u.user_id,
        u.emp_code AS employee_id,
        u.full_name AS employee_name,
        r.code AS role_code,
        r.name AS role_name,
        d.name AS department,
        sm.shift_name,

        CASE
          WHEN ${attendanceRoleCondition}
          THEN 1
          ELSE 0
        END AS attendance_eligible

      FROM users u

      JOIN role r
        ON r.role_id = u.role_id

      LEFT JOIN department d
        ON d.department_id = u.department_id

      LEFT JOIN shift_master sm
        ON sm.shift_id = u.shift_id

      WHERE u.status = 'active'
        AND u.deleted_at IS NULL

      ORDER BY u.full_name ASC
    `);

        const totalEmployees = employees.length;

        const attendanceEmployees = employees.filter(
            (employee) =>
                Number(employee.attendance_eligible) === 1
        );

        // ========================================================
        // 2. WORKFORCE OVERVIEW
        // ========================================================

        const workforceMap = {};

        employees.forEach((employee) => {
            const role = employee.role_name || "Other";

            workforceMap[role] =
                (workforceMap[role] || 0) + 1;
        });

        const workforce = Object.entries(workforceMap).map(
            ([role, count]) => ({
                role,
                count,
            })
        );

        // ========================================================
        // 3. FETCH LAST SEVEN DAYS ATTENDANCE
        // ========================================================

        const [attendanceRows] = await db.query(
            `
      SELECT
        a.user_id,

        DATE_FORMAT(
          a.att_date,
          '%Y-%m-%d'
        ) AS attendance_date,

        ats.code AS status_code,
        ats.name AS status_name,
        ats.is_leave,
        a.hours

      FROM attendance a

      JOIN attendance_status ats
        ON ats.status_id = a.status_id

      JOIN users u
        ON u.user_id = a.user_id

      JOIN role r
        ON r.role_id = u.role_id

      WHERE a.att_date BETWEEN ? AND ?
        AND u.status = 'active'
        AND u.deleted_at IS NULL
        AND ${attendanceRoleCondition}

      ORDER BY a.att_date ASC
      `,
            [weekStart, today]
        );

        // ========================================================
        // 4. TODAY'S ATTENDANCE
        // ========================================================

        const todayAttendanceMap = new Map();

        attendanceRows.forEach((row) => {
            if (row.attendance_date === today) {
                todayAttendanceMap.set(
                    Number(row.user_id),
                    row
                );
            }
        });

        const attendanceSummary =
            createAttendanceSummary();

        const todayAttendance = attendanceEmployees.map(
            (employee) => {
                const record = todayAttendanceMap.get(
                    Number(employee.user_id)
                );

                const category =
                    getAttendanceCategory(record);

                attendanceSummary[category]++;

                return {
                    ...employee,

                    attendance_status:
                        record?.status_name || "Not marked",

                    attendance_category: category,

                    attendance_hours:
                        Number(record?.hours || 0),
                };
            }
        );

        // ========================================================
        // 5. WEEKLY ATTENDANCE TREND
        // ========================================================

        const weeklyMap = new Map();

        for (let i = 6; i >= 0; i--) {
            const date = getPreviousDate(today, i);

            weeklyMap.set(date, {
                date,
                ...createAttendanceSummary(),
            });
        }

        attendanceRows.forEach((row) => {
            const day = weeklyMap.get(
                row.attendance_date
            );

            if (day) {
                const category =
                    getAttendanceCategory(row);

                day[category]++;
            }
        });

        // Include unmarked employees for today.
        weeklyMap.get(today).notMarked =
            attendanceSummary.notMarked;

        const weeklyAttendance = [
            ...weeklyMap.values(),
        ];

        // ========================================================
        // 6. PENDING LEAVE REQUESTS
        // ========================================================

        const [leaveCountRows] = await db.query(`
      SELECT COUNT(*) AS total

      FROM leave_request lr

      JOIN users u
        ON u.user_id = lr.user_id

      JOIN role r
        ON r.role_id = u.role_id

      WHERE lr.status = 'PENDING'
        AND u.status = 'active'
        AND u.deleted_at IS NULL
        AND ${attendanceRoleCondition}
    `);

        const pendingLeaveCount = Number(
            leaveCountRows[0].total || 0
        );

        const [pendingLeaveRequests] = await db.query(`
      SELECT
        lr.leave_request_id AS id,
        u.full_name AS employee_name,
        u.emp_code AS employee_id,
        r.name AS employee_role,
        lr.leave_type,

        DATE_FORMAT(
          lr.start_date,
          '%Y-%m-%d'
        ) AS start_date,

        DATE_FORMAT(
          lr.end_date,
          '%Y-%m-%d'
        ) AS end_date,

        lr.status

      FROM leave_request lr

      JOIN users u
        ON u.user_id = lr.user_id

      JOIN role r
        ON r.role_id = u.role_id

      WHERE lr.status = 'PENDING'
        AND u.status = 'active'
        AND u.deleted_at IS NULL
        AND ${attendanceRoleCondition}

      ORDER BY
        lr.created_at DESC,
        lr.leave_request_id DESC

      LIMIT 5
    `);

        // ========================================================
        // 7. INDEXER WORKING HOURS AND LATE STARTS
        // ========================================================

        const [workRows] = await db.query(
            `
      SELECT
        u.user_id,

        DATE_FORMAT(
          DATE_ADD(
            w.first_start,
            INTERVAL 330 MINUTE
          ),
          '%H:%i:%s'
        ) AS work_start_time,

        ROUND(
          GREATEST(
            0,
            w.work_seconds -
            COALESCE(b.break_seconds, 0)
          ) / 3600,
          2
        ) AS working_hours,

        CASE
          WHEN sm.shift_start_time IS NOT NULL

          AND DATE_ADD(
            w.first_start,
            INTERVAL 330 MINUTE
          ) > TIMESTAMP(
            ?,
            sm.shift_start_time
          )

          THEN 1
          ELSE 0
        END AS is_late

      FROM users u

      JOIN role r
        ON r.role_id = u.role_id

      LEFT JOIN shift_master sm
        ON sm.shift_id = u.shift_id

      JOIN (
        SELECT
          user_id,

          MIN(started_at_utc) AS first_start,

          SUM(
            TIMESTAMPDIFF(
              SECOND,
              started_at_utc,
              COALESCE(
                ended_at_utc,
                UTC_TIMESTAMP(3)
              )
            )
          ) AS work_seconds

        FROM work_time_session

        WHERE work_date = ?

        GROUP BY user_id
      ) w ON w.user_id = u.user_id

      LEFT JOIN (
        SELECT
          user_id,

          SUM(
            TIMESTAMPDIFF(
              SECOND,
              started_at_utc,
              COALESCE(
                ended_at_utc,
                UTC_TIMESTAMP(3)
              )
            )
          ) AS break_seconds

        FROM work_break_session

        WHERE work_date = ?

        GROUP BY user_id
      ) b ON b.user_id = u.user_id

      WHERE u.status = 'active'
        AND u.deleted_at IS NULL
        AND ${INDEXER_ROLE_SQL}
      `,
            [today, today, today]
        );

        const workMap = new Map();

        workRows.forEach((row) => {
            workMap.set(Number(row.user_id), row);
        });

        const lateStarts = workRows.filter(
            (row) => Number(row.is_late) === 1
        ).length;

        const totalWorkingHours = workRows.reduce(
            (total, row) =>
                total + Number(row.working_hours || 0),
            0
        );

        const averageWorkingHours =
            workRows.length > 0
                ? Number(
                    (
                        totalWorkingHours / workRows.length
                    ).toFixed(2)
                )
                : 0;

        const attendanceDetails = todayAttendance.map(
            (employee) => {
                const work = workMap.get(
                    Number(employee.user_id)
                );

                return {
                    ...employee,

                    work_start_time:
                        work?.work_start_time || null,

                    working_hours: work
                        ? Number(work.working_hours)
                        : null,

                    is_late: work
                        ? Number(work.is_late) === 1
                        : null,
                };
            }
        );

        // ========================================================
        // 8. RECRUITMENT OVERVIEW
        // ========================================================

        const [formRows] = await db.query(`
      SELECT
        COUNT(*) AS total_forms,

        COALESCE(
          SUM(status = 'PUBLISHED'),
          0
        ) AS active_forms

      FROM recruitment_form
    `);

        const [applicationRows] = await db.query(`
      SELECT
        COUNT(*) AS total_applications,

        COALESCE(
          SUM(status = 'NEW'),
          0
        ) AS new_applications,

        COALESCE(
          SUM(reviewed_at IS NOT NULL),
          0
        ) AS reviewed_applications,

        COALESCE(
          SUM(status = 'SHORTLISTED'),
          0
        ) AS shortlisted,

        COALESCE(
          SUM(status = 'SELECTED'),
          0
        ) AS selected

      FROM recruitment_application
    `);

        const recruitment = {
            totalForms:
                Number(formRows[0].total_forms || 0),

            activeForms:
                Number(formRows[0].active_forms || 0),

            totalApplications:
                Number(
                    applicationRows[0].total_applications || 0
                ),

            newApplications:
                Number(
                    applicationRows[0].new_applications || 0
                ),

            reviewedApplications:
                Number(
                    applicationRows[0].reviewed_applications || 0
                ),

            shortlisted:
                Number(applicationRows[0].shortlisted || 0),

            selected:
                Number(applicationRows[0].selected || 0),
        };

        // ========================================================
        // 9. RETURN DASHBOARD DATA
        // ========================================================

        return res.status(200).json({
            success: true,

            date: today,

            summary: {
                totalEmployees,

                attendanceEligibleEmployees:
                    attendanceEmployees.length,

                presentToday:
                    attendanceSummary.present,

                absentToday:
                    attendanceSummary.absent,

                onLeaveToday:
                    attendanceSummary.leave,

                halfDayToday:
                    attendanceSummary.halfDay,

                trainingToday:
                    attendanceSummary.training,

                notMarkedToday:
                    attendanceSummary.notMarked,

                pendingLeaveRequests:
                    pendingLeaveCount,

                lateStarts,

                averageWorkingHours,
            },

            attendanceSummary,

            weeklyAttendance,

            workforce,

            pendingLeaveRequests,

            attendanceDetails,

            recruitment,
        });

    } catch (error) {
        console.error("HR Dashboard Error:", error);

        return res.status(500).json({
            success: false,
            message:
                "Unable to load the HR dashboard. Please try again.",
        });
    }
};

// ============================================================
// EXPORT CONTROLLER
// ============================================================

module.exports = {
    getHRDashboard,
};
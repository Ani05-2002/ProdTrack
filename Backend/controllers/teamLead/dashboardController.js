
const db = require("../../config/db");

// ─────────────────────────────────────────────────────────────────────────────
// HELPER — get all indexer user_ids who report to this team lead
// Schema: users.team_lead_id = teamLeadId  AND  role = 'indexer'
// ─────────────────────────────────────────────────────────────────────────────
async function getTeamMemberIds(teamLeadId) {
  const [rows] = await db.query(
    `SELECT user_id FROM users
     WHERE team_lead_id = ? AND status = 'active'`,
    [teamLeadId]
  );
  return rows.map((r) => r.user_id);
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. MAIN DASHBOARD SUMMARY  GET /api/team-lead/dashboard
// ─────────────────────────────────────────────────────────────────────────────
const getTeamLeadDashboard = async (req, res) => {
  try {
    const teamLeadId = req.user.id;
    const memberIds = await getTeamMemberIds(teamLeadId);
    const teamSize = memberIds.length;

    // Include Team Leader's personal production
    // without increasing the team size.

    const productionUserIds = [
      ...new Set([teamLeadId, ...memberIds])
    ];

    const productionPlaceholders =
      productionUserIds.map(() => "?").join(",");

    // Today's personal production totals.

    const [prodRows] = await db.query(
      `
  SELECT
    COALESCE(SUM(de.docs_completed), 0)
      AS completed_today

  FROM daily_entry de

  JOIN entry_status es
    ON es.status_id = de.status_id

  WHERE de.user_id IN (${productionPlaceholders})
    AND de.production_date = CURDATE()
    AND de.entry_type = 'personal'

    AND es.code IN (
      'submitted',
      'reviewed',
      'locked'
    )
  `,
      productionUserIds
    );

    // Pending correction requests raised by team members.

    const [corrRows] = await db.query(
      `
  SELECT COUNT(*) AS pending_approvals

  FROM correction_request cr

  JOIN correction_status cs
    ON cs.status_id = cr.status_id

  JOIN users u
    ON u.user_id = cr.requested_by

  WHERE u.team_lead_id = ?
    AND u.status = 'active'
    AND cs.code = 'pending'
  `,
      [teamLeadId]
    );

    // Guide acknowledgement compliance.
    // For every member and latest guide version that requires acknowledgement,
    // count how many are read versus unread or missing.
    const [ackRows] = await db.query(
      `SELECT
         COUNT(DISTINCT CONCAT(pa.user_id, '-', gv.version_id))          AS total_pairs,
         COUNT(DISTINCT CASE WHEN ga.status = 'read'
               THEN CONCAT(pa.user_id, '-', gv.version_id) END)          AS acked_pairs
       FROM users u
       JOIN project_assignment pa ON pa.user_id = u.user_id
       JOIN guide g               ON g.project_id = pa.project_id
       JOIN guide_version gv      ON gv.guide_id  = g.guide_id
                                 AND gv.is_latest = 1
                                 AND gv.requires_ack = 1
       LEFT JOIN guide_acknowledgement ga
                                  ON ga.version_id = gv.version_id
                                 AND ga.user_id    = pa.user_id
       WHERE u.team_lead_id = ?
         AND u.status = 'active'`,
      [teamLeadId]
    );

    const totalPairs = Number(ackRows[0].total_pairs) || 0;
    const ackedPairs = Number(ackRows[0].acked_pairs) || 0;

    const ackRate =
      teamSize === 0
        ? 0
        : totalPairs > 0
          ? Math.round((ackedPairs / totalPairs) * 100)
          : 100;

    return res.status(200).json({
      success: true,
      dashboard: {
        teamSize,
        completedToday: Number(prodRows[0].completed_today),
        pendingApprovals: Number(corrRows[0].pending_approvals),
        ackCompliance: {
          rate: ackRate,
          acknowledged: ackedPairs,
          total: totalPairs,
          pending: totalPairs - ackedPairs,
        },
      },
    });
  } catch (err) {
    console.error("Team Lead Dashboard Error:", err);

    return res.status(500).json({
      success: false,
      message: "Failed to load dashboard",
      error: err.message,
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 2. TEAM PRODUCTIVITY — last 7 days
// GET /api/team-lead/dashboard/productivity
// ─────────────────────────────────────────────────────────────────────────────
const getTeamProductivity = async (req, res) => {
  try {
    const teamLeadId = req.user.id;

    const memberIds =
      await getTeamMemberIds(teamLeadId);

    const productionUserIds = [
      ...new Set([teamLeadId, ...memberIds])
    ];

    const placeholders =
      productionUserIds.map(() => "?").join(",");

    const [rows] = await db.query(
      `
      SELECT
        de.production_date AS production_date,

        DAYNAME(de.production_date) AS day_name,

        LEFT(
          DAYNAME(de.production_date),
          3
        ) AS day_short,

        COALESCE(
          SUM(
            CASE
              WHEN de.entry_type = 'team'
                AND de.user_id = ?
              THEN de.docs_received
              ELSE 0
            END
          ),
          0
        ) AS received,

        COALESCE(
          SUM(
            CASE
              WHEN de.entry_type = 'personal'
                AND (
                  de.production_date >= ?
                  OR es.code IN ('reviewed', 'locked')
                )
              THEN de.docs_completed
              ELSE 0
            END
          ),
          0
        ) AS completed

      FROM daily_entry de

      JOIN entry_status es
        ON es.status_id = de.status_id

      WHERE de.user_id IN (${placeholders})

        AND de.production_date >=
          DATE_SUB(CURDATE(), INTERVAL 6 DAY)

        AND de.production_date <= CURDATE()

        AND es.code IN (
          'submitted',
          'reviewed',
          'locked'
        )

      GROUP BY de.production_date

      ORDER BY de.production_date ASC
      `,
      [
        teamLeadId,
        "2026-12-07",
        ...productionUserIds
      ]
    );

    return res.status(200).json({
      success: true,
      productivity: rows,
    });

  } catch (err) {
    console.error(
      "Team Productivity Error:",
      err
    );

    return res.status(500).json({
      success: false,
      message: "Failed to load productivity",
      error: err.message,
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 3. COMPLETION SPLIT (donut)
// GET /api/team-lead/dashboard/completion-split
// ─────────────────────────────────────────────────────────────────────────────

// Calculates completion split using the existing Daily Entry workflow.
const getCompletionSplit = async (req, res) => {
  try {
    // Gets the logged-in Team Lead.
    const teamLeadId = req.user.id;

    // Gets the projects assigned to this Team Lead.
    const [projectRows] = await db.query(
      `
      SELECT DISTINCT project_id
      FROM project_assignment
      WHERE user_id = ?
      `,
      [teamLeadId]
    );

    // Returns zero totals when no projects are assigned.
    if (projectRows.length === 0) {
      return res.status(200).json({
        success: true,
        completionSplit: {
          received: 0,
          completed: 0,
          pending: 0,
          inReview: 0,
          completionPct: 0,
        },
      });
    }

    // Creates SQL placeholders for assigned projects.
    const projectIds = projectRows.map((row) => row.project_id);

    const placeholders = projectIds.map(() => "?").join(",");

    // Gets documents received from Team Lead Daily Entries.
    const [receivedRows] = await db.query(
      `
      SELECT COALESCE(SUM(de.docs_received), 0) AS received
      FROM daily_entry de
      JOIN users u ON u.user_id = de.user_id
      JOIN role r ON r.role_id = u.role_id
      JOIN entry_status es ON es.status_id = de.status_id
      WHERE de.project_id IN (${placeholders})
        AND u.user_id = ?
        AND de.entry_type = 'team'
        AND es.code IN ('submitted', 'reviewed', 'locked')
      `,
      [...projectIds, teamLeadId]
    );

    // Gets completed and in-review documents from Indexer Daily Entries.
    const [indexerRows] = await db.query(
      `
      SELECT
        COALESCE(SUM(
          CASE
            WHEN es.code IN ('submitted', 'reviewed', 'locked')
            THEN de.docs_completed
            ELSE 0
          END
        ), 0) AS completed,

        COALESCE(SUM(
          CASE
            WHEN es.code = 'submitted'
            THEN de.docs_completed
            ELSE 0
          END
        ), 0) AS in_review

      FROM daily_entry de
      JOIN users u ON u.user_id = de.user_id
      JOIN role r ON r.role_id = u.role_id
      JOIN entry_status es ON es.status_id = de.status_id

      WHERE de.project_id IN (${placeholders})
        AND (
          u.team_lead_id = ?
          OR u.user_id = ?
        )
        AND de.entry_type = 'personal'
        AND es.code IN ('submitted', 'reviewed', 'locked')
      `,
      [
        ...projectIds,
        teamLeadId,
        teamLeadId
      ]
    );

    // Converts SQL totals to numbers.
    const received = Number(receivedRows[0].received || 0);
    const completed = Number(indexerRows[0].completed || 0);
    const inReview = Number(indexerRows[0].in_review || 0);

    // Calculates work that is neither completed nor awaiting review.
    const pending = Math.max(received - completed, 0);

    // Calculates the completion percentage against received documents.
    const completionPct =
      received > 0
        ? Math.round((Math.min(completed, received) / received) * 100)
        : 0;

    // Returns the updated Completion Split data.
    return res.status(200).json({
      success: true,
      completionSplit: {
        received,
        completed,
        pending,
        inReview,
        completionPct,
      },
    });
  } catch (err) {
    // Logs backend errors for debugging.
    console.error("Completion Split Error:", err);

    // Returns the API error response.
    return res.status(500).json({
      success: false,
      message: "Failed to load completion split",
      error: err.message,
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 4. TEAM MEMBERS TABLE
// GET /api/team-lead/dashboard/team-members
// ─────────────────────────────────────────────────────────────────────────────

const getDashboardTeamMembers = async (req, res) => {
  try {
    const teamLeadId = req.user.id;

    // Members with today's production.
    const [members] = await db.query(
      `SELECT
         u.user_id,
         u.emp_code,
         u.full_name,
         u.designation,
        COALESCE(
  SUM(
    CASE
      WHEN es.code IN ('submitted', 'reviewed', 'locked')
      THEN de.docs_completed
      ELSE 0
    END
  ), 0
) AS completed_today,

0 AS pending_today,
         (SELECT GROUP_CONCAT(DISTINCT p.project_name ORDER BY p.project_name SEPARATOR ', ')
          FROM project_assignment pa2
          JOIN project p ON p.project_id = pa2.project_id AND p.status = 'active'
          WHERE pa2.user_id = u.user_id)                                  AS projects
       FROM users u
      LEFT JOIN daily_entry de
  ON de.user_id = u.user_id
 AND de.production_date = CURDATE()
 AND de.entry_type = 'personal'

LEFT JOIN entry_status es
  ON es.status_id = de.status_id
       WHERE u.team_lead_id = ?
         AND u.status = 'active'
       GROUP BY u.user_id, u.emp_code, u.full_name, u.designation
       ORDER BY completed_today DESC`,
      [teamLeadId]
    );

    if (members.length === 0) {
      return res.status(200).json({
        success: true,
        members: [],
      });
    }

    const memberIds = members.map((m) => m.user_id);
    const placeholders = memberIds.map(() => "?").join(",");

    // Attendance today.
    const [attRows] = await db.query(
      `SELECT a.user_id, ats.code AS att_code
       FROM attendance a
       JOIN attendance_status ats ON ats.status_id = a.status_id
       WHERE a.user_id IN (${placeholders})
         AND a.att_date = CURDATE()`,
      memberIds
    );

    const attMap = {};

    attRows.forEach((r) => {
      attMap[r.user_id] = r.att_code;
    });

    // Guide acknowledgement per member — any pending unread.
    const [guideRows] = await db.query(
      `SELECT pa.user_id,
              SUM(CASE WHEN ga.status = 'unread' OR ga.ack_id IS NULL THEN 1 ELSE 0 END) AS pending_acks
       FROM project_assignment pa
       JOIN guide g          ON g.project_id  = pa.project_id
       JOIN guide_version gv ON gv.guide_id   = g.guide_id
                            AND gv.is_latest = 1
                            AND gv.requires_ack = 1
       LEFT JOIN guide_acknowledgement ga
                            ON ga.version_id = gv.version_id
                           AND ga.user_id    = pa.user_id
       WHERE pa.user_id IN (${placeholders})
       GROUP BY pa.user_id`,
      memberIds
    );

    const guideMap = {};

    guideRows.forEach((r) => {
      guideMap[r.user_id] = Number(r.pending_acks);
    });

    // Assign initials colour consistently.
    const COLOURS = [
      "#4f73e3",
      "#3aab8e",
      "#5b5ce2",
      "#e05a3a",
      "#7c4dbd",
      "#d97706",
      "#0891b2",
    ];

    const result = members.map((m, idx) => {
      const attCode = attMap[m.user_id] || "not_marked";

      const pendingAck = guideMap[m.user_id] ?? 0;

      const nameParts = m.full_name.trim().split(" ");

      const initials =
        nameParts.length >= 2
          ? nameParts[0][0] +
          nameParts[nameParts.length - 1][0]
          : m.full_name.substring(0, 2).toUpperCase();

      // Map attendance_status.code to display label.
      const statusLabel =
        attCode === "present"
          ? "PRESENT"
          : attCode === "absent"
            ? "ABSENT"
            : attCode === "planned_leave"
              ? "LEAVE"
              : attCode === "sick_leave"
                ? "LEAVE"
                : attCode === "training"
                  ? "TRAINING"
                  : attCode === "holiday"
                    ? "HOLIDAY"
                    : "NOT MARKED";

      return {
        userId: m.user_id,
        empCode: m.emp_code,
        name: m.full_name,
        initials: initials.toUpperCase(),
        avatarColor: COLOURS[idx % COLOURS.length],
        designation: m.designation || "",
        project: m.projects || "—",
        completedToday: Number(m.completed_today),
        pendingToday: Number(m.pending_today),
        guideAck: pendingAck === 0 ? "DONE" : "PENDING",
        status: statusLabel,
      };
    });

    return res.status(200).json({
      success: true,
      members: result,
    });
  } catch (err) {
    console.error("Dashboard Team Members Error:", err);

    return res.status(500).json({
      success: false,
      message: "Failed to load team members",
      error: err.message,
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 5. TEAM AVAILABILITY
// GET /api/team-lead/availability
// ─────────────────────────────────────────────────────────────────────────────

const getTeamAvailability = async (req, res) => {
  try {
    const teamLeadId = req.user.id;
    const memberIds = await getTeamMemberIds(teamLeadId);

    if (memberIds.length === 0) {
      return res.status(200).json({
        success: true,
        summary: {
          totalMembers: 0,
          availableMembers: 0,
          onLeave: 0,
        },
        members: [],
      });
    }

    const placeholders = memberIds.map(() => "?").join(",");

    const [rows] = await db.query(
      `SELECT
         u.user_id, u.full_name,
         COALESCE(ats.code, 'not_marked') AS att_code
       FROM users u
       LEFT JOIN attendance a   ON a.user_id   = u.user_id AND a.att_date = CURDATE()
       LEFT JOIN attendance_status ats ON ats.status_id = a.status_id
       WHERE u.user_id IN (${placeholders})`,
      memberIds
    );

    const onLeave = rows.filter((r) =>
      ["planned_leave", "sick_leave"].includes(r.att_code)
    ).length;

    const members = rows.map((r) => ({
      userId: r.user_id,
      name: r.full_name,

      availabilityStatus: [
        "planned_leave",
        "sick_leave",
      ].includes(r.att_code)
        ? "ON_LEAVE"
        : "AVAILABLE",
    }));

    return res.status(200).json({
      success: true,
      summary: {
        totalMembers: rows.length,
        availableMembers: rows.length - onLeave,
        onLeave,
      },
      members,
    });
  } catch (err) {
    console.error("Team Availability Error:", err);

    return res.status(500).json({
      success: false,
      message: "Failed to load team availability",
      error: err.message,
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 6. AVAILABILITY PRODUCTIVITY
// GET /api/team-lead/dashboard/availability-productivity
// ─────────────────────────────────────────────────────────────────────────────
const getAvailabilityProductivity = async (req, res) => {
  try {
    const teamLeadId = req.user.id;

    const memberIds =
      await getTeamMemberIds(teamLeadId);

    const totalMembers = memberIds.length;

    // Include the Team Leader in production calculations.

    const productionUserIds = [
      ...new Set([teamLeadId, ...memberIds])
    ];

    const placeholders =
      productionUserIds.map(() => "?").join(",");

    // Calculate leave for members and Team Leader separately.

    const [leaveRows] = await db.query(
      `
      SELECT

        COUNT(
          DISTINCT CASE
            WHEN a.user_id <> ?
            THEN a.user_id
          END
        ) AS on_leave,

        COALESCE(
          MAX(
            CASE
              WHEN a.user_id = ?
              THEN 1
              ELSE 0
            END
          ),
          0
        ) AS leader_on_leave

      FROM attendance a

      JOIN attendance_status ats
        ON ats.status_id = a.status_id

      WHERE a.user_id IN (${placeholders})

        AND a.att_date = CURDATE()

        AND ats.code IN (
          'planned_leave',
          'sick_leave'
        )
      `,
      [
        teamLeadId,
        teamLeadId,
        ...productionUserIds
      ]
    );

    // Calculate team and personal production separately.

    const [prodRows] = await db.query(
      `
      SELECT

        COALESCE(
          SUM(
            CASE
              WHEN de.entry_type = 'team'
                AND de.user_id = ?
              THEN de.docs_received
              ELSE 0
            END
          ),
          0
        ) AS received_today,

        COALESCE(
          SUM(
            CASE
              WHEN de.entry_type = 'personal'
              THEN de.docs_completed
              ELSE 0
            END
          ),
          0
        ) AS completed_today,

        COALESCE(
          SUM(
            CASE
              WHEN de.entry_type = 'personal'
                AND de.user_id = ?
              THEN de.docs_completed
              ELSE 0
            END
          ),
          0
        ) AS leader_completed_today

      FROM daily_entry de

      JOIN entry_status es
        ON es.status_id = de.status_id

      WHERE de.user_id IN (${placeholders})

        AND de.production_date = CURDATE()

        AND es.code IN (
          'submitted',
          'reviewed',
          'locked'
        )
      `,
      [
        teamLeadId,
        teamLeadId,
        ...productionUserIds
      ]
    );

    // Existing member availability.

    const onLeave = Number(
      leaveRows[0]?.on_leave || 0
    );

    const leaderOnLeave =
      Number(
        leaveRows[0]?.leader_on_leave || 0
      ) === 1;

    const availableMembers = Math.max(
      totalMembers - onLeave,
      0
    );

    // Total production workers including Team Leader.

    const totalWorkers =
      productionUserIds.length;

    const availableWorkers =
      availableMembers +
      (leaderOnLeave ? 0 : 1);

    // Production counts.

    const receivedToday = Number(
      prodRows[0]?.received_today || 0
    );

    const completedToday = Number(
      prodRows[0]?.completed_today || 0
    );

    const leaderCompletedToday = Number(
      prodRows[0]?.leader_completed_today || 0
    );

    const memberCompletedToday =
      completedToday - leaderCompletedToday;

    // Overall completion rate.

    const completionRate =
      receivedToday > 0
        ? Math.round(
            (completedToday / receivedToday) * 100
          )
        : 0;

    // Average production for existing team members.

    const avgPerMember =
      availableMembers > 0
        ? Math.round(
            memberCompletedToday / availableMembers
          )
        : 0;

    // Average production including Team Leader.

    const avgPerWorker =
      availableWorkers > 0
        ? Math.round(
            completedToday / availableWorkers
          )
        : 0;

    return res.status(200).json({
      success: true,

      productivity: {
        // Existing response fields.

        totalMembers,
        availableMembers,
        onLeave,
        receivedToday,
        completedToday,
        completionRate,

        averagePerAvailableMember:
          avgPerMember,

        // Additional production information.

        totalWorkers,
        availableWorkers,
        leaderOnLeave,
        memberCompletedToday,
        leaderCompletedToday,

        averagePerAvailableWorker:
          avgPerWorker,
      },
    });

  } catch (err) {
    console.error(
      "Availability Productivity Error:",
      err
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to calculate availability productivity",
      error: err.message,
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 7. PROJECT DAILY SUMMARY
// GET /api/team-lead/dashboard/project-daily-summary
//
// Returns:
// Documents Received
// Documents Completed
// Extracted Documents
// Backlog
// Documents Pending
// Batches Received
// Batches Processed
// Pending Batches
//
// From 18 November 2026, the three new production counts
// are taken directly from submitted Team Lead entries.
// Historical Indexer production calculations remain available.
// ─────────────────────────────────────────────────────────────────────────────

const getProjectDailySummary = async (req, res) => {
  try {
    // Gets the currently logged-in Team Lead.
    const teamLeadId = req.user.id;

    // Uses the existing backlog workflow from 5 October 2026 onward.
    const backlogWorkflowStartDate = "2026-10-05";

    // NEW: Start date for manual Team Lead counts.
    const MANUAL_COUNTS_FROM = "2026-11-18";

    const AUTO_COUNTS_FROM = "2026-12-07";

    // Gets only projects directly assigned to this Team Lead.
    const [projects] = await db.query(
      `
        SELECT
          p.project_id,
          p.project_name
        FROM project_assignment pa
        JOIN project p
          ON p.project_id = pa.project_id
        WHERE pa.user_id = ?
          AND p.status = 'active'
        ORDER BY p.project_name ASC
      `,
      [teamLeadId]
    );

    // Stores the final date-wise and project-wise dashboard rows.
    const summary = [];

    // Calculates the production summary separately for every assigned project.
    for (const project of projects) {
      // Load distinct Indexer reporting categories for each
      // project, production date, and Team Lead category.

      // Get Indexer category names and completed documents
      // grouped by project date and Team Lead reporting category.
      const [indexerCategoryRows] = await db.query(
        `
    SELECT
      categoryTotals.production_date,
      categoryTotals.team_lead_category_id,

      -- Combine Indexer category names with completed counts.
      GROUP_CONCAT(
        CONCAT(
          categoryTotals.category_name,
          ' - ',
          categoryTotals.completed
        )
        ORDER BY categoryTotals.category_name
        SEPARATOR ', '
      ) AS indexer_category_names

    FROM (
      -- Calculate completed documents for each Indexer category.
      SELECT
        DATE_FORMAT(de.production_date, '%Y-%m-%d') AS production_date,
        de.team_lead_category_id,
        rc.category_id,
        rc.name AS category_name,

        COALESCE(SUM(de.docs_completed), 0) AS completed

      FROM daily_entry de

      -- Include only Indexer entries.
      JOIN users u
        ON u.user_id = de.user_id

      JOIN role r
        ON r.role_id = u.role_id
        AND de.entry_type = 'personal'

      -- Get the Indexer reporting category.
      JOIN reporting_category rc
        ON rc.category_id = de.category_id
        AND rc.role_type = 'indexer'

      -- Count only reviewed or reviewed-and-locked entries.
      JOIN entry_status es
        ON es.status_id = de.status_id

        AND es.code IN (
          'submitted',
          'reviewed',
          'locked'
        )

        AND (
          de.production_date >= '${AUTO_COUNTS_FROM}'
          OR (
            es.code IN ('reviewed', 'locked')
            AND de.reviewed_at IS NOT NULL
            AND de.reviewed_by IS NOT NULL
          )
        )

      WHERE de.project_id = ?
        AND de.production_date >= ?
        AND de.team_lead_category_id IS NOT NULL

      -- Group by date, Team Lead category and Indexer category.
      GROUP BY
        de.production_date,
        de.team_lead_category_id,
        rc.category_id,
        rc.name

    ) AS categoryTotals

    -- Combine all Indexer categories under one Team Lead category.
    GROUP BY
      categoryTotals.production_date,
      categoryTotals.team_lead_category_id
        `,
        [
          project.project_id,
          backlogWorkflowStartDate,
        ]
      );

      // Calculate reviewed or locked Indexer work by the Team Lead
      // category selected directly in the Indexer Daily Entry.
      const [directIndexerRows] = await db.query(
        `
      SELECT
        DATE_FORMAT(de.production_date, '%Y-%m-%d') AS production_date,
        de.team_lead_category_id AS category_id,
        COALESCE(SUM(de.docs_completed), 0) AS completed,
        COALESCE(SUM(de.batches_processed), 0) AS batchesProcessed

      FROM daily_entry de

      JOIN users u
        ON u.user_id = de.user_id

      JOIN role r
        ON r.role_id = u.role_id

      JOIN entry_status es
        ON es.status_id = de.status_id

      WHERE de.project_id = ?
        AND de.production_date >= ?
       AND de.team_lead_category_id IS NOT NULL
        AND de.entry_type = 'personal'

        AND es.code IN (
          'submitted',
          'reviewed',
          'locked'
        )

        AND (
          de.production_date >= '${AUTO_COUNTS_FROM}'
          OR (
            es.code IN ('reviewed', 'locked')
            AND de.reviewed_at IS NOT NULL
            AND de.reviewed_by IS NOT NULL
          )
        )

      GROUP BY
        de.production_date,
        de.team_lead_category_id
        `,
        [
          project.project_id,
          backlogWorkflowStartDate,
        ]
      );

      // ===================================================
      // TEAM LEAD PRODUCTION TOTALS
      //
      // Retrieves the new manually entered counts.
      // Existing received and pending values are preserved.
      // ===================================================

      const [dailyRows] = await db.query(
        `
    SELECT
      DATE_FORMAT(tl.production_date, '%Y-%m-%d') AS production_date,
      tl.category_id,
      rc.name AS category_name,

      COALESCE(SUM(tl.docs_received), 0) AS received,

      COALESCE(SUM(tl.batches_received), 0) AS batchesReceived,

      COALESCE(SUM(tl.docs_pending), 0) AS documentsPending,

      COALESCE(SUM(tl.batches_pending), 0) AS batchesPending,

      COALESCE(
        SUM(
          CASE
            WHEN tl.submitted_at IS NOT NULL
            THEN tl.team_lead_docs_completed
            ELSE 0
          END
        ),
        0
      ) AS manualCompleted,

      COALESCE(
        SUM(
          CASE
            WHEN tl.submitted_at IS NOT NULL
            THEN tl.extracted_documents
            ELSE 0
          END
        ),
        0
      ) AS extractedDocuments,

      COALESCE(
        SUM(
          CASE
            WHEN tl.submitted_at IS NOT NULL
            THEN tl.team_lead_batches_processed
            ELSE 0
          END
        ),
        0
      ) AS manualBatchesProcessed,

      COALESCE(SUM(idxTotals.completed), 0) AS completed,

      COALESCE(SUM(idxTotals.batchesProcessed), 0) AS batchesProcessed

    FROM daily_entry tl

    JOIN users tlUser
      ON tlUser.user_id = tl.user_id

    JOIN role tlRole
      ON tlRole.role_id = tlUser.role_id
      AND tl.entry_type = 'team'

    JOIN entry_status tlStatus
      ON tlStatus.status_id = tl.status_id
      AND tlStatus.code IN ('submitted', 'reviewed', 'locked')

    JOIN reporting_category rc
      ON rc.category_id = tl.category_id
      AND rc.role_type = 'teamLead'

    LEFT JOIN (
      SELECT
        mapping.entry_id AS teamLeadEntryId,

        COALESCE(SUM(idx.docs_completed), 0) AS completed,

        COALESCE(SUM(idx.batches_processed), 0) AS batchesProcessed

      FROM daily_entry_indexer_category mapping

      JOIN daily_entry tlEntry
        ON tlEntry.entry_id = mapping.entry_id
        AND tlEntry.entry_type = 'team'

      JOIN daily_entry idx
        ON idx.project_id = tlEntry.project_id
        AND idx.production_date = tlEntry.production_date
        AND idx.category_id = mapping.category_id
        AND idx.team_lead_category_id IS NULL

      JOIN users idxUser
        ON idxUser.user_id = idx.user_id

      JOIN role idxRole
        ON idxRole.role_id = idxUser.role_id
        AND idx.entry_type = 'personal'

      JOIN entry_status idxStatus
        ON idxStatus.status_id = idx.status_id
        AND idxStatus.code IN ('reviewed', 'locked')
        AND idx.reviewed_at IS NOT NULL
        AND idx.reviewed_by IS NOT NULL

      WHERE tlEntry.project_id = ?
        AND tlEntry.production_date >= ?

      GROUP BY mapping.entry_id

    ) idxTotals
      ON idxTotals.teamLeadEntryId = tl.entry_id

    WHERE tl.project_id = ?
      AND tl.production_date >= ?

    GROUP BY
      tl.production_date,
      tl.category_id,
      rc.name

    ORDER BY
      tl.production_date ASC,
      rc.name ASC
        `,
        [
          project.project_id,
          backlogWorkflowStartDate,
          project.project_id,
          backlogWorkflowStartDate,
        ]
      );

      // Carries unfinished work from one production date into the next date.
      // Stores carried backlog separately for each Reporting Category.
      const categoryBacklogs = new Map();

      // Stores unfinished batches separately for each Reporting Category.
      const categoryPendingBatches = new Map();

      for (const row of dailyRows) {
        const categoryId = row.category_id;

        const categoryKey = String(
          categoryId ?? "uncategorized"
        );

        // Format the production date for matching category records.
        const productionDate = row.production_date;

        // Find Indexer categories for the same project, date,
        // and Team Lead reporting category.
        const matchedIndexerCategories =
          indexerCategoryRows.find(
            (item) =>
              String(item.team_lead_category_id) ===
              String(categoryId) &&
              item.production_date === productionDate
          );

        // Get the distinct Indexer reporting category names.
        const indexerCategoryNames =
          matchedIndexerCategories
            ?.indexer_category_names || "";

        // Combine Team Lead and Indexer reporting category names.
        const combinedCategoryName =
          indexerCategoryNames
            ? `${row.category_name} / ${indexerCategoryNames}`
            : row.category_name || "Uncategorized";

        // Find direct Indexer totals for this date and Team Lead category.
        const directIndexer = directIndexerRows.find(
          (item) =>
            String(item.category_id) ===
            String(categoryId) &&
            item.production_date === productionDate
        );

        // Documents Received.
        const received = Number(row.received || 0);

        // ===================================================
        // NEW MANUAL TEAM LEAD COUNT WORKFLOW
        // ===================================================

        const useManualCounts =
          productionDate >= MANUAL_COUNTS_FROM;

        const useAutomaticCounts =
          productionDate >= AUTO_COUNTS_FROM;

        // Documents Completed:
        // Use manually submitted Team Lead count from rollout date.
        // Use existing Indexer calculation for historical dates.
        const completed = useAutomaticCounts
          ? Number(directIndexer?.completed || 0)
          : useManualCounts
            ? Number(row.manualCompleted || 0)
            : Number(row.completed || 0) +
            Number(directIndexer?.completed || 0);

        // Extracted Documents:
        // Independent manual Team Lead count.
        const extractedDocuments = useManualCounts
          ? Number(row.extractedDocuments || 0)
          : 0;

        // Existing manual pending counts.
        const manualDocumentsPending = Number(
          row.documentsPending ?? 0
        );

        const manualBatchesPending = Number(
          row.batchesPending ?? 0
        );

        const carriedBacklog =
          categoryBacklogs.get(categoryKey) || 0;

        // Batch totals for this production date and reporting category.
        const batchesReceived = Number(
          row.batchesReceived || 0
        );

        // Batches Processed:
        // Use manually submitted Team Lead count from rollout date.
        // Historical Indexer batch calculations remain unchanged.
        const batchesProcessed = useAutomaticCounts
          ? Number(directIndexer?.batchesProcessed || 0)
          : useManualCounts
            ? Number(row.manualBatchesProcessed || 0)
            : Number(row.batchesProcessed || 0) +
            Number(directIndexer?.batchesProcessed || 0);

        // Calculate same-day pending batches.
        // Get unfinished batches carried forward from previous dates.
        const previousPendingBatches =
          categoryPendingBatches.get(categoryKey) || 0;

        // Calculate pending batches including previous unfinished batches.
        const pendingBatches = manualBatchesPending;

        // Carry the remaining batches forward to the next production date.
        categoryPendingBatches.set(
          categoryKey,
          pendingBatches
        );

        // Uses today's completed work against previous backlog first.
        const backlogCompleted = Math.min(
          completed,
          carriedBacklog
        );

        // Calculates previous backlog still remaining after today's completion.
        const backlog = Math.max(
          carriedBacklog - backlogCompleted,
          0
        );

        // Calculates completion available for today's newly received work.
        const todayCompleted = Math.max(
          completed - backlogCompleted,
          0
        );

        // Calculates pending work from today's newly received documents.
        const pending = useAutomaticCounts
          ? Math.max(
            0,
            received - completed
          )
          : manualDocumentsPending;

        // Adds this project/date row to the dashboard response.
        summary.push({
          productionDate: row.production_date,

          projectId: project.project_id,

          projectName: project.project_name,

          // Return the combined category name to the dashboard.
          categoryId,

          categoryName: combinedCategoryName,

          // Document counts.
          received,
          completed,
          extractedDocuments,
          backlog,
          pending,

          // Batch counts.
          batchesReceived,
          batchesProcessed,
          pendingBatches,
        });

        // Carry this category's unfinished work into its next production date.
        categoryBacklogs.set(
          categoryKey,
          pending
        );
      }
    }

    // Shows newest production dates first on the dashboard.
    summary.sort(
      (a, b) =>
        new Date(b.productionDate) -
        new Date(a.productionDate)
    );

    return res.status(200).json({
      success: true,
      summary,
    });
  } catch (err) {
    console.error("Project Daily Summary Error:", err);

    return res.status(500).json({
      success: false,
      message: "Failed to load project daily summary",
      error: err.message,
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// EXPORT ALL EXISTING CONTROLLERS
// ─────────────────────────────────────────────────────────────────────────────

module.exports = {
  getTeamLeadDashboard,
  getTeamProductivity,
  getCompletionSplit,
  getDashboardTeamMembers,
  getTeamAvailability,
  getAvailabilityProductivity,
  getProjectDailySummary,
};

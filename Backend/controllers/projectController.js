const db = require("../config/db");

const {
  SEES_ALL_PROJECTS_SQL,
  INDEXER_ROLE_SQL,
  TEAM_LEAD_ROLE_SQL,
  CORE_TEAM_ROLE_SQL,
  ADMIN_ROLE_SQL,
} = require("../utils/roleSql");

const AUTO_COUNTS_FROM = "2026-12-07";

const getMyProjects = async (req, res) => {
  try {
    const userId = req.user.id;

    const entryType = req.query.entryType;

    // Preserves category selection for both Team Leader entry types.
    const categoryRole =
      req.user.role === "teamLead" &&
      entryType !== "personal"
        ? "teamLead"
        : "indexer";

    const [projects] = await db.query(
      `
      SELECT
        p.project_id AS id,
        p.project_id,
        p.project_code,
        p.project_name,
        p.client_name,
        p.daily_target,
        rc.name AS reporting_category,

        (
          SELECT COALESCE(
            JSON_ARRAYAGG(prc.category_id),
            JSON_ARRAY()
          )
          FROM project_reporting_category prc
          WHERE prc.project_id = p.project_id
        ) AS category_ids,

        (
          SELECT COALESCE(
            JSON_ARRAYAGG(rc2.name),
            JSON_ARRAY()
          )
          FROM project_reporting_category prc2

          INNER JOIN reporting_category rc2
            ON rc2.category_id = prc2.category_id

          WHERE prc2.project_id = p.project_id
            AND rc2.role_type = ?
        ) AS category_names,

        p.status,
        p.start_date,
        p.end_date,
        pa.assigned_at,

        COALESCE(
          prod.received,
          0
        ) AS total_received,

        COALESCE(
          prod.completed,
          0
        ) AS total_completed,

        GREATEST(
          CAST(
            COALESCE(prod.received, 0) AS SIGNED
          )
          -
          CAST(
            COALESCE(prod.completed, 0) AS SIGNED
          ),
          0
        ) AS total_pending,

        CASE
          WHEN COALESCE(prod.received, 0) > 0

          THEN ROUND(
            GREATEST(
              CAST(
                COALESCE(prod.received, 0) AS SIGNED
              )
              -
              CAST(
                COALESCE(prod.completed, 0) AS SIGNED
              ),
              0
            ) * 100.0 / prod.received,
            0
          )

          ELSE 0

        END AS backlog_percentage

      FROM project p

      LEFT JOIN reporting_category rc
        ON rc.category_id = p.category_id

      LEFT JOIN project_assignment pa
        ON pa.user_id = ?
       AND pa.project_id = p.project_id

      -- Aggregates production separately to prevent duplicate totals.
      LEFT JOIN (

        SELECT
          de.project_id,

          COALESCE(
            SUM(
              CASE
                WHEN de.entry_type = 'team'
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
                    de.production_date >= '${AUTO_COUNTS_FROM}'
                    OR es.code IN ('reviewed', 'locked')
                  )

                THEN de.docs_completed

                ELSE 0
              END
            ),
            0
          ) AS completed

        FROM daily_entry de

        INNER JOIN entry_status es
          ON es.status_id = de.status_id

        INNER JOIN users producer
          ON producer.user_id = de.user_id

        INNER JOIN users requester
          ON requester.user_id = ?

        INNER JOIN role r
          ON r.role_id = requester.role_id

        WHERE es.code IN (
          'submitted',
          'reviewed',
          'locked'
        )

        AND (

          -- Admin and Managers can see organisation-wide totals.
          ${CORE_TEAM_ROLE_SQL}

          OR ${ADMIN_ROLE_SQL}

          -- Team Leader can see own and direct team production.
          OR (
            ${TEAM_LEAD_ROLE_SQL}

            AND (
              de.user_id = requester.user_id

              OR (
                de.entry_type = 'personal'
                AND producer.team_lead_id = requester.user_id
              )
            )
          )

          -- Indexer can see only own personal production.
          OR (
            ${INDEXER_ROLE_SQL}
            AND de.user_id = requester.user_id
            AND de.entry_type = 'personal'
          )
        )

        GROUP BY de.project_id

      ) prod ON prod.project_id = p.project_id

      -- Preserves existing project visibility permissions.
      WHERE
        EXISTS (
          SELECT 1
          FROM users u

          INNER JOIN role r
            ON r.role_id = u.role_id

          WHERE u.user_id = ?
            AND ${SEES_ALL_PROJECTS_SQL}
        )

        OR EXISTS (
          SELECT 1
          FROM project_assignment assigned

          WHERE assigned.user_id = ?
            AND assigned.project_id = p.project_id
        )

      ORDER BY p.project_name ASC
      `,
      [
        categoryRole,
        userId,
        userId,
        userId,
        userId,
      ]
    );

    return res.status(200).json({
      success: true,
      count: projects.length,
      projects,
    });

  } catch (error) {
    console.error("Get Projects Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load assigned projects",
      error: error.message,
    });
  }
};

module.exports = {
  getMyProjects,
};
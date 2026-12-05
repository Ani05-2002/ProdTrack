
const db = require("../config/db");

// ======================================================
// SCHEDULER SETTINGS
// ======================================================

const CHECK_INTERVAL_MS = 10 * 1000;
const REMINDER_SECONDS = 120;

let scheduler = null;
let isRunning = false;

// ======================================================
// BREAK CONDITIONS
// ======================================================

const overdueCondition = `
    b.overdue_notified_at_utc IS NULL

    AND COALESCE(
        b.ended_at_utc,
        UTC_TIMESTAMP(3)
    ) > b.expected_end_at_utc
`;

const reminderCondition = `
    b.active_slot = 1

    AND b.ended_at_utc IS NULL

    AND b.reminder_sent_at_utc IS NULL

    AND b.expected_end_at_utc > UTC_TIMESTAMP(3)

    AND TIMESTAMPDIFF(
        MICROSECOND,
        UTC_TIMESTAMP(3),
        b.expected_end_at_utc
    ) <= LEAST(
        ${REMINDER_SECONDS},
        b.allowed_minutes * 30
    ) * 1000000
`;

// ======================================================
// FORMAT DURATION
// ======================================================

const formatDuration = (seconds) => {
    const total = Math.max(
        0,
        Math.ceil(Number(seconds) || 0)
    );

    const minutes = Math.floor(total / 60);
    const remainingSeconds = total % 60;

    return `${minutes}m ${remainingSeconds}s`;
};

// ======================================================
// GET NOTIFICATION TYPE
// ======================================================

const getNotificationType = async (
    connection,
    code
) => {
    const [rows] = await connection.execute(
        `
        SELECT type_id

        FROM notification_type

        WHERE code = ?
            AND is_enabled = 1
            AND channel IN ('system', 'both')

        LIMIT 1
        `,
        [code]
    );

    return rows[0]?.type_id || null;
};

// ======================================================
// CREATE SYSTEM NOTIFICATION
// ======================================================

const createNotification = async (
    connection,
    userId,
    typeId,
    title,
    body
) => {
    await connection.execute(
        `
        INSERT INTO notification (
            user_id,
            type_id,
            title,
            body,
            is_read
        )

        VALUES (?, ?, ?, ?, 0)
        `,
        [
            userId,
            typeId,
            title.slice(0, 160),
            body.slice(0, 500),
        ]
    );
};

// ======================================================
// PROCESS INDIVIDUAL BREAK
// ======================================================

const processBreak = async (
    breakSessionId,
    userId
) => {
    let connection;

    try {
        connection = await db.getConnection();

        await connection.beginTransaction();

        // Lock the employee first.
        // Uses the same locking order as the timer APIs.

        const [employees] =
            await connection.execute(
                `
                SELECT
                    user_id,
                    full_name,
                    team_lead_id,
                    status

                FROM users

                WHERE user_id = ?

                FOR UPDATE
                `,
                [userId]
            );

        if (!employees.length) {
            await connection.commit();
            return;
        }

        const employee = employees[0];

        // Lock the break record to prevent
        // duplicate notifications.

        const [records] =
            await connection.execute(
                `
                SELECT

                    CAST(b.break_session_id AS CHAR)
                        AS breakSessionId,

                    b.user_id,
                    b.break_name,
                    b.allowed_minutes,

                    CASE
                        WHEN ${overdueCondition}
                            THEN 1
                        ELSE 0
                    END AS isOverdue,

                    CASE
                        WHEN ${reminderCondition}
                            THEN 1
                        ELSE 0
                    END AS needsReminder,

                    CEIL(
                        GREATEST(
                            0,
                            TIMESTAMPDIFF(
                                MICROSECOND,
                                UTC_TIMESTAMP(3),
                                b.expected_end_at_utc
                            )
                        ) / 1000000
                    ) AS remainingSeconds,

                    CEIL(
                        GREATEST(
                            0,
                            TIMESTAMPDIFF(
                                MICROSECOND,
                                b.expected_end_at_utc,
                                COALESCE(
                                    b.ended_at_utc,
                                    UTC_TIMESTAMP(3)
                                )
                            )
                        ) / 1000000
                    ) AS exceededSeconds

                FROM work_break_session b

                WHERE b.break_session_id = ?
                    AND b.user_id = ?

                FOR UPDATE
                `,
                [
                    breakSessionId,
                    userId,
                ]
            );

        if (!records.length) {
            await connection.commit();
            return;
        }

        const record = records[0];

        // ==================================================
        // BREAK OVERDUE NOTIFICATION
        // ==================================================

        if (Number(record.isOverdue) === 1) {

            const typeId = await getNotificationType(
                connection,
                "WORK_BREAK_OVERDUE"
            );

            if (typeId) {

                // Find all active authorized recipients.

                const [recipients] =
                    await connection.execute(
                        `
                        SELECT DISTINCT
                            u.user_id

                        FROM users u

                        JOIN role r
                            ON r.role_id = u.role_id

                        WHERE u.status = 'active'

                        AND (
                            r.code IN (
                                'manager',
                                'assistant_manager',
                                'operations_manager',
                                'hr',
                                'admin'
                            )

                            OR (
                                r.code = 'lead'

                                AND u.user_id = ?
                            )
                        )
                        `,
                        [employee.team_lead_id]
                    );

                const title = "Break Time Exceeded";

                const body =
                    `${employee.full_name} has exceeded ` +
                    `the permitted ${record.break_name}. ` +
                    `Allowed duration: ` +
                    `${record.allowed_minutes} minutes. ` +
                    `Exceeded by: ` +
                    `${formatDuration(record.exceededSeconds)}.`;

                for (const recipient of recipients) {

                    await createNotification(
                        connection,
                        recipient.user_id,
                        typeId,
                        title,
                        body
                    );
                }

                // Mark notification as processed only
                // within the same successful transaction.

                await connection.execute(
                    `
                    UPDATE work_break_session

                    SET overdue_notified_at_utc =
                        UTC_TIMESTAMP(3)

                    WHERE break_session_id = ?
                    `,
                    [breakSessionId]
                );

                await connection.commit();

                console.log(
                    "[Work Break] Overdue notification sent:",
                    breakSessionId,
                    "| Recipients:",
                    recipients.length
                );

                return;
            }
        }

        // ==================================================
        // BREAK ENDING REMINDER
        // ==================================================

        if (Number(record.needsReminder) === 1) {

            const typeId = await getNotificationType(
                connection,
                "WORK_BREAK_REMINDER"
            );

            if (typeId) {

                const title = "Break Ending Soon";

                const body =
                    `Your ${record.break_name} will end in ` +
                    `${formatDuration(record.remainingSeconds)}. ` +
                    `Please return to your workstation.`;

                if (employee.status === "active") {

                    await createNotification(
                        connection,
                        employee.user_id,
                        typeId,
                        title,
                        body
                    );
                }

                await connection.execute(
                    `
                    UPDATE work_break_session

                    SET reminder_sent_at_utc =
                        UTC_TIMESTAMP(3)

                    WHERE break_session_id = ?
                    `,
                    [breakSessionId]
                );

                await connection.commit();

                console.log(
                    "[Work Break] Reminder processed:",
                    breakSessionId
                );

                return;
            }
        }

        await connection.commit();

    } catch (error) {

        if (connection) {
            await connection
                .rollback()
                .catch(() => {});
        }

        console.error(
            "[Work Break] Notification error:",
            error.code || error.message
        );

    } finally {

        if (connection) {
            connection.release();
        }
    }
};

// ======================================================
// CHECK ALL DUE BREAKS
// ======================================================

const checkWorkBreakNotifications = async () => {

    // Prevent overlapping scheduler runs.

    if (isRunning) return;

    isRunning = true;

    try {

        const [records] = await db.execute(
            `
            SELECT

                CAST(b.break_session_id AS CHAR)
                    AS breakSessionId,

                b.user_id

            FROM work_break_session b

            WHERE (

                (
                    ${overdueCondition}

                    AND EXISTS (
                        SELECT 1
                        FROM notification_type nt

                        WHERE nt.code =
                            'WORK_BREAK_OVERDUE'

                        AND nt.is_enabled = 1
                        AND nt.channel IN ('system', 'both')
                    )
                )

                OR

                (
                    ${reminderCondition}

                    AND EXISTS (
                        SELECT 1
                        FROM notification_type nt

                        WHERE nt.code =
                            'WORK_BREAK_REMINDER'

                        AND nt.is_enabled = 1
                        AND nt.channel IN ('system', 'both')
                    )
                )
            )

            ORDER BY b.break_session_id ASC

            LIMIT 100
            `
        );

        for (const record of records) {

            await processBreak(
                record.breakSessionId,
                record.user_id
            );
        }

    } catch (error) {

        console.error(
            "[Work Break] Scheduler error:",
            error.code || error.message
        );

    } finally {

        isRunning = false;
    }
};

// ======================================================
// START SCHEDULER
// ======================================================

const startWorkBreakNotificationJob = () => {

    if (scheduler) return;

    // Check immediately when backend starts.

    checkWorkBreakNotifications();

    // Continue checking every 10 seconds.

    scheduler = setInterval(
        checkWorkBreakNotifications,
        CHECK_INTERVAL_MS
    );

    console.log(
        "[Work Break] Notification scheduler started."
    );

    console.log(
        "[Work Break] Checking breaks every 10 seconds."
    );
};

// ======================================================
// EXPORT FUNCTIONS
// ======================================================

module.exports = {
    startWorkBreakNotificationJob,
    checkWorkBreakNotifications,
};

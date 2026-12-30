
const db = require("../config/db");

const {
    INDEXER_ROLE_SQL,
    TEAM_LEAD_ROLE_SQL,
} = require("../utils/roleSql");

const TIMER_ROLES = new Set([
    "indexer",
    "lead",
]);

const TIMER_ROLE_SQL =
    `(${INDEXER_ROLE_SQL} OR ${TEAM_LEAD_ROLE_SQL})`;

// ======================================================
// ROLE PERMISSIONS
// ======================================================

const BREAK_MANAGEMENT_ROLES = new Set([
    "manager",
    "assistant_manager",
    "operations_manager",
    "hr",
    "admin",
]);

// Preserve Team Leader access to work reports.

const WORK_REPORT_ROLES = new Set([
    ...BREAK_MANAGEMENT_ROLES,
    "lead",
]);

const fail = (status, message) => {
    throw Object.assign(new Error(message), {
        httpStatus: status,
    });
};

// ======================================================
// ERROR HANDLER
// ======================================================

const handleError = (res, error) => {
    if (error.httpStatus) {
        return res.status(error.httpStatus).json({
            success: false,
            message: error.message,
        });
    }

    console.error(
        "Work Time Error:",
        error.code || error.name
    );

    return res.status(500).json({
        success: false,
        message: "Unable to process work time request.",
    });
};

// ======================================================
// GET CURRENT AUTHENTICATED USER
// ======================================================

const getActor = async (req, executor, lock = false) => {
    const userId = Number(req.user?.id);

    if (
        !Number.isSafeInteger(userId) ||
        userId <= 0
    ) {
        fail(401, "Authentication required.");
    }

    const [users] = await executor.execute(
        `
        SELECT
            u.user_id,
            u.full_name,
            u.team_lead_id,
            u.shift_id,
            u.status,
            CASE LOWER(TRIM(r.code))
    WHEN 'administrator' THEN 'admin'
    WHEN 'team_lead' THEN 'lead'
    WHEN 'teamlead' THEN 'lead'
    ELSE LOWER(TRIM(r.code))
END AS role_code

        FROM users u

        JOIN role r
            ON r.role_id = u.role_id

        WHERE u.user_id = ?

        ${lock ? "FOR UPDATE" : ""}
        `,
        [userId]
    );

    if (
        !users.length ||
        users[0].status !== "active"
    ) {
        fail(403, "Your account is not active.");
    }

    return users[0];
};

// ======================================================
// VALIDATE USER ID
// ======================================================

const validateUserId = (value) => {
    const id = Number(value);

    if (
        !/^[1-9]\d*$/.test(String(value)) ||
        !Number.isSafeInteger(id) ||
        id > 4294967295
    ) {
        fail(400, "Invalid employee ID.");
    }

    return id;
};

// ======================================================
// VERIFY BREAK MANAGEMENT PERMISSION
// ======================================================

const verifyBreakAccess = async (
    actor,
    targetUserId,
    executor,
    lock = false,
    forReport = false
) => {

    console.log("BREAK ACCESS CHECK:", {
        loggedInUserId: actor.user_id,
        loggedInUserName: actor.full_name,
        loggedInRole: actor.role_code,
        targetUserId: targetUserId,
    });
    const allowedRoles = forReport
        ? WORK_REPORT_ROLES
        : BREAK_MANAGEMENT_ROLES;

    if (!allowedRoles.has(actor.role_code)) {
        fail(
            403,
            forReport
                ? "You are not allowed to access work reports."
                : "You are not allowed to manage breaks."
        );
    }

    const [users] = await executor.execute(
        `
        SELECT
            u.user_id,
            u.full_name,
            u.team_lead_id,
            u.status,
            CASE LOWER(TRIM(r.code))
    WHEN 'administrator' THEN 'admin'
    WHEN 'team_lead' THEN 'lead'
    WHEN 'teamlead' THEN 'lead'
    ELSE LOWER(TRIM(r.code))
END AS role_code

        FROM users u

        JOIN role r
            ON r.role_id = u.role_id

        WHERE u.user_id = ?

        ${lock ? "FOR UPDATE" : ""}
        `,
        [targetUserId]
    );

    if (!users.length) {
        fail(404, "Employee not found.");
    }

    const employee = users[0];

    if (!TIMER_ROLES.has(employee.role_code)) {
        fail(
            400,
            "Work and breaks are only available for Indexers and Team Leaders."
        );
    }
    // Team Leaders can only view reports of their assigned Indexers.

    if (
        actor.role_code === "lead" &&
        (
            employee.role_code !== "indexer" ||
            Number(employee.team_lead_id) !== Number(actor.user_id)
        )
    ) {
        fail(
            403,
            "This employee is not assigned to your team."
        );
    }

    return employee;
};

// ======================================================
// VALIDATE BREAK CONFIGURATION
// ======================================================

const validateBreaks = (breaks) => {
    if (!Array.isArray(breaks)) {
        fail(400, "Breaks must be an array.");
    }

    if (breaks.length > 20) {
        fail(
            400,
            "A maximum of 20 breaks is allowed per Indexer."
        );
    }

    const names = new Set();

    const validated = breaks.map((item, index) => {
        if (
            !item ||
            typeof item !== "object" ||
            Array.isArray(item)
        ) {
            fail(400, `Invalid break at row ${index + 1}.`);
        }

        const name =
            typeof item.breakName === "string"
                ? item.breakName.trim()
                : "";

        const duration =
            Number(item.durationMinutes);

        if (!name || name.length > 100) {
            fail(
                400,
                `Enter a valid break name at row ${index + 1}.`
            );
        }

        if (
            !["number", "string"].includes(
                typeof item.durationMinutes
            ) ||
            !/^\d+$/.test(
                String(item.durationMinutes)
            ) ||
            !Number.isInteger(duration) ||
            duration < 1 ||
            duration > 480
        ) {
            fail(
                400,
                `Break duration at row ${index + 1} must be between 1 and 480 minutes.`
            );
        }

        const normalizedName =
            name.toLowerCase();

        if (names.has(normalizedName)) {
            fail(
                400,
                `Duplicate break name: ${name}`
            );
        }

        names.add(normalizedName);

        return {
            breakName: name,
            durationMinutes: duration,
            sortOrder: index + 1,
        };
    });

    return validated;
};

// ======================================================
// LOAD ACTIVE BREAKS
// ======================================================

const loadActiveBreaks = async (
    executor,
    userId
) => {
    const [breaks] = await executor.execute(
        `
        SELECT
            break_config_id AS breakConfigId,
            break_name AS breakName,
            duration_minutes AS durationMinutes,
            sort_order AS sortOrder

        FROM user_break_config

        WHERE user_id = ?
            AND is_active = 1

        ORDER BY
            sort_order ASC,
            break_config_id ASC
        `,
        [userId]
    );

    return breaks;
};

// ======================================================
// GET EMPLOYEE BREAK CONFIGURATION
// GET /api/work-time/break-config/:userId
// ======================================================

const getBreakConfiguration = async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
        const actor = await getActor(req, db);

        const targetUserId = validateUserId(
            req.params.userId
        );

        const employee = await verifyBreakAccess(
            actor,
            targetUserId,
            db
        );

        const breaks = await loadActiveBreaks(
            db,
            targetUserId
        );

        return res.status(200).json({
            success: true,

            employee: {
                userId: employee.user_id,
                name: employee.full_name,
            },

            breaks,

            totalBreakMinutes: breaks.reduce(
                (total, item) =>
                    total + Number(item.durationMinutes),
                0
            ),
        });

    } catch (error) {
        return handleError(res, error);
    }
};

// ======================================================
// SAVE EMPLOYEE BREAK CONFIGURATION
// PUT /api/work-time/break-config/:userId
// ======================================================

// ======================================================
// SAVE BREAK CONFIGURATION INSIDE A TRANSACTION
// ======================================================


const saveBreaksForUser = async (
    connection,
    req,
    targetUserId,
    requestedBreaks
) => {

    // Check authenticated user.
    const actor = await getActor(
        req,
        connection,
        true
    );

    // Verify role and employee access first.
    const employee = await verifyBreakAccess(
        actor,
        targetUserId,
        connection,
        true
    );

    // Validate employee status.
    if (employee.status !== "active") {
        fail(
            400,
            "Breaks cannot be configured for an inactive employee."
        );
    }

    // Validate break data after authorization.
    const breaks = validateBreaks(requestedBreaks);



    // Deactivate previous configurations.
    // Preserve all historical break records.

    await connection.execute(
        `
        UPDATE user_break_config

        SET
            is_active = 0,
            updated_by = ?,
            updated_at_utc = UTC_TIMESTAMP()

        WHERE user_id = ?
            AND is_active = 1
        `,
        [actor.user_id, targetUserId]
    );

    for (const item of breaks) {

        const [duplicates] = await connection.execute(
            `
            SELECT break_config_id

            FROM user_break_config

            WHERE user_id = ?
                AND break_name = ?
                AND is_active = 1

            LIMIT 1
            `,
            [targetUserId, item.breakName]
        );

        if (duplicates.length) {
            fail(
                400,
                `Duplicate break name: ${item.breakName}`
            );
        }

        await connection.execute(
            `
            INSERT INTO user_break_config (
                user_id,
                break_name,
                duration_minutes,
                sort_order,
                is_active,
                created_by,
                updated_by,
                created_at_utc,
                updated_at_utc
            )

            VALUES (
                ?, ?, ?, ?, 1, ?, ?,
                UTC_TIMESTAMP(),
                UTC_TIMESTAMP()
            )

            ON DUPLICATE KEY UPDATE
                break_name = ?,
                duration_minutes = ?,
                sort_order = ?,
                is_active = 1,
                updated_by = ?,
                updated_at_utc = UTC_TIMESTAMP()
            `,
            [
                targetUserId,
                item.breakName,
                item.durationMinutes,
                item.sortOrder,
                actor.user_id,
                actor.user_id,

                item.breakName,
                item.durationMinutes,
                item.sortOrder,
                actor.user_id,
            ]
        );
    }

    const savedBreaks = await loadActiveBreaks(
        connection,
        targetUserId
    );

    return {
        breaks: savedBreaks,

        totalBreakMinutes: savedBreaks.reduce(
            (total, item) =>
                total + Number(item.durationMinutes),
            0
        ),
    };
};

// ======================================================
// SAVE BREAK CONFIGURATION API
// ======================================================

const saveBreakConfiguration = async (req, res) => {

    let connection;

    res.set("Cache-Control", "no-store");

    try {

        const targetUserId = validateUserId(
            req.params.userId
        );

        connection = await db.getConnection();

        await connection.beginTransaction();

        const result = await saveBreaksForUser(
            connection,
            req,
            targetUserId,
            req.body?.breaks
        );

        await connection.commit();

        return res.status(200).json({
            success: true,
            message: "Break configuration saved successfully.",
            ...result,
        });

    } catch (error) {

        if (connection) {
            await connection.rollback().catch(() => { });
        }

        return handleError(res, error);

    } finally {

        if (connection) {
            connection.release();
        }
    }
};

// ======================================================
// BULK BREAK CONFIGURATION
// ======================================================

const saveBulkBreakConfiguration = async (req, res) => {

    let connection;

    res.set("Cache-Control", "no-store");

    try {

        connection = await db.getConnection();

        await connection.beginTransaction();

        const actor = await getActor(
            req,
            connection,
            true
        );

        // Check management permission.

        if (!BREAK_MANAGEMENT_ROLES.has(actor.role_code)) {
            fail(
                403,
                "You are not allowed to manage breaks."
            );
        }

        const {
            scope,
            mode = "missing",
            shiftId,
            userIds
        } = req.body || {};

        // Validate employee selection.

        if (!["all", "shift", "selected"].includes(scope)) {
            fail(400, "Select a valid employee scope.");
        }

        if (!["missing", "replace"].includes(mode)) {
            fail(400, "Select a valid configuration mode.");
        }

        const breaks = validateBreaks(req.body?.breaks);

        if (!breaks.length) {
            fail(400, "Add at least one break.");
        }

        // Select active Indexers only.

        const filters = [
            TIMER_ROLE_SQL,
            "u.status = 'active'",
            "u.deleted_at IS NULL",
        ];

        const params = [];

        let selectedIds = [];

        // Team Leads can manage their assigned Indexers only.

        if (actor.role_code === "lead") {

            filters.push("u.team_lead_id = ?");

            params.push(actor.user_id);
        }

        // Shift-wise configuration.

        if (scope === "shift") {

            filters.push("u.shift_id = ?");

            params.push(validateUserId(shiftId));
        }

        // Selected Indexers.

        if (scope === "selected") {

            if (!Array.isArray(userIds) || !userIds.length) {
                fail(400, "Select at least one Indexer.");
            }

            selectedIds = [
                ...new Set(userIds.map(validateUserId))
            ];

            filters.push(
                `u.user_id IN (
                    ${selectedIds.map(() => "?").join(", ")}
                )`
            );

            params.push(...selectedIds);
        }

        // Fetch eligible employees.

        const [employees] = await connection.execute(
            `
            SELECT
                u.user_id,
                u.full_name

            FROM users u

            JOIN role r
                ON r.role_id = u.role_id

            WHERE ${filters.join(" AND ")}

            ORDER BY u.user_id

            FOR UPDATE
            `,
            params
        );

        if (
            scope === "selected" &&
            employees.length !== selectedIds.length
        ) {
            fail(
                403,
                "One or more selected Indexers are unavailable or outside your access."
            );
        }

        if (!employees.length) {
            fail(400, "No eligible Indexers found.");
        }

        let configured = 0;

        let skipped = 0;

        // Apply configuration to all eligible employees.

        for (const employee of employees) {

            const userId = employee.user_id;

            // Replace existing configuration.

            if (mode === "replace") {

                await saveBreaksForUser(
                    connection,
                    req,
                    userId,
                    breaks
                );

                configured++;

                continue;
            }

            // Add missing breaks only.

            const existing = await loadActiveBreaks(
                connection,
                userId
            );

            let count = existing.length;

            let nextOrder = existing.reduce(
                (max, item) =>
                    Math.max(max, Number(item.sortOrder)),
                0
            );

            let changed = false;

            for (const item of breaks) {

                // Prevent duplicate break names.

                const [matches] = await connection.execute(
                    `
                    SELECT is_active

                    FROM user_break_config

                    WHERE user_id = ?
                        AND break_name = ?

                    LIMIT 1
                    `,
                    [
                        userId,
                        item.breakName
                    ]
                );

                if (Number(matches[0]?.is_active) === 1) {
                    continue;
                }

                // Maximum 20 active breaks per Indexer.

                if (count >= 20) {

                    fail(
                        400,
                        `${employee.full_name} cannot have more than 20 active breaks.`
                    );
                }

                nextOrder++;

                await connection.execute(
                    `
                    INSERT INTO user_break_config (
                        user_id,
                        break_name,
                        duration_minutes,
                        sort_order,
                        is_active,
                        created_by,
                        updated_by,
                        created_at_utc,
                        updated_at_utc
                    )

                    VALUES (
                        ?, ?, ?, ?, 1, ?, ?,
                        UTC_TIMESTAMP(),
                        UTC_TIMESTAMP()
                    )

                    ON DUPLICATE KEY UPDATE

                        duration_minutes = ?,
                        sort_order = ?,
                        is_active = 1,
                        updated_by = ?,
                        updated_at_utc = UTC_TIMESTAMP()
                    `,
                    [
                        userId,
                        item.breakName,
                        item.durationMinutes,
                        nextOrder,

                        actor.user_id,
                        actor.user_id,

                        item.durationMinutes,
                        nextOrder,
                        actor.user_id
                    ]
                );

                count++;

                changed = true;
            }

            if (changed) {
                configured++;
            } else {
                skipped++;
            }
        }

        await connection.commit();

        return res.status(200).json({

            success: true,

            message:
                `Break configuration applied to ${configured} Indexer(s).`,

            totalUsers: employees.length,

            configured,

            skipped,

        });

    } catch (error) {

        if (connection) {

            await connection.rollback().catch(() => { });
        }

        return handleError(res, error);

    } finally {

        if (connection) {

            connection.release();
        }
    }
};

// ======================================================
// VIEW AND REMOVE EXISTING BULK BREAK CONFIGURATIONS
// ======================================================

const getBulkBreakUsers = async (
    executor,
    actor,
    body,
    lock = false
) => {

    if (!BREAK_MANAGEMENT_ROLES.has(actor.role_code)) {
        fail(403, "You are not allowed to manage breaks.");
    }

    const {
        scope,
        shiftId,
        userIds
    } = body || {};

    if (!["all", "shift", "selected"].includes(scope)) {
        fail(400, "Select a valid employee scope.");
    }

    const filters = [
        TIMER_ROLE_SQL,
        "u.status = 'active'",
        "u.deleted_at IS NULL",
    ];

    const params = [];

    let selectedIds = [];

    // Team Leads can manage their assigned Indexers only.

    if (actor.role_code === "lead") {

        filters.push("u.team_lead_id = ?");

        params.push(actor.user_id);
    }

    // Shift-wise selection.

    if (scope === "shift") {

        filters.push("u.shift_id = ?");

        params.push(validateUserId(shiftId));
    }

    // Selected Indexers.

    if (scope === "selected") {

        if (!Array.isArray(userIds) || !userIds.length) {
            fail(400, "Select at least one Indexer.");
        }

        selectedIds = [
            ...new Set(userIds.map(validateUserId))
        ];

        filters.push(
            `u.user_id IN (
                ${selectedIds.map(() => "?").join(", ")}
            )`
        );

        params.push(...selectedIds);
    }

    const [users] = await executor.execute(
        `
        SELECT
            u.user_id AS userId

        FROM users u

        JOIN role r
            ON r.role_id = u.role_id

        WHERE ${filters.join(" AND ")}

        ORDER BY u.user_id

        ${lock ? "FOR UPDATE" : ""}
        `,
        params
    );

    if (
        scope === "selected" &&
        users.length !== selectedIds.length
    ) {
        fail(
            403,
            "Some selected Indexers are outside your access or inactive."
        );
    }

    return users.map(
        user => Number(user.userId)
    );
};


// ======================================================
// GET EXISTING BULK BREAK CONFIGURATIONS
// ======================================================

const getBulkExistingBreaks = async (req, res) => {

    res.set("Cache-Control", "no-store");

    try {

        const actor = await getActor(req, db);

        const ids = await getBulkBreakUsers(
            db,
            actor,
            req.body
        );

        if (!ids.length) {

            return res.json({
                success: true,
                breaks: [],
                totalUsers: 0,
            });
        }

        const [breaks] = await db.execute(
            `
            SELECT

                bc.break_config_id AS breakConfigId,

                bc.user_id AS userId,

                u.full_name AS employeeName,

                u.emp_code AS employeeCode,

                bc.break_name AS breakName,

                bc.duration_minutes AS durationMinutes,

                EXISTS (
                    SELECT 1

                    FROM work_break_session bs

                    WHERE bs.break_config_id =
                        bc.break_config_id

                    AND bs.ended_at_utc IS NULL

                ) AS isRunning

            FROM user_break_config bc

            JOIN users u
                ON u.user_id = bc.user_id

            WHERE bc.is_active = 1

                AND bc.user_id IN (
                    ${ids.map(() => "?").join(", ")}
                )

            ORDER BY
                bc.break_name,
                bc.duration_minutes,
                u.full_name
            `,
            ids
        );

        return res.json({

            success: true,

            breaks,

            totalUsers: ids.length,
        });

    } catch (error) {

        return handleError(res, error);
    }
};


// ======================================================
// DEACTIVATE EXISTING BULK BREAK CONFIGURATIONS
// ======================================================

const deactivateBulkBreaks = async (req, res) => {

    let connection;

    res.set("Cache-Control", "no-store");

    try {

        connection = await db.getConnection();

        await connection.beginTransaction();

        const actor = await getActor(
            req,
            connection,
            true
        );

        const userIds = await getBulkBreakUsers(
            connection,
            actor,
            req.body,
            true
        );

        const rawIds = req.body?.breakConfigIds;

        if (!Array.isArray(rawIds) || !rawIds.length) {

            fail(
                400,
                "Select at least one existing break."
            );
        }

        const ids = [
            ...new Set(rawIds.map(validateUserId))
        ];

        if (!userIds.length) {

            fail(400, "No eligible Indexers found.");
        }

        const placeholders = ids
            .map(() => "?")
            .join(", ");

        const userPlaceholders = userIds
            .map(() => "?")
            .join(", ");

        // Verify that all selected breaks belong
        // to employees within the actor's access.

        const [configs] = await connection.execute(
            `
            SELECT

                break_config_id AS breakConfigId,

                user_id AS userId

            FROM user_break_config

            WHERE is_active = 1

                AND break_config_id IN (
                    ${placeholders}
                )

                AND user_id IN (
                    ${userPlaceholders}
                )

            FOR UPDATE
            `,
            [
                ...ids,
                ...userIds
            ]
        );

        if (configs.length !== ids.length) {

            fail(
                409,
                "Some breaks are unavailable or outside your selection. Refresh and try again."
            );
        }

        // Protect currently running break sessions.

        const [running] = await connection.execute(
            `
            SELECT break_session_id

            FROM work_break_session

            WHERE break_config_id IN (
                ${placeholders}
            )

            AND ended_at_utc IS NULL

            LIMIT 1

            FOR UPDATE
            `,
            ids
        );

        if (running.length) {

            fail(
                409,
                "A selected break is currently running. End that break or remove it from your selection first."
            );
        }

        // Deactivate instead of permanently deleting.

        const [result] = await connection.execute(
            `
            UPDATE user_break_config

            SET

                is_active = 0,

                updated_by = ?,

                updated_at_utc = UTC_TIMESTAMP()

            WHERE is_active = 1

                AND break_config_id IN (
                    ${placeholders}
                )

                AND user_id IN (
                    ${userPlaceholders}
                )
            `,
            [
                actor.user_id,
                ...ids,
                ...userIds
            ]
        );

        if (result.affectedRows !== ids.length) {

            fail(
                409,
                "Break configurations changed. Refresh and try again."
            );
        }

        await connection.commit();

        return res.json({

            success: true,

            message:
                `${result.affectedRows} break configuration(s) removed.`,

            removed: result.affectedRows,

            affectedUsers: new Set(
                configs.map(item => item.userId)
            ).size,
        });

    } catch (error) {

        if (connection) {

            await connection.rollback().catch(() => { });
        }

        return handleError(res, error);

    } finally {

        if (connection) {

            connection.release();
        }
    }
};
// ======================================================
// INDEXER TIMER PERMISSION
// ======================================================
const requireTimerUser = (actor) => {
    if (!TIMER_ROLES.has(actor.role_code)) {
        fail(
            403,
            "Work timer is only available for Indexers and Team Leaders."
        );
    }
};
// ======================================================
// SERVER CLOCK AND IST WORK DATE
// ======================================================

const getClockContext = async (executor, userId) => {
    const [rows] = await executor.execute(
        `
        SELECT
            DATE_FORMAT(
                UTC_TIMESTAMP(3),
                '%Y-%m-%d %H:%i:%s.%f'
            ) AS nowUtc,

            DATE_FORMAT(
                CASE
                    WHEN sm.shift_start_time > sm.shift_end_time

                    AND TIME(
                        DATE_ADD(
                            UTC_TIMESTAMP(3),
                            INTERVAL 330 MINUTE
                        )
                    ) < sm.shift_end_time

                    THEN DATE_SUB(
                        DATE_ADD(
                            UTC_TIMESTAMP(3),
                            INTERVAL 330 MINUTE
                        ),
                        INTERVAL 1 DAY
                    )

                    ELSE DATE_ADD(
                        UTC_TIMESTAMP(3),
                        INTERVAL 330 MINUTE
                    )
                END,

                '%Y-%m-%d'

            ) AS workDate

        FROM users u

        LEFT JOIN shift_master sm
            ON sm.shift_id = u.shift_id

        WHERE u.user_id = ?
        `,
        [userId]
    );

    return rows[0];
};

// ======================================================
// FORMAT UTC TIMESTAMP FOR FRONTEND
// ======================================================

const toUtcIso = (value) => {
    if (!value) return null;

    return value
        .replace(" ", "T")
        .slice(0, 23) + "Z";
};

// ======================================================
// FIND ACTIVE WORK SESSION
// ======================================================

const getActiveWorkSession = async (
    executor,
    userId
) => {
    const [rows] = await executor.execute(
        `
        SELECT
            CAST(work_session_id AS CHAR)
                AS workSessionId,

            DATE_FORMAT(
                work_date,
                '%Y-%m-%d'
            ) AS workDate,

            DATE_FORMAT(
                started_at_utc,
                '%Y-%m-%d %H:%i:%s.%f'
            ) AS startedAtUtc

        FROM work_time_session

        WHERE user_id = ?
            AND active_slot = 1

        LIMIT 1
        `,
        [userId]
    );

    return rows[0] || null;
};

// ======================================================
// FIND ACTIVE BREAK SESSION
// ======================================================

const getActiveBreakSession = async (
    executor,
    userId
) => {
    const [rows] = await executor.execute(
        `
        SELECT
            CAST(break_session_id AS CHAR)
                AS breakSessionId,

            break_name AS breakName,

            allowed_minutes AS allowedMinutes,

            DATE_FORMAT(
                started_at_utc,
                '%Y-%m-%d %H:%i:%s.%f'
            ) AS startedAtUtc,

            DATE_FORMAT(
                expected_end_at_utc,
                '%Y-%m-%d %H:%i:%s.%f'
            ) AS expectedEndAtUtc

        FROM work_break_session

        WHERE user_id = ?
            AND active_slot = 1

        LIMIT 1
        `,
        [userId]
    );

    return rows[0] || null;
};

// ======================================================
// CALCULATE DAILY WORK AND BREAK TOTALS
// ======================================================

const getDailyWorkTotals = async (
    executor,
    userId,
    workDate,
    nowUtc
) => {
    const [workRows] = await executor.execute(
        `
        SELECT

            COALESCE(
                SUM(
                    TIMESTAMPDIFF(
                        MICROSECOND,
                        started_at_utc,
                        COALESCE(ended_at_utc, ?)
                    )
                ),
                0
            ) AS grossMicroseconds,

            COUNT(*) AS totalSessions

        FROM work_time_session

        WHERE user_id = ?
            AND work_date = ?
        `,
        [nowUtc, userId, workDate]
    );

    const [breakRows] = await executor.execute(
        `
        SELECT

            COALESCE(
                SUM(
                    TIMESTAMPDIFF(
                        MICROSECOND,
                        started_at_utc,
                        COALESCE(ended_at_utc, ?)
                    )
                ),
                0
            ) AS breakMicroseconds

        FROM work_break_session

        WHERE user_id = ?
            AND work_date = ?
        `,
        [nowUtc, userId, workDate]
    );

    const grossMicroseconds = Math.max(
        0,
        Number(workRows[0].grossMicroseconds)
    );

    const breakMicroseconds = Math.max(
        0,
        Number(breakRows[0].breakMicroseconds)
    );

    return {
        grossWorkSeconds: Math.floor(
            grossMicroseconds / 1000000
        ),

        totalBreakSeconds: Math.floor(
            breakMicroseconds / 1000000
        ),

        netWorkSeconds: Math.floor(
            Math.max(
                0,
                grossMicroseconds - breakMicroseconds
            ) / 1000000
        ),

        totalSessions: Number(
            workRows[0].totalSessions
        ),
    };
};

// ======================================================
// BUILD CURRENT TIMER STATE
// ======================================================

const buildTimerState = async (
    executor,
    actor,
    preferredWorkDate = null
) => {
    const clock = await getClockContext(
        executor,
        actor.user_id
    );

    const activeWork = await getActiveWorkSession(
        executor,
        actor.user_id
    );

    const activeBreak = await getActiveBreakSession(
        executor,
        actor.user_id
    );

    const workDate =
        activeWork?.workDate ||
        preferredWorkDate ||
        clock.workDate;

    const totals = await getDailyWorkTotals(
        executor,
        actor.user_id,
        workDate,
        clock.nowUtc
    );

    let status = "IDLE";

    if (activeBreak) {
        status = "ON_BREAK";
    } else if (activeWork) {
        status = "WORKING";
    } else if (totals.totalSessions > 0) {
        status = "STOPPED";
    }

    return {
        status,

        workDate,

        serverTimeUtc: toUtcIso(
            clock.nowUtc
        ),

        activeWork: activeWork
            ? {
                ...activeWork,
                startedAtUtc: toUtcIso(
                    activeWork.startedAtUtc
                ),
            }
            : null,

        activeBreak: activeBreak
            ? {
                ...activeBreak,

                startedAtUtc: toUtcIso(
                    activeBreak.startedAtUtc
                ),

                expectedEndAtUtc: toUtcIso(
                    activeBreak.expectedEndAtUtc
                ),
            }
            : null,

        ...totals,
    };
};

// ======================================================
// TRANSACTION HELPER
// ======================================================

const withTimerTransaction = async (
    req,
    res,
    action
) => {
    let connection;

    res.set("Cache-Control", "no-store");

    try {
        connection = await db.getConnection();

        await connection.beginTransaction();

        const actor = await getActor(
            req,
            connection,
            true
        );

        requireTimerUser(actor);

        const result = await action(
            connection,
            actor
        );

        await connection.commit();

        return res.status(200).json({
            success: true,
            ...result,
        });

    } catch (error) {

        if (connection) {
            await connection
                .rollback()
                .catch(() => { });
        }

        return handleError(res, error);

    } finally {

        if (connection) {
            connection.release();
        }
    }
};

// ======================================================
// GET CURRENT WORK TIMER
// GET /api/work-time/my/status
// ======================================================

const getMyTimerStatus = async (req, res) => {
    return withTimerTransaction(
        req,
        res,
        async (connection, actor) => {
            const timer = await buildTimerState(
                connection,
                actor
            );

            return { timer };
        }
    );
};

// ======================================================
// START WORK TIMER
// POST /api/work-time/my/start
// ======================================================

const startWork = async (req, res) => {
    return withTimerTransaction(
        req,
        res,
        async (connection, actor) => {

            const existing =
                await getActiveWorkSession(
                    connection,
                    actor.user_id
                );

            // Prevent duplicate running timers.

            if (existing) {
                fail(
                    409,
                    "Your work timer is already running."
                );
            }

            const clock = await getClockContext(
                connection,
                actor.user_id
            );

            await connection.execute(
                `
                INSERT INTO work_time_session (
                    user_id,
                    work_date,
                    shift_id,
                    started_at_utc,
                    active_slot
                )

                VALUES (?, ?, ?, ?, 1)
                `,
                [
                    actor.user_id,
                    clock.workDate,
                    actor.shift_id || null,
                    clock.nowUtc,
                ]
            );

            const timer = await buildTimerState(
                connection,
                actor
            );

            return {
                message: "Work timer started successfully.",
                timer,
            };
        }
    );
};

// ======================================================
// STOP WORK TIMER
// POST /api/work-time/my/stop
// ======================================================

const stopWork = async (req, res) => {
    return withTimerTransaction(
        req,
        res,
        async (connection, actor) => {

            const activeWork =
                await getActiveWorkSession(
                    connection,
                    actor.user_id
                );

            if (!activeWork) {
                fail(
                    409,
                    "No active work timer found."
                );
            }

            // Prevent an outdated request from
            // stopping a different work session.

            if (
                String(req.body?.workSessionId || "") !==
                activeWork.workSessionId
            ) {
                fail(
                    409,
                    "Work session has changed. Refresh your timer."
                );
            }

            const activeBreak =
                await getActiveBreakSession(
                    connection,
                    actor.user_id
                );

            if (activeBreak) {
                fail(
                    409,
                    "Please end your break before stopping work."
                );
            }

            await connection.execute(
                `
                UPDATE work_time_session

                SET
                    ended_at_utc = UTC_TIMESTAMP(3),
                    active_slot = NULL

                WHERE work_session_id = ?
                    AND user_id = ?
                    AND active_slot = 1
                `,
                [
                    activeWork.workSessionId,
                    actor.user_id,
                ]
            );

            const timer = await buildTimerState(
                connection,
                actor,
                activeWork.workDate
            );

            return {
                message: "Work timer stopped successfully.",
                timer,
            };
        }
    );
};


// ======================================================
// GET INDEXER'S CONFIGURED BREAKS
// GET /api/work-time/my/breaks
// ======================================================

const getMyBreaks = async (req, res) => {
    return withTimerTransaction(
        req,
        res,
        async (connection, actor) => {

            const clock = await getClockContext(
                connection,
                actor.user_id
            );

            const activeWork = await getActiveWorkSession(
                connection,
                actor.user_id
            );

            const workDate =
                activeWork?.workDate || clock.workDate;

            const [breaks] = await connection.execute(
                `
                SELECT
                    bc.break_config_id AS breakConfigId,
                    bc.break_name AS breakName,
                    bc.duration_minutes AS durationMinutes,
                    bc.sort_order AS sortOrder,

                    CASE
                        WHEN bs.break_session_id IS NULL
                            THEN 'AVAILABLE'

                        WHEN bs.ended_at_utc IS NULL
                            THEN 'ON_BREAK'

                        ELSE 'COMPLETED'

                    END AS status

                FROM user_break_config bc

                LEFT JOIN work_break_session bs
                    ON bs.break_config_id = bc.break_config_id
                    AND bs.user_id = bc.user_id
                    AND bs.work_date = ?

                WHERE bc.user_id = ?
                    AND bc.is_active = 1

                ORDER BY bc.sort_order ASC,
                         bc.break_config_id ASC
                `,
                [
                    workDate,
                    actor.user_id,
                ]
            );

            return {
                workDate,

                breaks,

                totalBreakMinutes: breaks.reduce(
                    (total, item) =>
                        total + Number(item.durationMinutes),
                    0
                ),
            };
        }
    );
};

// ======================================================
// START BREAK
// POST /api/work-time/my/break/start
// ======================================================

const startBreak = async (req, res) => {
    return withTimerTransaction(
        req,
        res,
        async (connection, actor) => {

            const breakConfigId = validateUserId(
                req.body?.breakConfigId
            );

            // Work must already be running.

            const activeWork = await getActiveWorkSession(
                connection,
                actor.user_id
            );

            if (!activeWork) {
                fail(
                    409,
                    "Start your work timer before taking a break."
                );
            }

            // Reject outdated work-session requests.

            if (
                String(req.body?.workSessionId || "") !==
                activeWork.workSessionId
            ) {
                fail(
                    409,
                    "Work session has changed. Refresh your timer."
                );
            }

            // Prevent multiple simultaneous breaks.

            const activeBreak = await getActiveBreakSession(
                connection,
                actor.user_id
            );

            if (activeBreak) {
                fail(
                    409,
                    "You already have an active break."
                );
            }

            // Verify that this break belongs to the Indexer.

            const [configs] = await connection.execute(
                `
                SELECT
                    break_config_id,
                    break_name,
                    duration_minutes

                FROM user_break_config

                WHERE break_config_id = ?
                    AND user_id = ?
                    AND is_active = 1

                LIMIT 1
                `,
                [
                    breakConfigId,
                    actor.user_id,
                ]
            );

            if (!configs.length) {
                fail(
                    404,
                    "Selected break is not available."
                );
            }

            const config = configs[0];

            // Prevent repeating the same break on
            // the same working date.

            const [usedBreaks] = await connection.execute(
                `
                SELECT break_session_id

                FROM work_break_session

                WHERE user_id = ?
                    AND work_date = ?
                    AND break_config_id = ?

                LIMIT 1
                `,
                [
                    actor.user_id,
                    activeWork.workDate,
                    breakConfigId,
                ]
            );

            if (usedBreaks.length) {
                fail(
                    409,
                    "You have already used this break today."
                );
            }

            const clock = await getClockContext(
                connection,
                actor.user_id
            );

            // Record break start and expected end
            // using the backend's UTC clock.

            await connection.execute(
                `
                INSERT INTO work_break_session (
                    work_session_id,
                    user_id,
                    work_date,
                    break_config_id,
                    break_name,
                    allowed_minutes,
                    started_at_utc,
                    expected_end_at_utc,
                    active_slot
                )

                VALUES (
                    ?, ?, ?, ?, ?, ?, ?,
                    DATE_ADD(?, INTERVAL ? MINUTE),
                    1
                )
                `,
                [
                    activeWork.workSessionId,
                    actor.user_id,
                    activeWork.workDate,
                    breakConfigId,
                    config.break_name,
                    config.duration_minutes,
                    clock.nowUtc,
                    clock.nowUtc,
                    config.duration_minutes,
                ]
            );

            const timer = await buildTimerState(
                connection,
                actor
            );

            return {
                message: "Break started successfully.",
                timer,
            };
        }
    );
};

// ======================================================
// END BREAK AND RESUME WORK
// POST /api/work-time/my/break/end
// ======================================================

const endBreak = async (req, res) => {
    return withTimerTransaction(
        req,
        res,
        async (connection, actor) => {

            const activeWork = await getActiveWorkSession(
                connection,
                actor.user_id
            );

            if (!activeWork) {
                fail(
                    409,
                    "No active work session found."
                );
            }

            const activeBreak = await getActiveBreakSession(
                connection,
                actor.user_id
            );

            if (!activeBreak) {
                fail(
                    409,
                    "No active break found."
                );
            }

            // Prevent an outdated request from
            // ending a different break.

            if (
                String(req.body?.breakSessionId || "") !==
                activeBreak.breakSessionId
            ) {
                fail(
                    409,
                    "Break session has changed. Refresh your timer."
                );
            }

            // End the break using the server clock.

            await connection.execute(
                `
                UPDATE work_break_session

                SET
                    ended_at_utc = UTC_TIMESTAMP(3),
                    active_slot = NULL

                WHERE break_session_id = ?
                    AND user_id = ?
                    AND work_session_id = ?
                    AND active_slot = 1
                `,
                [
                    activeBreak.breakSessionId,
                    actor.user_id,
                    activeWork.workSessionId,
                ]
            );

            // Calculate actual and exceeded break duration.

            const [records] = await connection.execute(
                `
                SELECT
                    CAST(break_session_id AS CHAR)
                        AS breakSessionId,

                    break_name AS breakName,

                    allowed_minutes AS allowedMinutes,

                    TIMESTAMPDIFF(
                        MICROSECOND,
                        started_at_utc,
                        ended_at_utc
                    ) AS actualMicroseconds,

                    GREATEST(
                        0,

                        TIMESTAMPDIFF(
                            MICROSECOND,
                            expected_end_at_utc,
                            ended_at_utc
                        )
                    ) AS exceededMicroseconds

                FROM work_break_session

                WHERE break_session_id = ?
                    AND user_id = ?
                `,
                [
                    activeBreak.breakSessionId,
                    actor.user_id,
                ]
            );

            const record = records[0];

            const breakSummary = {
                breakSessionId: record.breakSessionId,

                breakName: record.breakName,

                allowedMinutes: Number(
                    record.allowedMinutes
                ),

                actualBreakSeconds: Math.floor(
                    Number(record.actualMicroseconds) / 1000000
                ),

                exceededSeconds: Math.floor(
                    Number(record.exceededMicroseconds) / 1000000
                ),

                isExceeded:
                    Number(record.exceededMicroseconds) > 0,
            };

            const timer = await buildTimerState(
                connection,
                actor
            );

            return {
                message: "Break ended. Work resumed successfully.",

                breakSummary,

                timer,
            };
        }
    );
};


// ======================================================
// GET INDEXERS FOR BREAK MANAGEMENT
// ======================================================

const getManageableIndexers = async (req, res) => {

    res.set("Cache-Control", "no-store");

    try {

        const actor = await getActor(req, db);

        if (
            !BREAK_MANAGEMENT_ROLES.has(
                actor.role_code
            )
        ) {
            fail(
                403,
                "You are not allowed to manage breaks."
            );
        }

        const isTeamLead =
            actor.role_code === "lead";

        // Team Leaders see only assigned Indexers.
        // Other authorized roles see all active Indexers.

        const [indexers] = await db.execute(
            `
            SELECT
                u.user_id AS userId,
                u.emp_code AS employeeCode,
                u.full_name AS name,

                tl.full_name AS teamLeadName,
                u.shift_id AS shiftId,
                sm.shift_name AS shiftName

            FROM users u

            JOIN role r
                ON r.role_id = u.role_id

            LEFT JOIN users tl
                ON tl.user_id = u.team_lead_id

            LEFT JOIN shift_master sm
                ON sm.shift_id = u.shift_id

            WHERE ${TIMER_ROLE_SQL}

                AND u.status = 'active'
                AND u.deleted_at IS NULL

                ${isTeamLead
                ? "AND u.team_lead_id = ?"
                : ""
            }

            ORDER BY u.full_name ASC
            `,
            isTeamLead
                ? [actor.user_id]
                : []
        );

        return res.status(200).json({
            success: true,
            indexers,
        });

    } catch (error) {

        return handleError(res, error);
    }
};


// ======================================================
// DAILY WORK AND BREAK REPORT
// ======================================================

const getDailyWorkReport = async (req, res) => {

    res.set("Cache-Control", "no-store");

    try {

        const actor = await getActor(req, db);

        // Restrict report access to authorized roles.

        if (
            !WORK_REPORT_ROLES.has(
                actor.role_code
            )
        ) {
            fail(
                403,
                "You are not allowed to access work reports."
            );
        }
        // ==============================================
        // VALIDATE REPORT DATE
        // ==============================================

        const reportDate = String(
            req.query.date || ""
        ).trim();

        if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {

            fail(
                400,
                "Please provide a valid report date."
            );
        }

        const parsedDate = new Date(
            `${reportDate}T00:00:00Z`
        );

        if (
            Number.isNaN(parsedDate.getTime()) ||
            parsedDate.toISOString().slice(0, 10)
            !== reportDate
        ) {

            fail(400, "Invalid report date.");
        }

        const todayIST = new Date(
            Date.now() + 330 * 60000
        ).toISOString().slice(0, 10);

        if (reportDate > todayIST) {

            fail(
                400,
                "Report date cannot be in the future."
            );
        }

        const isTeamLead =
            actor.role_code === "lead";

        // ==============================================
        // FETCH DAILY WORK AND BREAK TOTALS
        // ==============================================

        const [records] = await db.execute(
            `
            WITH work_totals AS (

                SELECT
                    user_id,

                    COUNT(*) AS totalSessions,

                    MIN(started_at_utc)
                        AS firstStart,

                    MAX(ended_at_utc)
                        AS lastStop,

                    SUM(
                        TIMESTAMPDIFF(
                            MICROSECOND,
                            started_at_utc,
                            COALESCE(
                                ended_at_utc,
                                UTC_TIMESTAMP(3)
                            )
                        )
                    ) AS grossMicroseconds,

                    MAX(
                        CASE
                            WHEN active_slot = 1
                            THEN 1
                            ELSE 0
                        END
                    ) AS isWorking

                FROM work_time_session

                WHERE work_date = ?

                GROUP BY user_id
            ),

            break_totals AS (

                SELECT
                    user_id,

                    COUNT(*) AS totalBreaks,

                    SUM(
                        TIMESTAMPDIFF(
                            MICROSECOND,
                            started_at_utc,
                            COALESCE(
                                ended_at_utc,
                                UTC_TIMESTAMP(3)
                            )
                        )
                    ) AS breakMicroseconds,

                    SUM(
                        GREATEST(
                            0,

                            TIMESTAMPDIFF(
                                MICROSECOND,
                                expected_end_at_utc,
                                COALESCE(
                                    ended_at_utc,
                                    UTC_TIMESTAMP(3)
                                )
                            )
                        )
                    ) AS exceededMicroseconds,

                    MAX(
                        CASE
                            WHEN active_slot = 1
                            THEN 1
                            ELSE 0
                        END
                    ) AS isOnBreak,

                    MAX(
                        CASE
                            WHEN active_slot = 1

                            AND UTC_TIMESTAMP(3)
                                > expected_end_at_utc

                            THEN 1
                            ELSE 0
                        END
                    ) AS isBreakExceeded,

                    MAX(
                        CASE
                            WHEN active_slot = 1
                            THEN break_name
                            ELSE NULL
                        END
                    ) AS activeBreakName

                FROM work_break_session

                WHERE work_date = ?

                GROUP BY user_id
            )

            SELECT

                u.user_id AS userId,

                u.emp_code AS employeeCode,

                u.full_name AS employeeName,

                u.status AS employeeStatus,

                tl.full_name AS teamLeadName,

                COALESCE(w.totalSessions, 0)
                    AS totalSessions,

                COALESCE(b.totalBreaks, 0)
                    AS totalBreaks,

                COALESCE(w.grossMicroseconds, 0)
                    AS grossMicroseconds,

                COALESCE(b.breakMicroseconds, 0)
                    AS breakMicroseconds,

                COALESCE(b.exceededMicroseconds, 0)
                    AS exceededMicroseconds,

                COALESCE(w.isWorking, 0)
                    AS isWorking,

                COALESCE(b.isOnBreak, 0)
                    AS isOnBreak,

                COALESCE(b.isBreakExceeded, 0)
                    AS isBreakExceeded,

                b.activeBreakName,

                DATE_FORMAT(
                    w.firstStart,
                    '%Y-%m-%dT%H:%i:%sZ'
                ) AS firstStartAtUtc,

                DATE_FORMAT(
                    w.lastStop,
                    '%Y-%m-%dT%H:%i:%sZ'
                ) AS lastStopAtUtc

            FROM users u

            JOIN role r
                ON r.role_id = u.role_id

            LEFT JOIN users tl
                ON tl.user_id = u.team_lead_id

            LEFT JOIN work_totals w
                ON w.user_id = u.user_id

            LEFT JOIN break_totals b
                ON b.user_id = u.user_id

           WHERE ${TIMER_ROLE_SQL}

                AND (
                    u.status = 'active'
                    OR w.totalSessions > 0
                )

               ${isTeamLead
                ? `AND ${INDEXER_ROLE_SQL} AND u.team_lead_id = ?`
                : ""
            }

            ORDER BY u.full_name ASC
            `,

            isTeamLead
                ? [
                    reportDate,
                    reportDate,
                    actor.user_id,
                ]
                : [
                    reportDate,
                    reportDate,
                ]
        );

        // ==============================================
        // FORMAT REPORT RECORDS
        // ==============================================

        const employees = records.map((record) => {

            const grossMicroseconds = Number(
                record.grossMicroseconds
            ) || 0;

            const breakMicroseconds = Number(
                record.breakMicroseconds
            ) || 0;

            const exceededMicroseconds = Number(
                record.exceededMicroseconds
            ) || 0;

            const grossWorkSeconds = Math.max(
                0,
                Math.floor(
                    grossMicroseconds / 1000000
                )
            );

            const totalBreakSeconds = Math.max(
                0,
                Math.floor(
                    breakMicroseconds / 1000000
                )
            );

            const netWorkSeconds = Math.max(
                0,
                Math.floor(
                    (
                        grossMicroseconds -
                        breakMicroseconds
                    ) / 1000000
                )
            );

            const exceededSeconds = Math.max(
                0,
                Math.floor(
                    exceededMicroseconds / 1000000
                )
            );

            // Track exceeded breaks for the entire selected date.
            const hasExceededBreak = exceededMicroseconds > 0;

            // Determine recorded work status.
            let status = "NOT_STARTED";

            if (Number(record.isBreakExceeded)) {

                status = "BREAK_EXCEEDED";

            } else if (Number(record.isOnBreak)) {

                status = "ON_BREAK";

            } else if (Number(record.isWorking)) {

                status = "WORKING";

            } else if (
                Number(record.totalSessions) > 0
            ) {

                status = "STOPPED";
            }

            return {

                userId: record.userId,

                employeeCode: record.employeeCode,

                employeeName: record.employeeName,

                employeeStatus: record.employeeStatus,

                teamLeadName: record.teamLeadName,

                firstStartAtUtc:
                    record.firstStartAtUtc,

                lastStopAtUtc:
                    record.lastStopAtUtc,

                totalSessions:
                    Number(record.totalSessions),

                totalBreaks:
                    Number(record.totalBreaks),

                grossWorkSeconds,

                totalBreakSeconds,

                netWorkSeconds,

                exceededSeconds,

                hasExceededBreak,

                activeBreakName:
                    record.activeBreakName,

                status,
            };
        });

        // ==============================================
        // REPORT SUMMARY
        // ==============================================

        const summary = {

            totalEmployees: employees.length,

            working: 0,

            onBreak: 0,

            breakExceeded: 0,

            stopped: 0,

            notStarted: 0,

            totalNetWorkSeconds: 0,

            totalBreakSeconds: 0,

            totalExceededSeconds: 0,
        };

        employees.forEach((employee) => {

            // Count employees who exceeded any break
            // during the selected production date.
            if (employee.hasExceededBreak) {
                summary.breakExceeded++;
            }

            // Count the employee's current work activity.
            switch (employee.status) {

                case "WORKING":
                    summary.working++;
                    break;

                case "ON_BREAK":
                case "BREAK_EXCEEDED":
                    summary.onBreak++;
                    break;

                case "STOPPED":
                    summary.stopped++;
                    break;

                default:
                    summary.notStarted++;
            }

            summary.totalNetWorkSeconds +=
                employee.netWorkSeconds;

            summary.totalBreakSeconds +=
                employee.totalBreakSeconds;

            summary.totalExceededSeconds +=
                employee.exceededSeconds;
        });

        return res.status(200).json({

            success: true,

            reportDate,

            summary,

            employees,
        });

    } catch (error) {

        return handleError(res, error);
    }
};


// ======================================================
// INDIVIDUAL EMPLOYEE WORK AND BREAK HISTORY
// ======================================================

const getEmployeeWorkHistory = async (req, res) => {

    let connection;

    res.set("Cache-Control", "no-store");

    try {

        const userId = validateUserId(
            req.params.userId
        );

        const reportDate = String(
            req.query.date || ""
        ).trim();

        // Validate report date.

        if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
            fail(400, "Invalid report date.");
        }

        const parsedDate = new Date(
            `${reportDate}T00:00:00Z`
        );

        if (
            Number.isNaN(parsedDate.getTime()) ||
            parsedDate.toISOString().slice(0, 10)
            !== reportDate
        ) {
            fail(400, "Invalid report date.");
        }

        const todayIST = new Date(
            Date.now() + 330 * 60000
        ).toISOString().slice(0, 10);

        if (reportDate > todayIST) {
            fail(
                400,
                "Report date cannot be in the future."
            );
        }

        connection = await db.getConnection();

        await connection.beginTransaction();

        // ==============================================
        // CHECK ROLE AND EMPLOYEE ACCESS
        // ==============================================

        const actor = await getActor(
            req,
            connection
        );

        const employee = await verifyBreakAccess(
            actor,
            userId,
            connection,
            false,
            true
        );

        // ==============================================
        // FETCH WORK SESSIONS AND BREAK HISTORY
        // ==============================================

        const [records] = await connection.execute(
            `
            SELECT

                CAST(w.work_session_id AS CHAR)
                    AS workSessionId,

                DATE_FORMAT(
                    w.started_at_utc,
                    '%Y-%m-%d %H:%i:%s.%f'
                ) AS workStartedAt,

                DATE_FORMAT(
                    w.ended_at_utc,
                    '%Y-%m-%d %H:%i:%s.%f'
                ) AS workEndedAt,

                CAST(b.break_session_id AS CHAR)
                    AS breakSessionId,

                b.break_name AS breakName,

                b.allowed_minutes AS allowedMinutes,

                DATE_FORMAT(
                    b.started_at_utc,
                    '%Y-%m-%d %H:%i:%s.%f'
                ) AS breakStartedAt,

                DATE_FORMAT(
                    b.expected_end_at_utc,
                    '%Y-%m-%d %H:%i:%s.%f'
                ) AS expectedEndAt,

                DATE_FORMAT(
                    b.ended_at_utc,
                    '%Y-%m-%d %H:%i:%s.%f'
                ) AS breakEndedAt,

                DATE_FORMAT(
                    UTC_TIMESTAMP(3),
                    '%Y-%m-%d %H:%i:%s.%f'
                ) AS currentUtc

            FROM work_time_session w

            LEFT JOIN work_break_session b
                ON b.work_session_id = w.work_session_id
                AND b.user_id = w.user_id
                AND b.work_date = w.work_date

            WHERE w.user_id = ?
                AND w.work_date = ?

            ORDER BY
                w.started_at_utc ASC,
                b.started_at_utc ASC
            `,
            [userId, reportDate]
        );

        // ==============================================
        // FORMAT UTC TIMESTAMPS
        // ==============================================

        const asISO = (value) =>
            value
                ? String(value)
                    .replace(" ", "T")
                    .slice(0, 23) + "Z"
                : null;

        const durationMs = (start, end) =>
            Math.max(
                0,
                Date.parse(end) - Date.parse(start)
            );

        const seconds = (milliseconds) =>
            Math.floor(milliseconds / 1000);

        const sessionMap = new Map();

        const breakHistory = [];

        // ==============================================
        // BUILD INDIVIDUAL SESSION RECORDS
        // ==============================================

        for (const record of records) {

            const currentUtc = asISO(
                record.currentUtc
            );

            if (!sessionMap.has(record.workSessionId)) {

                const startedAtUtc = asISO(
                    record.workStartedAt
                );

                const endedAtUtc = asISO(
                    record.workEndedAt
                );

                const grossMs = durationMs(
                    startedAtUtc,
                    endedAtUtc || currentUtc
                );

                sessionMap.set(
                    record.workSessionId,
                    {
                        workSessionId:
                            record.workSessionId,

                        startedAtUtc,
                        endedAtUtc,

                        grossMs,

                        breakMs: 0,
                        exceededMs: 0,

                        totalBreaks: 0,

                        status: endedAtUtc
                            ? "STOPPED"
                            : "WORKING",
                    }
                );
            }

            const session = sessionMap.get(
                record.workSessionId
            );

            // Work sessions may have no breaks.

            if (!record.breakSessionId) {
                continue;
            }

            const startedAtUtc = asISO(
                record.breakStartedAt
            );

            const endedAtUtc = asISO(
                record.breakEndedAt
            );

            const expectedEndAtUtc = asISO(
                record.expectedEndAt
            );

            const actualMs = durationMs(
                startedAtUtc,
                endedAtUtc || currentUtc
            );

            const exceededMs = durationMs(
                expectedEndAtUtc,
                endedAtUtc || currentUtc
            );

            let breakStatus = endedAtUtc
                ? "COMPLETED"
                : "ON_BREAK";

            if (exceededMs > 0) {

                breakStatus = endedAtUtc
                    ? "COMPLETED_EXCEEDED"
                    : "BREAK_EXCEEDED";
            }

            if (!endedAtUtc) {

                session.status = exceededMs > 0
                    ? "BREAK_EXCEEDED"
                    : "ON_BREAK";
            }

            session.breakMs += actualMs;

            session.exceededMs += exceededMs;

            session.totalBreaks++;

            breakHistory.push({

                breakSessionId:
                    record.breakSessionId,

                workSessionId:
                    record.workSessionId,

                breakName:
                    record.breakName,

                allowedMinutes:
                    Number(record.allowedMinutes),

                startedAtUtc,

                expectedEndAtUtc,

                endedAtUtc,

                actualBreakSeconds:
                    seconds(actualMs),

                exceededSeconds:
                    seconds(exceededMs),

                status: breakStatus,
            });
        }

        // ==============================================
        // CALCULATE DAILY TOTALS
        // ==============================================

        let totalGrossMs = 0;
        let totalBreakMs = 0;
        let totalExceededMs = 0;

        const workSessions = Array.from(
            sessionMap.values()
        ).map((session) => {

            totalGrossMs += session.grossMs;

            totalBreakMs += session.breakMs;

            totalExceededMs += session.exceededMs;

            return {

                workSessionId:
                    session.workSessionId,

                startedAtUtc:
                    session.startedAtUtc,

                endedAtUtc:
                    session.endedAtUtc,

                totalBreaks:
                    session.totalBreaks,

                grossWorkSeconds:
                    seconds(session.grossMs),

                totalBreakSeconds:
                    seconds(session.breakMs),

                netWorkSeconds:
                    seconds(
                        Math.max(
                            0,
                            session.grossMs -
                            session.breakMs
                        )
                    ),

                exceededSeconds:
                    seconds(session.exceededMs),

                status:
                    session.status,
            };
        });

        const summary = {

            totalSessions:
                workSessions.length,

            totalBreaks:
                breakHistory.length,

            grossWorkSeconds:
                seconds(totalGrossMs),

            totalBreakSeconds:
                seconds(totalBreakMs),

            netWorkSeconds:
                seconds(
                    Math.max(
                        0,
                        totalGrossMs - totalBreakMs
                    )
                ),

            exceededSeconds:
                seconds(totalExceededMs),
        };

        await connection.commit();

        return res.status(200).json({

            success: true,

            reportDate,

            employee: {
                userId,
                name: employee.full_name,
            },

            summary,

            workSessions,

            breakHistory,
        });

    } catch (error) {

        if (connection) {
            await connection.rollback().catch(() => { });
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

    getBreakConfiguration,
    saveBreakConfiguration,
    saveBulkBreakConfiguration,

    getBulkExistingBreaks,
    deactivateBulkBreaks,

    saveBreaksForUser,
    getMyTimerStatus,
    startWork,
    stopWork,

    getMyBreaks,
    startBreak,
    endBreak,

    getManageableIndexers,

    getDailyWorkReport,
    getEmployeeWorkHistory,
};
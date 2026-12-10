const db = require("../config/db");
const { normalizeIp } = require("./clientIp");

// ======================================================
// SUPPORTED RESTRICTED ROLES
// ======================================================

const RESTRICTABLE_ROLES = new Set([
    "indexer",
    "lead",
    "manager",
    "assistant_manager",
    "operations_manager",
    "hr"
]);

// ======================================================
// NORMALIZE LOCAL AND PRODUCTION ROLE CODES
// ======================================================

const normalizeNetworkRole = (value) => {
    const role = String(value || "")
        .trim()
        .toLowerCase();

    if (role === "administrator") {
        return "admin";
    }

    if (
        role === "team_lead" ||
        role === "teamlead"
    ) {
        return "lead";
    }

    return role;
};

// ======================================================
// VERIFY NETWORK ACCESS
// ======================================================

const checkNetworkAccess = async (req, userId) => {

    const clientIp = normalizeIp(req.ip);

    // Read current employee role, settings and
    // authorized IP status in a single database query.

    const [rows] = await db.execute(
        `
        SELECT
            u.user_id,
            u.status,
            u.deleted_at,
            r.code AS role_code,

            (
                SELECT setting_value
                FROM app_setting
                WHERE setting_key =
                    'network_access_enabled'
            ) AS restriction_enabled,

            (
                SELECT setting_value
                FROM app_setting
                WHERE setting_key =
                    'network_access_roles'
            ) AS restricted_roles,

            EXISTS (
                SELECT 1
                FROM allowed_network_ip
                WHERE ip_address = INET6_ATON(?)
                    AND is_active = 1
            ) AS network_allowed

        FROM users u

        INNER JOIN role r
            ON r.role_id = u.role_id

        WHERE u.user_id = ?

        LIMIT 1
        `,
        [clientIp, userId]
    );

    // Check employee account.

    if (
        !rows.length ||
        rows[0].status !== "active" ||
        rows[0].deleted_at !== null
    ) {
        return {
            allowed: false,
            status: 401,
            code: "ACCOUNT_INACTIVE",
            message: "Your account is inactive or deleted."
        };
    }

    const user = rows[0];

    const role = normalizeNetworkRole(
        user.role_code
    );

    // Administrator is always exempt.

    if (role === "admin") {
        return { allowed: true };
    }

    // Reject invalid network configuration.

    if (
        !["0", "1"].includes(
            user.restriction_enabled
        )
    ) {
        return {
            allowed: false,
            status: 503,
            code: "NETWORK_CONFIGURATION_ERROR",
            message:
                "Network access configuration is unavailable. Contact your Administrator."
        };
    }

    // Allow access when restriction is disabled.

    if (user.restriction_enabled === "0") {
        return { allowed: true };
    }

    const restrictedRoles = String(
        user.restricted_roles || ""
    )
        .split(",")
        .map(normalizeNetworkRole)
        .filter(Boolean);

    // Validate the saved restriction configuration.

    if (
        !restrictedRoles.length ||
        restrictedRoles.some(
            item => !RESTRICTABLE_ROLES.has(item)
        ) ||
        !RESTRICTABLE_ROLES.has(role)
    ) {
        return {
            allowed: false,
            status: 503,
            code: "NETWORK_CONFIGURATION_ERROR",
            message:
                "Network access configuration is invalid. Contact your Administrator."
        };
    }

    // Allow employees whose roles are not restricted.

    if (!restrictedRoles.includes(role)) {
        return { allowed: true };
    }

    // ======================================================
    // VERIFY SERVER NETWORK ENFORCEMENT READINESS
    // ======================================================

    if (
        process.env.NETWORK_ACCESS_ENFORCEMENT_READY !== "true"
    ) {
        return {
            allowed: false,
            status: 503,
            code: "NETWORK_ENFORCEMENT_NOT_READY",
            message:
                "Office network verification is currently unavailable. Contact your Administrator."
        };
    }

    // Verify the current client IP address.

    if (
        clientIp &&
        Number(user.network_allowed) === 1
    ) {
        return { allowed: true };
    }

    // Block unauthorized network access.

    return {
        allowed: false,
        status: 403,
        code: "NETWORK_ACCESS_DENIED",
        message:
            "Access restricted. Please connect to your authorized office network to access ProdTrack."
    };
};

module.exports = {
    checkNetworkAccess,
    normalizeNetworkRole
};
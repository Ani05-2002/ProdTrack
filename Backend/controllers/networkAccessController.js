const db = require("../config/db");
const { normalizeIp } = require("../utils/clientIp");

// ======================================================
// ADMINISTRATOR PERMISSION
// ======================================================

const requireNetworkAdmin = async (req, res, next) => {
    res.set("Cache-Control", "no-store");

    try {
        const [users] = await db.execute(
            `
            SELECT u.user_id
            FROM users u
            INNER JOIN role r
                ON r.role_id = u.role_id
            WHERE u.user_id = ?
                AND u.status = 'active'
                AND LOWER(TRIM(r.code))
                    IN ('admin', 'administrator')
            LIMIT 1
            `,
            [req.user?.id || 0]
        );

        if (!users.length) {
            return res.status(403).json({
                success: false,
                message: "Administrator access required."
            });
        }

        req.networkAdminId = users[0].user_id;

        next();

    } catch (error) {
        console.error("Network Admin Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to verify permissions."
        });
    }
};

// ======================================================
// GET NETWORK ACCESS SETTINGS
// ======================================================

const getNetworkAccess = async (req, res) => {
    try {
        const [settings] = await db.execute(
            `
            SELECT setting_key, setting_value
            FROM app_setting
            WHERE setting_key IN (
                'network_access_enabled',
                'network_access_roles'
            )
            `
        );

        const config = Object.fromEntries(
            settings.map(item => [
                item.setting_key,
                item.setting_value
            ])
        );

        if (
            !["0", "1"].includes(
                config.network_access_enabled
            ) ||
            typeof config.network_access_roles !== "string"
        ) {
            return res.status(500).json({
                success: false,
                message: "Network settings are not configured."
            });
        }

        const [networks] = await db.execute(
            `
            SELECT
                network_id AS networkId,
                office_name AS officeName,
                INET6_NTOA(ip_address) AS ipAddress,
                description,
                is_active AS isActive,

                DATE_FORMAT(
                    created_at_utc,
                    '%Y-%m-%dT%H:%i:%sZ'
                ) AS createdAtUtc,

                DATE_FORMAT(
                    updated_at_utc,
                    '%Y-%m-%dT%H:%i:%sZ'
                ) AS updatedAtUtc

            FROM allowed_network_ip

            ORDER BY network_id DESC
            `
        );

        return res.json({
            success: true,

            enabled:
                config.network_access_enabled === "1",

            restrictedRoles:
                config.network_access_roles
                    .split(",")
                    .map(role => role.trim())
                    .filter(Boolean),

            currentIp: normalizeIp(req.ip),

            networks: networks.map(network => ({
                ...network,
                isActive: Boolean(network.isActive)
            }))
        });

    } catch (error) {
        console.error("Get Network Access Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load network settings."
        });
    }
};

// ======================================================
// ADD AUTHORIZED OFFICE NETWORK
// ======================================================

const addNetwork = async (req, res) => {
    let connection;

    try {
        const officeName =
            typeof req.body?.officeName === "string"
                ? req.body.officeName.trim()
                : "";

        const ipAddress = normalizeIp(
            req.body?.ipAddress
        );

        const description =
            typeof req.body?.description === "string"
                ? req.body.description.trim()
                : "";

        // Validate office name.
        if (
            !officeName ||
            officeName.length > 150
        ) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid office name."
            });
        }

        // Validate IP address.
        if (!ipAddress) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid IPv4 or IPv6 address."
            });
        }

        if (description.length > 255) {
            return res.status(400).json({
                success: false,
                message: "Description is too long."
            });
        }


        // ======================================================
        // NETWORK ENFORCEMENT ACTIVATION SAFEGUARD
        // ======================================================

        if (
            enabled &&
            process.env.NETWORK_ACCESS_ENFORCEMENT_READY !== "true"
        ) {
            return res.status(409).json({
                success: false,
                code: "NETWORK_ENFORCEMENT_NOT_READY",
                message:
                    "Network restrictions cannot be enabled until the server network configuration has been verified."
            });
        }

        connection = await db.getConnection();

        await connection.beginTransaction();

        const [result] = await connection.execute(
            `
            INSERT INTO allowed_network_ip (
                office_name,
                ip_address,
                description,
                is_active,
                created_by,
                updated_by,
                created_at_utc,
                updated_at_utc
            )
            VALUES (
                ?,
                INET6_ATON(?),
                ?,
                1,
                ?,
                ?,
                UTC_TIMESTAMP(),
                UTC_TIMESTAMP()
            )
            `,
            [
                officeName,
                ipAddress,
                description || null,
                req.networkAdminId,
                req.networkAdminId
            ]
        );

        // Record Administrator activity.
        await connection.execute(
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
                req.networkAdminId,
                "Added authorized network",
                "allowed_network_ip",
                String(result.insertId),
                `Added ${officeName}: ${ipAddress}`
            ]
        );

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: "Office network added successfully.",
            networkId: result.insertId
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => { });
        }

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "This IP address already exists."
            });
        }

        console.error("Add Network Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to add office network."
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

// ======================================================
// UPDATE OR DELETE AUTHORIZED OFFICE NETWORK
// ======================================================

const changeNetwork = async (req, res, remove = false) => {
    let connection;

    try {
        const networkId = Number(req.params.networkId);

        if (
            !Number.isSafeInteger(networkId) ||
            networkId <= 0 ||
            networkId > 4294967295
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid network ID."
            });
        }

        let officeName;
        let ipAddress;
        let description;
        let isActive;

        if (!remove) {
            officeName =
                typeof req.body?.officeName === "string"
                    ? req.body.officeName.trim()
                    : "";

            ipAddress = normalizeIp(req.body?.ipAddress);

            description =
                typeof req.body?.description === "string"
                    ? req.body.description.trim()
                    : "";

            isActive = req.body?.isActive;

            if (!officeName || officeName.length > 150) {
                return res.status(400).json({
                    success: false,
                    message: "Enter a valid office name."
                });
            }

            if (!ipAddress) {
                return res.status(400).json({
                    success: false,
                    message: "Enter a valid IP address."
                });
            }

            if (
                description.length > 255 ||
                typeof isActive !== "boolean"
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid network details."
                });
            }
        }

        connection = await db.getConnection();

        await connection.beginTransaction();

        // Lock the restriction setting during changes.
        const [settings] = await connection.execute(
            `
            SELECT setting_value
            FROM app_setting
            WHERE setting_key = 'network_access_enabled'
            FOR UPDATE
            `
        );

        if (
            !settings.length ||
            !["0", "1"].includes(settings[0].setting_value)
        ) {
            await connection.rollback();

            return res.status(500).json({
                success: false,
                message: "Network settings are not configured."
            });
        }

        // Check whether the network exists.
        const [networks] = await connection.execute(
            `
            SELECT
                network_id,
                office_name,
                INET6_NTOA(ip_address) AS ip_address,
                is_active
            FROM allowed_network_ip
            WHERE network_id = ?
            FOR UPDATE
            `,
            [networkId]
        );

        if (!networks.length) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Office network not found."
            });
        }

        const existing = networks[0];

        // Protect the last active network when
        // restrictions are enabled.
        if (
            settings[0].setting_value === "1" &&
            Number(existing.is_active) === 1 &&
            (remove || !isActive)
        ) {
            const [otherNetworks] =
                await connection.execute(
                    `
                    SELECT network_id
                    FROM allowed_network_ip
                    WHERE is_active = 1
                        AND network_id <> ?
                    LIMIT 1
                    FOR UPDATE
                    `,
                    [networkId]
                );

            if (!otherNetworks.length) {
                await connection.rollback();

                return res.status(409).json({
                    success: false,
                    message:
                        "Disable network restrictions before removing the last active network."
                });
            }
        }

        if (remove) {
            await connection.execute(
                `
                DELETE FROM allowed_network_ip
                WHERE network_id = ?
                `,
                [networkId]
            );
        } else {
            await connection.execute(
                `
                UPDATE allowed_network_ip
                SET
                    office_name = ?,
                    ip_address = INET6_ATON(?),
                    description = ?,
                    is_active = ?,
                    updated_by = ?,
                    updated_at_utc = UTC_TIMESTAMP()
                WHERE network_id = ?
                `,
                [
                    officeName,
                    ipAddress,
                    description || null,
                    isActive ? 1 : 0,
                    req.networkAdminId,
                    networkId
                ]
            );
        }

        // Record the Administrator's activity.
        await connection.execute(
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
                req.networkAdminId,
                remove
                    ? "Deleted authorized network"
                    : "Updated authorized network",
                "allowed_network_ip",
                String(networkId),

                remove
                    ? `Deleted ${existing.office_name}: ${existing.ip_address}`
                    : `Updated ${existing.office_name}: ${existing.ip_address} to ${officeName}: ${ipAddress}. Active: ${isActive}`
            ]
        );

        await connection.commit();

        return res.json({
            success: true,
            message: remove
                ? "Office network deleted successfully."
                : "Office network updated successfully."
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => { });
        }

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "This IP address already exists."
            });
        }

        console.error("Change Network Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to modify office network."
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

const updateNetwork = (req, res) =>
    changeNetwork(req, res, false);

const deleteNetwork = (req, res) =>
    changeNetwork(req, res, true);

// ======================================================
// UPDATE GLOBAL NETWORK ACCESS SETTINGS
// ======================================================

const updateNetworkSettings = async (req, res) => {
    let connection;

    try {
        const enabled = req.body?.enabled;

        const restrictedRoles =
            req.body?.restrictedRoles;

        const allowedRoles = new Set([
            "indexer",
            "lead",
            "manager",
            "assistant_manager",
            "operations_manager",
            "hr"
        ]);

        // Validate restriction status.
        if (typeof enabled !== "boolean") {
            return res.status(400).json({
                success: false,
                message: "Invalid restriction status."
            });
        }

        // Validate restricted roles.
        if (
            !Array.isArray(restrictedRoles) ||
            restrictedRoles.some(
                role => !allowedRoles.has(role)
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid restricted roles."
            });
        }

        // Remove duplicate roles.
        const roles = [
            ...new Set(restrictedRoles)
        ];

        if (enabled && !roles.length) {
            return res.status(400).json({
                success: false,
                message:
                    "Select at least one role to restrict."
            });
        }

        connection = await db.getConnection();

        await connection.beginTransaction();

        // Lock the global setting.
        // Uses the same lock as update/delete network.
        const [settings] = await connection.execute(
            `
            SELECT setting_value
            FROM app_setting
            WHERE setting_key =
                'network_access_enabled'
            FOR UPDATE
            `
        );

        const [roleSettings] =
            await connection.execute(
                `
                SELECT setting_value
                FROM app_setting
                WHERE setting_key =
                    'network_access_roles'
                FOR UPDATE
                `
            );

        if (
            !settings.length ||
            !roleSettings.length
        ) {
            await connection.rollback();

            return res.status(500).json({
                success: false,
                message:
                    "Network settings are not configured."
            });
        }

        // Prevent enabling restrictions without
        // at least one active authorized IP address.
        if (enabled) {
            const [networks] =
                await connection.execute(
                    `
                    SELECT network_id
                    FROM allowed_network_ip
                    WHERE is_active = 1
                    LIMIT 1
                    FOR UPDATE
                    `
                );

            if (!networks.length) {
                await connection.rollback();

                return res.status(409).json({
                    success: false,
                    message:
                        "Add at least one active office IP address before enabling restrictions."
                });
            }
        }

        // Save the global enabled/disabled status.
        await connection.execute(
            `
            UPDATE app_setting
            SET
                setting_value = ?,
                modified_by = ?
            WHERE setting_key =
                'network_access_enabled'
            `,
            [
                enabled ? "1" : "0",
                req.networkAdminId
            ]
        );

        // Save the selected restricted roles.
        await connection.execute(
            `
            UPDATE app_setting
            SET
                setting_value = ?,
                modified_by = ?
            WHERE setting_key =
                'network_access_roles'
            `,
            [
                roles.join(","),
                req.networkAdminId
            ]
        );

        // Record Administrator activity.
        await connection.execute(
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
                req.networkAdminId,
                "Updated network access settings",
                "app_setting",
                "network_access_enabled",
                `Enabled: ${enabled}. Roles: ${roles.join(",") || "None"
                }`
            ]
        );

        await connection.commit();

        return res.json({
            success: true,
            message:
                "Network access settings saved successfully.",
            enabled,
            restrictedRoles: roles
        });

    } catch (error) {
        if (connection) {
            await connection.rollback()
                .catch(() => { });
        }

        console.error(
            "Update Network Settings Error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Unable to save network access settings."
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

module.exports = {
    requireNetworkAdmin,
    getNetworkAccess,
    addNetwork,
    updateNetwork,
    deleteNetwork,
    updateNetworkSettings
};
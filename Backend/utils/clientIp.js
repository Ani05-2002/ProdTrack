const net = require("node:net");

// Normalize IPv4 and IPv6 addresses consistently.
const normalizeIp = (value) => {
    if (typeof value !== "string") {
        return null;
    }

    const ip = value.trim();

    if (ip.includes("%")) {
        return null;
    }

    const version = net.isIP(ip);

    if (version === 4) {
        return ip;
    }

    if (version !== 6) {
        return null;
    }

    // Convert IPv6 into its canonical representation.
    const normalized = new URL(
        `http://[${ip}]/`
    ).hostname.slice(1, -1);

    // Convert IPv4-mapped IPv6 into IPv4.
    const mapped = normalized.match(
        /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i
    );

    if (mapped) {
        const high = parseInt(mapped[1], 16);
        const low = parseInt(mapped[2], 16);

        return [
            high >> 8,
            high & 255,
            low >> 8,
            low & 255
        ].join(".");
    }

    return normalized;
};

module.exports = {
    normalizeIp
};
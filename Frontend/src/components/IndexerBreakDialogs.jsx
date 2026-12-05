
import { useEffect, useRef, useState } from "react";

import {
    Box,
    Stack,
    Typography,
    Button,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    IconButton,
    CircularProgress,
    Chip,
    Paper,
    Alert,
} from "@mui/material";

import {
    enableBreakSound,
    isBreakSoundEnabled,
    playBreakSound,
} from "../lib/breakReminderSound.js";

import CoffeeRoundedIcon from "@mui/icons-material/CoffeeRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import NotificationsActiveRoundedIcon from "@mui/icons-material/NotificationsActiveRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";

import apiRequest from "../lib/api.js";

// ======================================================
// FORMAT BREAK COUNTDOWN
// ======================================================

const formatCountdown = (seconds) => {

    const total = Math.max(
        0,
        Math.floor(Number(seconds) || 0)
    );

    const hours = Math.floor(total / 3600);

    const minutes = Math.floor(
        (total % 3600) / 60
    );

    const remainingSeconds = total % 60;

    const parts = hours > 0
        ? [hours, minutes, remainingSeconds]
        : [minutes, remainingSeconds];

    return parts
        .map((item) =>
            String(item).padStart(2, "0")
        )
        .join(":");
};

// ======================================================
// BREAK SELECTION DIALOG
// ======================================================

export function BreakSelectionDialog({
    onClose,
    onStart,
    busy,
    error,
}) {

    const [breaks, setBreaks] = useState([]);

    const [loading, setLoading] = useState(true);

    const [loadError, setLoadError] = useState("");

    const [reloadKey, setReloadKey] = useState(0);

    // Load assigned breaks from the backend.

    useEffect(() => {

        let active = true;

        const loadBreaks = async () => {

            setLoading(true);
            setLoadError("");

            try {

                const response = await apiRequest(
                    "/work-time/my/breaks"
                );

                if (
                    !response?.success ||
                    !Array.isArray(response.breaks)
                ) {
                    throw new Error(
                        response?.message ||
                        "Unable to load assigned breaks."
                    );
                }

                if (!active) return;

                setBreaks(response.breaks);

            } catch (err) {

                if (!active) return;

                setLoadError(
                    err.message ||
                    "Failed to load breaks."
                );

            } finally {

                if (active) {
                    setLoading(false);
                }
            }
        };

        loadBreaks();

        return () => {
            active = false;
        };

    }, [reloadKey]);

    return (

        <Dialog
            open
            onClose={busy ? undefined : onClose}
            disableEscapeKeyDown={busy}
            fullWidth
            maxWidth="sm"

            slotProps={{
                paper: {
                    sx: { borderRadius: 3 },
                },
            }}
        >

            {/* HEADER */}

            <DialogTitle
                sx={{
                    position: "relative",
                    pr: 7,
                    fontWeight: 700,
                }}
            >

                <Box
                    sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                    }}
                >
                    <CoffeeRoundedIcon
                        sx={{ color: "#2563eb" }}
                    />

                    Select Break

                </Box>

                <IconButton
                    onClick={onClose}
                    disabled={busy}
                    aria-label="Close"

                    sx={{
                        position: "absolute",
                        right: 12,
                        top: 10,
                    }}
                >
                    <CloseRoundedIcon />
                </IconButton>

            </DialogTitle>

            <DialogContent dividers>

                {loading && (

                    <Box
                        sx={{
                            textAlign: "center",
                            py: 4,
                        }}
                    >
                        <CircularProgress size={28} />

                        <Typography
                            fontSize={13}
                            sx={{ mt: 1 }}
                        >
                            Loading assigned breaks...
                        </Typography>
                    </Box>
                )}

                {loadError && (

                    <Alert
                        severity="error"

                        action={
                            <Button
                                color="inherit"
                                size="small"

                                onClick={() =>
                                    setReloadKey(
                                        (value) => value + 1
                                    )
                                }
                            >
                                Retry
                            </Button>
                        }
                    >
                        {loadError}
                    </Alert>
                )}

                {error && (
                    <Alert severity="error" sx={{ mb: 2 }}>
                        {error}
                    </Alert>
                )}

                {!loading &&
                    !loadError &&
                    breaks.length === 0 && (

                        <Alert severity="info">
                            No breaks have been configured for you.
                            Please contact your Team Leader or HR.
                        </Alert>
                    )}

                {!loading && !loadError && (

                    <Stack spacing={1.5}>

                        {breaks.map((item) => (

                            <Paper
                                key={item.breakConfigId}
                                elevation={0}

                                sx={{
                                    p: 1.5,
                                    border: "1px solid",
                                    borderColor: "divider",
                                    borderRadius: 2,
                                }}
                            >

                                <Box
                                    sx={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 1.5,
                                    }}
                                >

                                    <Box
                                        sx={{
                                            p: 1.2,
                                            bgcolor: "#eff6ff",
                                            color: "#2563eb",
                                            borderRadius: 2,
                                            display: "flex",
                                        }}
                                    >
                                        <CoffeeRoundedIcon />
                                    </Box>

                                    <Box
                                        sx={{
                                            flex: 1,
                                            minWidth: 0,
                                        }}
                                    >

                                        <Typography
                                            fontWeight={700}
                                            fontSize={14}
                                        >
                                            {item.breakName}
                                        </Typography>

                                        <Typography
                                            color="text.secondary"
                                            fontSize={12}
                                        >
                                            {item.durationMinutes} minutes
                                        </Typography>

                                    </Box>

                                    {item.status === "COMPLETED" ? (

                                        <Chip
                                            label="Completed"
                                            color="success"
                                            size="small"
                                        />

                                    ) : (

                                        <Button
                                            variant="contained"
                                            size="small"

                                            disabled={
                                                busy ||
                                                item.status !== "AVAILABLE"
                                            }

                                            onClick={() =>
                                                onStart(item.breakConfigId)
                                            }

                                            sx={{
                                                textTransform: "none",
                                                whiteSpace: "nowrap",
                                            }}
                                        >
                                            Start Break
                                        </Button>
                                    )}

                                </Box>

                            </Paper>
                        ))}

                    </Stack>
                )}

            </DialogContent>

            <DialogActions>

                <Button
                    onClick={onClose}
                    disabled={busy}
                >
                    Cancel
                </Button>

            </DialogActions>

        </Dialog>
    );
}

// ======================================================
// ACTIVE BREAK COUNTDOWN DIALOG
// ======================================================

export function BreakCountdownDialog({
    timer,
    receivedAt,
    onEnd,
    onRefresh,
    busy,
    error,
}) {

    const activeBreak = timer?.activeBreak;

    const playedSoundsRef = useRef(new Set());

    const [soundEnabled, setSoundEnabled] =
        useState(isBreakSoundEnabled);

    const [tick, setTick] = useState(
        () => performance.now()
    );

    // Play each reminder sound only once per break stage.

    useEffect(() => {

        if (!activeBreak || !soundEnabled) return;

        const estimatedServerTime =
            Date.parse(timer.serverTimeUtc) +
            Math.max(0, tick - receivedAt);

        const remainingMs =
            Date.parse(activeBreak.expectedEndAtUtc) -
            estimatedServerTime;

        const reminderSeconds = Math.min(
            120,
            Number(activeBreak.allowedMinutes) * 30
        );

        const stage = remainingMs <= 0
            ? "overdue"
            : remainingMs <= reminderSeconds * 1000
                ? "reminder"
                : null;

        if (!stage) return;

        const soundKey =
            `prodtrack-break-sound-${activeBreak.breakSessionId}-${stage}`;

        if (playedSoundsRef.current.has(soundKey)) {
            return;
        }

        try {
            if (sessionStorage.getItem(soundKey)) {
                playedSoundsRef.current.add(soundKey);
                return;
            }
        } catch {
            // Continue if session storage is unavailable.
        }

        if (playBreakSound(stage === "overdue")) {

            playedSoundsRef.current.add(soundKey);

            try {
                sessionStorage.setItem(soundKey, "1");
            } catch {
                // In-memory protection remains active.
            }
        }

    }, [
        tick,
        receivedAt,
        activeBreak,
        timer.serverTimeUtc,
        soundEnabled,
    ]);

    // Update the visible countdown locally.
    // No database request is made every second.

    useEffect(() => {

        setTick(performance.now());

        const interval = setInterval(() => {

            setTick(performance.now());

        }, 250);

        return () => clearInterval(interval);

    }, []);

    if (!activeBreak) return null;

    // Use the backend clock instead of the
    // employee's local system clock.

    const serverTime =
        Date.parse(timer.serverTimeUtc);

    const elapsedSinceSync = Math.max(
        0,
        tick - receivedAt
    );

    const estimatedServerTime =
        serverTime + elapsedSinceSync;

    const expectedEnd =
        Date.parse(activeBreak.expectedEndAtUtc);

    const startTime =
        Date.parse(activeBreak.startedAtUtc);

    const remainingMs =
        expectedEnd - estimatedServerTime;

    const isOverdue =
        remainingMs <= 0;

    const remainingSeconds = Math.max(
        0,
        Math.ceil(remainingMs / 1000)
    );

    const exceededSeconds = Math.max(
        0,
        Math.floor(-remainingMs / 1000)
    );

    // Normal breaks: reminder before 2 minutes.
    // Short breaks: reminder halfway through.

    const reminderThreshold = Math.min(
        120,
        Number(activeBreak.allowedMinutes) * 30
    );

    const showReminder =
        !isOverdue &&
        remainingSeconds <= reminderThreshold;

    const timerColor = isOverdue
        ? "#dc2626"
        : showReminder
            ? "#d97706"
            : "#2563eb";

    const progress = isOverdue
        ? 100
        : Math.max(
            0,
            Math.min(
                100,
                (
                    remainingMs /
                    (expectedEnd - startTime)
                ) * 100
            )
        );

    const startedAtIST =
        new Intl.DateTimeFormat("en-IN", {

            timeZone: "Asia/Kolkata",

            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",

            hour12: true,

        }).format(new Date(startTime));

    return (

        <Dialog
            open
            disableEscapeKeyDown
            fullWidth
            maxWidth="xs"

            slotProps={{
                paper: {
                    sx: {
                        borderRadius: 4,
                    },
                },
            }}
        >

            <DialogContent
                sx={{
                    p: 3,
                    textAlign: "center",
                }}
            >

                {/* BREAK ICON */}

                <Box
                    sx={{
                        width: 68,
                        height: 68,
                        mx: "auto",
                        mb: 2,

                        borderRadius: "50%",

                        bgcolor: isOverdue
                            ? "#fee2e2"
                            : showReminder
                                ? "#fef3c7"
                                : "#dbeafe",

                        color: timerColor,

                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >

                    {isOverdue ? (

                        <WarningAmberRoundedIcon
                            sx={{ fontSize: 35 }}
                        />

                    ) : showReminder ? (

                        <NotificationsActiveRoundedIcon
                            sx={{ fontSize: 35 }}
                        />

                    ) : (

                        <CoffeeRoundedIcon
                            sx={{ fontSize: 35 }}
                        />
                    )}

                </Box>

                {/* BREAK TITLE */}

                <Typography
                    variant="h6"
                    fontWeight={800}
                >
                    {activeBreak.breakName}
                </Typography>

                <Typography
                    color="text.secondary"
                    fontSize={13}
                    sx={{ mt: 0.5 }}
                >
                    Allowed duration:{" "}
                    {activeBreak.allowedMinutes} minutes
                </Typography>

                {/* CIRCULAR COUNTDOWN */}

                <Box
                    sx={{
                        position: "relative",
                        width: 220,
                        height: 220,
                        mx: "auto",
                        my: 3,
                    }}
                >

                    <CircularProgress
                        variant="determinate"
                        value={100}
                        size={220}
                        thickness={4}

                        sx={{
                            position: "absolute",
                            inset: 0,
                            color: "#e2e8f0",
                        }}
                    />

                    <CircularProgress
                        variant="determinate"
                        value={progress}
                        size={220}
                        thickness={4}

                        sx={{
                            position: "absolute",
                            inset: 0,
                            color: timerColor,

                            "& .MuiCircularProgress-circle": {
                                strokeLinecap: "round",
                            },
                        }}
                    />

                    <Box
                        sx={{
                            position: "absolute",
                            inset: 0,

                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    >

                        <Typography
                            sx={{
                                color: timerColor,
                                fontSize: 36,
                                fontWeight: 800,
                                fontVariantNumeric:
                                    "tabular-nums",
                            }}
                        >
                            {isOverdue
                                ? `+${formatCountdown(exceededSeconds)}`
                                : formatCountdown(remainingSeconds)}
                        </Typography>

                        <Typography
                            color="text.secondary"
                            fontSize={13}
                        >
                            {isOverdue
                                ? "Exceeded Time"
                                : "Remaining Time"}
                        </Typography>

                    </Box>

                </Box>

                <Typography
                    color="text.secondary"
                    fontSize={12}
                    sx={{ mb: 2 }}
                >
                    Break started at {startedAtIST}
                </Typography>

                {/* REMINDER */}

                {showReminder && (

                    <Alert
                        severity="warning"
                        sx={{ mb: 2, textAlign: "left" }}
                    >
                        Your break is ending soon.
                        Please return to your workstation.
                    </Alert>
                )}

                {/* OVERDUE WARNING */}

                {isOverdue && (

                    <Alert
                        severity="error"
                        sx={{ mb: 2, textAlign: "left" }}
                    >
                        You have exceeded your permitted break time.
                        Management will be notified.
                    </Alert>
                )}

                {!isOverdue && !showReminder && (

                    <Typography
                        color="text.secondary"
                        fontSize={12}
                        sx={{ mb: 2 }}
                    >
                        Your net working timer is paused.
                    </Typography>
                )}

                {error && (

                    <Alert
                        severity="error"
                        sx={{ mb: 2, textAlign: "left" }}

                        action={
                            <Button
                                color="inherit"
                                size="small"
                                disabled={busy}
                                onClick={onRefresh}
                            >
                                Retry
                            </Button>
                        }
                    >
                        {error}
                    </Alert>
                )}

                {!soundEnabled && (

                    <Button
                        fullWidth
                        size="small"
                        variant="outlined"

                        startIcon={
                            <NotificationsActiveRoundedIcon />
                        }

                        onClick={async () => {
                            const enabled =
                                await enableBreakSound();

                            setSoundEnabled(enabled);
                        }}

                        sx={{
                            mb: 1.5,
                            textTransform: "none",
                            borderRadius: 2,
                        }}
                    >
                        Enable Reminder Sound
                    </Button>
                )}

                {/* END BREAK */}

                <Button
                    fullWidth
                    variant="contained"

                    disabled={busy}

                    startIcon={
                        busy
                            ? (
                                <CircularProgress
                                    size={16}
                                    color="inherit"
                                />
                            )
                            : <PlayArrowRoundedIcon />
                    }

                    onClick={onEnd}

                    sx={{
                        py: 1.3,
                        bgcolor: "#16a34a",
                        borderRadius: 2.5,
                        textTransform: "none",
                        fontWeight: 700,

                        "&:hover": {
                            bgcolor: "#15803d",
                        },
                    }}
                >
                    End Break & Resume Work
                </Button>

            </DialogContent>

        </Dialog>
    );
}

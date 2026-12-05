
import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

import {
    Box,
    Button,
    Typography,
    Tooltip,
    CircularProgress,
    IconButton,
} from "@mui/material";

import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import StopRoundedIcon from "@mui/icons-material/StopRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import CoffeeRoundedIcon from "@mui/icons-material/CoffeeRounded";
import {
    BreakSelectionDialog,
    BreakCountdownDialog,
} from "./IndexerBreakDialogs.jsx";

import apiRequest from "../lib/api.js";
import {
    enableBreakSound,
} from "../lib/breakReminderSound.js";

// ======================================================
// FORMAT TIMER AS HH:MM:SS
// ======================================================

const formatTime = (seconds) => {

    const total = Math.max(
        0,
        Math.floor(Number(seconds) || 0)
    );

    const hours = Math.floor(total / 3600);

    const minutes = Math.floor(
        (total % 3600) / 60
    );

    const remainingSeconds = total % 60;

    return [
        hours,
        minutes,
        remainingSeconds,
    ]
        .map((item) =>
            String(item).padStart(2, "0")
        )
        .join(":");
};

// ======================================================
// INDEXER WORK TIMER
// ======================================================

export default function IndexerWorkTimer() {

    const [timer, setTimer] = useState(null);

    const [elapsedSeconds, setElapsedSeconds] =
        useState(0);

    const [busy, setBusy] = useState(false);

    const [error, setError] = useState("");
    const [breakPickerOpen, setBreakPickerOpen] =
        useState(false);

    const snapshotRef = useRef(null);

    const requestLock = useRef(false);

    const requestVersion = useRef(0);

    // ==================================================
    // APPLY SERVER TIMER STATE
    // ==================================================

    const applyTimer = useCallback((data) => {

        if (!data?.timer || !data.success) {
            throw new Error(
                data?.message ||
                "Unable to retrieve work timer."
            );
        }

        const currentTimer = data.timer;

        snapshotRef.current = {
            netWorkSeconds:
                Number(currentTimer.netWorkSeconds) || 0,

            status: currentTimer.status,

            receivedAt: performance.now(),
        };

        setTimer(currentTimer);

        setElapsedSeconds(
            Number(currentTimer.netWorkSeconds) || 0
        );

    }, []);

    // ==================================================
    // API REQUEST HANDLER
    // ==================================================

    const runTimerRequest = useCallback(
        async (endpoint, options, showLoading = true) => {

            if (requestLock.current) return;

            requestLock.current = true;

            const version = ++requestVersion.current;

            if (showLoading) {
                setBusy(true);
            }

            setError("");

            try {

                const response = await apiRequest(
                    `/work-time/my/${endpoint}`,
                    options
                );

                if (
                    version !== requestVersion.current
                ) {
                    return;
                }

                applyTimer(response);
                return true;

            } catch (err) {

                if (
                    version !== requestVersion.current
                ) {
                    return;
                }

                setError(
                    err.message ||
                    "Unable to update work timer."
                );

                // Recover current server state if
                // another tab changed the timer.

                if (endpoint !== "status") {

                    try {

                        const latest = await apiRequest(
                            "/work-time/my/status"
                        );

                        if (
                            version ===
                            requestVersion.current
                        ) {
                            applyTimer(latest);
                        }

                    } catch {
                        // Preserve the original error.
                    }
                }

            } finally {

                if (
                    version === requestVersion.current
                ) {
                    requestLock.current = false;

                    setBusy(false);
                }
            }
        },
        [applyTimer]
    );

    // ==================================================
    // LOAD CURRENT TIMER ON LOGIN OR REFRESH
    // ==================================================

    useEffect(() => {

        runTimerRequest("status");

        // Synchronize with backend every 30 seconds.
        // The visible clock runs locally every second.

        const syncInterval = setInterval(() => {

            runTimerRequest(
                "status",
                undefined,
                false
            );

        }, 30000);

        const handleVisibility = () => {

            if (
                document.visibilityState === "visible"
            ) {

                runTimerRequest(
                    "status",
                    undefined,
                    false
                );
            }
        };

        document.addEventListener(
            "visibilitychange",
            handleVisibility
        );

        return () => {

            clearInterval(syncInterval);

            document.removeEventListener(
                "visibilitychange",
                handleVisibility
            );

            requestVersion.current += 1;

            requestLock.current = false;
        };

    }, [runTimerRequest]);

    // ==================================================
    // UPDATE VISIBLE TIMER EVERY SECOND
    // ==================================================

    useEffect(() => {

        const interval = setInterval(() => {

            const snapshot = snapshotRef.current;

            if (!snapshot) return;

            // Increase net working time only when
            // the Indexer is actively working.

            const extraSeconds =
                snapshot.status === "WORKING"
                    ? Math.floor(
                        (
                            performance.now() -
                            snapshot.receivedAt
                        ) / 1000
                    )
                    : 0;

            setElapsedSeconds(
                snapshot.netWorkSeconds +
                extraSeconds
            );

        }, 1000);

        return () => clearInterval(interval);

    }, []);

    // ==================================================
    // START WORK
    // ==================================================

    const handleStartWork = () => {

        runTimerRequest("start", {
            method: "POST",
        });
    };

    // ==================================================
    // STOP WORK
    // ==================================================

    const handleStopWork = () => {

        if (!timer?.activeWork) return;
        void enableBreakSound();

        runTimerRequest("stop", {

            method: "POST",

            body: JSON.stringify({
                workSessionId:
                    timer.activeWork.workSessionId,
            }),
        });
    };

    // ==================================================
    // START SELECTED BREAK
    // ==================================================

    const handleStartBreak = async (breakConfigId) => {

        if (!timer?.activeWork) return;

        const success = await runTimerRequest(
            "break/start",
            {
                method: "POST",

                body: JSON.stringify({
                    workSessionId:
                        timer.activeWork.workSessionId,

                    breakConfigId,
                }),
            }
        );

        if (success) {
            setBreakPickerOpen(false);
        }
    };

    // ==================================================
    // END BREAK AND RESUME WORK
    // ==================================================

    const handleEndBreak = () => {

        if (!timer?.activeBreak) return;

        runTimerRequest(
            "break/end",
            {
                method: "POST",

                body: JSON.stringify({
                    breakSessionId:
                        timer.activeBreak.breakSessionId,
                }),
            }
        );
    };
    // ==================================================
    // CURRENT TIMER STATUS
    // ==================================================

    const isWorking =
        timer?.status === "WORKING";

    const isOnBreak =
        timer?.status === "ON_BREAK";

    useEffect(() => {

        if (!isWorking) {
            setBreakPickerOpen(false);
        }

    }, [isWorking]);

    const statusLabel = !timer
        ? "Loading"
        : isWorking
            ? "Working"
            : isOnBreak
                ? "On Break"
                : timer.status === "STOPPED"
                    ? "Work Stopped"
                    : "Not Started";

    const statusColor = isWorking
        ? "#4ade80"
        : isOnBreak
            ? "#fbbf24"
            : "#94a3b8";

    // ==================================================
    // TIMER UI
    // ==================================================

    return (

        <Box
            sx={{
                display: "flex",
                alignItems: "center",
                gap: { xs: 0.7, sm: 1.3 },

                px: { xs: 0.8, sm: 1.5 },
                py: 0.7,

                bgcolor: "#1e3149",

                border: "1px solid #33465e",
                borderRadius: "10px",

                flexShrink: 0,
                boxSizing: "border-box",
            }}
        >

            {/* CLOCK ICON */}

            <AccessTimeRoundedIcon
                sx={{
                    color: statusColor,
                    fontSize: 23,

                    display: {
                        xs: "none",
                        sm: "block",
                    },
                }}
            />

            {/* WORK TIMER DISPLAY */}

            <Box>

                <Typography
                    sx={{
                        color: "#ffffff",

                        fontSize: {
                            xs: 15,
                            sm: 21,
                        },

                        fontWeight: 800,
                        lineHeight: 1.1,

                        fontVariantNumeric:
                            "tabular-nums",

                        letterSpacing: "0.4px",

                        whiteSpace: "nowrap",
                    }}
                >
                    {timer
                        ? formatTime(elapsedSeconds)
                        : "--:--:--"}
                </Typography>

                <Box
                    sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 0.6,
                        mt: 0.4,
                    }}
                >

                    <Box
                        sx={{
                            width: 6,
                            height: 6,
                            borderRadius: "50%",
                            bgcolor: statusColor,
                        }}
                    />

                    <Typography
                        sx={{
                            fontSize: 10,
                            color: statusColor,
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                        }}
                    >
                        {statusLabel}
                    </Typography>

                </Box>

            </Box>

            {/* START / STOP BUTTON */}

            {timer && !isOnBreak && (

                <Tooltip
                    title={
                        isWorking
                            ? "Stop Work"
                            : "Start Work"
                    }
                >

                    <span>

                        <Button
                            variant="contained"

                            disabled={busy}

                            aria-label={
                                isWorking
                                    ? "Stop Work"
                                    : "Start Work"
                            }

                            onClick={
                                isWorking
                                    ? handleStopWork
                                    : handleStartWork
                            }

                            sx={{
                                minWidth: {
                                    xs: 34,
                                    sm: 110,
                                },

                                height: 34,

                                px: {
                                    xs: 0.7,
                                    sm: 1.2,
                                },

                                gap: 0.4,

                                bgcolor: isWorking
                                    ? "#dc2626"
                                    : "#16a34a",

                                color: "#ffffff",

                                boxShadow: "none",
                                borderRadius: "7px",

                                textTransform: "none",
                                fontWeight: 700,
                                fontSize: 12,

                                whiteSpace: "nowrap",

                                "&:hover": {
                                    bgcolor: isWorking
                                        ? "#b91c1c"
                                        : "#15803d",
                                },

                                "&.Mui-disabled": {
                                    color: "#cbd5e1",
                                    bgcolor: "#475569",
                                },
                            }}
                        >

                            {busy ? (

                                <CircularProgress
                                    size={15}
                                    color="inherit"
                                />

                            ) : isWorking ? (

                                <StopRoundedIcon
                                    fontSize="small"
                                />

                            ) : (

                                <PlayArrowRoundedIcon
                                    fontSize="small"
                                />
                            )}

                            <Box
                                component="span"
                                sx={{
                                    display: {
                                        xs: "none",
                                        sm: "inline",
                                    },
                                }}
                            >
                                {isWorking
                                    ? "Stop Work"
                                    : "Start Work"}
                            </Box>

                        </Button>

                    </span>

                </Tooltip>
            )}


            {/* TAKE BREAK BUTTON */}

            {isWorking && (

                <Tooltip title="Take Break">

                    <span>

                        <Button
                            variant="contained"
                            disabled={busy}

                            aria-label="Take Break"

                            onClick={() =>
                                setBreakPickerOpen(true)
                            }

                            sx={{
                                minWidth: {
                                    xs: 34,
                                    sm: 100,
                                },

                                height: 34,

                                px: {
                                    xs: 0.7,
                                    sm: 1.2,
                                },

                                gap: 0.5,

                                bgcolor: "#d97706",
                                color: "#ffffff",

                                boxShadow: "none",
                                borderRadius: "7px",

                                textTransform: "none",
                                fontWeight: 700,
                                fontSize: 12,

                                whiteSpace: "nowrap",

                                "&:hover": {
                                    bgcolor: "#b45309",
                                },

                                "&.Mui-disabled": {
                                    color: "#cbd5e1",
                                    bgcolor: "#475569",
                                },
                            }}
                        >

                            <CoffeeRoundedIcon
                                fontSize="small"
                            />

                            <Box
                                component="span"

                                sx={{
                                    display: {
                                        xs: "none",
                                        sm: "inline",
                                    },
                                }}
                            >
                                Take Break
                            </Box>

                        </Button>

                    </span>

                </Tooltip>
            )}

            {/* ACTIVE BREAK INDICATOR */}

            {isOnBreak && (

                <Tooltip title="Work timer paused during break">

                    <CoffeeRoundedIcon
                        sx={{
                            color: "#fbbf24",
                            fontSize: 24,
                        }}
                    />

                </Tooltip>
            )}

            {/* INITIAL LOADING */}

            {!timer && busy && (

                <CircularProgress
                    size={18}
                    sx={{ color: "#ffffff" }}
                />
            )}

            {/* ERROR / RETRY */}

            {error && (

                <Tooltip title={`${error} Click to refresh.`}>

                    <span>

                        <IconButton
                            size="small"

                            disabled={busy}

                            aria-label="Refresh work timer"

                            onClick={() =>
                                runTimerRequest("status")
                            }

                            sx={{
                                color: "#fca5a5",
                            }}
                        >

                            <RefreshRoundedIcon
                                fontSize="small"
                            />

                        </IconButton>

                    </span>

                </Tooltip>
            )}
            {/* BREAK SELECTION POPUP */}

            {breakPickerOpen && isWorking && (

                <BreakSelectionDialog

                    busy={busy}

                    error={error}

                    onClose={() =>
                        setBreakPickerOpen(false)
                    }

                    onStart={handleStartBreak}

                />
            )}


            {/* ACTIVE BREAK COUNTDOWN POPUP */}

            {isOnBreak && timer?.activeBreak && (

                <BreakCountdownDialog

                    key={timer.activeBreak.breakSessionId}

                    timer={timer}

                    receivedAt={
                        snapshotRef.current?.receivedAt
                        ?? performance.now()
                    }

                    busy={busy}

                    error={error}

                    onEnd={handleEndBreak}

                    onRefresh={() =>
                        runTimerRequest("status")
                    }

                />
            )}
        </Box>
    );
}

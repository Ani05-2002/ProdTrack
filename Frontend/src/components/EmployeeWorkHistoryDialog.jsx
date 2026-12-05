
import { useEffect, useState } from "react";

import {
    Box,
    Paper,
    Typography,
    Button,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Table,
    TableHead,
    TableBody,
    TableRow,
    TableCell,
    TableContainer,
    Chip,
    Alert,
    CircularProgress,
    IconButton,
} from "@mui/material";

import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import CoffeeRoundedIcon from "@mui/icons-material/CoffeeRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";

import apiRequest from "../lib/api.js";

// ======================================================
// FORMAT DURATION
// ======================================================

const formatDuration = (seconds) => {
    const total = Math.max(
        0,
        Math.floor(Number(seconds) || 0)
    );

    return [
        Math.floor(total / 3600),
        Math.floor((total % 3600) / 60),
        total % 60,
    ]
        .map((value) =>
            String(value).padStart(2, "0")
        )
        .join(":");
};

// ======================================================
// FORMAT TIME IN IST
// ======================================================

const formatIST = (value) => {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "—";
    }

    return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
    }).format(date);
};

// ======================================================
// STATUS COLORS
// ======================================================

const STATUS = {

    WORKING: {
        label: "Working",
        color: "#15803d",
        background: "#dcfce7",
    },

    STOPPED: {
        label: "Stopped",
        color: "#475569",
        background: "#e2e8f0",
    },

    ON_BREAK: {
        label: "On Break",
        color: "#b45309",
        background: "#fef3c7",
    },

    BREAK_EXCEEDED: {
        label: "Break Exceeded",
        color: "#dc2626",
        background: "#fee2e2",
    },

    COMPLETED: {
        label: "Completed",
        color: "#15803d",
        background: "#dcfce7",
    },

    COMPLETED_EXCEEDED: {
        label: "Completed — Exceeded",
        color: "#dc2626",
        background: "#fee2e2",
    },
};

function StatusBadge({ status }) {

    const config = STATUS[status] || {
        label: status || "Unknown",
        color: "#64748b",
        background: "#f1f5f9",
    };

    return (
        <Chip
            size="small"
            label={config.label}
            sx={{
                color: config.color,
                bgcolor: config.background,
                fontWeight: 700,
                fontSize: 11,
            }}
        />
    );
}

// ======================================================
// REUSABLE SUMMARY CARD
// ======================================================

function SummaryCard({ title, value, color }) {

    return (
        <Paper
            elevation={0}
            sx={{
                p: 2,
                border: "1px solid #e2e8f0",
                borderRadius: 2,
                bgcolor: "#f8fafc",
            }}
        >

            <Typography
                sx={{
                    color: "#64748b",
                    fontSize: 12,
                    fontWeight: 600,
                }}
            >
                {title}
            </Typography>

            <Typography
                sx={{
                    mt: 0.5,
                    color,
                    fontSize: 25,
                    fontWeight: 800,
                    fontVariantNumeric: "tabular-nums",
                }}
            >
                {formatDuration(value)}
            </Typography>

        </Paper>
    );
}

// ======================================================
// REUSABLE HISTORY TABLE
// ======================================================

function HistoryTable({
    headers,
    rows,
    emptyMessage,
}) {

    return (

        <TableContainer
            component={Paper}
            elevation={0}
            sx={{
                border: "1px solid #e2e8f0",
                borderRadius: 2,
            }}
        >

            <Table
                size="small"
                sx={{ minWidth: 950 }}
            >

                <TableHead>

                    <TableRow sx={{ bgcolor: "#f1f5f9" }}>

                        {headers.map((heading) => (

                            <TableCell
                                key={heading}
                                sx={{
                                    fontSize: 12,
                                    fontWeight: 800,
                                    color: "#475569",
                                    whiteSpace: "nowrap",
                                    py: 1.5,
                                }}
                            >
                                {heading}
                            </TableCell>

                        ))}

                    </TableRow>

                </TableHead>

                <TableBody>

                    {rows.length === 0 ? (

                        <TableRow>
                            <TableCell
                                colSpan={headers.length}
                                sx={{
                                    textAlign: "center",
                                    py: 3,
                                    color: "#64748b",
                                }}
                            >
                                {emptyMessage}
                            </TableCell>
                        </TableRow>

                    ) : (

                        rows.map((row) => (

                            <TableRow
                                key={row.id}
                                hover
                            >

                                {row.cells.map((cell, index) => (

                                    <TableCell
                                        key={index}
                                        sx={{
                                            fontSize: 12,
                                            whiteSpace: "nowrap",
                                            py: 1.5,
                                            fontVariantNumeric:
                                                "tabular-nums",
                                        }}
                                    >
                                        {cell}
                                    </TableCell>

                                ))}

                            </TableRow>

                        ))

                    )}

                </TableBody>

            </Table>

        </TableContainer>
    );
}

// ======================================================
// EMPLOYEE WORK HISTORY DIALOG
// ======================================================

export default function EmployeeWorkHistoryDialog({
    employee,
    reportDate,
    onClose,
}) {

    const [history, setHistory] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);

    // ==================================================
    // FETCH EMPLOYEE HISTORY
    // ==================================================

    useEffect(() => {

        if (!employee?.userId || !reportDate) {
            return;
        }

        let active = true;

        setLoading(true);
        setError("");
        setHistory(null);

        const loadHistory = async () => {

            try {

                const data = await apiRequest(
                    `/work-time/reports/employee/${encodeURIComponent(
                        employee.userId
                    )}?date=${encodeURIComponent(reportDate)}`
                );

                if (
                    !data.success ||
                    !Array.isArray(data.workSessions) ||
                    !Array.isArray(data.breakHistory)
                ) {
                    throw new Error(
                        data.message ||
                        "Unable to load employee history."
                    );
                }

                if (!active) return;

                setHistory(data);

            } catch (err) {

                if (active) {
                    setError(
                        err.message ||
                        "Failed to load employee history."
                    );
                }

            } finally {

                if (active) {
                    setLoading(false);
                }
            }
        };

        loadHistory();

        return () => {
            active = false;
        };

    }, [
        employee?.userId,
        reportDate,
        reloadKey,
    ]);

    const summary = history?.summary || {};

    const workSessions =
        history?.workSessions || [];

    const breakHistory =
        history?.breakHistory || [];

    // Map work-session IDs to readable session numbers.

    const sessionNumbers = new Map(
        workSessions.map((session, index) => [
            String(session.workSessionId),
            index + 1,
        ])
    );

    // ==================================================
    // WORK SESSION TABLE ROWS
    // ==================================================

    const workRows = workSessions.map(
        (session, index) => ({

            id: session.workSessionId,

            cells: [

                `Session ${index + 1}`,

                formatIST(session.startedAtUtc),

                session.endedAtUtc
                    ? formatIST(session.endedAtUtc)
                    : "Not stopped",

                formatDuration(
                    session.grossWorkSeconds
                ),

                formatDuration(
                    session.totalBreakSeconds
                ),

                <Typography
                    fontSize={12}
                    fontWeight={700}
                    color="#15803d"
                >
                    {formatDuration(
                        session.netWorkSeconds
                    )}
                </Typography>,

                session.totalBreaks,

                <StatusBadge status={session.status} />,
            ],
        })
    );

    // ==================================================
    // BREAK HISTORY TABLE ROWS
    // ==================================================

    const breakRows = breakHistory.map(
        (item) => ({

            id: item.breakSessionId,

            cells: [

                item.breakName,

                `Session ${
                    sessionNumbers.get(
                        String(item.workSessionId)
                    ) || "—"
                }`,

                `${item.allowedMinutes} min`,

                formatIST(item.startedAtUtc),

                formatIST(item.expectedEndAtUtc),

                item.endedAtUtc
                    ? formatIST(item.endedAtUtc)
                    : "In progress",

                formatDuration(
                    item.actualBreakSeconds
                ),

                <Typography
                    fontSize={12}
                    fontWeight={700}
                    color={
                        item.exceededSeconds > 0
                            ? "#dc2626"
                            : "#64748b"
                    }
                >
                    {formatDuration(
                        item.exceededSeconds
                    )}
                </Typography>,

                <StatusBadge status={item.status} />,
            ],
        })
    );

    // ==================================================
    // DIALOG UI
    // ==================================================

    return (

        <Dialog
            open
            onClose={onClose}
            fullWidth
            maxWidth="xl"

            slotProps={{
                paper: {
                    sx: { borderRadius: 3 },
                },
            }}
        >

            <DialogTitle sx={{ pr: 7 }}>

                <Typography
                    component="span"
                    sx={{
                        display: "block",
                        fontSize: 20,
                        fontWeight: 800,
                        color: "#10243e",
                    }}
                >
                    {employee.employeeName}
                </Typography>

                <Typography
                    component="span"
                    sx={{
                        display: "block",
                        color: "#64748b",
                        fontSize: 12,
                        mt: 0.5,
                    }}
                >
                    {employee.employeeCode}
                    {" • "}
                    Work Date: {reportDate}
                    {" • IST"}
                </Typography>

                <IconButton
                    aria-label="Close"
                    onClick={onClose}
                    sx={{
                        position: "absolute",
                        top: 12,
                        right: 12,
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
                            py: 6,
                        }}
                    >

                        <CircularProgress size={32} />

                        <Typography
                            color="text.secondary"
                            fontSize={13}
                            sx={{ mt: 1.5 }}
                        >
                            Loading employee work history...
                        </Typography>

                    </Box>
                )}

                {error && (

                    <Alert severity="error">
                        {error}
                    </Alert>
                )}

                {!loading && !error && history && (

                    <>

                        {/* DAILY SUMMARY */}

                        <Box
                            sx={{
                                display: "grid",
                                gridTemplateColumns: {
                                    xs: "repeat(2, minmax(0, 1fr))",
                                    md: "repeat(4, minmax(0, 1fr))",
                                },
                                gap: 1.5,
                                mb: 3,
                            }}
                        >

                            <SummaryCard
                                title="Gross Work Time"
                                value={summary.grossWorkSeconds}
                                color="#2563eb"
                            />

                            <SummaryCard
                                title="Net Work Time"
                                value={summary.netWorkSeconds}
                                color="#15803d"
                            />

                            <SummaryCard
                                title="Total Break Time"
                                value={summary.totalBreakSeconds}
                                color="#d97706"
                            />

                            <SummaryCard
                                title="Exceeded Time"
                                value={summary.exceededSeconds}
                                color="#dc2626"
                            />

                        </Box>

                        {/* WORK SESSIONS HEADER */}

                        <Box
                            sx={{
                                display: "flex",
                                alignItems: "center",
                                gap: 1,
                                mb: 1.5,
                            }}
                        >

                            <AccessTimeRoundedIcon
                                sx={{ color: "#2563eb" }}
                            />

                            <Typography fontWeight={700}>
                                Work Sessions
                            </Typography>

                            <Chip
                                size="small"
                                label={workSessions.length}
                            />

                        </Box>

                        {/* WORK SESSIONS TABLE */}

                        <HistoryTable
                            headers={[
                                "Session",
                                "Started At",
                                "Stopped At",
                                "Gross Work",
                                "Break Time",
                                "Net Work",
                                "Breaks Taken",
                                "Status",
                            ]}

                            rows={workRows}

                            emptyMessage={
                                "No work sessions recorded for this date."
                            }
                        />

                        {/* BREAK HISTORY HEADER */}

                        <Box
                            sx={{
                                display: "flex",
                                alignItems: "center",
                                gap: 1,
                                mt: 3,
                                mb: 1.5,
                            }}
                        >

                            <CoffeeRoundedIcon
                                sx={{ color: "#d97706" }}
                            />

                            <Typography fontWeight={700}>
                                Break History
                            </Typography>

                            <Chip
                                size="small"
                                label={breakHistory.length}
                            />

                        </Box>

                        {/* BREAK HISTORY TABLE */}

                        <HistoryTable
                            headers={[
                                "Break Name",
                                "Work Session",
                                "Allowed",
                                "Started At",
                                "Expected End",
                                "Ended At",
                                "Actual Duration",
                                "Exceeded Time",
                                "Status",
                            ]}

                            rows={breakRows}

                            emptyMessage={
                                "No breaks recorded for this date."
                            }
                        />

                    </>
                )}

            </DialogContent>

            <DialogActions sx={{ p: 2 }}>

                <Button
                    variant="outlined"

                    startIcon={<RefreshRoundedIcon />}

                    disabled={loading}

                    onClick={() =>
                        setReloadKey(
                            (value) => value + 1
                        )
                    }

                    sx={{
                        textTransform: "none",
                        borderRadius: 2,
                    }}
                >
                    Refresh
                </Button>

                <Button
                    variant="contained"
                    onClick={onClose}

                    sx={{
                        textTransform: "none",
                        borderRadius: 2,
                    }}
                >
                    Close
                </Button>

            </DialogActions>

        </Dialog>
    );
}

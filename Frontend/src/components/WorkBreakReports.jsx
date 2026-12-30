
import {
    useEffect,
    useState,
} from "react";

import {
    Box,
    Paper,
    Typography,
    Button,
    TextField,
    MenuItem,
    Table,
    TableHead,
    TableBody,
    TableRow,
    TableCell,
    TableContainer,
    TablePagination,
    Chip,
    Alert,
    LinearProgress,
} from "@mui/material";

import GroupsRoundedIcon from "@mui/icons-material/GroupsRounded";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import CoffeeRoundedIcon from "@mui/icons-material/CoffeeRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import StopCircleRoundedIcon from "@mui/icons-material/StopCircleRounded";
import HourglassEmptyRoundedIcon from "@mui/icons-material/HourglassEmptyRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import FileDownloadRoundedIcon from "@mui/icons-material/FileDownloadRounded";

import { downloadWorkBreakReport } from "../lib/workBreakExcelExport.js";

import { useToast } from "./ToastProvider.jsx";

import EmployeeWorkHistoryDialog from "./EmployeeWorkHistoryDialog.jsx";

import apiRequest from "../lib/api.js";

// ======================================================
// CURRENT DATE IN IST
// ======================================================

const todayIST = () =>
    new Date(Date.now() + 330 * 60000)
        .toISOString()
        .slice(0, 10);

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
// FORMAT UTC TIME TO IST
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
// STATUS CONFIGURATION
// ======================================================

const STATUS = {

    WORKING: {
        label: "Working",
        color: "#15803d",
        background: "#dcfce7",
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

    STOPPED: {
        label: "Stopped",
        color: "#475569",
        background: "#e2e8f0",
    },

    NOT_STARTED: {
        label: "Not Started",
        color: "#64748b",
        background: "#f1f5f9",
    },
};

// ======================================================
// SUMMARY CARD
// ======================================================

function SummaryCard({
    title,
    value,
    icon: Icon,
    color,
    background,
}) {

    return (

        <Paper
            elevation={0}

            sx={{
                p: 2,

                display: "flex",
                alignItems: "center",
                gap: 1.5,

                border: "1px solid #e2e8f0",
                borderRadius: 2.5,

                bgcolor: "#fff",
            }}
        >

            <Box
                sx={{
                    width: 42,
                    height: 42,

                    flexShrink: 0,

                    borderRadius: 2,

                    bgcolor: background,
                    color,

                    display: "grid",
                    placeItems: "center",
                }}
            >
                <Icon fontSize="small" />
            </Box>

            <Box sx={{ minWidth: 0 }}>

                <Typography
                    sx={{
                        fontSize: 11.5,
                        color: "#64748b",
                        fontWeight: 600,
                    }}
                >
                    {title}
                </Typography>

                <Typography
                    sx={{
                        fontSize: 25,
                        fontWeight: 800,
                        color,
                        lineHeight: 1.2,
                    }}
                >
                    {value}
                </Typography>

            </Box>

        </Paper>
    );
}

// ======================================================
// MAIN WORK AND BREAK REPORT
// ======================================================

export default function WorkBreakReports() {

    const toast = useToast();

    const [exporting, setExporting] =
        useState(false);

    const [exportProgress, setExportProgress] =
        useState(null);

    const [reportDate, setReportDate] =
        useState(todayIST);

    const [report, setReport] =
        useState(null);

    const [loading, setLoading] =
        useState(true);

    const [error, setError] =
        useState("");

    const [search, setSearch] =
        useState("");

    const [statusFilter, setStatusFilter] =
        useState("ALL");

    const [page, setPage] =
        useState(0);

    const [rowsPerPage, setRowsPerPage] =
        useState(10);

    const [reloadKey, setReloadKey] =
        useState(0);

    const [lastUpdated, setLastUpdated] =
        useState(null);

    const [selectedEmployee, setSelectedEmployee] =
        useState(null);

    useEffect(() => {
        setSelectedEmployee(null);
    }, [reportDate]);
    // ==================================================
    // LOAD DAILY REPORT
    // ==================================================

    useEffect(() => {

        let active = true;

        let requesting = false;

        setReport(null);
        setLastUpdated(null);
        setPage(0);
        setError("");
        setLoading(true);

        const loadReport = async (
            silent = false
        ) => {

            if (!active || requesting) return;

            requesting = true;

            if (!silent) {
                setLoading(true);
            }

            try {

                const data = await apiRequest(
                    `/work-time/reports/daily?date=${encodeURIComponent(
                        reportDate
                    )}`
                );

                if (
                    !data.success ||
                    !Array.isArray(data.employees)
                ) {

                    throw new Error(
                        data.message ||
                        "Unable to load work report."
                    );
                }

                if (!active) return;

                setReport(data);

                setLastUpdated(new Date());

                setError("");

            } catch (err) {

                if (active) {

                    setError(
                        err.message ||
                        "Unable to load report."
                    );
                }

            } finally {

                requesting = false;

                if (active) {
                    setLoading(false);
                }
            }
        };

        loadReport();

        // Automatically refresh today's report.
        // Historical reports do not poll continuously.

        const interval = setInterval(() => {

            if (
                reportDate === todayIST() &&
                document.visibilityState === "visible"
            ) {

                loadReport(true);
            }

        }, 30000);

        const handleVisibility = () => {

            if (
                document.visibilityState === "visible"
            ) {

                loadReport(true);
            }
        };

        document.addEventListener(
            "visibilitychange",
            handleVisibility
        );

        return () => {

            active = false;

            clearInterval(interval);

            document.removeEventListener(
                "visibilitychange",
                handleVisibility
            );
        };

    }, [reportDate, reloadKey]);

    // Prevent displaying records from a previously selected date.

    const currentReport =
        report?.reportDate === reportDate
            ? report
            : null;

    const employees =
        currentReport?.employees || [];

    const summary =
        currentReport?.summary || {};

    const hasExceededBreak = (employee) =>
        employee.hasExceededBreak === true ||
        Number(employee.exceededSeconds || 0) > 0 ||
        employee.status === "BREAK_EXCEEDED";

    // ==================================================
    // FILTER EMPLOYEES
    // ==================================================

    const filteredEmployees = employees.filter(
        (employee) => {

            const keyword =
                search.trim().toLowerCase();

            const searchableText = [
                employee.employeeName,
                employee.employeeCode,
                employee.teamLeadName,
            ]
                .join(" ")
                .toLowerCase();

            const matchesSearch =
                searchableText.includes(keyword);

            const matchesStatus =
                statusFilter === "ALL" ||
                (
                    statusFilter === "BREAK_EXCEEDED"
                        ? hasExceededBreak(employee)

                        : statusFilter === "ON_BREAK"
                            ? [
                                "ON_BREAK",
                                "BREAK_EXCEEDED",
                            ].includes(employee.status)

                            : employee.status === statusFilter
                );

            return matchesSearch && matchesStatus;
        }
    );

    const safePage = Math.min(
        page,
        Math.max(
            0,
            Math.ceil(
                filteredEmployees.length / rowsPerPage
            ) - 1
        )
    );

    const visibleEmployees =
        filteredEmployees.slice(
            safePage * rowsPerPage,
            (safePage + 1) * rowsPerPage
        );


    // ==================================================
    // DOWNLOAD WORK AND BREAK EXCEL REPORT
    // ==================================================

    const handleExcelDownload = async () => {

        if (exporting || loading) return;

        if (!currentReport || error) {

            toast.error(
                "Refresh the report before downloading."
            );

            return;
        }

        if (filteredEmployees.length === 0) {

            toast.info(
                "No employees available to export."
            );

            return;
        }

        setExporting(true);

        setExportProgress({
            completed: 0,
            total: filteredEmployees.length,
        });

        try {

            const count = await downloadWorkBreakReport({

                employees: filteredEmployees,

                reportDate,

                onProgress: setExportProgress,
            });

            toast.success(
                `Excel report downloaded for ${count} employees.`
            );

        } catch (err) {

            console.error(
                "Work Break Excel Export Error:",
                err
            );

            toast.error(
                err.message ||
                "Unable to download Excel report."
            );

        } finally {

            setExporting(false);

            setExportProgress(null);
        }
    };

    // ==================================================
    // REPORT SUMMARY CARDS
    // ==================================================

    const cards = [

        {
            title: "Total Employees",
            value: summary.totalEmployees ?? summary.totalIndexers ?? 0,
            icon: GroupsRoundedIcon,
            color: "#2563eb",
            background: "#dbeafe",
        },

        {
            title: "Working",
            value: summary.working || 0,
            icon: AccessTimeRoundedIcon,
            color: "#15803d",
            background: "#dcfce7",
        },

        {
            title: "On Break",
            value: summary.onBreak || 0,
            icon: CoffeeRoundedIcon,
            color: "#b45309",
            background: "#fef3c7",
        },

        {
            title: "Break Exceeded",
            value: summary.breakExceeded || 0,
            icon: WarningAmberRoundedIcon,
            color: "#dc2626",
            background: "#fee2e2",
        },

        {
            title: "Stopped",
            value: summary.stopped || 0,
            icon: StopCircleRoundedIcon,
            color: "#475569",
            background: "#e2e8f0",
        },

        {
            title: "Not Started",
            value: summary.notStarted || 0,
            icon: HourglassEmptyRoundedIcon,
            color: "#64748b",
            background: "#f1f5f9",
        },
    ];

    // ==================================================
    // TABLE COLUMNS
    // ==================================================

    const headers = [
        "Employee",
        "Employee ID",
        "Team Leader",
        "First Start",
        "Last Stop",
        "Gross Work",
        "Break Time",
        "Net Work",
        "Exceeded",
        "Status",
        "Action",
    ];
    // ==================================================
    // REPORT UI
    // ==================================================

    return (

        <Box
            sx={{
                width: "100%",
                minWidth: 0,
                pb: 3,
            }}
        >

            {/* PAGE HEADER */}

            <Typography
                sx={{
                    fontSize: 23,
                    fontWeight: 800,
                    color: "#10243e",
                }}
            >
                Work & Break Reports
            </Typography>

            <Typography
                sx={{
                    color: "#64748b",
                    fontSize: 13,
                    mt: 0.5,
                    mb: 2.5,
                }}
            >
                Monitor recorded working hours,
                break durations and exceeded break time.
                Break Exceeded includes active and completed exceeded breaks.
                All times are displayed in IST.
            </Typography>

            {/* SUMMARY CARDS */}

            <Box
                sx={{
                    display: "grid",

                    gridTemplateColumns: {
                        xs: "repeat(2, minmax(0, 1fr))",
                        md: "repeat(3, minmax(0, 1fr))",
                        xl: "repeat(6, minmax(0, 1fr))",
                    },

                    gap: 1.5,
                    mb: 2.5,
                }}
            >

                {cards.map((item) => (

                    <SummaryCard
                        key={item.title}
                        {...item}
                        value={
                            currentReport
                                ? item.value
                                : "—"
                        }
                    />

                ))}

            </Box>

            {/* FILTERS */}

            <Paper
                elevation={0}

                sx={{
                    p: 2,
                    mb: 2,
                    borderRadius: 2,
                    border: "1px solid #e2e8f0",
                }}
            >

                <Box
                    sx={{
                        display: "flex",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 1.5,
                    }}
                >

                    <TextField
                        label="Report Date"
                        type="date"
                        size="small"

                        value={reportDate}

                        onChange={(event) => {

                            if (event.target.value) {

                                setReportDate(
                                    event.target.value
                                );
                            }
                        }}

                        slotProps={{
                            inputLabel: {
                                shrink: true,
                            },
                            htmlInput: {
                                max: todayIST(),
                            },
                        }}

                        sx={{ minWidth: 170 }}
                    />

                    <TextField
                        size="small"
                        placeholder="Search employees..."

                        value={search}

                        onChange={(event) => {

                            setSearch(
                                event.target.value
                            );

                            setPage(0);
                        }}

                        sx={{
                            minWidth: 200,
                            flex: 1,
                        }}
                    />

                    <TextField
                        select
                        size="small"
                        label="Work Status"

                        value={statusFilter}

                        onChange={(event) => {

                            setStatusFilter(
                                event.target.value
                            );

                            setPage(0);
                        }}

                        sx={{ minWidth: 160 }}
                    >

                        <MenuItem value="ALL">
                            All Statuses
                        </MenuItem>

                        {Object.entries(STATUS).map(
                            ([key, item]) => (

                                <MenuItem
                                    key={key}
                                    value={key}
                                >
                                    {item.label}
                                </MenuItem>
                            )
                        )}

                    </TextField>

                    <Button
                        variant="outlined"

                        startIcon={
                            <RefreshRoundedIcon />
                        }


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


                    {/* DOWNLOAD EXCEL REPORT */}

                    <Button
                        variant="contained"

                        startIcon={
                            <FileDownloadRoundedIcon />
                        }

                        disabled={
                            exporting ||
                            loading ||
                            Boolean(error) ||
                            filteredEmployees.length === 0
                        }

                        onClick={handleExcelDownload}

                        sx={{
                            bgcolor: "#16834A",
                            color: "#fff",
                            textTransform: "none",
                            borderRadius: 2,
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                            boxShadow: "none",

                            "&:hover": {
                                bgcolor: "#116B3B",
                                boxShadow: "none",
                            },
                        }}
                    >
                        {exporting
                            ? "Downloading..."
                            : "Download Excel"}
                    </Button>

                </Box>

                <Typography
                    sx={{
                        mt: 1.5,
                        fontSize: 11,
                        color: "#64748b",
                    }}
                >
                    {reportDate === todayIST()
                        ? "Auto-refresh: every 30 seconds"
                        : "Historical shift-date report"}

                    {lastUpdated &&
                        ` • Last updated: ${formatIST(
                            lastUpdated
                        )}`}
                </Typography>
                {exporting && exportProgress && (

                    <Box sx={{ mt: 2 }}>

                        <Typography
                            fontSize={12}
                            color="text.secondary"
                            sx={{ mb: 0.7 }}
                        >
                            Preparing employee records:
                            {" "}
                            {exportProgress.completed}
                            {" / "}
                            {exportProgress.total}
                        </Typography>

                        <LinearProgress

                            variant="determinate"

                            value={
                                exportProgress.total > 0
                                    ? (
                                        exportProgress.completed /
                                        exportProgress.total
                                    ) * 100
                                    : 0
                            }

                            sx={{
                                height: 6,
                                borderRadius: 4,
                            }}
                        />

                    </Box>

                )}
            </Paper>

            {error && (

                <Alert
                    severity="error"
                    sx={{ mb: 2 }}
                >
                    {error}
                    {currentReport &&
                        " Showing the last successfully loaded report."}
                </Alert>

            )}

            {/* EMPLOYEE REPORT TABLE */}

            <Paper
                elevation={0}

                sx={{
                    border: "1px solid #e2e8f0",
                    borderRadius: 2,
                    overflow: "hidden",
                }}
            >

                <Box
                    sx={{
                        p: 2,

                        display: "flex",
                        alignItems: "center",
                        justifyContent:
                            "space-between",
                    }}
                >

                    <Typography fontWeight={700}>
                        Employee Work Summary
                    </Typography>

                    <Chip
                        size="small"

                        label={`${filteredEmployees.length} Employees`}
                    />

                </Box>

                {loading && <LinearProgress />}

                <TableContainer>

                    <Table
                        size="small"

                        sx={{
                            minWidth: 1400,
                        }}
                    >

                        <TableHead>

                            <TableRow
                                sx={{
                                    bgcolor: "#f8fafc",
                                }}
                            >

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

                            {!loading &&
                                visibleEmployees.length === 0 && (

                                    <TableRow>

                                        <TableCell
                                            colSpan={headers.length}

                                            sx={{
                                                textAlign: "center",
                                                py: 4,
                                                color: "#64748b",
                                            }}
                                        >
                                            {error
                                                ? "Unable to load employees."
                                                : "No matching employees found."}
                                        </TableCell>

                                    </TableRow>
                                )}

                            {visibleEmployees.map(
                                (employee) => {

                                    const status =
                                        STATUS[employee.status] ||
                                        STATUS.NOT_STARTED;

                                    return (

                                        <TableRow
                                            key={employee.userId}
                                            hover
                                        >

                                            <TableCell
                                                sx={{
                                                    fontWeight: 700,
                                                    whiteSpace: "nowrap",
                                                }}
                                            >
                                                {employee.employeeName}
                                            </TableCell>

                                            <TableCell>
                                                {employee.employeeCode}
                                            </TableCell>

                                            <TableCell>
                                                {employee.teamLeadName ||
                                                    "—"}
                                            </TableCell>

                                            <TableCell>
                                                {formatIST(
                                                    employee.firstStartAtUtc
                                                )}
                                            </TableCell>

                                            <TableCell>
                                                {formatIST(
                                                    employee.lastStopAtUtc
                                                )}
                                            </TableCell>

                                            <TableCell>
                                                {formatDuration(
                                                    employee.grossWorkSeconds
                                                )}
                                            </TableCell>

                                            <TableCell>
                                                {formatDuration(
                                                    employee.totalBreakSeconds
                                                )}
                                            </TableCell>

                                            <TableCell
                                                sx={{
                                                    fontWeight: 800,
                                                    color: "#15803d",
                                                    fontVariantNumeric:
                                                        "tabular-nums",
                                                }}
                                            >
                                                {formatDuration(
                                                    employee.netWorkSeconds
                                                )}
                                            </TableCell>

                                            <TableCell
                                                sx={{
                                                    fontWeight: 700,

                                                    color:
                                                        employee.exceededSeconds > 0
                                                            ? "#dc2626"
                                                            : "#64748b",
                                                }}
                                            >
                                                {formatDuration(
                                                    employee.exceededSeconds
                                                )}
                                            </TableCell>


                                            <TableCell>

                                                <Chip
                                                    size="small"
                                                    label={status.label}
                                                    sx={{
                                                        bgcolor: status.background,
                                                        color: status.color,
                                                        fontWeight: 700,
                                                        fontSize: 11,
                                                    }}
                                                />

                                                {hasExceededBreak(employee) &&
                                                    employee.status !== "BREAK_EXCEEDED" && (

                                                        <Box sx={{ mt: 0.5 }}>
                                                            <Chip
                                                                size="small"
                                                                label="Break Exceeded"
                                                                sx={{
                                                                    bgcolor: STATUS.BREAK_EXCEEDED.background,
                                                                    color: STATUS.BREAK_EXCEEDED.color,
                                                                    fontWeight: 700,
                                                                    fontSize: 11,
                                                                }}
                                                            />
                                                        </Box>

                                                    )}

                                                {employee.activeBreakName && (

                                                    <Typography
                                                        sx={{
                                                            fontSize: 11,
                                                            mt: 0.5,
                                                            color: "#64748b",
                                                        }}
                                                    >
                                                        {employee.activeBreakName}
                                                    </Typography>

                                                )}

                                            </TableCell>

                                            {/* VIEW DETAILS BUTTON */}

                                            <TableCell>

                                                <Button
                                                    variant="outlined"
                                                    size="small"
                                                    startIcon={<VisibilityRoundedIcon />}

                                                    onClick={() =>
                                                        setSelectedEmployee(employee)
                                                    }

                                                    sx={{
                                                        textTransform: "none",
                                                        fontSize: 11,
                                                        fontWeight: 600,
                                                        borderRadius: 1.5,
                                                        whiteSpace: "nowrap",
                                                    }}
                                                >
                                                    View Details
                                                </Button>

                                            </TableCell>


                                        </TableRow>
                                    );
                                }
                            )}

                        </TableBody>

                    </Table>

                </TableContainer>

                {/* PAGINATION */}

                <TablePagination

                    component="div"

                    count={
                        filteredEmployees.length
                    }

                    page={safePage}

                    rowsPerPage={rowsPerPage}

                    rowsPerPageOptions={[
                        5, 10, 25, 50, 100,
                    ]}

                    onPageChange={(_, nextPage) =>
                        setPage(nextPage)
                    }

                    onRowsPerPageChange={(event) => {

                        setRowsPerPage(
                            Number(event.target.value)
                        );

                        setPage(0);
                    }}

                />

            </Paper>

            {/* EMPLOYEE WORK AND BREAK HISTORY */}

            {selectedEmployee && (

                <EmployeeWorkHistoryDialog

                    key={`${selectedEmployee.userId}-${reportDate}`}

                    employee={selectedEmployee}

                    reportDate={reportDate}

                    onClose={() =>
                        setSelectedEmployee(null)
                    }

                />

            )}

        </Box>
    );
}

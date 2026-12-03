
import { useEffect, useState, useCallback } from "react";

import {
    Box,
    Paper,
    Typography,
    Button,
    Stack,
    TextField,
    MenuItem,
    Chip,
    Alert,
    CircularProgress,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TablePagination,
    IconButton,
    Tooltip,
    Checkbox,
    FormControlLabel,
    InputAdornment,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    DialogContentText,
} from "@mui/material";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import PeopleAltRoundedIcon from "@mui/icons-material/PeopleAltRounded";
import NotificationsActiveRoundedIcon from "@mui/icons-material/NotificationsActiveRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import CancelRoundedIcon from "@mui/icons-material/CancelRounded";
import PendingActionsRoundedIcon from "@mui/icons-material/PendingActionsRounded";
import FactCheckRoundedIcon from "@mui/icons-material/FactCheckRounded";
import AssignmentTurnedInRoundedIcon from "@mui/icons-material/AssignmentTurnedInRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import RateReviewRoundedIcon from "@mui/icons-material/RateReviewRounded";
import FileDownloadRoundedIcon from "@mui/icons-material/FileDownloadRounded";

import apiRequest, { apiDownload } from "../../lib/api.js";
import CandidateDetailsDialog from "../../components/recruitment/CandidateDetailsDialog.jsx";
import CandidateResumeViewer from "../../components/recruitment/CandidateResumeViewer.jsx";
import InterviewFeedbackDialog from "../../components/recruitment/InterviewFeedbackDialog.jsx";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
// ======================================================
// CANDIDATE STATUS CONFIGURATION
// ======================================================

const STATUS_CONFIG = {
    NEW: {
        label: "New",
        color: "#1d4ed8",
        background: "#dbeafe",
    },
    UNDER_REVIEW: {
        label: "Under Review",
        color: "#92400e",
        background: "#fef3c7",
    },
    SHORTLISTED: {
        label: "Shortlisted",
        color: "#6d28d9",
        background: "#ede9fe",
    },
    INTERVIEWED: {
        label: "Interviewed",
        color: "#0369a1",
        background: "#e0f2fe",
    },
    SELECTED: {
        label: "Selected",
        color: "#166534",
        background: "#dcfce7",
    },
    REJECTED: {
        label: "Rejected",
        color: "#991b1b",
        background: "#fee2e2",
    },
    ON_HOLD: {
        label: "On Hold",
        color: "#854d0e",
        background: "#fef9c3",
    },
};

// ======================================================
// CANDIDATE STATUS CHIP
// ======================================================

function CandidateStatus({ status }) {
    const current = STATUS_CONFIG[status] || {
        label: status || "Unknown",
        color: "#475569",
        background: "#f1f5f9",
    };

    return (
        <Chip
            label={current.label}
            size="small"
            sx={{
                bgcolor: `${current.background} !important`,
                color: `${current.color} !important`,
                fontWeight: 700,
                fontSize: 12,
                height: 28,
                borderRadius: "8px",

                "& .MuiChip-label": {
                    color: current.color,
                },
            }}
        />
    );
}

// ======================================================
// SUMMARY CARD
// ======================================================

function SummaryCard({
    title,
    value,
    icon: Icon,
    color,
    active,
    onClick,
}) {
    return (
        <Paper
            component="button"
            type="button"
            elevation={0}
            onClick={onClick}
            aria-pressed={active}
            sx={{
                p: 2,
                width: "100%",
                textAlign: "left",
                color: "text.primary",
                fontFamily: "inherit",
                borderRadius: 3,
                border: active
                    ? `2px solid ${color}`
                    : "1px solid",
                borderColor: active ? color : "divider",
                cursor: "pointer",
                transition: "all 0.2s ease",

                "&:hover": {
                    borderColor: color,
                    transform: "translateY(-2px)",
                    boxShadow: "0 5px 15px rgba(0,0,0,0.06)",
                },
            }}
        >
            <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                spacing={1}
            >
                <Box>
                    <Typography
                        variant="body2"
                        sx={{
                            color: "text.secondary",
                            fontWeight: 600,
                        }}
                    >
                        {title}
                    </Typography>

                    <Typography
                        variant="h4"
                        sx={{
                            mt: 0.8,
                            fontWeight: 800,
                            color: "text.primary",
                        }}
                    >
                        {Number(value || 0)}
                    </Typography>
                </Box>

                <Box
                    sx={{
                        width: 44,
                        height: 44,
                        borderRadius: 2,
                        bgcolor: `${color}15`,
                        color,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                    }}
                >
                    <Icon />
                </Box>
            </Stack>
        </Paper>
    );
}

// ======================================================
// FORMAT SUBMISSION DATE
// ======================================================

function formatDateTime(value) {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return String(value);
    }

    return date.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });
}

// ======================================================
// MAIN CANDIDATE MANAGEMENT PAGE
// ======================================================

export default function RecruitmentCandidates({
    formId = null,
    onBack,
}) {
    const [applications, setApplications] = useState([]);
    const [forms, setForms] = useState([]);
    const [summary, setSummary] = useState({});

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [formError, setFormError] = useState("");

    const [selectedForm, setSelectedForm] = useState(
        formId ? String(formId) : "ALL"
    );

    const [status, setStatus] = useState("ALL");

    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] =
        useState("");

    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    const [unreadOnly, setUnreadOnly] = useState(false);

    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(20);
    const [total, setTotal] = useState(0);

    const [refreshKey, setRefreshKey] = useState(0);

    const [exportLoading, setExportLoading] = useState(false);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

    const [selectedDeleteCandidate, setSelectedDeleteCandidate] =
        useState(null);

    const [deleteLoading, setDeleteLoading] = useState(false);

    const [deleteError, setDeleteError] = useState("");

    const [detailsDialogOpen, setDetailsDialogOpen] = useState(false);

    const [selectedApplicationId, setSelectedApplicationId] =
        useState(null);

    const [resumeViewerOpen, setResumeViewerOpen] =
        useState(false);

    const [selectedResume, setSelectedResume] =
        useState(null);

    const [resumeApplicationId, setResumeApplicationId] =
        useState(null);

    const [interviewDialogOpen, setInterviewDialogOpen] =
        useState(false);

    const [interviewApplicationId, setInterviewApplicationId] =
        useState(null);

    const [detailsRefreshKey, setDetailsRefreshKey] =
        useState(0);

    const [successMessage, setSuccessMessage] =
        useState("");
    // ==================================================
    // LOAD RECRUITMENT FORMS
    // ==================================================

    useEffect(() => {
        let active = true;

        const loadForms = async () => {
            try {
                setFormError("");

                const data = await apiRequest(
                    "/recruitment/forms"
                );

                if (!data.success) {
                    throw new Error(
                        data.message ||
                        "Unable to load recruitment forms."
                    );
                }

                if (active) {
                    setForms(
                        Array.isArray(data.forms)
                            ? data.forms
                            : []
                    );
                }

            } catch (err) {
                if (active) {
                    setFormError(
                        err.message ||
                        "Unable to load recruitment forms."
                    );
                }
            }
        };

        loadForms();

        return () => {
            active = false;
        };
    }, [refreshKey]);

    // ==================================================
    // DEBOUNCE SEARCH
    // ==================================================

    useEffect(() => {
        const timeout = setTimeout(() => {
            setPage(0);
            setDebouncedSearch(search.trim());
        }, 400);

        return () => clearTimeout(timeout);
    }, [search]);

    // ==================================================
    // LOAD CANDIDATE APPLICATIONS
    // ==================================================

    useEffect(() => {
        let active = true;

        const loadApplications = async () => {
            setLoading(true);
            setError("");

            try {
                if (
                    fromDate &&
                    toDate &&
                    fromDate > toDate
                ) {
                    throw new Error(
                        "From date cannot be after To date."
                    );
                }

                const params = new URLSearchParams();

                params.set("page", String(page + 1));
                params.set("limit", String(rowsPerPage));

                if (selectedForm !== "ALL") {
                    params.set("form_id", selectedForm);
                }

                if (status !== "ALL") {
                    params.set("status", status);
                }

                if (debouncedSearch) {
                    params.set("search", debouncedSearch);
                }

                if (fromDate) {
                    params.set("from_date", fromDate);
                }

                if (toDate) {
                    params.set("to_date", toDate);
                }

                if (unreadOnly) {
                    params.set("unread_only", "true");
                }

                const data = await apiRequest(
                    `/recruitment/applications?${params.toString()}`
                );

                if (!data.success) {
                    throw new Error(
                        data.message ||
                        "Unable to load candidates."
                    );
                }

                if (!active) return;

                setApplications(
                    Array.isArray(data.applications)
                        ? data.applications
                        : []
                );

                setSummary(data.summary || {});

                const totalCount = Number(
                    data.pagination?.total || 0
                );

                setTotal(totalCount);

                const lastPage = Math.max(
                    0,
                    Math.ceil(totalCount / rowsPerPage) - 1
                );

                if (page > lastPage) {
                    setPage(lastPage);
                }

            } catch (err) {
                if (!active) return;

                setApplications([]);
                setTotal(0);
                setSummary({});

                setError(
                    err.message ||
                    "Unable to retrieve candidates."
                );

            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        };

        loadApplications();

        return () => {
            active = false;
        };

    }, [
        selectedForm,
        status,
        debouncedSearch,
        fromDate,
        toDate,
        unreadOnly,
        page,
        rowsPerPage,
        refreshKey,
    ]);

    // ==================================================
    // FILTER HANDLERS
    // ==================================================

    const handleStatusFilter = (value) => {
        setStatus(value);
        setPage(0);
    };

    const handleClearFilters = () => {
        setSelectedForm(formId ? String(formId) : "ALL");
        setStatus("ALL");
        setSearch("");
        setDebouncedSearch("");
        setFromDate("");
        setToDate("");
        setUnreadOnly(false);
        setPage(0);
    };

    const handleRefresh = useCallback(() => {
        setRefreshKey((previous) => previous + 1);

        // Immediately refresh sidebar notification badges.
        window.dispatchEvent(
            new Event("prodtrack-sidebar-badges-updated")
        );
    }, []);

    // ======================================================
    // OPEN DELETE CANDIDATE DIALOG
    // ======================================================

    const handleOpenDeleteDialog = (candidate) => {
        console.log("Delete button clicked");

        if (!candidate?.application_id) {
            console.error("Candidate ID is missing");
            return;
        }

        setSelectedDeleteCandidate(candidate);
        setDeleteError("");
        setDeleteDialogOpen(true);
    };

    // ======================================================
    // CLOSE DELETE CANDIDATE DIALOG
    // ======================================================

    const handleCloseDeleteDialog = () => {
        if (deleteLoading) return;

        setDeleteDialogOpen(false);
        setSelectedDeleteCandidate(null);
        setDeleteError("");
    };


    // ======================================================
    // CONFIRM AND DELETE CANDIDATE
    // ======================================================

    const handleDeleteCandidate = async () => {
        if (
            deleteLoading ||
            !selectedDeleteCandidate?.application_id
        ) {
            return;
        }

        setDeleteLoading(true);
        setDeleteError("");
        setSuccessMessage("");

        try {
            const applicationId =
                selectedDeleteCandidate.application_id;

            const response = await apiRequest(
                `/recruitment/applications/${applicationId}`,
                {
                    method: "DELETE",
                }
            );

            if (!response?.success) {
                throw new Error(
                    response?.message ||
                    "Unable to delete candidate."
                );
            }

            // Close confirmation dialog.

            setDeleteDialogOpen(false);
            setSelectedDeleteCandidate(null);

            // Display success message.

            setSuccessMessage(
                response.file_cleanup_pending
                    ? "Candidate deleted successfully. Remaining documents are queued for secure removal."
                    : "Candidate deleted successfully."
            );

            // Return to previous page if the last
            // candidate on the current page is deleted.

            if (applications.length === 1 && page > 0) {
                setPage((previous) =>
                    Math.max(0, previous - 1)
                );
            }

            // Refresh candidate list, summary cards
            // and recruitment notification badge.

            handleRefresh();

        } catch (error) {
            setDeleteError(
                error.message ||
                "Failed to delete candidate application."
            );

        } finally {
            setDeleteLoading(false);
        }
    };



    // ======================================================
    // EXPORT CANDIDATES TO EXCEL
    // ======================================================

    const handleExportExcel = async () => {
        if (exportLoading) return;

        setExportLoading(true);
        setError("");
        setSuccessMessage("");

        try {
            const params = new URLSearchParams();

            // Recruitment form filter.

            if (selectedForm !== "ALL") {
                params.set("form_id", selectedForm);
            }

            // Candidate status filter.

            if (status !== "ALL") {
                params.set("status", status);
            }

            // Candidate search filter.

            if (search.trim()) {
                params.set("search", search.trim());
            }

            // Date range validation.

            if (
                fromDate &&
                toDate &&
                fromDate > toDate
            ) {
                throw new Error(
                    "From Date cannot be after To Date."
                );
            }

            if (fromDate) {
                params.set("from_date", fromDate);
            }

            if (toDate) {
                params.set("to_date", toDate);
            }

            // Unread applications filter.

            if (unreadOnly) {
                params.set("unread_only", "true");
            }

            // Generate export endpoint.

            const queryString = params.toString();

            const endpoint =
                "/recruitment/applications/export" +
                (queryString ? `?${queryString}` : "");

            // Download Excel file using authenticated API.

            const blob = await apiDownload(endpoint);

            if (!(blob instanceof Blob) || blob.size === 0) {
                throw new Error(
                    "The Excel report is empty."
                );
            }

            // Generate current IST date.

            const dateParts = new Intl.DateTimeFormat(
                "en-CA",
                {
                    timeZone: "Asia/Kolkata",
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                }
            ).formatToParts(new Date());

            const year = dateParts.find(
                (part) => part.type === "year"
            ).value;

            const month = dateParts.find(
                (part) => part.type === "month"
            ).value;

            const day = dateParts.find(
                (part) => part.type === "day"
            ).value;

            const filename =
                `Recruitment_Candidates_${year}-${month}-${day}.xlsx`;

            // Trigger Excel download.

            const url = URL.createObjectURL(blob);

            const link = document.createElement("a");

            link.href = url;
            link.download = filename;

            document.body.appendChild(link);

            try {
                link.click();
            } finally {
                link.remove();

                setTimeout(() => {
                    URL.revokeObjectURL(url);
                }, 1000);
            }

            setSuccessMessage(
                "Candidate Excel report downloaded successfully."
            );

        } catch (err) {
            console.error(
                "Recruitment Excel export error:",
                err
            );

            setError(
                err.message ||
                "Unable to export candidate applications."
            );

        } finally {
            setExportLoading(false);
        }
    };


    // ======================================================
    // OPEN CANDIDATE DETAILS
    // ======================================================

    const handleViewCandidate = (applicationId) => {
        setSelectedApplicationId(applicationId);
        setDetailsDialogOpen(true);
    };

    // ======================================================
    // CLOSE CANDIDATE DETAILS
    // ======================================================

    const handleCloseCandidateDetails = () => {
        setDetailsDialogOpen(false);
        setSelectedApplicationId(null);
    };

    // ======================================================
    // OPEN CANDIDATE RESUME VIEWER
    // ======================================================

    const handleViewResume = (applicationId, document) => {
        setResumeApplicationId(applicationId);
        setSelectedResume(document);
        setResumeViewerOpen(true);
    };

    // ======================================================
    // CLOSE CANDIDATE RESUME VIEWER
    // ======================================================

    const handleCloseResumeViewer = () => {
        setResumeViewerOpen(false);
        setSelectedResume(null);
        setResumeApplicationId(null);
    };
    // ======================================================
    // OPEN HR INTERVIEW FEEDBACK
    // ======================================================

    const handleOpenInterview = (applicationId) => {
        setSuccessMessage("");
        setInterviewApplicationId(applicationId);
        setInterviewDialogOpen(true);
    };

    // ======================================================
    // CLOSE HR INTERVIEW FEEDBACK
    // ======================================================

    const handleCloseInterview = () => {
        setInterviewDialogOpen(false);
        setInterviewApplicationId(null);
    };

    // ======================================================
    // REFRESH AFTER SAVING INTERVIEW FEEDBACK
    // ======================================================

    const handleInterviewSaved = (response) => {
        setSuccessMessage(
            response?.message ||
            "HR interview feedback saved successfully."
        );

        handleRefresh();

        setDetailsRefreshKey((previous) => previous + 1);
    };
    // ==================================================
    // SUMMARY CARD CONFIGURATION
    // ==================================================

    const summaryCards = [
        {
            title: "Total Candidates",
            value: summary.total_candidates,
            icon: PeopleAltRoundedIcon,
            color: "#2563eb",
            status: "ALL",
        },
        {
            title: "New Applications",
            value: summary.new_applications,
            icon: NotificationsActiveRoundedIcon,
            color: "#ea580c",
            status: "NEW",
        },
        {
            title: "Under Review",
            value: summary.under_review,
            icon: VisibilityRoundedIcon,
            color: "#0891b2",
            status: "UNDER_REVIEW",
        },
        {
            title: "Shortlisted",
            value: summary.shortlisted,
            icon: FactCheckRoundedIcon,
            color: "#7c3aed",
            status: "SHORTLISTED",
        },
        {
            title: "Interviewed",
            value: summary.interviewed,
            icon: AssignmentTurnedInRoundedIcon,
            color: "#0284c7",
            status: "INTERVIEWED",
        },
        {
            title: "Selected",
            value: summary.selected,
            icon: CheckCircleRoundedIcon,
            color: "#16a34a",
            status: "SELECTED",
        },
        {
            title: "Rejected",
            value: summary.rejected,
            icon: CancelRoundedIcon,
            color: "#dc2626",
            status: "REJECTED",
        },
        {
            title: "On Hold",
            value: summary.on_hold,
            icon: PendingActionsRoundedIcon,
            color: "#ca8a04",
            status: "ON_HOLD",
        },
    ];

    // ==================================================
    // PAGE UI
    // ==================================================

    return (
        <Box
            sx={{
                p: { xs: 2, md: 3 },
                width: "100%",
                boxSizing: "border-box",
            }}
        >
            {/* PAGE HEADER */}

            <Stack
                direction={{ xs: "column", sm: "row" }}
                justifyContent="space-between"
                alignItems={{
                    xs: "flex-start",
                    sm: "center",
                }}
                spacing={2}
                sx={{ mb: 3 }}
            >
                <Box>
                    <Stack
                        direction="row"
                        alignItems="center"
                        spacing={1}
                    >
                        <IconButton
                            onClick={onBack}
                            aria-label="Back to recruitment"
                            sx={{ color: "primary.main" }}
                        >
                            <ArrowBackRoundedIcon />
                        </IconButton>

                        <Typography
                            variant="h5"
                            fontWeight={800}
                        >
                            Candidate Management
                        </Typography>
                    </Stack>

                    <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{ mt: 0.5 }}
                    >
                        Manage candidate applications,
                        resumes and HR interview feedback.
                    </Typography>
                </Box>

                <Stack
                    direction="row"
                    spacing={1}
                    flexWrap="wrap"
                >
                    {/* REFRESH BUTTON */}

                    <Button
                        variant="outlined"
                        startIcon={<RefreshRoundedIcon />}
                        onClick={handleRefresh}
                        disabled={loading}
                        sx={{
                            textTransform: "none",
                            borderRadius: 2,
                        }}
                    >
                        Refresh
                    </Button>

                    {/* EXPORT EXCEL BUTTON */}

                    <Button
                        variant="contained"
                        startIcon={
                            exportLoading ? (
                                <CircularProgress
                                    size={18}
                                    color="inherit"
                                />
                            ) : (
                                <FileDownloadRoundedIcon />
                            )
                        }
                        onClick={handleExportExcel}
                        disabled={
                            loading ||
                            exportLoading ||
                            total === 0 ||
                            search.trim() !== debouncedSearch
                        }
                        sx={{
                            textTransform: "none",
                            borderRadius: 2,
                            bgcolor: "#15803d",
                            color: "#ffffff",

                            "&:hover": {
                                bgcolor: "#166534",
                            },
                        }}
                    >
                        {exportLoading
                            ? "Exporting..."
                            : "Export Excel"}
                    </Button>
                </Stack>
            </Stack>

            {/* ERROR MESSAGE */}

            {successMessage && (
                <Alert
                    severity="success"
                    onClose={() => setSuccessMessage("")}
                    sx={{ mb: 2 }}
                >
                    {successMessage}
                </Alert>
            )}
            {error && (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {error}
                </Alert>
            )}

            {formError && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                    {formError}
                </Alert>
            )}

            {/* SUMMARY CARDS */}

            <Box
                sx={{
                    display: "grid",
                    gridTemplateColumns: {
                        xs: "repeat(2, minmax(0, 1fr))",
                        md: "repeat(4, minmax(0, 1fr))",
                    },
                    gap: 2,
                    mb: 3,
                }}
            >
                {summaryCards.map((card) => (
                    <SummaryCard
                        key={card.status}
                        title={card.title}
                        value={card.value}
                        icon={card.icon}
                        color={card.color}
                        active={status === card.status}
                        onClick={() =>
                            handleStatusFilter(card.status)
                        }
                    />
                ))}
            </Box>

            {/* SEARCH AND FILTERS */}

            <Paper
                elevation={0}
                sx={{
                    p: 2.5,
                    borderRadius: 3,
                    border: "1px solid",
                    borderColor: "divider",
                    mb: 3,
                }}
            >
                <Typography
                    fontWeight={700}
                    sx={{ mb: 2 }}
                >
                    Search & Filters
                </Typography>

                <Box
                    sx={{
                        display: "grid",
                        gridTemplateColumns: {
                            xs: "1fr",
                            sm: "repeat(2, minmax(0, 1fr))",
                            lg: "2fr 1.5fr 1fr 1fr 1fr",
                        },
                        gap: 2,
                    }}
                >
                    {/* SEARCH */}

                    <TextField
                        fullWidth
                        size="small"
                        placeholder="Search candidates..."
                        value={search}
                        onChange={(event) =>
                            setSearch(event.target.value)
                        }
                        inputProps={{
                            "aria-label": "Search candidates",
                        }}
                        InputProps={{
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchRoundedIcon
                                        fontSize="small"
                                    />
                                </InputAdornment>
                            ),
                        }}
                    />

                    {/* RECRUITMENT FORM FILTER */}

                    <TextField
                        select
                        fullWidth
                        size="small"
                        label="Recruitment Form"
                        value={
                            selectedForm === "ALL" ||
                                forms.some(
                                    (form) =>
                                        String(form.form_id) ===
                                        selectedForm
                                )
                                ? selectedForm
                                : ""
                        }
                        onChange={(event) => {
                            setSelectedForm(event.target.value);
                            setPage(0);
                        }}
                    >
                        <MenuItem value="ALL">
                            All Forms
                        </MenuItem>

                        {forms.map((form) => (
                            <MenuItem
                                key={form.form_id}
                                value={String(form.form_id)}
                            >
                                {form.title}
                            </MenuItem>
                        ))}
                    </TextField>

                    {/* STATUS FILTER */}

                    <TextField
                        select
                        fullWidth
                        size="small"
                        label="Status"
                        value={status}
                        onChange={(event) =>
                            handleStatusFilter(
                                event.target.value
                            )
                        }
                    >
                        <MenuItem value="ALL">
                            All Status
                        </MenuItem>

                        {Object.entries(STATUS_CONFIG).map(
                            ([key, value]) => (
                                <MenuItem
                                    key={key}
                                    value={key}
                                >
                                    {value.label}
                                </MenuItem>
                            )
                        )}
                    </TextField>

                    {/* FROM DATE */}

                    <TextField
                        fullWidth
                        size="small"
                        type="date"
                        label="From Date"
                        variant="outlined"
                        value={fromDate}
                        slotProps={{
                            inputLabel: {
                                shrink: true,
                            },
                        }}
                        onChange={(event) => {
                            setFromDate(event.target.value);
                            setPage(0);
                        }}
                    />

                    {/* TO DATE */}

                    <TextField
                        fullWidth
                        size="small"
                        type="date"
                        label="To Date"
                        variant="outlined"
                        value={toDate}
                        slotProps={{
                            inputLabel: {
                                shrink: true,
                            },
                        }}
                        onChange={(event) => {
                            setToDate(event.target.value);
                            setPage(0);
                        }}
                    />
                </Box>

                <Stack
                    direction={{
                        xs: "column",
                        sm: "row",
                    }}
                    alignItems={{
                        xs: "flex-start",
                        sm: "center",
                    }}
                    justifyContent="space-between"
                    sx={{ mt: 1.5 }}
                >
                    <FormControlLabel
                        control={
                            <Checkbox
                                checked={unreadOnly}
                                onChange={(event) => {
                                    setUnreadOnly(
                                        event.target.checked
                                    );
                                    setPage(0);
                                }}
                            />
                        }
                        label={`Unread Applications Only (${Number(
                            summary.unread_applications || 0
                        )})`}
                    />

                    <Button
                        onClick={handleClearFilters}
                        sx={{
                            textTransform: "none",
                        }}
                    >
                        Clear Filters
                    </Button>
                </Stack>
            </Paper>

            {/* CANDIDATE TABLE */}

            <Paper
                elevation={0}
                sx={{
                    borderRadius: 3,
                    border: "1px solid",
                    borderColor: "divider",
                    overflow: "hidden",
                }}
            >
                <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    sx={{ p: 2 }}
                >
                    <Typography
                        variant="h6"
                        fontWeight={700}
                    >
                        Candidate Applications
                    </Typography>

                    <Chip
                        label={`${total} Candidates`}
                        size="small"
                        color="primary"
                    />
                </Stack>

                <TableContainer>
                    <Table sx={{ minWidth: 1100 }}>

                        {/* TABLE HEAD */}

                        <TableHead>
                            <TableRow
                                sx={{
                                    bgcolor: "action.hover",
                                }}
                            >
                                {[
                                    "Sr. No.",
                                    "Candidate Name",
                                    "Email",
                                    "Mobile Number",
                                    "Recruitment Form",
                                    "Applied On",
                                    "Status",
                                    "Resume",
                                    "Interview",
                                    "Actions",
                                ].map((heading) => (
                                    <TableCell
                                        key={heading}
                                        sx={{
                                            fontWeight: 700,
                                            whiteSpace: "nowrap",
                                        }}
                                    >
                                        {heading}
                                    </TableCell>
                                ))}
                            </TableRow>
                        </TableHead>

                        {/* TABLE BODY */}

                        <TableBody>
                            {loading ? (
                                <TableRow>
                                    <TableCell
                                        colSpan={10}
                                        align="center"
                                        sx={{ py: 7 }}
                                    >
                                        <CircularProgress
                                            size={30}
                                        />

                                        <Typography
                                            variant="body2"
                                            sx={{ mt: 1.5 }}
                                        >
                                            Loading candidates...
                                        </Typography>
                                    </TableCell>
                                </TableRow>

                            ) : applications.length === 0 ? (

                                <TableRow>
                                    <TableCell
                                        colSpan={10}
                                        align="center"
                                        sx={{ py: 7 }}
                                    >
                                        <PeopleAltRoundedIcon
                                            sx={{
                                                fontSize: 45,
                                                color: "text.secondary",
                                                mb: 1,
                                            }}
                                        />

                                        <Typography
                                            color="text.secondary"
                                        >
                                            No candidate applications found.
                                        </Typography>
                                    </TableCell>
                                </TableRow>

                            ) : (

                                applications.map(
                                    (candidate, index) => (
                                        <TableRow
                                            key={candidate.application_id}
                                            hover
                                            sx={{
                                                bgcolor:
                                                    Number(
                                                        candidate.is_read
                                                    ) === 0
                                                        ? "rgba(37,99,235,0.035)"
                                                        : "transparent",

                                                "& td": {
                                                    borderBottom:
                                                        "1px solid",
                                                    borderColor: "divider",
                                                },
                                            }}
                                        >
                                            {/* SERIAL NUMBER */}

                                            <TableCell>
                                                {page * rowsPerPage +
                                                    index +
                                                    1}
                                            </TableCell>

                                            {/* CANDIDATE NAME */}

                                            <TableCell>
                                                <Stack
                                                    direction="row"
                                                    alignItems="center"
                                                    spacing={1}
                                                >
                                                    {Number(
                                                        candidate.is_read
                                                    ) === 0 && (
                                                            <Tooltip title="Unread application">
                                                                <Box
                                                                    sx={{
                                                                        width: 8,
                                                                        height: 8,
                                                                        bgcolor: "#2563eb",
                                                                        borderRadius: "50%",
                                                                        flexShrink: 0,
                                                                    }}
                                                                />
                                                            </Tooltip>
                                                        )}

                                                    <Box>
                                                        <Typography
                                                            fontWeight={700}
                                                            variant="body2"
                                                        >
                                                            {candidate.candidate_name}
                                                        </Typography>

                                                        <Typography
                                                            variant="caption"
                                                            color="text.secondary"
                                                            sx={{
                                                                overflowWrap: "anywhere",
                                                            }}
                                                        >
                                                            {candidate.application_ref}
                                                        </Typography>
                                                    </Box>
                                                </Stack>
                                            </TableCell>

                                            {/* EMAIL */}

                                            <TableCell>
                                                {candidate.email || "—"}
                                            </TableCell>

                                            {/* MOBILE NUMBER */}

                                            <TableCell
                                                sx={{
                                                    whiteSpace: "nowrap",
                                                }}
                                            >
                                                {candidate.mobile_number || "—"}
                                            </TableCell>

                                            {/* FORM NAME */}

                                            <TableCell>
                                                <Typography
                                                    variant="body2"
                                                    fontWeight={500}
                                                >
                                                    {candidate.form_title}
                                                </Typography>
                                            </TableCell>

                                            {/* APPLIED DATE */}

                                            <TableCell
                                                sx={{
                                                    whiteSpace: "nowrap",
                                                }}
                                            >
                                                {formatDateTime(
                                                    candidate.submitted_at
                                                )}
                                            </TableCell>

                                            {/* CANDIDATE STATUS */}

                                            <TableCell>
                                                <CandidateStatus
                                                    status={candidate.status}
                                                />
                                            </TableCell>

                                            {/* RESUME STATUS */}

                                            <TableCell>
                                                {Number(candidate.file_count) > 0 ? (
                                                    <Chip
                                                        icon={
                                                            <DescriptionRoundedIcon />
                                                        }
                                                        label="Available"
                                                        size="small"
                                                        sx={{
                                                            bgcolor: "#dcfce7",
                                                            color: "#166534",
                                                            fontWeight: 600,

                                                            "& .MuiChip-icon": {
                                                                color: "#166534",
                                                            },
                                                        }}
                                                    />
                                                ) : (
                                                    <Typography
                                                        variant="caption"
                                                        color="text.secondary"
                                                    >
                                                        Not uploaded
                                                    </Typography>
                                                )}
                                            </TableCell>

                                            {/* INTERVIEW STATUS */}

                                            <TableCell>
                                                <Chip
                                                    label={
                                                        Number(candidate.interview_count) > 0
                                                            ? "Recorded"
                                                            : "Pending"
                                                    }
                                                    size="small"
                                                    sx={{
                                                        fontWeight: 600,
                                                        bgcolor:
                                                            Number(candidate.interview_count) > 0
                                                                ? "#dcfce7"
                                                                : "#fef3c7",

                                                        color:
                                                            Number(candidate.interview_count) > 0
                                                                ? "#166534"
                                                                : "#92400e",
                                                    }}
                                                />
                                            </TableCell>

                                            {/* ACTIONS */}

                                            <TableCell>
                                                <Stack
                                                    direction="row"
                                                    spacing={0.5}
                                                >
                                                    <Tooltip title="View Candidate Details">
                                                        <IconButton
                                                            size="small"
                                                            aria-label="View candidate details"
                                                            sx={{
                                                                color: "#2563eb",
                                                            }}
                                                            onClick={() =>
                                                                handleViewCandidate(candidate.application_id)
                                                            }
                                                        >
                                                            <VisibilityRoundedIcon fontSize="small" />
                                                        </IconButton>
                                                    </Tooltip>

                                                    <Tooltip
                                                        title={
                                                            Number(candidate.interview_count) > 0
                                                                ? "Edit HR Interview Feedback"
                                                                : "Add HR Interview Feedback"
                                                        }
                                                    >
                                                        <IconButton
                                                            size="small"
                                                            aria-label="HR Interview Feedback"
                                                            sx={{
                                                                color:
                                                                    Number(candidate.interview_count) > 0
                                                                        ? "#16a34a"
                                                                        : "#7c3aed",
                                                            }}
                                                            onClick={() =>
                                                                handleOpenInterview(
                                                                    candidate.application_id
                                                                )
                                                            }
                                                        >
                                                            <RateReviewRoundedIcon fontSize="small" />
                                                        </IconButton>
                                                    </Tooltip>
                                                    <Tooltip title="Delete Candidate">
                                                        <IconButton
                                                            size="small"
                                                            color="error"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleOpenDeleteDialog(candidate);
                                                            }}
                                                            disabled={deleteLoading}
                                                            sx={{
                                                                border: "1px solid",
                                                                borderColor: "error.light",
                                                                borderRadius: "8px",
                                                                "&:hover": {
                                                                    backgroundColor: "error.light",
                                                                    color: "#fff",
                                                                },
                                                            }}
                                                        >
                                                            <DeleteOutlineRoundedIcon fontSize="small" />
                                                        </IconButton>
                                                    </Tooltip>
                                                </Stack>
                                            </TableCell>
                                        </TableRow>
                                    )
                                )
                            )}
                        </TableBody>
                    </Table>
                </TableContainer>

                {/* PAGINATION */}

                <TablePagination
                    component="div"
                    count={total}
                    page={page}
                    rowsPerPage={rowsPerPage}
                    rowsPerPageOptions={[10, 20, 50, 100]}
                    onPageChange={(_, newPage) =>
                        setPage(newPage)
                    }
                    onRowsPerPageChange={(event) => {
                        setRowsPerPage(
                            Number(event.target.value)
                        );

                        setPage(0);
                    }}
                />
            </Paper>
            {/* CANDIDATE DETAILS DIALOG */}

            <CandidateDetailsDialog
                key={`${selectedApplicationId}-${detailsRefreshKey}`}
                open={detailsDialogOpen}
                applicationId={selectedApplicationId}
                onClose={handleCloseCandidateDetails}
                onUpdated={handleRefresh}
                onViewDocument={handleViewResume}
                onInterview={handleOpenInterview}
            />

            {/* CANDIDATE RESUME VIEWER */}

            <CandidateResumeViewer
                open={resumeViewerOpen}
                applicationId={resumeApplicationId}
                file={selectedResume}
                onClose={handleCloseResumeViewer}
            />

            {/* HR INTERVIEW FEEDBACK DIALOG */}

            <InterviewFeedbackDialog
                open={interviewDialogOpen}
                applicationId={interviewApplicationId}
                onClose={handleCloseInterview}
                onSaved={handleInterviewSaved}
            />

            {/* ======================================================
    DELETE CANDIDATE CONFIRMATION DIALOG
====================================================== */}

            <Dialog
                open={deleteDialogOpen}
                onClose={handleCloseDeleteDialog}
                maxWidth="sm"
                fullWidth
                disableEscapeKeyDown={deleteLoading}
                slotProps={{
                    paper: {
                        sx: {
                            borderRadius: 3,
                            overflow: "hidden",
                        },
                    },
                }}
            >
                <DialogTitle
                    sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1.5,
                        fontWeight: 700,
                    }}
                >
                    <Box
                        sx={{
                            width: 44,
                            height: 44,
                            borderRadius: "50%",
                            backgroundColor: "#fee2e2",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    >
                        <DeleteOutlineRoundedIcon
                            sx={{
                                color: "#dc2626",
                                fontSize: 26,
                            }}
                        />
                    </Box>

                    Delete Candidate
                </DialogTitle>

                <DialogContent dividers>

                    <DialogContentText
                        sx={{
                            mb: 2,
                            color: "text.primary",
                        }}
                    >
                        Are you sure you want to permanently
                        delete this candidate?
                    </DialogContentText>

                    {/* SELECTED CANDIDATE DETAILS */}

                    <Box
                        sx={{
                            p: 2,
                            mb: 2,
                            border: "1px solid",
                            borderColor: "divider",
                            borderRadius: 2,
                            backgroundColor: "action.hover",
                        }}
                    >
                        <Typography
                            variant="caption"
                            color="text.secondary"
                        >
                            Candidate Name
                        </Typography>

                        <Typography
                            variant="subtitle1"
                            fontWeight={700}
                            sx={{ mb: 1 }}
                        >
                            {selectedDeleteCandidate?.candidate_name || "-"}
                        </Typography>

                        <Typography
                            variant="caption"
                            color="text.secondary"
                        >
                            Application Reference
                        </Typography>

                        <Typography
                            variant="body2"
                            fontWeight={500}
                            sx={{ overflowWrap: "anywhere" }}
                        >
                            {selectedDeleteCandidate?.application_ref || "-"}
                        </Typography>
                    </Box>

                    {/* DELETION INFORMATION */}

                    <Typography
                        variant="body2"
                        fontWeight={600}
                        sx={{ mb: 1 }}
                    >
                        The following information will be deleted:
                    </Typography>

                    <Box
                        component="ul"
                        sx={{
                            pl: 3,
                            mt: 0,
                            mb: 2,
                            color: "text.secondary",
                            "& li": {
                                mb: 0.7,
                                fontSize: "14px",
                            },
                        }}
                    >
                        <li>Candidate personal information</li>

                        <li>Submitted questions and answers</li>

                        <li>Uploaded resume and documents</li>

                        <li>Interview feedback and rating</li>
                    </Box>

                    {/* PERMANENT DELETION WARNING */}

                    <Alert
                        severity="error"
                        icon={<WarningAmberRoundedIcon />}
                        sx={{
                            borderRadius: 2,
                        }}
                    >
                        This action cannot be undone.
                    </Alert>

                    {/* DELETE ERROR MESSAGE */}

                    {deleteError && (
                        <Alert
                            severity="error"
                            sx={{
                                mt: 2,
                                borderRadius: 2,
                            }}
                        >
                            {deleteError}
                        </Alert>
                    )}

                </DialogContent>

                {/* DIALOG ACTION BUTTONS */}

                <DialogActions
                    sx={{
                        px: 3,
                        py: 2,
                        gap: 1,
                    }}
                >
                    <Button
                        variant="outlined"
                        color="inherit"
                        onClick={handleCloseDeleteDialog}
                        disabled={deleteLoading}
                        autoFocus
                        sx={{
                            textTransform: "none",
                            borderRadius: 2,
                            px: 3,
                        }}
                    >
                        Cancel
                    </Button>

                    <Button
                        variant="contained"
                        color="error"
                        onClick={handleDeleteCandidate}
                        disabled={
                            deleteLoading ||
                            !selectedDeleteCandidate?.application_id
                        }
                        startIcon={
                            deleteLoading ? (
                                <CircularProgress
                                    size={18}
                                    color="inherit"
                                />
                            ) : (
                                <DeleteOutlineRoundedIcon />
                            )
                        }
                        sx={{
                            textTransform: "none",
                            borderRadius: 2,
                            px: 3,
                        }}
                    >
                        {deleteLoading
                            ? "Deleting..."
                            : "Delete Candidate"}
                    </Button>

                </DialogActions>
            </Dialog>

        </Box>
    );
}
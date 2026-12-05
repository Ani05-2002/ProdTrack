
import { useEffect, useState } from "react";

import {
    Box,
    Paper,
    Stack,
    Typography,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Button,
    IconButton,
    Divider,
    Chip,
    Alert,
    CircularProgress,
    Rating,
    TextField,
    MenuItem,
} from "@mui/material";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import LockRoundedIcon from "@mui/icons-material/LockRounded";

import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import PersonRoundedIcon from "@mui/icons-material/PersonRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import AssignmentRoundedIcon from "@mui/icons-material/AssignmentRounded";
import RateReviewRoundedIcon from "@mui/icons-material/RateReviewRounded";

import apiRequest from "../../lib/api.js";

// ======================================================
// STATUS CONFIGURATION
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
// ALLOWED MANUAL CANDIDATE STATUSES
// ======================================================

const MANUAL_STATUSES = [
    "NEW",
    "UNDER_REVIEW",
    "SHORTLISTED",
    "REJECTED",
    "ON_HOLD",
];

// ======================================================
// FORMAT DATE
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

function formatInterviewDate(value) {
    if (!value) return "—";

    const datePart = String(value).slice(0, 10);
    const parts = datePart.split("-");

    if (parts.length === 3) {
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }

    return datePart;
}

// ======================================================
// FORMAT FILE SIZE
// ======================================================

function formatFileSize(bytes) {
    const size = Number(bytes || 0);

    if (size >= 1024 * 1024) {
        return `${(size / (1024 * 1024)).toFixed(2)} MB`;
    }

    return `${(size / 1024).toFixed(2)} KB`;
}

// ======================================================
// FORMAT DYNAMIC ANSWER
// ======================================================

function formatAnswer(answer) {
    let json = answer.answer_json;

    if (typeof json === "string") {
        try {
            json = JSON.parse(json);
        } catch {
            // Keep the original string.
        }
    }

    if (Array.isArray(json)) {
        return json.length > 0
            ? json.join(", ")
            : "Not answered";
    }

    if (answer.answer_text !== null &&
        answer.answer_text !== undefined &&
        answer.answer_text !== "") {
        return String(answer.answer_text);
    }

    if (json !== null && json !== undefined) {
        return typeof json === "object"
            ? JSON.stringify(json)
            : String(json);
    }

    return "Not answered";
}

// ======================================================
// INFORMATION FIELD
// ======================================================

function InfoField({ label, value }) {
    return (
        <Box sx={{ minWidth: 0 }}>
            <Typography
                variant="caption"
                color="text.secondary"
                fontWeight={600}
            >
                {label}
            </Typography>

            <Typography
                variant="body2"
                fontWeight={600}
                sx={{
                    mt: 0.5,
                    overflowWrap: "anywhere",
                    whiteSpace: "pre-wrap",
                }}
            >
                {value ?? "—"}
            </Typography>
        </Box>
    );
}

// ======================================================
// SECTION HEADER
// ======================================================

function SectionHeader({ icon: Icon, title }) {
    return (
        <Stack
            direction="row"
            alignItems="center"
            spacing={1}
            sx={{ mb: 2 }}
        >
            <Icon
                color="primary"
                fontSize="small"
            />

            <Typography
                variant="subtitle1"
                fontWeight={700}
            >
                {title}
            </Typography>
        </Stack>
    );
}

// ======================================================
// STATUS CHIP
// ======================================================

function StatusChip({ status }) {
    const config = STATUS_CONFIG[status] || {
        label: status || "Unknown",
        color: "#475569",
        background: "#f1f5f9",
    };

    return (
        <Chip
            label={config.label}
            size="small"
            sx={{
                bgcolor: `${config.background} !important`,
                color: `${config.color} !important`,
                fontWeight: 700,
                borderRadius: "8px",

                "& .MuiChip-label": {
                    color: config.color,
                },
            }}
        />
    );
}

// ======================================================
// MAIN CANDIDATE DETAILS DIALOG
// ======================================================

export default function CandidateDetailsDialog({
    open,
    applicationId,
    onClose,
    onUpdated,
    onViewDocument,
    onInterview,
}) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [readError, setReadError] = useState("");

    const [application, setApplication] = useState(null);
    const [answers, setAnswers] = useState([]);
    const [documents, setDocuments] = useState([]);
    const [interviews, setInterviews] = useState([]);
    const [selectedStatus, setSelectedStatus] =
        useState("");

    const [statusSaving, setStatusSaving] =
        useState(false);

    const [statusError, setStatusError] =
        useState("");

    const [statusSuccess, setStatusSuccess] =
        useState("");

    // ==================================================
    // LOAD CANDIDATE DETAILS
    // ==================================================

    useEffect(() => {
        if (!open || !applicationId) return;

        let active = true;

        const loadCandidateDetails = async () => {
            setLoading(true);
            setError("");
            setReadError("");
            setApplication(null);
            setAnswers([]);
            setDocuments([]);
            setInterviews([]);

            try {
                const data = await apiRequest(
                    `/recruitment/applications/${applicationId}`
                );

                if (!data.success) {
                    throw new Error(
                        data.message ||
                        "Unable to load candidate details."
                    );
                }

                if (!active) return;

                setApplication(data.application);
                setSelectedStatus(data.application?.status || "");
                setStatusError("");
                setStatusSuccess("");

                setAnswers(
                    Array.isArray(data.answers)
                        ? data.answers
                        : []
                );

                setDocuments(
                    Array.isArray(data.documents)
                        ? data.documents
                        : []
                );

                setInterviews(
                    Array.isArray(data.interviews)
                        ? data.interviews
                        : []
                );

                // Automatically mark application as read.

                if (Number(data.application?.is_read) === 0) {
                    try {
                        const response = await apiRequest(
                            `/recruitment/applications/${applicationId}/read`,
                            {
                                method: "PUT",
                            }
                        );

                        if (!response.success) {
                            throw new Error(
                                response.message ||
                                "Unable to mark application as read."
                            );
                        }

                        if (!active) return;

                        setApplication((previous) => ({
                            ...previous,
                            is_read: 1,
                        }));

                        onUpdated?.();

                    } catch (readErr) {
                        if (active) {
                            setReadError(
                                readErr.message ||
                                "Unable to mark application as read."
                            );
                        }
                    }
                }

            } catch (err) {
                if (active) {
                    setError(
                        err.message ||
                        "Failed to load candidate details."
                    );
                }

            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        };

        loadCandidateDetails();

        return () => {
            active = false;
        };

    }, [open, applicationId, onUpdated]);

    const interview = interviews[0] || null;
    // ======================================================
    // UPDATE MANUAL CANDIDATE STATUS
    // ======================================================

    const handleUpdateStatus = async () => {
        if (
            statusSaving ||
            !applicationId ||
            !application ||
            interviews.length > 0
        ) {
            return;
        }

        setStatusError("");
        setStatusSuccess("");

        if (!MANUAL_STATUSES.includes(selectedStatus)) {
            setStatusError(
                "Please select a valid candidate status."
            );
            return;
        }

        if (selectedStatus === application.status) {
            return;
        }

        setStatusSaving(true);

        try {
            const response = await apiRequest(
                `/recruitment/applications/${applicationId}/status`,
                {
                    method: "PUT",

                    body: JSON.stringify({
                        status: selectedStatus,
                    }),
                }
            );

            if (!response.success) {
                throw new Error(
                    response.message ||
                    "Unable to update candidate status."
                );
            }

            // Update candidate information inside the dialog.

            setApplication((previous) => ({
                ...previous,
                ...response.application,
            }));

            setSelectedStatus(
                response.application.status
            );

            setStatusSuccess(
                response.message ||
                "Candidate status updated successfully."
            );

            // Refresh candidate table and summary cards.

            onUpdated?.();

        } catch (err) {
            setStatusError(
                err.message ||
                "Failed to update candidate status."
            );

        } finally {
            setStatusSaving(false);
        }
    };

    const sectionStyle = {
        p: 2.5,
        borderRadius: 3,
        border: "1px solid",
        borderColor: "divider",
    };

    return (
        <Dialog
            open={open}
            onClose={onClose}
            fullWidth
            maxWidth="md"
            PaperProps={{
                sx: {
                    borderRadius: 3,
                },
            }}
        >
            {/* DIALOG HEADER */}

            <DialogTitle>
                <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"

                >
                    <Stack
                        direction="row"
                        alignItems="center"
                        spacing={1}
                    >
                        <PersonRoundedIcon color="primary" />

                        <Typography
                            component="span"
                            variant="h6"
                            fontWeight={700}

                        >
                            Candidate Details
                        </Typography>
                    </Stack>

                    <IconButton
                        onClick={onClose}
                        aria-label="Close candidate details"
                        sx={{
                            position: "absolute",
                            right: 16,
                            top: 12,
                            color: "#64748b",
                        }}
                    >
                        <CloseRoundedIcon />
                    </IconButton>
                </Stack>
            </DialogTitle>

            <Divider />

            <DialogContent sx={{ p: 3 }}>

                {/* LOADING */}

                {loading && (
                    <Box
                        sx={{
                            py: 7,
                            textAlign: "center",
                        }}
                    >
                        <CircularProgress size={32} />

                        <Typography
                            variant="body2"
                            sx={{ mt: 2 }}
                        >
                            Loading candidate details...
                        </Typography>
                    </Box>
                )}

                {/* ERROR */}

                {error && (
                    <Alert severity="error">
                        {error}
                    </Alert>
                )}

                {readError && (
                    <Alert severity="warning" sx={{ mb: 2 }}>
                        {readError}
                    </Alert>
                )}

                {!loading && !error && application && (
                    <Stack spacing={2.5}>

                        {/* PERSONAL DETAILS */}

                        <Paper
                            elevation={0}
                            sx={sectionStyle}
                        >
                            <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                                spacing={2}
                                sx={{ mb: 2 }}
                            >
                                <Box>
                                    <Typography
                                        variant="h6"
                                        fontWeight={800}
                                    >
                                        {application.candidate_name}
                                    </Typography>

                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                    >
                                        {application.application_ref}
                                    </Typography>
                                </Box>

                                <StatusChip
                                    status={application.status}
                                />
                            </Stack>

                            <Divider sx={{ mb: 2 }} />

                            <SectionHeader
                                icon={PersonRoundedIcon}
                                title="Personal Information"
                            />

                            <Box
                                sx={{
                                    display: "grid",
                                    gridTemplateColumns: {
                                        xs: "1fr",
                                        sm: "repeat(2, minmax(0, 1fr))",
                                    },
                                    gap: 2.5,
                                }}
                            >
                                <InfoField
                                    label="Candidate Name"
                                    value={application.candidate_name}
                                />

                                <InfoField
                                    label="Email Address"
                                    value={application.email}
                                />

                                <InfoField
                                    label="Mobile Number"
                                    value={application.mobile_number}
                                />

                                <InfoField
                                    label="Recruitment Form"
                                    value={application.form_title}
                                />

                                <InfoField
                                    label="Applied On"
                                    value={formatDateTime(
                                        application.submitted_at
                                    )}
                                />

                                <InfoField
                                    label="Application Reference"
                                    value={application.application_ref}
                                />

                                <InfoField
                                    label="Form Version"
                                    value={`V${application.form_version}`}
                                />

                                <InfoField
                                    label="Consent Accepted"
                                    value={
                                        Number(application.consent_accepted) === 1
                                            ? "Yes"
                                            : "No"
                                    }
                                />
                            </Box>
                        </Paper>

                        {/* CANDIDATE STATUS MANAGEMENT */}

                        <Paper
                            elevation={0}
                            sx={sectionStyle}
                        >
                            <SectionHeader
                                icon={AssignmentRoundedIcon}
                                title="Candidate Status Management"
                            />

                            {statusSuccess && (
                                <Alert
                                    severity="success"
                                    onClose={() => setStatusSuccess("")}
                                    sx={{ mb: 2 }}
                                >
                                    {statusSuccess}
                                </Alert>
                            )}

                            {statusError && (
                                <Alert
                                    severity="error"
                                    onClose={() => setStatusError("")}
                                    sx={{ mb: 2 }}
                                >
                                    {statusError}
                                </Alert>
                            )}

                            {interview ? (

                                /* STATUS LOCKED AFTER HR INTERVIEW */

                                <Stack spacing={2}>
                                    <Stack
                                        direction="row"
                                        alignItems="center"
                                        spacing={1.5}
                                    >
                                        <Typography
                                            variant="body2"
                                            fontWeight={600}
                                        >
                                            Current Status:
                                        </Typography>

                                        <StatusChip
                                            status={application.status}
                                        />
                                    </Stack>

                                    <Alert
                                        severity="info"
                                        icon={<LockRoundedIcon />}
                                    >
                                        HR interview feedback has already been recorded.
                                        Update the interview decision to change the
                                        candidate's status.
                                    </Alert>

                                    <Box>
                                        <Button
                                            variant="outlined"
                                            size="small"
                                            startIcon={
                                                <RateReviewRoundedIcon />
                                            }
                                            disabled={!onInterview}
                                            onClick={() =>
                                                onInterview?.(applicationId)
                                            }
                                            sx={{
                                                textTransform: "none",
                                                borderRadius: 2,
                                            }}
                                        >
                                            Edit Interview Feedback
                                        </Button>
                                    </Box>
                                </Stack>

                            ) : (

                                /* MANUAL STATUS UPDATE BEFORE INTERVIEW */

                                <Stack spacing={2}>
                                    <Stack
                                        direction={{
                                            xs: "column",
                                            sm: "row",
                                        }}
                                        alignItems={{
                                            xs: "stretch",
                                            sm: "center",
                                        }}
                                        spacing={2}
                                    >
                                        <TextField
                                            select
                                            fullWidth
                                            size="small"
                                            label="Candidate Status"
                                            value={selectedStatus}
                                            disabled={statusSaving}
                                            slotProps={{
                                                inputLabel: {
                                                    shrink: true,
                                                },
                                            }}
                                            onChange={(event) => {
                                                setSelectedStatus(
                                                    event.target.value
                                                );

                                                setStatusError("");
                                                setStatusSuccess("");
                                            }}
                                        >
                                            {MANUAL_STATUSES.map((status) => (
                                                <MenuItem
                                                    key={status}
                                                    value={status}
                                                >
                                                    {STATUS_CONFIG[status].label}
                                                </MenuItem>
                                            ))}
                                        </TextField>

                                        <Button
                                            variant="contained"
                                            startIcon={
                                                statusSaving ? (
                                                    <CircularProgress
                                                        size={18}
                                                        color="inherit"
                                                    />
                                                ) : (
                                                    <SaveRoundedIcon />
                                                )
                                            }
                                            disabled={
                                                statusSaving ||
                                                !selectedStatus ||
                                                selectedStatus === application.status
                                            }
                                            onClick={handleUpdateStatus}
                                            sx={{
                                                textTransform: "none",
                                                borderRadius: 2,
                                                whiteSpace: "nowrap",
                                                minWidth: 150,
                                            }}
                                        >
                                            {statusSaving
                                                ? "Updating..."
                                                : "Update Status"}
                                        </Button>
                                    </Stack>

                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                    >
                                        Selected and Interviewed statuses can only
                                        be assigned through HR interview feedback.
                                    </Typography>
                                </Stack>
                            )}
                        </Paper>

                        {/* APPLICATION ANSWERS */}

                        <Paper
                            elevation={0}
                            sx={sectionStyle}
                        >
                            <SectionHeader
                                icon={AssignmentRoundedIcon}
                                title="Application Answers"
                            />

                            {answers.length === 0 ? (
                                <Typography
                                    variant="body2"
                                    color="text.secondary"
                                >
                                    No additional answers available.
                                </Typography>
                            ) : (
                                <Stack
                                    divider={<Divider />}
                                    spacing={1.8}
                                >
                                    {answers.map((answer, index) => (
                                        <Box key={answer.answer_id}>
                                            <Typography
                                                variant="body2"
                                                fontWeight={700}
                                            >
                                                {index + 1}.{" "}
                                                {answer.question_text}
                                            </Typography>

                                            {answer.question_type === "FILE" ? (
                                                <Typography
                                                    variant="body2"
                                                    color="text.secondary"
                                                    sx={{
                                                        mt: 0.8,
                                                        pl: 2,
                                                        overflowWrap: "anywhere",
                                                    }}
                                                >
                                                    {answer.has_file
                                                        ? answer.original_filename ||
                                                        "File uploaded"
                                                        : "No file uploaded"}
                                                </Typography>
                                            ) : (
                                                <Typography
                                                    variant="body2"
                                                    sx={{
                                                        mt: 0.8,
                                                        pl: 2,
                                                        whiteSpace: "pre-wrap",
                                                        overflowWrap: "anywhere",
                                                    }}
                                                >
                                                    {formatAnswer(answer)}
                                                </Typography>
                                            )}
                                        </Box>
                                    ))}
                                </Stack>
                            )}
                        </Paper>

                        {/* UPLOADED DOCUMENTS */}

                        <Paper
                            elevation={0}
                            sx={sectionStyle}
                        >
                            <SectionHeader
                                icon={DescriptionRoundedIcon}
                                title="Uploaded Documents / Resume"
                            />

                            {documents.length === 0 ? (
                                <Alert severity="info">
                                    No documents uploaded.
                                </Alert>
                            ) : (
                                <Stack spacing={1.5}>
                                    {documents.map((document) => (
                                        <Paper
                                            key={document.answer_id}
                                            variant="outlined"
                                            sx={{
                                                p: 2,
                                                borderRadius: 2,
                                            }}
                                        >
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
                                                spacing={2}
                                            >
                                                <Stack
                                                    direction="row"
                                                    alignItems="center"
                                                    spacing={1.5}
                                                    sx={{ minWidth: 0 }}
                                                >
                                                    <DescriptionRoundedIcon
                                                        sx={{
                                                            fontSize: 35,
                                                            color: "primary.main",
                                                        }}
                                                    />

                                                    <Box sx={{ minWidth: 0 }}>
                                                        <Typography
                                                            variant="body2"
                                                            fontWeight={700}
                                                            sx={{
                                                                overflowWrap: "anywhere",
                                                            }}
                                                        >
                                                            {document.original_filename}
                                                        </Typography>

                                                        <Typography
                                                            variant="caption"
                                                            color="text.secondary"
                                                        >
                                                            {document.question_text}
                                                            {" • "}
                                                            {formatFileSize(
                                                                document.file_size_bytes
                                                            )}
                                                        </Typography>
                                                    </Box>
                                                </Stack>

                                                <Button
                                                    variant="outlined"
                                                    size="small"
                                                    startIcon={
                                                        <VisibilityRoundedIcon />
                                                    }
                                                    disabled={!onViewDocument}
                                                    onClick={() =>
                                                        onViewDocument?.(
                                                            applicationId,
                                                            document
                                                        )
                                                    }
                                                    sx={{
                                                        textTransform: "none",
                                                        whiteSpace: "nowrap",
                                                    }}
                                                >
                                                    View Resume
                                                </Button>
                                            </Stack>
                                        </Paper>
                                    ))}
                                </Stack>
                            )}
                        </Paper>

                        {/* HR INTERVIEW DETAILS */}

                        <Paper
                            elevation={0}
                            sx={sectionStyle}
                        >
                            <SectionHeader
                                icon={RateReviewRoundedIcon}
                                title="HR Interview Feedback"
                            />

                            {!interview ? (
                                <Alert severity="info">
                                    HR interview feedback has not been
                                    recorded yet.
                                </Alert>
                            ) : (
                                <Stack spacing={2}>
                                    <Box
                                        sx={{
                                            display: "grid",
                                            gridTemplateColumns: {
                                                xs: "1fr",
                                                sm: "repeat(2, minmax(0, 1fr))",
                                            },
                                            gap: 2,
                                        }}
                                    >
                                        <InfoField
                                            label="Interview Round"
                                            value="HR Round"
                                        />

                                        <InfoField
                                            label="Interview Date"
                                            value={formatInterviewDate(
                                                interview.interview_date
                                            )}
                                        />

                                        <Box>
                                            <Typography
                                                variant="caption"
                                                color="text.secondary"
                                                fontWeight={600}
                                            >
                                                Rating
                                            </Typography>

                                            <Stack
                                                direction="row"
                                                alignItems="center"
                                                spacing={1}
                                                sx={{ mt: 0.5 }}
                                            >
                                                <Rating
                                                    value={Number(
                                                        interview.rating || 0
                                                    )}
                                                    readOnly
                                                    size="small"
                                                />

                                                <Typography variant="body2">
                                                    {interview.rating || 0}/5
                                                </Typography>
                                            </Stack>
                                        </Box>

                                        <Box>
                                            <Typography
                                                variant="caption"
                                                color="text.secondary"
                                                fontWeight={600}
                                            >
                                                Interview Result
                                            </Typography>

                                            <Box sx={{ mt: 0.5 }}>
                                                <StatusChip
                                                    status={interview.result}
                                                />
                                            </Box>
                                        </Box>
                                    </Box>

                                    <Divider />

                                    <InfoField
                                        label="HR Feedback"
                                        value={
                                            interview.feedback ||
                                            "No feedback recorded."
                                        }
                                    />
                                </Stack>
                            )}

                            <Button
                                variant="outlined"
                                size="small"
                                startIcon={
                                    <RateReviewRoundedIcon />
                                }
                                disabled={!onInterview}
                                onClick={() =>
                                    onInterview?.(applicationId)
                                }
                                sx={{
                                    mt: 2,
                                    textTransform: "none",
                                }}
                            >
                                {interview
                                    ? "Edit Interview Feedback"
                                    : "Add Interview Feedback"}
                            </Button>
                        </Paper>

                    </Stack>
                )}
            </DialogContent>

            <Divider />

            <DialogActions sx={{ p: 2 }}>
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

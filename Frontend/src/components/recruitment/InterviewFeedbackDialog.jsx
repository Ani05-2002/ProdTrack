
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
    TextField,
    MenuItem,
    Rating,
    Chip,
    Alert,
    CircularProgress,
} from "@mui/material";

import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import RateReviewRoundedIcon from "@mui/icons-material/RateReviewRounded";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import PersonRoundedIcon from "@mui/icons-material/PersonRounded";

import apiRequest from "../../lib/api.js";

// ======================================================
// INTERVIEW RESULT CONFIGURATION
// ======================================================

const RESULT_CONFIG = {
    PENDING: {
        label: "Pending",
        status: "Interviewed",
        color: "#0369a1",
        background: "#e0f2fe",
    },

    SELECTED: {
        label: "Selected",
        status: "Selected",
        color: "#166534",
        background: "#dcfce7",
    },

    REJECTED: {
        label: "Rejected",
        status: "Rejected",
        color: "#991b1b",
        background: "#fee2e2",
    },

    ON_HOLD: {
        label: "On Hold",
        status: "On Hold",
        color: "#854d0e",
        background: "#fef9c3",
    },
};

// ======================================================
// RATING LABELS
// ======================================================

const RATING_LABELS = {
    1: "Poor",
    2: "Below Average",
    3: "Average",
    4: "Good",
    5: "Excellent",
};

// ======================================================
// GET CURRENT IST DATE
// ======================================================

function getTodayIST() {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(new Date());

    const year = parts.find(
        (part) => part.type === "year"
    )?.value;

    const month = parts.find(
        (part) => part.type === "month"
    )?.value;

    const day = parts.find(
        (part) => part.type === "day"
    )?.value;

    return `${year}-${month}-${day}`;
}

// ======================================================
// FORMAT DATE FOR INPUT
// ======================================================

function formatInputDate(value) {
    if (!value) return getTodayIST();

    const text = String(value);

    // Handle MySQL date strings without timezone conversion.

    if (/^\d{4}-\d{2}-\d{2}( |$)/.test(text)) {
        return text.slice(0, 10);
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return getTodayIST();
    }

    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(date);

    const year = parts.find(
        (part) => part.type === "year"
    )?.value;

    const month = parts.find(
        (part) => part.type === "month"
    )?.value;

    const day = parts.find(
        (part) => part.type === "day"
    )?.value;

    return `${year}-${month}-${day}`;
}

// ======================================================
// MAIN INTERVIEW FEEDBACK DIALOG
// ======================================================

export default function InterviewFeedbackDialog({
    open,
    applicationId,
    onClose,
    onSaved,
}) {
    const [loading, setLoading] = useState(false);

    const [saving, setSaving] = useState(false);

    const [error, setError] = useState("");

    const [validationErrors, setValidationErrors] =
        useState({});

    const [application, setApplication] =
        useState(null);

    const [hasInterview, setHasInterview] =
        useState(false);

    const [interviewDate, setInterviewDate] =
        useState(getTodayIST());

    const [feedback, setFeedback] = useState("");

    const [rating, setRating] = useState(0);

    const [result, setResult] = useState("PENDING");

    // ==================================================
    // LOAD EXISTING INTERVIEW
    // ==================================================

    useEffect(() => {
        if (!open || !applicationId) return;

        let active = true;

        const loadInterview = async () => {
            setLoading(true);
            setError("");
            setValidationErrors({});

            setApplication(null);
            setHasInterview(false);
            setInterviewDate(getTodayIST());
            setFeedback("");
            setRating(0);
            setResult("PENDING");

            try {
                const data = await apiRequest(
                    `/recruitment/applications/${applicationId}/interview`
                );

                if (!data.success) {
                    throw new Error(
                        data.message ||
                        "Unable to load interview details."
                    );
                }

                if (!active) return;

                setApplication(data.application);

                setHasInterview(
                    Boolean(data.has_interview)
                );

                if (data.has_interview && data.interview) {
                    const interview = data.interview;

                    setInterviewDate(
                        formatInputDate(
                            interview.interview_date
                        )
                    );

                    setFeedback(
                        interview.feedback || ""
                    );

                    setRating(
                        Number(interview.rating || 0)
                    );

                    setResult(
                        RESULT_CONFIG[interview.result]
                            ? interview.result
                            : "PENDING"
                    );
                }

            } catch (err) {
                if (active) {
                    setError(
                        err.message ||
                        "Failed to load interview details."
                    );
                }

            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        };

        loadInterview();

        return () => {
            active = false;
        };

    }, [open, applicationId]);

    // ==================================================
    // CLEAR INDIVIDUAL VALIDATION ERROR
    // ==================================================

    const clearFieldError = (field) => {
        setValidationErrors((previous) => ({
            ...previous,
            [field]: "",
        }));
    };

    // ==================================================
    // VALIDATE INTERVIEW FORM
    // ==================================================

    const validateForm = () => {
        const errors = {};

        if (!interviewDate) {
            errors.interviewDate =
                "Interview date is required.";
        }

        if (
            !Number.isInteger(rating) ||
            rating < 1 ||
            rating > 5
        ) {
            errors.rating =
                "Please provide a rating between 1 and 5.";
        }

        if (!feedback.trim()) {
            errors.feedback =
                "Interview feedback is required.";

        } else if (feedback.trim().length > 10000) {
            errors.feedback =
                "Feedback cannot exceed 10,000 characters.";
        }

        if (!RESULT_CONFIG[result]) {
            errors.result =
                "Please select a valid interview result.";
        }

        setValidationErrors(errors);

        return Object.keys(errors).length === 0;
    };

    // ==================================================
    // SAVE OR UPDATE HR INTERVIEW
    // ==================================================

    const handleSave = async () => {
        if (
            saving ||
            loading ||
            !applicationId ||
            !application
        ) {
            return;
        }

        if (!validateForm()) return;

        setSaving(true);
        setError("");

        try {
            const response = await apiRequest(
                `/recruitment/applications/${applicationId}/interview`,
                {
                    method: "PUT",

                    body: JSON.stringify({
                        interview_date: interviewDate,
                        feedback: feedback.trim(),
                        rating: Number(rating),
                        result: result,
                    }),
                }
            );

            if (!response.success) {
                throw new Error(
                    response.message ||
                    "Unable to save interview feedback."
                );
            }

            onSaved?.(response);

            onClose?.();

        } catch (err) {
            setError(
                err.message ||
                "Failed to save interview feedback."
            );

        } finally {
            setSaving(false);
        }
    };

    // ==================================================
    // CLOSE DIALOG
    // ==================================================

    const handleClose = () => {
        if (saving) return;

        onClose?.();
    };

    const selectedResult =
        RESULT_CONFIG[result] ||
        RESULT_CONFIG.PENDING;

    // ==================================================
    // DIALOG UI
    // ==================================================

    return (
        <Dialog
            open={open}
            onClose={handleClose}
            fullWidth
            maxWidth="sm"
            disableEscapeKeyDown={saving}
            slotProps={{
                paper: {
                    sx: {
                        borderRadius: 3,
                    },
                },
            }}
        >
            {/* DIALOG HEADER */}

            <DialogTitle
                sx={{
                    position: "relative",
                    pr: 7,
                }}
            >
                <Stack
                    direction="row"
                    alignItems="center"
                    spacing={1.5}
                >
                    <RateReviewRoundedIcon
                        color="primary"
                        sx={{ fontSize: 30 }}
                    />

                    <Box>
                        <Typography
                            component="span"
                            variant="h6"
                            fontWeight={700}
                        >
                            {hasInterview
                                ? "Edit HR Interview Feedback"
                                : "Add HR Interview Feedback"}
                        </Typography>

                        <Typography
                            component="div"
                            variant="body2"
                            color="text.secondary"
                        >
                            Record candidate interview and decision.
                        </Typography>
                    </Box>
                </Stack>

                <IconButton
                    onClick={handleClose}
                    disabled={saving}
                    aria-label="Close interview feedback"
                    sx={{
                        position: "absolute",
                        top: 16,
                        right: 16,
                        color: "text.secondary",
                    }}
                >
                    <CloseRoundedIcon />
                </IconButton>
            </DialogTitle>

            <Divider />

            <DialogContent sx={{ p: 3 }}>

                {/* LOADING STATE */}

                {loading && (
                    <Stack
                        alignItems="center"
                        justifyContent="center"
                        spacing={2}
                        sx={{ py: 6 }}
                    >
                        <CircularProgress size={32} />

                        <Typography variant="body2">
                            Loading interview details...
                        </Typography>
                    </Stack>
                )}

                {/* ERROR MESSAGE */}

                {error && (
                    <Alert
                        severity="error"
                        sx={{ mb: 2 }}
                    >
                        {error}
                    </Alert>
                )}

                {!loading && application && (
                    <Stack spacing={3}>

                        {/* CANDIDATE INFORMATION */}

                        <Paper
                            variant="outlined"
                            sx={{
                                p: 2,
                                borderRadius: 2.5,
                            }}
                        >
                            <Stack
                                direction="row"
                                alignItems="center"
                                spacing={1.5}
                            >
                                <Box
                                    sx={{
                                        width: 48,
                                        height: 48,
                                        borderRadius: 2,
                                        bgcolor: "#dbeafe",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <PersonRoundedIcon
                                        sx={{
                                            color: "#2563eb",
                                            fontSize: 30,
                                        }}
                                    />
                                </Box>

                                <Box sx={{ minWidth: 0 }}>
                                    <Typography
                                        fontWeight={700}
                                    >
                                        {application.candidate_name}
                                    </Typography>

                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                        sx={{
                                            overflowWrap: "anywhere",
                                        }}
                                    >
                                        {application.application_ref}
                                    </Typography>
                                </Box>
                            </Stack>
                        </Paper>

                        {/* EXISTING INTERVIEW MESSAGE */}

                        {hasInterview && (
                            <Alert severity="info">
                                Interview feedback already exists.
                                Saving will update the existing
                                HR interview record.
                            </Alert>
                        )}

                        {/* INTERVIEW ROUND */}

                        <TextField
                            fullWidth
                            size="small"
                            label="Interview Round"
                            value="HR Round"
                            slotProps={{
                                input: {
                                    readOnly: true,
                                },
                                inputLabel: {
                                    shrink: true,
                                },
                            }}
                        />

                        {/* INTERVIEW DATE */}

                        <TextField
                            fullWidth
                            required
                            size="small"
                            type="date"
                            label="Interview Date"
                            value={interviewDate}
                            disabled={saving}
                            error={
                                Boolean(
                                    validationErrors.interviewDate
                                )
                            }
                            helperText={
                                validationErrors.interviewDate
                            }
                            slotProps={{
                                inputLabel: {
                                    shrink: true,
                                },
                            }}
                            onChange={(event) => {
                                setInterviewDate(
                                    event.target.value
                                );

                                clearFieldError(
                                    "interviewDate"
                                );
                            }}
                        />

                        {/* INTERVIEW RATING */}

                        <Paper
                            variant="outlined"
                            sx={{
                                p: 2.5,
                                borderRadius: 2.5,
                                borderColor:
                                    validationErrors.rating
                                        ? "error.main"
                                        : "divider",
                            }}
                        >
                            <Typography
                                variant="body2"
                                fontWeight={700}
                            >
                                Interview Rating *
                            </Typography>

                            <Stack
                                direction="row"
                                alignItems="center"
                                spacing={2}
                                sx={{ mt: 1.5 }}
                            >
                                <Rating
                                    name="interview-rating"
                                    value={rating}
                                    precision={1}
                                    max={5}
                                    size="large"
                                    disabled={saving}
                                    onChange={(_, value) => {
                                        setRating(value || 0);
                                        clearFieldError(
                                            "rating"
                                        );
                                    }}
                                />

                                <Typography
                                    fontWeight={700}
                                    color="primary.main"
                                >
                                    {rating}/5
                                </Typography>
                            </Stack>

                            <Typography
                                variant="body2"
                                color="text.secondary"
                                sx={{ mt: 1 }}
                            >
                                {RATING_LABELS[rating] ||
                                    "Select candidate rating"}
                            </Typography>

                            {validationErrors.rating && (
                                <Typography
                                    variant="caption"
                                    color="error"
                                    sx={{
                                        display: "block",
                                        mt: 1,
                                    }}
                                >
                                    {validationErrors.rating}
                                </Typography>
                            )}
                        </Paper>

                        {/* INTERVIEW FEEDBACK */}

                        <TextField
                            fullWidth
                            required
                            multiline
                            minRows={4}
                            maxRows={8}
                            label="Interview Feedback"
                            placeholder="Enter candidate strengths, communication skills, qualifications and overall interview feedback..."
                            value={feedback}
                            disabled={saving}
                            error={
                                Boolean(
                                    validationErrors.feedback
                                )
                            }
                            helperText={
                                validationErrors.feedback ||
                                `${feedback.length}/10000 characters`
                            }
                            slotProps={{
                                inputLabel: {
                                    shrink: true,
                                },
                                htmlInput: {
                                    maxLength: 10000,
                                },
                            }}
                            onChange={(event) => {
                                setFeedback(
                                    event.target.value
                                );

                                clearFieldError(
                                    "feedback"
                                );
                            }}
                        />

                        {/* INTERVIEW RESULT */}

                        <TextField
                            select
                            fullWidth
                            required
                            size="small"
                            label="Interview Decision"
                            value={result}
                            disabled={saving}
                            error={
                                Boolean(
                                    validationErrors.result
                                )
                            }
                            helperText={
                                validationErrors.result
                            }
                            onChange={(event) => {
                                setResult(event.target.value);

                                clearFieldError("result");
                            }}
                        >
                            {Object.entries(RESULT_CONFIG).map(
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

                        {/* AUTOMATIC STATUS UPDATE PREVIEW */}

                        <Paper
                            variant="outlined"
                            sx={{
                                p: 2,
                                borderRadius: 2,
                                bgcolor:
                                    selectedResult.background,
                                borderColor:
                                    selectedResult.color,
                            }}
                        >
                            <Typography
                                variant="caption"
                                sx={{
                                    color: selectedResult.color,
                                    fontWeight: 600,
                                }}
                            >
                                Candidate status after saving
                            </Typography>

                            <Box sx={{ mt: 1 }}>
                                <Chip
                                    label={selectedResult.status}
                                    size="small"
                                    sx={{
                                        bgcolor: "#ffffff",
                                        color: `${selectedResult.color} !important`,
                                        fontWeight: 700,
                                        border:
                                            `1px solid ${selectedResult.color}`,
                                    }}
                                />
                            </Box>

                            <Typography
                                variant="caption"
                                sx={{
                                    display: "block",
                                    mt: 1,
                                    color: selectedResult.color,
                                }}
                            >
                                Candidate status will update
                                automatically when feedback is saved.
                            </Typography>
                        </Paper>

                    </Stack>
                )}
            </DialogContent>

            <Divider />

            {/* DIALOG FOOTER */}

            <DialogActions sx={{ p: 2.5 }}>
                <Button
                    variant="outlined"
                    onClick={handleClose}
                    disabled={saving}
                    sx={{
                        textTransform: "none",
                        borderRadius: 2,
                    }}
                >
                    Cancel
                </Button>

                <Button
                    variant="contained"
                    onClick={handleSave}
                    disabled={
                        saving ||
                        loading ||
                        !application
                    }
                    startIcon={
                        saving ? (
                            <CircularProgress
                                size={18}
                                color="inherit"
                            />
                        ) : (
                            <SaveRoundedIcon />
                        )
                    }
                    sx={{
                        textTransform: "none",
                        borderRadius: 2,
                    }}
                >
                    {saving
                        ? "Saving..."
                        : hasInterview
                            ? "Update Feedback"
                            : "Save Feedback"}
                </Button>
            </DialogActions>
        </Dialog>
    );
}

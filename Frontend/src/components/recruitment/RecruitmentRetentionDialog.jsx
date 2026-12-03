
import { useEffect, useState } from "react";

import {
    Box,
    Stack,
    Typography,
    Button,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Alert,
    CircularProgress,
    Radio,
    RadioGroup,
    FormControlLabel,
    Switch,
    Divider,
    Chip,
    IconButton,
} from "@mui/material";

import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import ShieldRoundedIcon from "@mui/icons-material/ShieldRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";

import apiRequest from "../../lib/api.js";

// ======================================================
// DEFAULT RETENTION OPTIONS
// ======================================================

const DEFAULT_RETENTION_OPTIONS = [
    30,
    60,
    90,
    180,
    365,
];

// ======================================================
// RETENTION SETTINGS DIALOG
// ======================================================

export default function RecruitmentRetentionDialog({
    open,
    formId,
    onClose,
    onSaved,
}) {

    const [settings, setSettings] = useState(null);

    const [retentionDays, setRetentionDays] =
        useState(90);

    const [autoCleanupEnabled, setAutoCleanupEnabled] =
        useState(false);

    const [loading, setLoading] = useState(true);

    const [saving, setSaving] = useState(false);

    const [error, setError] = useState("");

    // ==================================================
    // LOAD RETENTION SETTINGS
    // ==================================================

    useEffect(() => {

        if (!open || !formId) {
            return;
        }

        let active = true;

        const loadSettings = async () => {

            setLoading(true);
            setError("");
            setSettings(null);

            try {

                const response = await apiRequest(
                    `/recruitment/forms/${formId}/retention`
                );

                if (
                    !response?.success ||
                    !response?.settings
                ) {
                    throw new Error(
                        response?.message ||
                        "Unable to load retention settings."
                    );
                }

                if (!active) return;

                setSettings(response.settings);

                setRetentionDays(
                    Number(
                        response.settings.retention_days
                    ) || 90
                );

                setAutoCleanupEnabled(
                    response.settings.auto_cleanup_enabled
                    === true
                );

            } catch (err) {

                if (!active) return;

                setError(
                    err.message ||
                    "Unable to retrieve retention settings."
                );

            } finally {

                if (active) {
                    setLoading(false);
                }

            }

        };

        loadSettings();

        return () => {
            active = false;
        };

    }, [open, formId]);

    // ==================================================
    // CLOSE DIALOG
    // ==================================================

    const handleClose = () => {

        if (saving) return;

        setError("");

        onClose?.();

    };

    // ==================================================
    // SAVE RETENTION SETTINGS
    // ==================================================

    const handleSave = async () => {

        if (
            saving ||
            loading ||
            !formId ||
            !settings
        ) {
            return;
        }

        const allowedDays =
            settings.allowed_retention_days ||
            DEFAULT_RETENTION_OPTIONS;

        if (
            !allowedDays.includes(
                Number(retentionDays)
            )
        ) {
            setError(
                "Please select a valid retention period."
            );

            return;
        }

        setSaving(true);
        setError("");

        try {

            const response = await apiRequest(
                `/recruitment/forms/${formId}/retention`,
                {
                    method: "PUT",

                    body: JSON.stringify({
                        retention_days:
                            Number(retentionDays),

                        auto_cleanup_enabled:
                            autoCleanupEnabled,
                    }),
                }
            );

            if (!response?.success) {
                throw new Error(
                    response?.message ||
                    "Unable to save retention settings."
                );
            }

            setSettings(response.settings);

            onSaved?.(response);

            onClose?.();

        } catch (err) {

            setError(
                err.message ||
                "Failed to update retention settings."
            );

        } finally {

            setSaving(false);

        }

    };

    // ==================================================
    // DERIVED SETTINGS
    // ==================================================

    const allowedRetentionDays =
        settings?.allowed_retention_days ||
        DEFAULT_RETENTION_OPTIONS;

    const serverCleanupEnabled =
        settings?.server_cleanup_enabled === true;

    const effectiveCleanupEnabled =
        serverCleanupEnabled &&
        autoCleanupEnabled;

    const hasChanges =
        settings &&
        (
            Number(retentionDays) !==
            Number(settings.retention_days) ||

            autoCleanupEnabled !==
            settings.auto_cleanup_enabled
        );

    // ==================================================
    // DIALOG UI
    // ==================================================

    return (

        <Dialog
            open={open}
            onClose={handleClose}
            maxWidth="sm"
            fullWidth
            disableEscapeKeyDown={saving}
            slotProps={{
                paper: {
                    sx: {
                        borderRadius: 3,
                        overflow: "hidden",
                    },
                },
            }}
        >

            {/* DIALOG HEADER */}

            <DialogTitle
                sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1.5,
                    position: "relative",
                    pr: 7,
                }}
            >

                <Box
                    sx={{
                        width: 46,
                        height: 46,
                        borderRadius: "50%",
                        bgcolor: "#dbeafe",
                        color: "#2563eb",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                    }}
                >
                    <SettingsRoundedIcon />
                </Box>

                <Box
                    sx={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "flex-start",
                        gap: 0.5,
                    }}
                >
                    <Typography
                        component="div"
                        variant="h6"
                        sx={{ fontWeight: 700 }}
                    >
                        Data Retention Settings
                    </Typography>

                    <Typography
                        component="div"
                        variant="body2"
                        color="text.secondary"
                    >
                        {settings?.title || "Recruitment Form"}
                    </Typography>
                </Box>

                <IconButton
                    onClick={handleClose}
                    disabled={saving}
                    aria-label="Close retention settings"
                    sx={{
                        position: "absolute",
                        top: 16,
                        right: 16,
                    }}
                >
                    <CloseRoundedIcon />
                </IconButton>

            </DialogTitle>

            <DialogContent dividers>

                {/* LOADING STATE */}

                {loading ? (

                    <Box
                        sx={{
                            py: 6,
                            textAlign: "center",
                        }}
                    >

                        <CircularProgress size={32} />

                        <Typography
                            variant="body2"
                            sx={{ mt: 2 }}
                        >
                            Loading retention settings...
                        </Typography>

                    </Box>

                ) : (

                    <>

                        {/* ERROR MESSAGE */}

                        {error && (

                            <Alert
                                severity="error"
                                sx={{ mb: 2 }}
                            >
                                {error}
                            </Alert>

                        )}

                        {settings && (

                            <Stack spacing={2.5}>

                                {/* CURRENT FORM STATUS */}

                                <Box
                                    sx={{
                                        p: 2,
                                        border: "1px solid",
                                        borderColor: "divider",
                                        borderRadius: 2,
                                        bgcolor: "action.hover",
                                    }}
                                >

                                    <Stack
                                        direction="row"
                                        justifyContent="space-between"
                                        alignItems="center"
                                        spacing={1}
                                    >

                                        <Typography
                                            variant="body2"
                                            fontWeight={600}
                                        >
                                            Recruitment Form Status
                                        </Typography>

                                        <Chip
                                            size="small"
                                            label={settings.status}
                                            color={
                                                settings.status ===
                                                    "PUBLISHED"
                                                    ? "success"
                                                    : "default"
                                            }
                                        />

                                    </Stack>

                                </Box>

                                {/* RETENTION PERIOD */}

                                <Box>

                                    <Typography
                                        fontWeight={700}
                                        sx={{ mb: 0.5 }}
                                    >
                                        Candidate Data Retention Period
                                    </Typography>

                                    <Typography
                                        variant="body2"
                                        color="text.secondary"
                                        sx={{ mb: 1.5 }}
                                    >
                                        Select how long new candidate
                                        applications should be retained.
                                    </Typography>

                                    <RadioGroup
                                        value={String(retentionDays)}
                                        onChange={(event) =>
                                            setRetentionDays(
                                                Number(
                                                    event.target.value
                                                )
                                            )
                                        }
                                    >

                                        {allowedRetentionDays.map(
                                            (days) => (

                                                <FormControlLabel
                                                    key={days}
                                                    value={String(days)}
                                                    disabled={saving}
                                                    control={<Radio />}
                                                    label={
                                                        days === 90
                                                            ? "90 Days (Default)"
                                                            : `${days} Days`
                                                    }
                                                />

                                            )
                                        )}

                                    </RadioGroup>

                                </Box>

                                <Divider />

                                {/* AUTOMATIC CLEANUP */}

                                <Box>

                                    <Stack
                                        direction="row"
                                        justifyContent="space-between"
                                        alignItems="center"
                                        spacing={2}
                                    >

                                        <Box>

                                            <Typography
                                                fontWeight={700}
                                            >
                                                Automatic Candidate Deletion
                                            </Typography>

                                            <Typography
                                                variant="body2"
                                                color="text.secondary"
                                                sx={{ mt: 0.5 }}
                                            >
                                                Allow automatic removal
                                                of eligible expired
                                                candidate applications.
                                            </Typography>

                                        </Box>

                                        <Switch
                                            checked={
                                                autoCleanupEnabled
                                            }
                                            disabled={saving}
                                            onChange={(event) =>
                                                setAutoCleanupEnabled(
                                                    event.target.checked
                                                )
                                            }
                                        />

                                    </Stack>

                                    <Chip
                                        size="small"
                                        label={
                                            autoCleanupEnabled
                                                ? "Enabled for this form"
                                                : "Disabled for this form"
                                        }
                                        color={
                                            autoCleanupEnabled
                                                ? "success"
                                                : "default"
                                        }
                                        sx={{ mt: 1.5 }}
                                    />

                                </Box>

                                {/* AUTOMATIC CLEANUP WARNING */}

                                {autoCleanupEnabled && (

                                    <Alert
                                        severity="warning"
                                        icon={
                                            <WarningAmberRoundedIcon />
                                        }
                                    >
                                        Eligible expired candidate
                                        applications, answers,
                                        resumes and interview
                                        feedback can be permanently
                                        deleted when automatic
                                        cleanup becomes active.
                                    </Alert>

                                )}

                                {/* SERVER CLEANUP STATUS */}

                                <Alert
                                    severity={
                                        effectiveCleanupEnabled
                                            ? "warning"
                                            : "info"
                                    }
                                >

                                    {!serverCleanupEnabled
                                        ? "Server-side automatic cleanup is currently disabled."
                                        : effectiveCleanupEnabled
                                            ? "Automatic cleanup is enabled by configuration."
                                            : "Automatic cleanup is disabled for this form."}

                                </Alert>

                                {/* EXISTING CANDIDATE PROTECTION */}

                                <Box
                                    sx={{
                                        p: 2,
                                        bgcolor: "action.hover",
                                        border: "1px solid",
                                        borderColor: "divider",
                                        borderRadius: 2,
                                    }}
                                >

                                    <Stack spacing={1.5}>

                                        <Stack
                                            direction="row"
                                            spacing={1}
                                            alignItems="center"
                                        >

                                            <ShieldRoundedIcon
                                                color="success"
                                                fontSize="small"
                                            />

                                            <Typography
                                                variant="body2"
                                            >
                                                Existing candidate
                                                expiry dates remain
                                                unchanged.
                                            </Typography>

                                        </Stack>

                                        <Stack
                                            direction="row"
                                            spacing={1}
                                            alignItems="center"
                                        >

                                            <ShieldRoundedIcon
                                                color="success"
                                                fontSize="small"
                                            />

                                            <Typography
                                                variant="body2"
                                            >
                                                Selected candidates
                                                will be excluded from
                                                automatic deletion.
                                            </Typography>

                                        </Stack>

                                        <Stack
                                            direction="row"
                                            spacing={1}
                                            alignItems="center"
                                        >

                                            <ShieldRoundedIcon
                                                color="success"
                                                fontSize="small"
                                            />

                                            <Typography
                                                variant="body2"
                                            >
                                                Manual candidate
                                                deletion remains
                                                available to HR.
                                            </Typography>

                                        </Stack>

                                    </Stack>

                                </Box>

                            </Stack>

                        )}

                    </>

                )}

            </DialogContent>

            {/* FOOTER BUTTONS */}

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
                    onClick={handleClose}
                    disabled={saving}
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
                    onClick={handleSave}
                    disabled={
                        loading ||
                        saving ||
                        !settings ||
                        !hasChanges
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
                        px: 3,
                    }}
                >

                    {saving
                        ? "Saving..."
                        : "Save Settings"}

                </Button>

            </DialogActions>

        </Dialog>

    );

}

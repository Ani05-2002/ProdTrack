
import { useEffect, useRef, useState } from "react";

import {
    Box,
    Button,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    TextField,
    MenuItem,
    IconButton,
    CircularProgress,
    Typography,
    Alert,
} from "@mui/material";

import CoffeeRoundedIcon from "@mui/icons-material/CoffeeRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";

import BreakConfigurationFields from "./BreakConfigurationFields.jsx";

import apiRequest from "../lib/api.js";

import { useToast } from "./ToastProvider.jsx";

export default function ManageEmployeeBreaks() {

    const toast = useToast();

    const [open, setOpen] = useState(false);

    const [indexers, setIndexers] = useState([]);

    const [userId, setUserId] = useState("");

    const [breaks, setBreaks] = useState([]);

    const [loading, setLoading] = useState(false);

    const [breakLoading, setBreakLoading] =
        useState(false);

    const [loadedUserId, setLoadedUserId] =
        useState("");

    const [saving, setSaving] = useState(false);

    const [error, setError] = useState("");

    const saveLock = useRef(false);

    // ==================================================
    // LOAD AVAILABLE INDEXERS
    // ==================================================

    useEffect(() => {

        if (!open) return;

        let active = true;

        const loadIndexers = async () => {

            setLoading(true);
            setError("");

            try {

                const data = await apiRequest(
                    "/work-time/indexers"
                );

                if (
                    !data.success ||
                    !Array.isArray(data.indexers)
                ) {
                    throw new Error(
                        data.message ||
                        "Unable to load Indexers."
                    );
                }

                if (!active) return;

                setIndexers(data.indexers);

            } catch (err) {

                if (active) {
                    setError(err.message);
                }

            } finally {

                if (active) {
                    setLoading(false);
                }
            }
        };

        loadIndexers();

        return () => {
            active = false;
        };

    }, [open]);

    // ==================================================
    // LOAD SELECTED EMPLOYEE BREAKS
    // ==================================================

    useEffect(() => {

        if (!open || !userId) return;

        let active = true;

        const loadBreaks = async () => {

            setBreakLoading(true);
            setLoadedUserId("");
            setBreaks([]);
            setError("");

            try {

                const data = await apiRequest(
                    `/work-time/break-config/${userId}`
                );

                if (
                    !data.success ||
                    !Array.isArray(data.breaks)
                ) {
                    throw new Error(
                        data.message ||
                        "Unable to load breaks."
                    );
                }

                if (!active) return;

                setBreaks(data.breaks);

                setLoadedUserId(userId);

            } catch (err) {

                if (active) {
                    setError(err.message);
                }

            } finally {

                if (active) {
                    setBreakLoading(false);
                }
            }
        };

        loadBreaks();

        return () => {
            active = false;
        };

    }, [open, userId]);

    // ==================================================
    // OPEN / CLOSE
    // ==================================================

    const handleOpen = () => {

        setIndexers([]);
        setUserId("");
        setBreaks([]);
        setLoadedUserId("");
        setError("");
        setBreakLoading(false);
        setOpen(true);
    };

    const handleClose = () => {

        if (saveLock.current) return;

        setOpen(false);
        setUserId("");
        setBreaks([]);
        setLoadedUserId("");
        setError("");
    };

    // ==================================================
    // SAVE BREAK CONFIGURATION
    // ==================================================

    const handleSave = async () => {

        if (
            !userId ||
            loadedUserId !== userId ||
            saveLock.current ||
            loading ||
            breakLoading
        ) return;

        const normalized = [];

        const names = new Set();

        for (const item of breaks) {

            const breakName = String(
                item.breakName || ""
            ).trim();

            const durationMinutes = Number(
                item.durationMinutes
            );

            if (!breakName || breakName.length > 100) {

                setError(
                    "Enter a valid name for every break."
                );

                return;
            }

            if (
                !Number.isInteger(durationMinutes) ||
                durationMinutes < 1 ||
                durationMinutes > 480
            ) {

                setError(
                    "Break duration must be between 1 and 480 minutes."
                );

                return;
            }

            if (names.has(breakName.toLowerCase())) {

                setError(
                    "Duplicate break names are not allowed."
                );

                return;
            }

            names.add(breakName.toLowerCase());

            normalized.push({
                breakName,
                durationMinutes,
            });
        }

        saveLock.current = true;

        setSaving(true);
        setError("");

        try {

            const data = await apiRequest(
                `/work-time/break-config/${userId}`,
                {
                    method: "PUT",

                    body: JSON.stringify({
                        breaks: normalized,
                    }),
                }
            );

            if (!data.success) {
                throw new Error(data.message);
            }

            toast.success(
                "Break configuration saved successfully."
            );

            setOpen(false);

        } catch (err) {

            setError(
                err.message ||
                "Unable to save breaks."
            );

        } finally {

            saveLock.current = false;

            setSaving(false);
        }
    };

    const ready =
        Boolean(userId) &&
        loadedUserId === userId &&
        !loading &&
        !breakLoading;

    // ==================================================
    // COMPONENT UI
    // ==================================================

    return (
        <>

            <Button
                variant="contained"

                startIcon={<CoffeeRoundedIcon />}

                onClick={handleOpen}

                sx={{
                    textTransform: "none",
                    borderRadius: 2,
                    fontWeight: 600,
                }}
            >
                Configure Breaks
            </Button>

            <Dialog
                open={open}

                onClose={handleClose}

                disableEscapeKeyDown={saving}

                fullWidth
                maxWidth="sm"

                slotProps={{
                    paper: {
                        sx: { borderRadius: 3 },
                    },
                }}
            >

                <DialogTitle
                    sx={{
                        position: "relative",
                        pr: 7,
                        fontWeight: 700,
                    }}
                >
                    Configure Employee Breaks

                    <IconButton
                        onClick={handleClose}
                        disabled={saving}
                        aria-label="Close"

                        sx={{
                            position: "absolute",
                            right: 12,
                            top: 12,
                        }}
                    >
                        <CloseRoundedIcon />
                    </IconButton>

                </DialogTitle>

                <DialogContent dividers>

                    {error && (
                        <Alert
                            severity="error"
                            sx={{ mb: 2 }}
                        >
                            {error}
                        </Alert>
                    )}

                    <Typography
                        fontSize={13}
                        fontWeight={600}
                        sx={{ mb: 1 }}
                    >
                        Select Indexer
                    </Typography>

                    <TextField
                        select
                        fullWidth
                        size="small"

                        value={userId}

                        disabled={loading || saving}

                        onChange={(event) => {

                            setLoadedUserId("");
                            setBreaks([]);
                            setError("");

                            setUserId(
                                event.target.value
                            );
                        }}

                        SelectProps={{

                            displayEmpty: true,

                            MenuProps: {

                                slotProps: {
                                    paper: {
                                        sx: {

                                            maxHeight: 216,

                                            overflowY: "auto",

                                            scrollbarWidth:
                                                "none",

                                            "&::-webkit-scrollbar": {
                                                display: "none",
                                            },

                                            "& .MuiMenuItem-root": {
                                                minHeight: 40,
                                            },
                                        },
                                    },
                                },
                            },
                        }}
                    >

                        <MenuItem value="">
                            Select Indexer...
                        </MenuItem>

                        {indexers.map((employee) => (

                            <MenuItem
                                key={employee.userId}
                                value={String(employee.userId)}
                            >
                                {employee.name}
                                {" — "}
                                {employee.employeeCode}
                            </MenuItem>
                        ))}

                    </TextField>

                    {(loading || breakLoading) && (

                        <Box
                            sx={{
                                textAlign: "center",
                                py: 3,
                            }}
                        >
                            <CircularProgress size={25} />
                        </Box>
                    )}

                    {!loading &&
                        indexers.length === 0 &&
                        !error && (

                        <Alert
                            severity="info"
                            sx={{ mt: 2 }}
                        >
                            No assigned Indexers available.
                        </Alert>
                    )}

                    {ready && (

                        <Box
                            sx={{ mt: 3 }}

                            component="fieldset"

                            disabled={saving}

                            style={{
                                border: 0,
                                padding: 0,
                                marginLeft: 0,
                                marginRight: 0,
                                minWidth: 0,
                            }}
                        >

                            <BreakConfigurationFields
                                value={breaks}

                                onChange={(value) => {
                                    if (!saveLock.current) {
                                        setBreaks(value);
                                    }
                                }}
                            />

                        </Box>
                    )}

                </DialogContent>

                <DialogActions sx={{ p: 2 }}>

                    <Button
                        onClick={handleClose}
                        disabled={saving}
                    >
                        Cancel
                    </Button>

                    <Button
                        variant="contained"

                        disabled={
                            !ready || saving
                        }

                        onClick={handleSave}

                        sx={{
                            textTransform: "none",
                            borderRadius: 2,
                        }}
                    >
                        {saving
                            ? "Saving..."
                            : "Save Breaks"}
                    </Button>

                </DialogActions>

            </Dialog>

        </>
    );
}

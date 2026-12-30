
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
    Checkbox,
} from "@mui/material";

import CoffeeRoundedIcon from "@mui/icons-material/CoffeeRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";

import BreakConfigurationFields from "./BreakConfigurationFields.jsx";

import apiRequest from "../lib/api.js";

import { useToast } from "./ToastProvider.jsx";

import { useConfirm } from "./ConfirmDialog.jsx";

import GroupsRoundedIcon from "@mui/icons-material/GroupsRounded";

import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";



// ======================================================
// EXISTING BULK BREAK CONFIGURATIONS
// ======================================================

function ExistingBulkBreaks({
    requestKey,
    selectedCount,
    saving,
    setSaving,
    saveLock,
    confirm,
    toast,
    onUseBreaks,
}) {

    const [rows, setRows] = useState([]);

    const [selected, setSelected] = useState([]);

    const [loading, setLoading] = useState(true);

    const [error, setError] = useState("");

    const [refresh, setRefresh] = useState(0);

    // ==================================================
    // LOAD EXISTING BREAKS
    // ==================================================

    useEffect(() => {

        let active = true;

        const loadExistingBreaks = async () => {

            setLoading(true);
            setError("");
            setRows([]);
            setSelected([]);

            if (!selectedCount) {
                setLoading(false);
                return;
            }

            try {

                const data = await apiRequest(
                    "/work-time/break-config/bulk/existing",
                    {
                        method: "POST",
                        body: requestKey,
                    }
                );

                if (
                    !data.success ||
                    !Array.isArray(data.breaks)
                ) {
                    throw new Error(
                        data.message ||
                        "Unable to load existing breaks."
                    );
                }

                if (active) {
                    setRows(data.breaks);
                }

            } catch (err) {

                if (active) {
                    setError(
                        err.message ||
                        "Unable to load existing breaks."
                    );
                }

            } finally {

                if (active) {
                    setLoading(false);
                }
            }
        };

        loadExistingBreaks();

        return () => {
            active = false;
        };

    }, [requestKey, selectedCount, refresh]);

    // ==================================================
    // GROUP BREAKS BY NAME AND DURATION
    // ==================================================

    const groupedMap = new Map();

    for (const item of rows) {

        const key = JSON.stringify([
            String(item.breakName).trim().toLowerCase(),
            Number(item.durationMinutes),
        ]);

        if (!groupedMap.has(key)) {

            groupedMap.set(key, {
                key,
                breakName: item.breakName,
                durationMinutes: Number(
                    item.durationMinutes
                ),
                configIds: [],
                userIds: new Set(),
                running: 0,
            });
        }

        const group = groupedMap.get(key);

        group.configIds.push(
            Number(item.breakConfigId)
        );

        group.userIds.add(
            Number(item.userId)
        );

        if (Number(item.isRunning) === 1) {
            group.running++;
        }
    }

    const groups = Array.from(
        groupedMap.values()
    );

    // Break configurations can be selected for copying,
    // even if a break is currently running.

    const selectedGroups = groups.filter(
        group => selected.includes(group.key)
    );

    const allSelected =
        groups.length > 0 &&
        groups.every(
            group => selected.includes(group.key)
        );

    // Select or deselect a break.

    const toggleGroup = (key) => {

        setSelected(current =>
            current.includes(key)
                ? current.filter(item => item !== key)
                : [...current, key]
        );

    };

    // Select or deselect all break groups.

    const toggleAll = () => {

        setSelected(
            allSelected
                ? []
                : groups.map(group => group.key)
        );

    };

    // Reuse existing break configuration.

    const handleUseSelected = () => {

        if (
            saving ||
            loading ||
            saveLock.current ||
            selectedGroups.length === 0
        ) return;

        setError("");

        if (selectedGroups.length > 20) {
            setError("Select no more than 20 breaks.");
            return;
        }

        const names = new Set();

        const copiedBreaks = [];

        for (const group of selectedGroups) {

            const breakName =
                String(group.breakName).trim();

            const nameKey =
                breakName.toLowerCase();

            // Prevent duplicate names with different durations.

            if (names.has(nameKey)) {

                setError(
                    "Select only one duration for each break name."
                );

                return;
            }

            names.add(nameKey);

            copiedBreaks.push({
                breakName,
                durationMinutes: Number(
                    group.durationMinutes
                ),
            });

        }

        // Open the configuration form
        // with the copied break details.

        onUseBreaks(copiedBreaks);

    };

    // ==================================================
    // DELETE EXISTING BREAKS
    // ==================================================

    const handleDelete = async (groupsToDelete) => {

        if (saveLock.current || loading) return;

        if (!groupsToDelete.length) return;

        if (groupsToDelete.some(group => group.running > 0)) {

            setError(
                "A selected break is currently running."
            );

            return;
        }

        const breakConfigIds = [
            ...new Set(
                groupsToDelete.flatMap(
                    group => group.configIds
                )
            )
        ];

        const affectedUsers = new Set(
            groupsToDelete.flatMap(
                group => [...group.userIds]
            )
        ).size;

        saveLock.current = true;

        setSaving(true);
        setError("");

        try {

            const confirmed = await confirm({

                title: "Delete break configurations?",

                message:
                    `Remove ${breakConfigIds.length} break configuration(s) from ${affectedUsers} employee(s)? Historical break records will be preserved.`,

                confirmLabel: "Delete Breaks",

                danger: true,
            });

            if (!confirmed) return;

            const data = await apiRequest(
                "/work-time/break-config/bulk/deactivate",
                {
                    method: "POST",

                    body: JSON.stringify({

                        ...JSON.parse(requestKey),

                        breakConfigIds,
                    }),
                }
            );

            if (!data.success) {

                throw new Error(
                    data.message ||
                    "Unable to delete selected breaks."
                );
            }

            toast.success(
                data.message ||
                "Break configurations removed successfully."
            );

            setSelected([]);

            // Reload existing configurations after deletion.

            setLoading(true);

            setRefresh(current => current + 1);

        } catch (err) {

            setError(
                err.message ||
                "Unable to delete selected breaks."
            );

        } finally {

            saveLock.current = false;

            setSaving(false);
        }
    };

    // ==================================================
    // EXISTING BREAKS UI
    // ==================================================

    return (

        <Box>

            {error && (

                <Alert
                    severity="error"
                    sx={{ mb: 2 }}
                >
                    {error}
                </Alert>
            )}

            <Box
                sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    mb: 2,
                }}
            >

                <Typography
                    fontSize={15}
                    fontWeight={700}
                >
                    Existing Breaks
                </Typography>

                <Button

                    size="small"

                    variant="outlined"

                    disabled={loading || saving}

                    onClick={() => {

                        setLoading(true);

                        setRefresh(current => current + 1);
                    }}

                    sx={{
                        textTransform: "none",
                        borderRadius: 2,
                    }}
                >
                    Refresh
                </Button>

            </Box>

            {loading ? (

                <Box
                    sx={{
                        textAlign: "center",
                        py: 4,
                    }}
                >
                    <CircularProgress size={28} />
                </Box>

            ) : selectedCount === 0 ? (

                <Alert severity="info">
                    Select employees to view their existing breaks.
                </Alert>

            ) : groups.length === 0 ? (

                <Alert severity="info">
                    {error
                        ? "Refresh to try loading breaks again."
                        : "No existing break configurations found."}
                </Alert>

            ) : (

                <>

                    <Box
                        sx={{
                            border: "1px solid #e2e8f0",
                            borderRadius: 2,
                            overflowX: "auto",
                        }}
                    >

                        <Box
                            component="table"
                            sx={{
                                width: "100%",
                                minWidth: 420,
                                borderCollapse: "collapse",

                                "& th": {
                                    bgcolor: "#f8fafc",
                                    color: "#64748b",
                                    fontSize: 12,
                                    fontWeight: 700,
                                    textAlign: "left",
                                    p: 1,
                                    whiteSpace: "nowrap",
                                },

                                "& td": {
                                    fontSize: 13,
                                    p: 1,
                                    borderTop:
                                        "1px solid #e2e8f0",
                                },
                            }}
                        >

                            <thead>

                                <tr>

                                    <th>
                                        <Checkbox

                                            size="small"

                                            checked={allSelected}

                                            indeterminate={
                                                selectedGroups.length > 0 &&
                                                !allSelected
                                            }

                                            disabled={
                                                saving ||
                                                !groups.length
                                            }

                                            onChange={toggleAll}
                                        />
                                    </th>

                                    <th>BREAK NAME</th>

                                    <th>DURATION</th>

                                    <th>USERS</th>

                                    <th>ACTION</th>

                                </tr>

                            </thead>

                            <tbody>

                                {groups.map(group => (

                                    <tr key={group.key}>

                                        <td>

                                            <Checkbox

                                                size="small"

                                                checked={
                                                    selected.includes(
                                                        group.key
                                                    )
                                                }

                                                disabled={saving}

                                                onChange={() =>
                                                    toggleGroup(
                                                        group.key
                                                    )
                                                }
                                            />

                                        </td>

                                        <td>

                                            <Typography
                                                fontSize={13}
                                                fontWeight={600}
                                            >
                                                {group.breakName}
                                            </Typography>

                                            {group.running > 0 && (

                                                <Typography

                                                    fontSize={11}

                                                    color="warning.main"
                                                >
                                                    {group.running} running
                                                </Typography>
                                            )}

                                        </td>

                                        <td>
                                            {group.durationMinutes} min
                                        </td>

                                        <td>
                                            {group.userIds.size}
                                        </td>

                                        <td>

                                            <IconButton

                                                size="small"

                                                color="error"

                                                title={
                                                    group.running > 0
                                                        ? "Break currently running"
                                                        : "Delete break"
                                                }

                                                aria-label={
                                                    `Delete ${group.breakName}`
                                                }

                                                disabled={
                                                    saving ||
                                                    group.running > 0
                                                }

                                                onClick={() =>
                                                    handleDelete([group])
                                                }
                                            >

                                                <DeleteOutlineRoundedIcon
                                                    fontSize="small"
                                                />

                                            </IconButton>

                                        </td>

                                    </tr>

                                ))}

                            </tbody>

                        </Box>

                    </Box>

                    <Typography

                        fontSize={12}

                        color="text.secondary"

                        sx={{ mt: 1.5 }}
                    >
                        {selectedGroups.length}
                        {" break group(s) selected."}
                    </Typography>

                    {groups.some(
                        group => group.running > 0
                    ) && (

                            <Alert

                                severity="warning"

                                sx={{ mt: 2 }}
                            >
                                Break groups containing a running
                                session cannot be deleted until
                                those sessions have ended.
                            </Alert>

                        )}


                    {/* APPLY EXISTING BREAKS TO EMPLOYEES */}

                    <Button
                        fullWidth
                        variant="contained"
                        disabled={
                            saving ||
                            loading ||
                            selectedGroups.length === 0
                        }
                        onClick={handleUseSelected}
                        sx={{
                            mt: 2,
                            textTransform: "none",
                            borderRadius: 2,
                            fontWeight: 600,
                        }}
                    >
                        Apply Selected Breaks
                    </Button>
                    <Button

                        fullWidth

                        variant="outlined"

                        color="error"

                        startIcon={
                            <DeleteOutlineRoundedIcon />
                        }

                        disabled={
                            saving ||
                            selectedGroups.length === 0 ||
                            selectedGroups.some(group => group.running > 0)
                        }

                        onClick={() =>
                            handleDelete(selectedGroups)
                        }

                        sx={{
                            mt: 2,
                            textTransform: "none",
                            borderRadius: 2,
                            fontWeight: 600,
                        }}
                    >

                        {saving
                            ? "Processing..."
                            : "Delete Selected Breaks"}

                    </Button>

                </>

            )}

        </Box>
    );
}
// ======================================================
// BULK BREAK CONFIGURATION
// ======================================================

export function BulkBreakConfiguration() {

    const toast = useToast();

    const { confirm, ConfirmElement } = useConfirm();

    const [open, setOpen] = useState(false);

    const [activeTab, setActiveTab] = useState("existing");

    const [indexers, setIndexers] = useState([]);

    const [scope, setScope] = useState("all");

    const [mode, setMode] = useState("missing");

    const [shiftId, setShiftId] = useState("");

    const [userIds, setUserIds] = useState([]);

    const [breaks, setBreaks] = useState([]);

    const [loading, setLoading] = useState(false);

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
                        "Unable to load employees."
                    );
                }

                if (active) {
                    setIndexers(data.indexers);
                }

            } catch (err) {

                if (active) {
                    setError(
                        err.message ||
                        "Unable to load employees."
                    );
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
    // AVAILABLE SHIFTS
    // ==================================================

    const shifts = Array.from(
        new Map(
            indexers
                .filter(
                    (employee) =>
                        employee.shiftId != null
                )
                .map((employee) => [
                    String(employee.shiftId),
                    {
                        id: String(employee.shiftId),
                        name:
                            employee.shiftName ||
                            `Shift ${employee.shiftId}`,
                    },
                ])
        ).values()
    );
    //Calculate selected employees.

    const selectedIndexers = indexers.filter(
        (employee) => {

            if (scope === "all") {
                return true;
            }

            if (scope === "shift") {
                return (
                    String(employee.shiftId) ===
                    String(shiftId)
                );
            }

            return userIds.includes(
                String(employee.userId)
            );
        }
    );

    // ==================================================
    // OPEN / CLOSE
    // ==================================================

    const handleOpen = () => {

        setActiveTab("existing");

        setIndexers([]);
        setScope("all");
        setMode("missing");
        setShiftId("");
        setUserIds([]);
        setBreaks([]);
        setError("");
        setLoading(true);
        setOpen(true);
    };

    const handleClose = () => {

        if (saveLock.current) return;

        setOpen(false);
        setError("");
    };

    // ==================================================
    // SAVE BULK CONFIGURATION
    // ==================================================

    const handleBulkSave = async () => {

        if (
            saveLock.current ||
            loading ||
            selectedIndexers.length === 0
        ) return;

        setError("");

        if (!breaks.length || breaks.length > 20) {

            setError(
                "Add between 1 and 20 breaks."
            );

            return;
        }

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

        try {

            // Confirm before modifying multiple employees.

            const confirmed = await confirm({

                title: "Apply bulk break configuration?",

                message:
                    mode === "replace"
                        ? `Replace existing break configurations for ${selectedIndexers.length} selected employee(s)?`
                        : `Add missing breaks for ${selectedIndexers.length} selected employee(s)? Existing active breaks will be preserved.`,

                confirmLabel: "Apply Configuration",

                danger: mode === "replace",
            });

            if (!confirmed) return;

            const data = await apiRequest(
                "/work-time/break-config/bulk",
                {
                    method: "POST",

                    body: JSON.stringify({

                        scope,

                        mode,

                        shiftId:
                            scope === "shift"
                                ? Number(shiftId)
                                : undefined,

                        userIds:
                            scope === "selected"
                                ? userIds.map(Number)
                                : undefined,

                        breaks: normalized,
                    }),
                }
            );

            if (!data.success) {

                throw new Error(
                    data.message ||
                    "Unable to apply break configuration."
                );
            }

            toast.success(
                `${data.configured} Employee(s) configured. ${data.skipped} skipped.`
            );

            setOpen(false);

        } catch (err) {

            setError(
                err.message ||
                "Unable to apply bulk configuration."
            );

        } finally {

            saveLock.current = false;

            setSaving(false);
        }
    };

    // ==================================================
    // BULK CONFIGURATION UI
    // ==================================================

    return (
        <>

            <Button

                variant="outlined"

                startIcon={<GroupsRoundedIcon />}

                onClick={handleOpen}

                sx={{
                    textTransform: "none",
                    borderRadius: 2,
                    fontWeight: 600,
                }}
            >
                Bulk Configure Breaks
            </Button>

            <Dialog

                open={open}

                onClose={handleClose}

                disableEscapeKeyDown={saving}

                fullWidth

                maxWidth="sm"

                slotProps={{
                    paper: {
                        sx: {
                            borderRadius: 3,
                        },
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

                    Bulk Break Configuration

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

                    <Tabs

                        value={activeTab}

                        onChange={(_, value) => {

                            setActiveTab(value);

                            setError("");
                        }}

                        variant="fullWidth"

                        sx={{
                            mb: 2,
                            borderBottom: "1px solid #e2e8f0",

                            "& .MuiTab-root": {
                                textTransform: "none",
                                fontWeight: 600,
                                fontSize: 13,
                            },
                        }}
                    >

                        <Tab
                            label="Existing Breaks"
                            value="existing"
                            disabled={saving}
                        />

                        <Tab
                            label="Add / Configure Breaks"
                            value="configure"
                            disabled={saving}
                        />

                    </Tabs>

                    {error && (
                        <Alert
                            severity="error"
                            sx={{ mb: 2 }}
                        >
                            {error}
                        </Alert>
                    )}

                    {loading ? (

                        <Box
                            sx={{
                                textAlign: "center",
                                py: 4,
                            }}
                        >
                            <CircularProgress size={30} />
                        </Box>

                    ) : (

                        <>

                            <Typography
                                fontSize={13}
                                fontWeight={600}
                                sx={{ mb: 1 }}
                            >
                                {activeTab === "existing"
                                    ? "View Existing Breaks For"
                                    : "Apply Configuration To"}
                            </Typography>

                            <TextField
                                select
                                fullWidth
                                size="small"

                                value={scope}

                                disabled={saving}

                                onChange={(event) => {

                                    setScope(
                                        event.target.value
                                    );

                                    setShiftId("");
                                    setUserIds([]);
                                    setError("");
                                }}
                            >

                                <MenuItem value="all">
                                    All Active Indexers &amp; Team Leaders
                                </MenuItem>

                                <MenuItem value="shift">
                                    Shift-wise Employees
                                </MenuItem>

                                <MenuItem value="selected">
                                    Selected Employees
                                </MenuItem>

                            </TextField>

                            {/* SHIFT SELECTION */}

                            {scope === "shift" && (

                                <TextField

                                    select

                                    fullWidth

                                    size="small"

                                    label="Select Shift"

                                    value={shiftId}

                                    disabled={saving}

                                    onChange={(event) =>
                                        setShiftId(
                                            event.target.value
                                        )
                                    }

                                    sx={{ mt: 2 }}
                                >

                                    <MenuItem value="">
                                        Select Shift
                                    </MenuItem>

                                    {shifts.map((shift) => (

                                        <MenuItem
                                            key={shift.id}
                                            value={shift.id}
                                        >
                                            {shift.name}
                                        </MenuItem>

                                    ))}

                                </TextField>
                            )}

                            {/* MULTIPLE EMPLOYEE SELECTION */}

                            {scope === "selected" && (

                                <TextField

                                    select

                                    fullWidth

                                    size="small"

                                    label="Select Employees"

                                    value={userIds}

                                    disabled={saving}

                                    onChange={(event) => {

                                        const value =
                                            event.target.value;

                                        setUserIds(
                                            typeof value === "string"
                                                ? value.split(",")
                                                : value
                                        );
                                    }}

                                    SelectProps={{

                                        multiple: true,

                                        renderValue: (selected) =>
                                            `${selected.length} Employee(s) selected`,
                                    }}

                                    sx={{ mt: 2 }}
                                >

                                    {indexers.map((employee) => (

                                        <MenuItem

                                            key={employee.userId}

                                            value={String(
                                                employee.userId
                                            )}
                                        >

                                            <Checkbox
                                                checked={userIds.includes(
                                                    String(employee.userId)
                                                )}
                                            />

                                            {employee.name}
                                            {" — "}
                                            {employee.employeeCode}

                                        </MenuItem>

                                    ))}

                                </TextField>
                            )}

                            {/* EMPLOYEE COUNT */}

                            <Alert
                                severity="info"
                                sx={{ mt: 2, mb: 2 }}
                            >
                                {selectedIndexers.length}
                                {" Employee(s) selected."}
                            </Alert>

                            {activeTab === "existing" ? (

                                <ExistingBulkBreaks

                                    key={JSON.stringify([
                                        scope,
                                        shiftId,
                                        userIds,
                                    ])}

                                    requestKey={JSON.stringify({

                                        scope,

                                        shiftId:
                                            scope === "shift"
                                                ? Number(shiftId)
                                                : undefined,

                                        userIds:
                                            scope === "selected"
                                                ? userIds.map(Number)
                                                : undefined,
                                    })}

                                    selectedCount={selectedIndexers.length}

                                    saving={saving}

                                    setSaving={setSaving}

                                    saveLock={saveLock}

                                    confirm={confirm}

                                    toast={toast}

                                    onUseBreaks={(copiedBreaks) => {
                                        if (saveLock.current) return;

                                        setBreaks(copiedBreaks);
                                        setMode("missing");
                                        setScope("selected");
                                        setShiftId("");
                                        setUserIds([]);
                                        setError("");
                                        setActiveTab("configure");
                                    }}
                                />

                            ) : (

                                <>
                                    {/* CONFIGURATION MODE */}

                                    <Typography
                                        fontSize={13}
                                        fontWeight={600}
                                        sx={{ mb: 1 }}
                                    >
                                        Configuration Mode
                                    </Typography>

                                    <TextField

                                        select

                                        fullWidth

                                        size="small"

                                        value={mode}

                                        disabled={saving}

                                        onChange={(event) =>
                                            setMode(
                                                event.target.value
                                            )
                                        }

                                        sx={{ mb: 2 }}
                                    >

                                        <MenuItem value="missing">
                                            Add Missing Breaks Only
                                        </MenuItem>

                                        <MenuItem value="replace">
                                            Replace Existing Breaks
                                        </MenuItem>

                                    </TextField>

                                    {mode === "replace" && (

                                        <Alert
                                            severity="warning"
                                            sx={{ mb: 2 }}
                                        >
                                            Existing active break
                                            configurations for the
                                            selected employees will
                                            be replaced.
                                        </Alert>
                                    )}

                                    {/* REUSE EXISTING BREAK FIELDS */}

                                    <Box
                                        component="fieldset"

                                        disabled={saving}

                                        sx={{
                                            border: 0,
                                            p: 0,
                                            m: 0,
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

                                </>

                            )}

                        </>

                    )}

                </DialogContent>

                <DialogActions sx={{ p: 2 }}>

                    <Button

                        onClick={handleClose}

                        disabled={saving}

                        sx={{
                            textTransform: "none",
                        }}
                    >

                        {activeTab === "existing"
                            ? "Close"
                            : "Cancel"}

                    </Button>

                    {activeTab === "configure" && (

                        <Button

                            variant="contained"

                            onClick={handleBulkSave}

                            disabled={
                                loading ||
                                saving ||
                                !breaks.length ||
                                selectedIndexers.length === 0
                            }

                            sx={{
                                textTransform: "none",
                                borderRadius: 2,
                            }}
                        >

                            {saving
                                ? "Processing..."
                                : "Apply Bulk Configuration"}

                        </Button>

                    )}

                </DialogActions>

            </Dialog>

            {ConfirmElement}

        </>
    );
}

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
                        "Unable to load employees."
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

            <Box
                sx={{
                    display: "flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 1.5,
                }}
            >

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

                <BulkBreakConfiguration />

            </Box>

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
                        Select Employee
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
                            Select Employee...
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
                                No eligible employees available.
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

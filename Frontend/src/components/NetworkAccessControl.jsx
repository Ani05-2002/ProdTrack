import { useEffect, useState } from "react";

import {
    Box,
    Paper,
    Stack,
    Typography,
    Button,
    Alert,
    Chip,
    Switch,
    Checkbox,
    FormControlLabel,
    TextField,
    Divider,
    CircularProgress,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    IconButton,
    Tooltip,
} from "@mui/material";

import WifiRoundedIcon from "@mui/icons-material/WifiRounded";
import ShieldRoundedIcon from "@mui/icons-material/ShieldRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";

import apiRequest from "../lib/api.js";

// ======================================================
// CONFIGURATION
// ======================================================

const API_PATH = "/admin/network-access";

const ROLE_OPTIONS = [
    { value: "indexer", label: "Indexer" },
    { value: "lead", label: "Team Lead" },
    { value: "manager", label: "Manager" },
    { value: "assistant_manager", label: "Assistant Manager" },
    { value: "operations_manager", label: "Operations Manager" },
    { value: "hr", label: "HR" },
];

const EMPTY_FORM = {
    officeName: "",
    ipAddress: "",
    description: "",
    isActive: true,
};

const cardSx = {
    p: 3,
    borderRadius: 3,
    border: "1px solid",
    borderColor: "divider",
    bgcolor: "rgba(255,255,255,0.65)",
};

const buttonSx = {
    textTransform: "none",
    borderRadius: 2,
    fontWeight: 700,
};

// ======================================================
// NETWORK ACCESS CONTROL
// ======================================================

export default function NetworkAccessControl() {
    const [enabled, setEnabled] = useState(false);
    const [restrictedRoles, setRestrictedRoles] =
        useState(["indexer", "lead"]);

    const [networks, setNetworks] = useState([]);
    const [currentIp, setCurrentIp] = useState("");

    const [loading, setLoading] = useState(true);
    const [loaded, setLoaded] = useState(false);
    const [saving, setSaving] = useState(false);

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form, setForm] = useState({ ...EMPTY_FORM });

    const [deleteTarget, setDeleteTarget] = useState(null);

    // ==================================================
    // LOAD SETTINGS
    // ==================================================

    const loadData = async (loadSettings = true) => {
        setLoading(true);
        setLoaded(false);
        setError("");

        try {
            const response = await apiRequest(API_PATH);

            if (!response.success) {
                throw new Error(
                    response.message || "Unable to load settings."
                );
            }

            if (loadSettings) {
                setEnabled(response.enabled === true);
                setRestrictedRoles(
                    response.restrictedRoles || []
                );
            }

            setNetworks(response.networks || []);
            setCurrentIp(response.currentIp || "");
            setLoaded(true);

        } catch (err) {
            setError(err.message || "Unable to load network settings.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
    }, []);

    // ==================================================
    // CHANGE RESTRICTED ROLES
    // ==================================================

    const toggleRole = (role) => {
        setRestrictedRoles(previous =>
            previous.includes(role)
                ? previous.filter(item => item !== role)
                : [...previous, role]
        );
    };

    // ==================================================
    // SAVE GLOBAL SETTINGS
    // ==================================================

    const saveSettings = async () => {
        setError("");
        setSuccess("");

        if (enabled && !restrictedRoles.length) {
            setError("Select at least one restricted role.");
            return;
        }

        if (
            enabled &&
            !networks.some(network => network.isActive)
        ) {
            setError("Add at least one active office IP address.");
            return;
        }

        setSaving(true);

        try {
            const response = await apiRequest(
                `${API_PATH}/settings`,
                {
                    method: "PUT",
                    body: JSON.stringify({
                        enabled,
                        restrictedRoles,
                    }),
                }
            );

            setSuccess(response.message);
            await loadData();

        } catch (err) {
            setError(err.message || "Unable to save settings.");
        } finally {
            setSaving(false);
        }
    };

    // ==================================================
    // OPEN ADD NETWORK DIALOG
    // ==================================================

    const openAddDialog = () => {
        setEditingId(null);
        setForm({ ...EMPTY_FORM });
        setError("");
        setSuccess("");
        setDialogOpen(true);
    };

    // ==================================================
    // OPEN EDIT NETWORK DIALOG
    // ==================================================

    const openEditDialog = (network) => {
        setEditingId(network.networkId);

        setForm({
            officeName: network.officeName,
            ipAddress: network.ipAddress,
            description: network.description || "",
            isActive: network.isActive,
        });

        setError("");
        setSuccess("");
        setDialogOpen(true);
    };

    // ==================================================
    // SAVE OFFICE NETWORK
    // ==================================================

    const saveNetwork = async () => {
        setError("");
        setSuccess("");

        if (
            !form.officeName.trim() ||
            !form.ipAddress.trim()
        ) {
            setError("Network name and IP address are required.");
            return;
        }

        setSaving(true);

        try {
            const response = await apiRequest(
                editingId
                    ? `${API_PATH}/networks/${editingId}`
                    : `${API_PATH}/networks`,
                {
                    method: editingId ? "PUT" : "POST",
                    body: JSON.stringify(form),
                }
            );

            setDialogOpen(false);
            setSuccess(response.message);

            await loadData(false);

        } catch (err) {
            setError(err.message || "Unable to save network.");
        } finally {
            setSaving(false);
        }
    };

    // ==================================================
    // ACTIVATE / DEACTIVATE NETWORK
    // ==================================================

    const toggleNetwork = async (network) => {
        setSaving(true);
        setError("");
        setSuccess("");

        try {
            const response = await apiRequest(
                `${API_PATH}/networks/${network.networkId}`,
                {
                    method: "PUT",
                    body: JSON.stringify({
                        officeName: network.officeName,
                        ipAddress: network.ipAddress,
                        description: network.description || "",
                        isActive: !network.isActive,
                    }),
                }
            );

            setSuccess(response.message);
            await loadData(false);

        } catch (err) {
            setError(err.message || "Unable to update network.");
        } finally {
            setSaving(false);
        }
    };

    // ==================================================
    // DELETE NETWORK
    // ==================================================

    const deleteNetwork = async () => {
        if (!deleteTarget) return;

        setSaving(true);
        setError("");
        setSuccess("");

        try {
            const response = await apiRequest(
                `${API_PATH}/networks/${deleteTarget.networkId}`,
                { method: "DELETE" }
            );

            setDeleteTarget(null);
            setSuccess(response.message);

            await loadData(false);

        } catch (err) {
            setError(err.message || "Unable to delete network.");
        } finally {
            setSaving(false);
        }
    };

    const busy = loading || saving;

    // ==================================================
    // USER INTERFACE
    // ==================================================

    return (
        <Stack spacing={3} sx={{ mt: 3 }}>

            {/* HEADER */}

            <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
            >
                <Box>
                    <Typography variant="h5" fontWeight={800}>
                        Network Access Control
                    </Typography>

                    <Typography
                        variant="body2"
                        color="text.secondary"
                    >
                        Manage authorized office networks and employee access.
                    </Typography>
                </Box>

                <Button
                    variant="outlined"
                    startIcon={<RefreshRoundedIcon />}
                    disabled={busy}
                    onClick={() => loadData()}
                    sx={buttonSx}
                >
                    Refresh
                </Button>
            </Stack>

            {error && !dialogOpen && !deleteTarget && (
                <Alert severity="error" onClose={() => setError("")}>
                    {error}
                </Alert>
            )}

            {success && (
                <Alert severity="success" onClose={() => setSuccess("")}>
                    {success}
                </Alert>
            )}

            <Alert severity="info">
                When enabled, selected employee roles can access
                ProdTrack only through authorized office networks.
                Administrators are always exempt.
            </Alert>

            {loading && (
                <Box sx={{ textAlign: "center", py: 2 }}>
                    <CircularProgress size={28} />
                </Box>
            )}

            {/* CURRENT IP ADDRESS */}

            <Paper elevation={0} sx={cardSx}>
                <Stack
                    direction="row"
                    spacing={2}
                    alignItems="center"
                >
                    <WifiRoundedIcon
                        sx={{
                            color: "#2563eb",
                            fontSize: 40,
                        }}
                    />

                    <Box>
                        <Typography
                            variant="body2"
                            color="text.secondary"
                        >
                            Current Network IP Address
                        </Typography>

                        <Typography variant="h5" fontWeight={800}>
                            {loaded
                                ? currentIp || "Unavailable"
                                : "Unavailable"}
                        </Typography>
                    </Box>
                </Stack>
            </Paper>

            {/* GLOBAL RESTRICTION SETTINGS */}

            <Paper elevation={0} sx={cardSx}>

                <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                >
                    <Box>
                        <Typography fontWeight={800}>
                            Enable Office Network Restriction
                        </Typography>

                        <Typography
                            variant="body2"
                            color="text.secondary"
                        >
                            Restrict selected roles to approved office networks.
                        </Typography>
                    </Box>

                    <Switch
                        checked={enabled}
                        disabled={busy || !loaded}
                        onChange={event =>
                            setEnabled(event.target.checked)
                        }
                    />
                </Stack>

                <Divider sx={{ my: 2 }} />

                <Typography fontWeight={700} sx={{ mb: 1 }}>
                    Restricted Roles
                </Typography>

                <Box
                    sx={{
                        display: "grid",
                        gridTemplateColumns: {
                            xs: "1fr",
                            sm: "1fr 1fr",
                            lg: "1fr 1fr 1fr",
                        },
                    }}
                >
                    {ROLE_OPTIONS.map(role => (
                        <FormControlLabel
                            key={role.value}
                            label={role.label}
                            control={
                                <Checkbox
                                    checked={restrictedRoles.includes(
                                        role.value
                                    )}
                                    disabled={busy || !loaded}
                                    onChange={() => toggleRole(role.value)}
                                />
                            }
                        />
                    ))}
                </Box>

                <Alert
                    severity="info"
                    icon={<ShieldRoundedIcon />}
                    sx={{ mt: 2 }}
                >
                    Administrator is always exempt from network restrictions.
                </Alert>

                <Stack
                    direction="row"
                    justifyContent="flex-end"
                    sx={{ mt: 2 }}
                >
                    <Button
                        variant="contained"
                        startIcon={<SaveRoundedIcon />}
                        disabled={busy || !loaded}
                        onClick={saveSettings}
                        sx={buttonSx}
                    >
                        Save Settings
                    </Button>
                </Stack>

            </Paper>

            {/* AUTHORIZED NETWORK LIST */}

            <Paper elevation={0} sx={cardSx}>

                <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{ mb: 3 }}
                >
                    <Typography variant="h6" fontWeight={800}>
                        Authorized Office Networks
                    </Typography>

                    <Button
                        variant="contained"
                        startIcon={<AddRoundedIcon />}
                        disabled={busy || !loaded}
                        onClick={openAddDialog}
                        sx={{
                            ...buttonSx,
                            ml: 3,
                            transform: "translateY(-8px)"
                        }}
                    >
                        Add Network
                    </Button>
                </Stack>

                <TableContainer>
                    <Table size="small">

                        <TableHead>
                            <TableRow sx={{ bgcolor: "#dfe7f6" }}>
                                {[
                                    "WI-FI / NETWORK NAME",
                                    "IP ADDRESS",
                                    "DESCRIPTION",
                                    "STATUS",
                                    "ACTIONS",
                                ].map(label => (
                                    <TableCell
                                        key={label}
                                        sx={{ fontWeight: 800 }}
                                    >
                                        {label}
                                    </TableCell>
                                ))}
                            </TableRow>
                        </TableHead>

                        <TableBody>

                            {loaded && networks.length === 0 && (
                                <TableRow>
                                    <TableCell
                                        colSpan={5}
                                        align="center"
                                        sx={{ py: 5 }}
                                    >
                                        No authorized networks added.
                                    </TableCell>
                                </TableRow>
                            )}

                            {loaded && networks.map(network => (
                                <TableRow
                                    key={network.networkId}
                                    hover
                                >
                                    <TableCell sx={{ fontWeight: 700 }}>
                                        {network.officeName}
                                    </TableCell>

                                    <TableCell>
                                        {network.ipAddress}
                                    </TableCell>

                                    <TableCell>
                                        {network.description || "—"}
                                    </TableCell>

                                    <TableCell>
                                        <Chip
                                            size="small"
                                            label={
                                                network.isActive
                                                    ? "Active"
                                                    : "Inactive"
                                            }
                                            color={
                                                network.isActive
                                                    ? "success"
                                                    : "default"
                                            }
                                        />
                                    </TableCell>

                                    <TableCell>
                                        <Stack
                                            direction="row"
                                            alignItems="center"
                                        >
                                            <Tooltip title="Activate / Deactivate">
                                                <span>
                                                    <Switch
                                                        size="small"
                                                        checked={network.isActive}
                                                        disabled={busy}
                                                        onChange={() =>
                                                            toggleNetwork(network)
                                                        }
                                                    />
                                                </span>
                                            </Tooltip>

                                            <Tooltip title="Edit Network">
                                                <span>
                                                    <IconButton
                                                        color="primary"
                                                        disabled={busy}
                                                        onClick={() =>
                                                            openEditDialog(network)
                                                        }
                                                    >
                                                        <EditRoundedIcon />
                                                    </IconButton>
                                                </span>
                                            </Tooltip>

                                            <Tooltip title="Delete Network">
                                                <span>
                                                    <IconButton
                                                        color="error"
                                                        disabled={busy}
                                                        onClick={() => {
                                                            setError("");
                                                            setDeleteTarget(network);
                                                        }}
                                                    >
                                                        <DeleteOutlineRoundedIcon />
                                                    </IconButton>
                                                </span>
                                            </Tooltip>
                                        </Stack>
                                    </TableCell>

                                </TableRow>
                            ))}

                        </TableBody>

                    </Table>
                </TableContainer>

            </Paper>

            {/* ADD / EDIT NETWORK DIALOG */}

            <Dialog
                open={dialogOpen}
                onClose={() => !saving && setDialogOpen(false)}
                fullWidth
                maxWidth="sm"
            >
                <DialogTitle fontWeight={800}>
                    {editingId ? "Edit Office Network" : "Add Office Network"}
                </DialogTitle>

                <DialogContent>
                    <Stack spacing={2.5} sx={{ pt: 1 }}>

                        {error && <Alert severity="error">{error}</Alert>}

                        <TextField
                            label="Wi-Fi / Network Name"
                            fullWidth
                            required
                            value={form.officeName}
                            disabled={saving}
                            onChange={event =>
                                setForm(previous => ({
                                    ...previous,
                                    officeName: event.target.value,
                                }))
                            }
                        />

                        <TextField
                            label="Public IP Address"
                            fullWidth
                            required
                            value={form.ipAddress}
                            disabled={saving}
                            onChange={event =>
                                setForm(previous => ({
                                    ...previous,
                                    ipAddress: event.target.value,
                                }))
                            }
                        />

                        <Button
                            variant="outlined"
                            disabled={!currentIp || saving}
                            startIcon={<WifiRoundedIcon />}
                            onClick={() =>
                                setForm(previous => ({
                                    ...previous,
                                    ipAddress: currentIp,
                                }))
                            }
                            sx={buttonSx}
                        >
                            Use Current Network IP
                        </Button>

                        <TextField
                            label="Description"
                            fullWidth
                            multiline
                            rows={3}
                            value={form.description}
                            disabled={saving}
                            onChange={event =>
                                setForm(previous => ({
                                    ...previous,
                                    description: event.target.value,
                                }))
                            }
                        />

                        {editingId !== null && (
                            <FormControlLabel
                                label="Active Network"
                                control={
                                    <Switch
                                        checked={form.isActive}
                                        disabled={saving}
                                        onChange={event =>
                                            setForm(previous => ({
                                                ...previous,
                                                isActive: event.target.checked,
                                            }))
                                        }
                                    />
                                }
                            />
                        )}

                    </Stack>
                </DialogContent>

                <DialogActions sx={{ p: 3 }}>
                    <Button
                        disabled={saving}
                        onClick={() => setDialogOpen(false)}
                        sx={buttonSx}
                    >
                        Cancel
                    </Button>

                    <Button
                        variant="contained"
                        disabled={saving}
                        onClick={saveNetwork}
                        sx={buttonSx}
                    >
                        {saving ? "Saving..." : "Save Network"}
                    </Button>
                </DialogActions>

            </Dialog>

            {/* DELETE CONFIRMATION */}

            <Dialog
                open={Boolean(deleteTarget)}
                onClose={() => !saving && setDeleteTarget(null)}
            >
                <DialogTitle fontWeight={800}>
                    Delete Office Network?
                </DialogTitle>

                <DialogContent>

                    {error && (
                        <Alert severity="error" sx={{ mb: 2 }}>
                            {error}
                        </Alert>
                    )}

                    <Typography>
                        Are you sure you want to delete{" "}
                        <strong>{deleteTarget?.officeName}</strong>
                        {" "}({deleteTarget?.ipAddress})?
                    </Typography>

                    <Typography
                        variant="body2"
                        color="error"
                        sx={{ mt: 2 }}
                    >
                        This action cannot be undone.
                    </Typography>

                </DialogContent>

                <DialogActions sx={{ p: 3 }}>
                    <Button
                        disabled={saving}
                        onClick={() => setDeleteTarget(null)}
                        sx={buttonSx}
                    >
                        Cancel
                    </Button>

                    <Button
                        variant="contained"
                        color="error"
                        disabled={saving}
                        onClick={deleteNetwork}
                        sx={buttonSx}
                    >
                        {saving ? "Deleting..." : "Delete Network"}
                    </Button>
                </DialogActions>
            </Dialog>

        </Stack>
    );
}
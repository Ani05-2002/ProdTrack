
import { useEffect, useState } from "react";

import {
  Box,
  Paper,
  Typography,
  Button,
  Chip,
  Stack,
  Alert,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from "@mui/material";

import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import PeopleAltRoundedIcon from "@mui/icons-material/PeopleAltRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import NotificationsActiveRoundedIcon from "@mui/icons-material/NotificationsActiveRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import WorkOutlineRoundedIcon from "@mui/icons-material/WorkOutlineRounded";

import apiRequest from "../../lib/api.js";
import RecruitmentFormBuilder from "./RecruitmentFormBuilder.jsx";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import PublishRoundedIcon from "@mui/icons-material/PublishRounded";
import BlockRoundedIcon from "@mui/icons-material/BlockRounded";
import QrCode2RoundedIcon from "@mui/icons-material/QrCode2Rounded";
import RecruitmentQRDialog from "../../components/recruitment/RecruitmentQRDialog.jsx";
import RecruitmentCandidates from "./RecruitmentCandidates.jsx";
import GroupRoundedIcon from "@mui/icons-material/GroupRounded";
import RecruitmentRetentionDialog from "../../components/recruitment/RecruitmentRetentionDialog.jsx";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
// ======================================================
// SUMMARY CARD
// ======================================================

function SummaryCard({ title, value, icon: Icon, color }) {
  return (
    <Paper
      elevation={0}
      sx={{
        p: 2.5,
        borderRadius: 3,
        border: "1px solid",
        borderColor: "divider",
        height: "100%",
        boxSizing: "border-box",
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        spacing={2}
      >
        <Box
          sx={{
            width: 52,
            height: 52,
            borderRadius: 2.5,
            bgcolor: `${color}15`,
            color: color,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon sx={{ fontSize: 28 }} />
        </Box>

        <Box>
          <Typography
            variant="body2"
            color="text.secondary"
          >
            {title}
          </Typography>

          <Typography
            variant="h4"
            fontWeight={700}
            sx={{ color }}
          >
            {value}
          </Typography>
        </Box>
      </Stack>
    </Paper>
  );
}

// ======================================================
// STATUS CHIP
// ======================================================
function FormStatus({ status }) {
  const statusConfig = {
    DRAFT: {
      label: "Draft",
      color: "#92400e",
      background: "#fef3c7",
      border: "#f59e0b",
    },

    PUBLISHED: {
      label: "Published",
      color: "#166534",
      background: "#dcfce7",
      border: "#22c55e",
    },

    CLOSED: {
      label: "Closed",
      color: "#991b1b",
      background: "#fee2e2",
      border: "#ef4444",
    },
  };

  const current = statusConfig[status] || {
    label: status,
    color: "#475569",
    background: "#f1f5f9",
    border: "#94a3b8",
  };

  return (
    <Chip
      label={current.label}
      size="small"
      sx={{
        color: `${current.color} !important`,
        backgroundColor: `${current.background} !important`,
        border: `1px solid ${current.border}`,
        fontWeight: 700,
        fontSize: 12,
        minWidth: 85,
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
// RECRUITMENT PAGE
// ======================================================

export default function Recruitment() {
  const [forms, setForms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showFormBuilder, setShowFormBuilder] = useState(false);
  const [editingFormId, setEditingFormId] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [qrDialogOpen, setQrDialogOpen] = useState(false);
  const [selectedQRForm, setSelectedQRForm] = useState(null);
  const [showCandidates, setShowCandidates] = useState(false);

  const [selectedCandidateFormId, setSelectedCandidateFormId] =
    useState(null);

  const [retentionDialogOpen, setRetentionDialogOpen] =
    useState(false);

  const [selectedRetentionFormId, setSelectedRetentionFormId] =
    useState(null);

  // ====================================================
  // LOAD RECRUITMENT FORMS
  // ====================================================

  const loadForms = async () => {
    setLoading(true);
    setError("");

    try {
      const data = await apiRequest(
        "/recruitment/forms"
      );

      if (!data.success) {
        throw new Error(
          data.message ||
          "Unable to load recruitment forms."
        );
      }

      setForms(
        Array.isArray(data.forms)
          ? data.forms
          : []
      );
    } catch (err) {
      console.error(
        "Recruitment loading error:",
        err
      );

      setError(
        err.message ||
        "Failed to load recruitment forms."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadForms();
  }, []);

  // Open builder to create a new recruitment form.
  const handleCreateForm = () => {
    setEditingFormId(null);
    setShowFormBuilder(true);
  };

  // Return to recruitment dashboard.
  const handleBackToRecruitment = () => {
    setShowFormBuilder(false);
    setEditingFormId(null);
  };

  // Refresh recruitment forms after saving.
  const handleFormSaved = () => {
    setShowFormBuilder(false);
    setEditingFormId(null);
    loadForms();
  };

  // Edit an existing recruitment form.
  const handleEditForm = (formId) => {
    setEditingFormId(formId);
    setShowFormBuilder(true);
  };

  // Open QR Code dialog.
  const handleOpenQRDialog = (form) => {
    setSelectedQRForm(form);
    setQrDialogOpen(true);
  };

  // Close QR Code dialog.
  const handleCloseQRDialog = () => {
    setQrDialogOpen(false);
  };

  // ======================================================
  // OPEN CANDIDATE MANAGEMENT PAGE
  // ======================================================

  const handleViewCandidates = (formId = null) => {
    setSelectedCandidateFormId(formId);
    setShowCandidates(true);
  };

  // ======================================================
  // RETURN TO RECRUITMENT DASHBOARD
  // ======================================================

  const handleBackFromCandidates = () => {
    setShowCandidates(false);
    setSelectedCandidateFormId(null);
    loadForms();
  };

  // ======================================================
  // OPEN RETENTION SETTINGS
  // ======================================================

  const handleOpenRetentionSettings = (formId) => {
    setSelectedRetentionFormId(formId);
    setRetentionDialogOpen(true);
  };

  // ======================================================
  // CLOSE RETENTION SETTINGS
  // ======================================================

  const handleCloseRetentionSettings = () => {
    setRetentionDialogOpen(false);
    setSelectedRetentionFormId(null);
  };

  // ======================================================
  // RETENTION SETTINGS SAVED
  // ======================================================

  const handleRetentionSettingsSaved = () => {
    loadForms();
  };

  // Open confirmation dialog.
  const handleFormAction = (form, action) => {
    setConfirmAction({
      form,
      action,
    });
  };

  // Execute publish, close or delete action.
  const executeFormAction = async () => {
    if (!confirmAction || actionLoading) return;

    const { form, action } = confirmAction;

    setActionLoading(true);
    setError("");

    try {
      let endpoint = `/recruitment/forms/${form.form_id}`;

      if (action === "publish") {
        endpoint += "/publish";
      }

      if (action === "close") {
        endpoint += "/close";
      }

      const response = await apiRequest(endpoint, {
        method: action === "delete" ? "DELETE" : "POST",
      });

      if (!response.success) {
        throw new Error(
          response.message || "Unable to complete action."
        );
      }

      setConfirmAction(null);

      await loadForms();

    } catch (err) {
      setConfirmAction(null);

      setError(
        err.message || "Unable to complete action."
      );

    } finally {
      setActionLoading(false);
    }
  };
  // ====================================================
  // DASHBOARD COUNTS
  // ====================================================

  const totalForms = forms.length;

  const activeForms = forms.filter(
    (form) => form.status === "PUBLISHED"
  ).length;

  const totalCandidates = forms.reduce(
    (total, form) =>
      total + Number(form.application_count || 0),
    0
  );

  const unreadApplications = forms.reduce(
    (total, form) =>
      total + Number(form.unread_count || 0),
    0
  );

  // ====================================================
  // PAGE UI
  // ====================================================
  if (showFormBuilder) {
    return (
      <RecruitmentFormBuilder
        key={editingFormId ?? "new"}
        formId={editingFormId}
        onBack={handleBackToRecruitment}
        onSaved={handleFormSaved}
      />
    );
  }
  // ======================================================
  // DISPLAY CANDIDATE MANAGEMENT PAGE
  // ======================================================

  if (showCandidates) {
    return (
      <RecruitmentCandidates
        key={selectedCandidateFormId ?? "all"}
        formId={selectedCandidateFormId}
        onBack={handleBackFromCandidates}
      />
    );
  }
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
        alignItems={{ xs: "flex-start", sm: "center" }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Stack
            direction="row"
            alignItems="center"
            spacing={1}
          >
            <WorkOutlineRoundedIcon
              color="primary"
              sx={{ fontSize: 30 }}
            />

            <Typography
              variant="h5"
              fontWeight={700}
            >
              Recruitment Management
            </Typography>
          </Stack>

          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mt: 0.75 }}
          >
            Create recruitment forms and manage
            candidate applications.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            startIcon={<RefreshRoundedIcon />}
            onClick={loadForms}
            disabled={loading}
            sx={{
              textTransform: "none",
              borderRadius: 2,
            }}
          >
            Refresh
          </Button>

          <Button
            variant="contained"
            startIcon={<AddRoundedIcon />}
            onClick={handleCreateForm}
            disabled={loading}
            sx={{
              textTransform: "none",
              borderRadius: 2,
            }}
          >
            Create Form
          </Button>

          <Button
            variant="outlined"
            startIcon={<GroupRoundedIcon />}
            onClick={() => handleViewCandidates()}
            disabled={loading}
            sx={{
              textTransform: "none",
              borderRadius: 2,
            }}
          >
            View Candidates
          </Button>
        </Stack>
      </Stack>

      {/* ERROR MESSAGE */}

      {error && (
        <Alert
          severity="error"
          sx={{ mb: 3 }}
        >
          {error}
        </Alert>
      )}

      {/* SUMMARY CARDS */}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, 1fr)",
            lg: "repeat(4, 1fr)",
          },
          gap: 2,
          mb: 3,
        }}
      >
        <SummaryCard
          title="Total Forms"
          value={loading || error ? "—" : totalForms}
          icon={DescriptionRoundedIcon}
          color="#2563eb"
        />

        <SummaryCard
          title="Active Forms"
          value={loading || error ? "—" : activeForms}
          icon={CheckCircleRoundedIcon}
          color="#16a34a"
        />

        <SummaryCard
          title="Total Candidates"
          value={loading || error ? "—" : totalCandidates}
          icon={PeopleAltRoundedIcon}
          color="#9333ea"
        />

        <SummaryCard
          title="New Applications"
          value={loading || error ? "—" : unreadApplications}
          icon={NotificationsActiveRoundedIcon}
          color="#ea580c"
        />
      </Box>

      {/* RECRUITMENT FORMS TABLE */}

      <Paper
        elevation={0}
        sx={{
          borderRadius: 3,
          border: "1px solid",
          borderColor: "divider",
          overflow: "hidden",
        }}
      >
        <Box sx={{ p: 2.5 }}>
          <Typography
            variant="h6"
            fontWeight={700}
          >
            Recruitment Forms
          </Typography>

          <Typography
            variant="body2"
            color="text.secondary"
          >
            View and manage all recruitment forms.
          </Typography>
        </Box>

        {loading ? (
          <Box
            sx={{
              py: 7,
              display: "flex",
              justifyContent: "center",
            }}
          >
            <CircularProgress size={32} />
          </Box>
        ) : error ? (
          <Box sx={{ p: 4, textAlign: "center" }}>
            <Typography color="text.secondary">
              Unable to load forms. Click Refresh
              to try again.
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table sx={{ minWidth: 750 }}>
              <TableHead>
                <TableRow
                  sx={{ bgcolor: "action.hover" }}
                >
                  {[
                    "Sr. No.",
                    "Form Name",
                    "Status",
                    "Questions",
                    "Applications",
                    "New Applications",
                    "Version",
                    "Actions",
                  ].map((heading) => (
                    <TableCell
                      key={heading}
                      sx={{ fontWeight: 700 }}
                    >
                      {heading}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>

              <TableBody>
                {forms.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      align="center"
                      sx={{ py: 6 }}
                    >
                      <DescriptionRoundedIcon
                        sx={{
                          fontSize: 45,
                          color: "text.disabled",
                          mb: 1,
                        }}
                      />

                      <Typography color="text.secondary">
                        No recruitment forms found.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  forms.map((form, index) => (
                    <TableRow
                      key={form.form_id}
                      hover
                    >
                      <TableCell>
                        {index + 1}
                      </TableCell>

                      <TableCell>
                        <Typography fontWeight={600}>
                          {form.title}
                        </Typography>

                        <Typography
                          variant="caption"
                          color="text.secondary"
                        >
                          {form.description || "—"}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        <FormStatus
                          status={form.status}
                        />
                      </TableCell>

                      <TableCell>
                        {Number(
                          form.question_count || 0
                        )}
                      </TableCell>

                      <TableCell>
                        {Number(
                          form.application_count || 0
                        )}
                      </TableCell>

                      <TableCell>
                        <Chip
                          label={Number(
                            form.unread_count || 0
                          )}
                          size="small"
                          color={
                            Number(form.unread_count) > 0
                              ? "primary"
                              : "default"
                          }
                        />
                      </TableCell>

                      <TableCell>
                        V{form.version_no}
                      </TableCell>

                      <TableCell>
                        <Stack direction="row" spacing={0.5}>

                          {/* VIEW CANDIDATES FOR SPECIFIC FORM */}

                          <Tooltip title="View Candidates">
                            <span>
                              <IconButton
                                size="small"
                                aria-label="View candidates for this form"
                                sx={{
                                  color: "#2563eb",
                                }}
                                disabled={actionLoading}
                                onClick={() =>
                                  handleViewCandidates(form.form_id)
                                }
                              >
                                <GroupRoundedIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>


                          {/* RETENTION SETTINGS BUTTON - NEW */}

                          <Tooltip title="Retention Settings">
                            <IconButton
                              size="small"
                              aria-label="Retention Settings"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleOpenRetentionSettings(form.form_id);
                              }}
                              sx={{
                                color: "#2563eb",
                                border: "1px solid",
                                borderColor: "#bfdbfe",
                                borderRadius: "8px",
                                "&:hover": {
                                  bgcolor: "#dbeafe",
                                },
                              }}
                            >
                              <SettingsRoundedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          {/* QR CODE BUTTON */}

                          {form.status === "PUBLISHED" && (
                            <Tooltip title="View Recruitment QR Code">
                              <span>
                                <IconButton
                                  size="small"
                                  aria-label="View Recruitment QR Code"
                                  sx={{
                                    color: "#7c3aed",
                                  }}
                                  disabled={
                                    actionLoading || !form.public_link
                                  }
                                  onClick={() =>
                                    handleOpenQRDialog(form)
                                  }
                                >
                                  <QrCode2RoundedIcon fontSize="small" />
                                </IconButton>
                              </span>
                            </Tooltip>
                          )}

                          {/* EDIT FORM */}
                          <Tooltip
                            title={
                              form.status === "PUBLISHED"
                                ? "Close form before editing"
                                : "Edit Form"
                            }
                          >
                            <span>
                              <IconButton
                                size="small"
                                sx={{ color: "#2563eb" }}
                                disabled={
                                  actionLoading ||
                                  form.status === "PUBLISHED"
                                }
                                onClick={() =>
                                  handleEditForm(form.form_id)
                                }
                              >
                                <EditRoundedIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>

                          {/* PUBLISH FORM */}
                          {form.status !== "PUBLISHED" && (
                            <Tooltip title="Publish Form">
                              <IconButton
                                size="small"
                                sx={{ color: "#16a34a" }}
                                disabled={actionLoading}
                                onClick={() =>
                                  handleFormAction(form, "publish")
                                }
                              >
                                <PublishRoundedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}

                          {/* CLOSE FORM */}
                          {form.status === "PUBLISHED" && (
                            <Tooltip title="Close Form">
                              <IconButton
                                size="small"
                                sx={{ color: "#ea580c" }}
                                disabled={actionLoading}
                                onClick={() =>
                                  handleFormAction(form, "close")
                                }
                              >
                                <BlockRoundedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}

                          {/* DELETE FORM */}
                          <Tooltip
                            title={
                              Number(form.application_count) > 0
                                ? "Form contains candidate applications"
                                : form.status === "PUBLISHED"
                                  ? "Close form before deleting"
                                  : "Delete Form"
                            }
                          >
                            <span>
                              <IconButton
                                size="small"
                                sx={{ color: "#dc2626" }}
                                disabled={
                                  actionLoading ||
                                  form.status === "PUBLISHED" ||
                                  Number(form.application_count) > 0
                                }
                                onClick={() =>
                                  handleFormAction(form, "delete")
                                }
                              >
                                <DeleteOutlineRoundedIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>

                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
      <Dialog
        open={Boolean(confirmAction)}
        onClose={() => {
          if (!actionLoading) {
            setConfirmAction(null);
          }
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700 }}>
          {confirmAction?.action === "delete"
            ? "Delete Recruitment Form"
            : confirmAction?.action === "close"
              ? "Close Recruitment Form"
              : "Publish Recruitment Form"}
        </DialogTitle>

        <DialogContent>
          <Typography>
            Are you sure you want to{" "}
            {confirmAction?.action} the form "
            {confirmAction?.form?.title}"?
          </Typography>

          {confirmAction?.action === "delete" && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              This action cannot be undone.
            </Alert>
          )}

          {confirmAction?.action === "close" && (
            <Alert severity="info" sx={{ mt: 2 }}>
              Candidates will no longer be able to submit
              applications until the form is published again.
            </Alert>
          )}
        </DialogContent>

        <DialogActions>
          <Button
            disabled={actionLoading}
            onClick={() => setConfirmAction(null)}
          >
            No
          </Button>

          <Button
            variant="contained"
            color={
              confirmAction?.action === "publish"
                ? "success"
                : "error"
            }
            disabled={actionLoading}
            onClick={executeFormAction}
          >
            {actionLoading ? "Processing..." : "Yes"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* RECRUITMENT QR CODE DIALOG */}

      <RecruitmentQRDialog
        open={qrDialogOpen}
        onClose={handleCloseQRDialog}
        form={selectedQRForm}
      />
      <RecruitmentRetentionDialog
        open={retentionDialogOpen}
        formId={selectedRetentionFormId}
        onClose={handleCloseRetentionSettings}
        onSaved={handleRetentionSettingsSaved}
      />
    </Box>
  );
}

import { useCallback, useEffect, useState, useRef } from "react";
import apiRequest from "../lib/api.js";
import { useEntryRestriction } from "../lib/useEntryRestriction.js";
import { useToast } from "../components/ToastProvider.jsx";
import { useConfirm } from "../components/ConfirmDialog.jsx";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import IconButton from "@mui/material/IconButton";
import Divider from "@mui/material/Divider";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Alert from "@mui/material/Alert";
import Checkbox from "@mui/material/Checkbox";


// =========================================================
// SHARED: LABEL-ABOVE-INPUT FIELD WRAPPER
// =========================================================

function Field({ label, gridColumn, children }) {
  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        gridColumn: gridColumn || "auto",
        minWidth: 0,
      }}
    >
      <Typography
        component="label"
        sx={{
          fontSize: 12,
          fontWeight: 600,
          color: "#6A7585",
          lineHeight: 1.2,
        }}
      >
        {label}
      </Typography>

      {children}
    </Box>
  );
}

// =========================================================
// SHARED INPUT STYLE
// =========================================================

const inputSx = {
  width: "100%",

  "& .MuiOutlinedInput-root": {
    height: 50,
    borderRadius: "9px",
    bgcolor: "#fff",
    fontSize: 15,
    color: "#0f172a",
  },

  "& .MuiOutlinedInput-notchedOutline": {
    borderColor: "#d9e1ea",
  },

  "&:hover .MuiOutlinedInput-notchedOutline": {
    borderColor: "#cbd5e1",
  },

  "& .Mui-focused .MuiOutlinedInput-notchedOutline": {
    borderColor: "#3169e8",
    borderWidth: 1,
  },

  "& .MuiInputBase-input": {
    py: 1.4,
  },

  "& .MuiSelect-select": {
    display: "flex",
    alignItems: "center",
    minHeight: "unset !important",
  },
};

const textareaSx = {
  ...inputSx,

  "& .MuiOutlinedInput-root": {
    minHeight: 90,
    height: "auto",
    borderRadius: "9px",
    bgcolor: "#fff",
    fontSize: 15,
    alignItems: "flex-start",
  },

  "& textarea": {
    minHeight: "60px !important",
  },
};

// =========================================================
// TODAY'S ENTRIES
// =========================================================

const entriesIndexer = [
  {
    date: "20 May",
    project: "ABC Medical Imaging",
    batch: "ABC-__-13",
    received: "60",
    completed: "45",
    status: "DRAFT",
  },
  {
    date: "20 May",
    project: "Ortho Kids",
    batch: "ORT-__-08",
    received: "40",
    completed: "40",
    status: "SUBMITTED",
  },
  {
    date: "19 May",
    project: "Spine Indexing",
    batch: "SPN-__-22",
    received: "55",
    completed: "55",
    status: "REVIEWED",
  },
  {
    date: "19 May",
    project: "ABC Medical Imaging",
    batch: "ABC-__-11",
    received: "50",
    completed: "50",
    status: "LOCKED",
  },
];

// =========================================================
// STATUS CHIP
// =========================================================

function StatusChipIndexer({ status }) {
  const styles = {
    DRAFT: {
      bgcolor: "#eef2ff",
      color: "#315fd4",
      borderColor: "#c7d2fe",
    },
    SUBMITTED: {
      bgcolor: "#eaf2ff",
      color: "#2563eb",
      borderColor: "#bfdbfe",
    },
    REVIEWED: {
      bgcolor: "#e0f7fa",
      color: "#00838f",
      borderColor: "#b2ebf2",
    },
    LOCKED: {
      bgcolor: "#f0e9ff",
      color: "#6d28d9",
      borderColor: "#ddd6fe",
    },
  };

  return (
    <Chip
      label={status}
      size="small"
      variant="outlined"
      sx={{
        height: 26,
        borderRadius: "13px",
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: 0.2,
        px: 0.5,
        ...styles[status],
      }}
    />
  );
}


function useShiftSubmission(productionDate) {

  const [shiftCheck, setShiftCheck] = useState(null);

  const shiftStatus =
    shiftCheck?.productionDate === productionDate
      ? shiftCheck
      : null;

  const canSubmitShift =
    shiftStatus?.canSubmit === true;

  useEffect(() => {

    let active = true;
    let timer;

    setShiftCheck(null);

    if (!productionDate) return;

    const checkShift = async () => {

      let delay = 15000;

      try {

        const data = await apiRequest(
          `/daily-entries/shift-submission-status?date=${encodeURIComponent(productionDate)}`,
          {
            cache: "no-store",
          }
        );

        if (!active) return;

        if (
          data.success !== true ||
          data.productionDate !== productionDate ||
          typeof data.canSubmit !== "boolean"
        ) {
          throw new Error(
            "Invalid shift status response."
          );
        }

        setShiftCheck(data);

        if (!data.canSubmit && data.opensAt) {

          const remaining =
            Date.parse(data.opensAt) -
            Date.parse(data.serverNow);

          if (Number.isFinite(remaining)) {
            delay = Math.max(
              250,
              Math.min(15000, remaining)
            );
          }
        }

      } catch (error) {

        if (!active) return;

        setShiftCheck({
          productionDate,
          canSubmit: false,
          error: true,

          message:
            error.message ||
            "Could not verify shift timing.",
        });

      } finally {

        if (active) {
          timer = setTimeout(checkShift, delay);
        }
      }
    };

    checkShift();

    return () => {
      active = false;
      clearTimeout(timer);
    };

  }, [productionDate]);

  return {
    shiftStatus,
    canSubmitShift,
  };
}
// =========================================================
// INDEXER DAILY ENTRY
// =========================================================

function IndexerDailyEntryIndexer({
  onNavigate,
  roleKey,
}) {
  const toast = useToast();

  const isTeamLeadPersonal = roleKey === "teamLead";
  const [entries, setEntries] = useState([]);
  const [projects, setProjects] = useState([]);
  const [indexerCategories, setIndexerCategories] = useState([]);
  const [teamLeadCategories, setTeamLeadCategories] = useState([]);
  const [saving, setSaving] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const { confirm, ConfirmElement } = useConfirm();
  const [editingEntryId, setEditingEntryId] = useState(null);
  const [editingEntryStatus, setEditingEntryStatus] = useState(null);
  const entryFormRef = useRef(null);
  const [entriesPage, setEntriesPage] = useState(0);
  const DAILY_ROWS_PER_PAGE = 10;

  // ── Correction request dialog state ──────────────────────────────────────
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionEntry, setCorrectionEntry] = useState(null);
  const [correctionForm, setCorrectionForm] = useState({
    fieldName: "docs_completed",
    newValue: "",
    reason: "",
  });
  const [correctionSaving, setCorrectionSaving] = useState(false);
  const [correctionErrors, setCorrectionErrors] = useState({});
  const [formData, setFormData] = useState({
    productionDate: new Date(
      Date.now() + 330 * 60000
    ).toISOString().slice(0, 10),
    projectId: "",
    teamLeadCategoryId: "",
    reportingCategory: "",
    documentsCompleted: "",
    batchesProcessed: "",
    notes: "",
  });

  // Check individual Indexer entry restrictions.
  const entryRestriction = useEntryRestriction(
    formData.productionDate,
    editingEntryId
  );

  // Check Indexer shift submission availability.

  const {
    shiftStatus,
    canSubmitShift,
  } = useShiftSubmission(formData.productionDate);

  useEffect(() => {
    const loadTeamLeadCategories = async () => {
      setTeamLeadCategories([]);

      if (!formData.projectId) return;

      try {
        // Fetch Team Lead reporting categories using the POST method.
        const data = await apiRequest(
          `/daily-entries/projects/${formData.projectId}/team-lead-categories`,
          {
            method: "POST", // Use POST instead of the default GET.
          }
        );

        setTeamLeadCategories(data.categories || []);
      } catch (error) {
        console.error("Failed to load categories:", error);
        toast.error(error.message || "Failed to load categories");
      }
    };

    loadTeamLeadCategories();
  }, [formData.projectId, toast]);
  useEffect(() => {
    const loadProjects = async () => {
      try {
        const data = await apiRequest(
          "/projects/my?entryType=personal"
        );
        setProjects(data.projects);

      } catch (error) {
        console.error("Projects loading error:", error);
      }
    };

    loadProjects();
  }, [toast]);

  const loadEntries = useCallback(async () => {
    try {
      const data = await apiRequest(
        "/daily-entries/my?entryType=personal"
      );

      setEntries(
        data.entries.map((entry) => ({
          raw: entry,
          id: entry.entry_id,
          date: new Date(entry.production_date).toLocaleDateString(
            "en-IN",
            {
              day: "2-digit",
              month: "short",
            }
          ),
          reportingCategory: entry.reporting_category || "—",
          project: entry.project_name,
          completed: entry.documents_completed,
          batchesProcessed: entry.batches_processed,
          status: entry.status?.toUpperCase(),

          // Preserves the backend-calculated edit permission for this entry.
          canEdit: Boolean(entry.canEdit),
          canRequestCorrection: Boolean(entry.canRequestCorrection),
        }))
      );
    } catch (error) {
      console.error("Daily entries loading error:", error);
      toast.error("Could not refresh the entries table. Please reload the page.");
    }
  }, [toast]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  // Changes the project and lets the Team Lead choose the reporting category separately.
  const handleProjectChange = (event) => {
    const projectId = event.target.value;

    setFormData((current) => ({
      ...current,
      projectId,
      teamLeadCategoryId: "",
      reportingCategory: "",
    }));
  };

  const handleInputChange = (event) => {
    const { name, value } = event.target;

    setFormData((currentData) => ({
      ...currentData,
      [name]: value,
    }));
  };


  const handleEditEntry = (entry) => {
    if (saving || !entry.canEdit) return;

    const original = entry.raw;

    setEditingEntryId(entry.id);
    setEditingEntryStatus(entry.status);

    // Restore all previously saved draft values.
    setFormData({
      productionDate: original.production_date,
      projectId: original.project_id,

      teamLeadCategoryId:
        original.teamLeadCategoryId ?? "",

      // Restore the actual reporting category name,
      // not the combined table display label.
      reportingCategory:
        original.reporting_category_name || "",

      documentsCompleted:
        original.documents_completed ?? "",

      batchesProcessed:
        original.batches_processed ?? "",

      notes: original.notes || "",
    });

    // Automatically take the Indexer to the Entry form.
    requestAnimationFrame(() => {
      entryFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  };



  const handleSaveEntry = async (status) => {
    if (saving) return;

    // Block saving if the Administrator
    // has restricted this Indexer's entry access.
    if (entryRestriction.blocked) {
      toast.warning(
        entryRestriction.message ||
        entryRestriction.error ||
        "Checking entry permissions. Please try again."
      );

      return;
    }

    const numbers = {
      documentsCompleted: Number(formData.documentsCompleted || 0),
      batchesProcessed: Number(formData.batchesProcessed || 0),
    };

    if (
      Object.values(numbers).some(
        (value) => !Number.isInteger(value) || value < 0
      )
    ) {
      toast.warning("Enter valid non-negative whole numbers.");
      return;
    }

    // Keeps an already Submitted entry in Submitted state while updating its values.

    const statusToSend =
      editingEntryId !== null &&
        editingEntryStatus === "SUBMITTED"
        ? "submitted"
        : status;

    // Prevent submission before the assigned shift time.

    if (
      statusToSend === "submitted" &&
      !canSubmitShift
    ) {
      toast.warning(
        shiftStatus?.message ||
        "Checking shift submission time. Please try again."
      );

      return;
    }

    setSaving(true);


    try {
      const data = await apiRequest(
        editingEntryId !== null
          ? `/daily-entries/${editingEntryId}`
          : "/daily-entries",
        {
          method: editingEntryId !== null ? "PATCH" : "POST",


          body: JSON.stringify({
            entryType: "personal",
            productionDate: formData.productionDate,
            projectId: Number(formData.projectId),
            teamLeadCategoryId: Number(formData.teamLeadCategoryId),
            reportingCategory: formData.reportingCategory,
            documentsCompleted: numbers.documentsCompleted,
            batchesProcessed: numbers.batchesProcessed,
            notes: formData.notes,
            status: statusToSend,
          }),

        }
      );

      toast.success(`${data.message}. Entry ID: ${data.entryId}`);

      await loadEntries();
      setEditingEntryId(null);

      // Clears the remembered workflow status after the edit has been saved.
      setEditingEntryStatus(null);

      setFormData((currentData) => ({
        ...currentData,
        documentsCompleted: "",
        batchesProcessed: "",
        notes: "",
      }));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReviewOwnEntry = async (entry) => {
    if (
      !isTeamLeadPersonal ||
      entry.status !== "SUBMITTED" ||
      reviewingId !== null ||
      saving ||
      editingEntryId !== null
    ) {
      return;
    }

    setReviewingId(entry.id);

    try {
      const confirmed = await confirm({
        title: "Mark as reviewed?",
        message: "Do you want to mark your own personal entry as reviewed?",
        confirmLabel: "Mark as reviewed",
      });

      if (!confirmed) return;

      const data = await apiRequest(
        `/daily-entries/${entry.id}/review`,
        {
          method: "PATCH",
        }
      );

      if (!data.success) {
        throw new Error(
          data.message || "Failed to review entry"
        );
      }

      toast.success("Entry marked as reviewed successfully.");

      await loadEntries();

    } catch (error) {
      toast.error(
        error.message || "Failed to review entry"
      );
    } finally {
      setReviewingId(null);
    }
  };

  const handleRequestCorrection = (entry) => {
    setCorrectionEntry(entry);

    setCorrectionForm({
      fieldName: "docs_completed",
      newValue: "",
      reason: "",
    });

    setCorrectionErrors({});
    setCorrectionOpen(true);
  };

  const handleCorrectionFieldChange = (event) => {
    const { name, value } = event.target;

    setCorrectionForm((previousForm) => ({
      ...previousForm,
      [name]: value,
    }));

    setCorrectionErrors((previousErrors) => ({
      ...previousErrors,
      [name]: undefined,
    }));
  };

  const handleCorrectionSubmit = async () => {
    if (!correctionEntry) return;

    const nextErrors = {};

    if (!correctionForm.fieldName) {
      nextErrors.fieldName = "Please select a field.";
    }

    if (!String(correctionForm.newValue).trim()) {
      nextErrors.newValue = "New value is required.";
    } else if (
      !Number.isSafeInteger(Number(correctionForm.newValue)) ||
      Number(correctionForm.newValue) < 0
    ) {
      nextErrors.newValue =
        "Enter a valid non-negative whole number.";
    }

    if (!correctionForm.reason.trim()) {
      nextErrors.reason = "Reason for change is required.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setCorrectionErrors(nextErrors);
      return;
    }

    setCorrectionErrors({});
    const oldValue =
      correctionForm.fieldName === "docs_completed"
        ? correctionEntry?.completed ?? ""
        : correctionForm.fieldName === "batches_processed"
          ? correctionEntry?.batchesProcessed ?? ""
          : "";
    setCorrectionSaving(true);
    try {
      const data = await apiRequest("/indexer/corrections", {
        method: "POST",
        body: JSON.stringify({
          dailyEntryId: correctionEntry.id,
          fieldName: correctionForm.fieldName,
          oldValue,
          newValue: correctionForm.newValue.trim(),
          reason: correctionForm.reason.trim(),
        }),
      });
      toast.success(
        data.message ||
        "Correction request submitted successfully"
      );

      setCorrectionOpen(false);

      onNavigate?.("corrections", {
        correctionTab: "personal",
      });
    } catch (error) {
      toast.error(error.message);
    } finally {
      setCorrectionSaving(false);
    }
  };
  return (
    <Box sx={{ width: "100%" }}>
      {/* =================================================
          TOP SECTION
       ================================================= */}

      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: {
            xs: "stretch",
            md: "flex-start",
          },
          flexDirection: {
            xs: "column",
            md: "row",
          },
          gap: {
            xs: 2.5,
            md: 1,
          },
          mb: 2.25,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            sx={{
              color: "#64748b",
              fontSize: 14,
              mb: 0.5,
            }}
          >
            ProdTrack · {isTeamLeadPersonal ? "Team Leader" : "Indexer"}
          </Typography>

          <Typography
            sx={{
              color: "#0f172a",
              fontSize: {
                xs: 22,
                sm: 26,
              },
              fontWeight: 800,
              lineHeight: 1.5,
            }}
          >
            {isTeamLeadPersonal ? "My Daily Entry" : "Daily production entry"}
          </Typography>

          <Typography
            sx={{
              color: "#64748b",
              fontSize: {
                xs: 13,
                sm: 16,
              },
              mt: 0.5,
            }}
          >
            Log today&apos;s production. Draft → Submitted → Reviewed → Locked.
          </Typography>
        </Box>

        {/* ACTION BUTTONS */}

        <Box
          sx={{
            display: "flex",
            gap: 1,
            mt: {
              xs: 0,
              md: 1.5,
            },
            width: {
              xs: "100%",
              md: "auto",
            },
            flexWrap: "wrap",
          }}
        >

          <Button
            variant="contained"
            type="button"
            onClick={() => handleSaveEntry("draft")}
            disabled={
              saving ||
              entryRestriction.blocked ||
              (
                editingEntryStatus === "SUBMITTED" &&
                !canSubmitShift
              )
            }
            sx={{
              bgcolor: "#3169e8",
              color: "#fff",
              boxShadow: "none",
              "&:hover": {
                bgcolor: "#2458cf",
                boxShadow: "none",
              },
              textTransform: "none",
              fontSize: 14,
              fontWeight: 600,
              borderRadius: "10px",
              px: 2.25,
              height: 46,
              minWidth: {
                xs: 0,
                sm: 125,
              },
              flex: {
                xs: 1,
                sm: "unset",
              },
            }}
          >
            {saving
              ? "Saving..."
              : editingEntryStatus === "SUBMITTED"
                ? "Save changes"
                : "Save draft"}
          </Button>


          {/* Show Submit Entry only after the assigned shift time. */}

          {canSubmitShift && (
            <Button
              variant="contained"
              type="button"
              onClick={() => handleSaveEntry("submitted")}
              disabled={saving || entryRestriction.blocked}
              sx={{
                bgcolor: "#3169e8",
                textTransform: "none",
                fontSize: 14,
                fontWeight: 600,
                borderRadius: "10px",
                px: 2.25,
                height: 46,
                minWidth: {
                  xs: 0,
                  sm: 140,
                },
                flex: {
                  xs: 1,
                  sm: "unset",
                },
                boxShadow: "none",

                "&:hover": {
                  bgcolor: "#2458cf",
                  boxShadow: "none",
                },
              }}
            >
              Submit Entry
            </Button>
          )}

        </Box>
      </Box>

      {/* ======================================================
    SHIFT SUBMISSION AVAILABILITY MESSAGE
====================================================== */}

      <Alert
        severity={
          shiftStatus?.error
            ? "error"
            : canSubmitShift
              ? "success"
              : shiftStatus
                ? "warning"
                : "info"
        }
        sx={{
          mb: 2,
          borderRadius: "10px",
        }}
      >
        {shiftStatus?.shiftName && (
          <strong>
            {shiftStatus.shiftName} —{" "}
          </strong>
        )}

        {!formData.productionDate
          ? "Select a production date."
          : shiftStatus?.message ||
          "Checking shift submission time..."}
      </Alert>


      {/* User-specific entry restriction message */}

      {entryRestriction.checking ? (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
        >
          Checking daily entry permissions...
        </Alert>
      ) : entryRestriction.error ? (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
        >
          Could not verify daily entry access:
          {" "}
          {entryRestriction.error}
        </Alert>
      ) : entryRestriction.blocked ? (
        <Alert
          severity="warning"
          sx={{
            mb: 2,
            borderRadius: "10px",
          }}
        >
          {entryRestriction.message}
        </Alert>
      ) : null}


      {/* =================================================
          STATUS STEPS
       ================================================= */}

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: {
            xs: 0.75,
            sm: 1.1,
          },
          mb: 2.5,
          flexWrap: "wrap",
        }}
      >
        <Chip
          label="Draft"
          size="small"
          sx={{
            bgcolor: "#3169e8",
            color: "#FFF",
            fontSize: 20,
            fontWeight: 700,
            height: 56,
            minWidth: {
              xs: 84,
              sm: 100,
            },
            px: {
              xs: 2,
              sm: 2.5,
            },
            borderRadius: "11px",

            "& .MuiChip-label": {
              color: "#fff",
            },
          }}
        />

        <Typography
          sx={{
            color: "#94a3b8",
            fontSize: 18,
          }}
        >
          →
        </Typography>

        <Chip
          label="Submitted"
          size="small"
          variant="outlined"
          sx={{
            bgcolor: "#fff",
            color: "#000",
            borderColor: "#dbe3ec",
            fontSize: 20,
            fontWeight: 600,
            height: 56,
            minWidth: {
              xs: 112,
              sm: 135,
            },
            px: {
              xs: 2,
              sm: 2.5,
            },
            borderRadius: "11px",

            "& .MuiChip-label": {
              color: "#000",
            },
          }}
        />

        <Typography
          sx={{
            color: "#94a3b8",
            fontSize: 12,
          }}
        >
          →
        </Typography>

        <Chip
          label="Reviewed"
          size="small"
          variant="outlined"
          sx={{
            bgcolor: "#fff",
            color: "#000",
            borderColor: "#dbe3ec",
            fontSize: 20,
            fontWeight: 600,
            height: 56,
            minWidth: {
              xs: 108,
              sm: 125,
            },
            px: {
              xs: 2,
              sm: 2.5,
            },
            borderRadius: "11px",

            "& .MuiChip-label": {
              color: "#000",
            },
          }}
        />

        <Typography
          sx={{
            color: "#94a3b8",
            fontSize: 12,
          }}
        >
          →
        </Typography>

        <Chip
          label="Locked"
          size="small"
          variant="outlined"
          sx={{
            bgcolor: "#fff",
            color: "#000",
            borderColor: "#dbe3ec",
            fontSize: 20,
            fontWeight: 600,
            height: 56,
            minWidth: {
              xs: 90,
              sm: 108,
            },
            px: {
              xs: 2,
              sm: 2.5,
            },
            borderRadius: "11px",

            "& .MuiChip-label": {
              color: "#000",
            },
          }}
        />

        <Box
          sx={{
            flex: 1,
            minWidth: 16,
          }}
        />

        <Typography
          sx={{
            fontSize: 11,
            fontWeight: 700,
            color: "#64748b",
            border: "1px solid #dbe3ec",
            bgcolor: "#fff",
            borderRadius: 1,
            px: 1,
            py: 0.5,
          }}
        >
          EDITABLE — DRAFT
        </Typography>
      </Box>

      {/* =================================================
          ENTRY FORM
       ================================================= */}
      {editingEntryId !== null && (
        <Box
          sx={{
            mb: 2,
            display: "flex",
            alignItems: "center",
            gap: 2,
          }}
        >
          <Typography>
            Editing draft #{editingEntryId}
          </Typography>

          <Button
            variant="outlined"
            type="button"
            disabled={saving}
            onClick={() => {
              setEditingEntryId(null);
              setEditingEntryStatus(null);

              setFormData((currentData) => ({
                ...currentData,
                documentsCompleted: "",
                batchesProcessed: "",
                notes: "",
              }));
            }}
            sx={{
              bgcolor: "#fff",
              color: "#dc2626",
              borderColor: "#dc2626",
              borderRadius: "8px",
              textTransform: "none",
              fontSize: 13,
              fontWeight: 600,
              px: 2,
              py: 0.75,
              boxShadow: "none",
              "&:hover": {
                bgcolor: "#fef2f2",
                borderColor: "#b91c1c",
                color: "#b91c1c",
              },
            }}
          >
            <span style={{ fontSize: 18, marginRight: 6 }}>×</span>
            Cancel edit
          </Button>
        </Box>
      )}
      <Card
        ref={entryFormRef}
        elevation={0}
        sx={{
          scrollMarginTop: "100px",
          borderRadius: "14px",
          border: "1px solid #dbe3ec",
          bgcolor: "#fff",
          p: {
            xs: 2,
            sm: 2.5,
            md: 2.75,
          },
          mb: 2.5,
          boxShadow: "0 2px 8px rgba(15,23,42,0.05)",
        }}
      >
        <Box
          sx={{
            display: "grid",
            // Keeps all four summary values in one row on normal screen sizes.
            gridTemplateColumns: {
              xs: "repeat(2, 1fr)",
              md: "repeat(4, 1fr)",
            },
            columnGap: 2.5,
            rowGap: 2.75,
          }}
        >
          {/* Production Date */}

          <Field label="Production date">
            <TextField
              type="date"
              value={formData.productionDate}
              onChange={(event) =>
                setFormData((currentData) => ({
                  ...currentData,
                  productionDate: event.target.value,
                }))
              }
              fullWidth
              size="small"
              sx={inputSx}
            />
          </Field>

          {/* Project */}

          <Field label="Project">
            <TextField
              select
              value={formData.projectId}
              onChange={handleProjectChange}
              fullWidth
              size="small"
              sx={inputSx}
            >
              <MenuItem value="">
                Select project
              </MenuItem>

              {projects.map((project) => (
                <MenuItem
                  key={project.project_id || project.id}
                  value={project.project_id || project.id}
                >
                  {project.project_name}
                </MenuItem>
              ))}
            </TextField>
          </Field>

          {/* Project-wide Daily Target */}
          <Field label="Daily Target (Documents)">
            <TextField
              value={
                !formData.projectId
                  ? "Select a project"
                  : (() => {
                    const selectedProject = projects.find(
                      (project) =>
                        String(project.project_id || project.id) ===
                        String(formData.projectId)
                    );

                    return selectedProject?.daily_target == null
                      ? "Not Set"
                      : String(selectedProject.daily_target);
                  })()
              }
              fullWidth
              size="small"
              slotProps={{
                input: {
                  readOnly: true,
                },
              }}
              sx={{
                ...inputSx,
                "& .MuiOutlinedInput-root": {
                  ...inputSx["& .MuiOutlinedInput-root"],
                  bgcolor: "#f8fafc",
                },
              }}
            />
          </Field>
          {/* Team Lead Categories */}
          <Field label="Categories">
            <TextField
              select
              name="teamLeadCategoryId"
              value={formData.teamLeadCategoryId}
              onChange={handleInputChange}
              fullWidth
              size="small"
              sx={inputSx}
              disabled={!formData.projectId}
            >
              <MenuItem value="">
                Select category
              </MenuItem>

              {teamLeadCategories.map((category) => (
                <MenuItem
                  key={category.category_id}
                  value={category.category_id}
                >
                  {category.name}
                </MenuItem>
              ))}
            </TextField>
          </Field>

          {/* Reporting Category */}
          <Field label="Reporting category">
            <TextField
              select
              name="reportingCategory"
              value={formData.reportingCategory}
              onChange={handleInputChange}
              fullWidth
              size="small"
              sx={inputSx}
            >
              {/* Default option shown before the Indexer selects a category. */}
              <MenuItem value="">
                Select reporting category
              </MenuItem>

              {/* Allowed reporting categories for Indexer Daily Entry. */}
              {(
                projects.find(
                  (project) =>
                    String(project.project_id || project.id) ===
                    String(formData.projectId)
                )?.category_names || []
              ).map((categoryName) => (
                <MenuItem key={categoryName} value={categoryName}>
                  {categoryName}
                </MenuItem>
              ))}
            </TextField>
          </Field>

          {/* Documents Completed */}

          <Field label="Documents completed">
            <TextField
              name="documentsCompleted"
              type="number"
              value={formData.documentsCompleted}
              onChange={handleInputChange}
              fullWidth
              size="small"
              sx={inputSx}
            />
          </Field>

          {/* Batches Processed */}

          <Field label="Batches processed">
            <TextField
              name="batchesProcessed"
              type="number"
              value={formData.batchesProcessed}
              onChange={handleInputChange}
              fullWidth
              size="small"
              sx={inputSx}
            />
          </Field>

          {/* Notes */}

          <Field
            label="Notes / remarks"
            gridColumn={{
              xs: "auto",
              md: "1 / -1",
            }}
          >
            <TextField
              name="notes"
              value={formData.notes}
              onChange={handleInputChange}
              placeholder="Optional — anything the reviewer should know"
              multiline
              rows={1}
              fullWidth
              size="small"
              sx={textareaSx}
            />
          </Field>
        </Box>
      </Card>

      {/* =================================================
          TODAY'S ENTRIES TITLE
       ================================================= */}

      <Typography
        sx={{
          color: "#0f172a",
          fontSize: 15,
          fontWeight: 700,
          mb: 1,
        }}
      >
        Today&apos;s entries
      </Typography>

      {/* =================================================
          TODAY'S ENTRIES TABLE
       ================================================= */}

      <TableContainer
        component={Card}
        elevation={0}
        sx={{
          borderRadius: "14px",
          border: "1px solid #dbe3ec",
          overflowX: "auto",
          overflowY: "hidden",
          boxShadow: "0 2px 8px rgba(15,23,42,0.05)",
        }}
      >
        <Table
          size="small"
          sx={{
            minWidth: 820,
          }}
        >
          <TableHead>
            <TableRow
              sx={{
                bgcolor: "#f8fafc",
              }}
            >
              {[
                "DATE",
                "PROJECT",
                "REPORTING CATEGORY",
                "COMPLETED",
                "BATCHES PROCESSED",
                "STATUS",
                "",
              ].map((heading, index) => (
                <TableCell
                  key={`${heading}-${index}`}
                  sx={{
                    color: "#64748b",
                    fontSize: 13,
                    fontWeight: 700,
                    py: 1.5,
                    borderBottom: "1px solid #e2e8f0",
                    whiteSpace: "nowrap",
                  }}
                >
                  {heading}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>

          <TableBody>
            {entries.slice(entriesPage * DAILY_ROWS_PER_PAGE, (entriesPage + 1) * DAILY_ROWS_PER_PAGE).map((entry) => (
              <TableRow key={entry.id}>
                <TableCell
                  sx={{
                    fontSize: 14,
                    color: "#475569",
                    py: 1.5,
                  }}
                >
                  {entry.date}
                </TableCell>

                <TableCell
                  sx={{
                    fontSize: 14,
                    color: "#334155",
                    py: 1.5,
                  }}
                >
                  {entry.project}
                </TableCell>
                <TableCell
                  sx={{
                    fontSize: 14,
                    color: "#334155",
                    py: 1.15,
                  }}
                >
                  {entry.reportingCategory}
                </TableCell>
                <TableCell
                  sx={{
                    fontSize: 14,
                    color: "#334155",
                    py: 1.5,
                  }}
                >
                  {entry.completed}
                </TableCell>
                {/* Shows the number of batches processed by the Indexer. */}
                <TableCell
                  sx={{
                    fontSize: 14,
                    color: "#334155",
                    py: 1.5,
                  }}
                >
                  {entry.batchesProcessed}
                </TableCell>

                <TableCell
                  sx={{
                    py: 1.5,
                  }}
                >
                  <StatusChipIndexer status={entry.status} />
                </TableCell>

                <TableCell
                  sx={{
                    py: 0.8,
                  }}
                >
                  {entry.canEdit && (
                    <Button
                      size="small"
                      variant="outlined"
                      type="button"
                      onClick={() => handleEditEntry(entry)}
                      disabled={saving || projects.length === 0}
                      sx={{
                        minWidth: 52,
                        height: 36,
                        px: 1.5,
                        fontSize: 12,
                        textTransform: "none",
                        borderColor: "#e2e8f0",
                        color: "#475569",
                      }}
                    >
                      Edit
                    </Button>
                  )}

                  {isTeamLeadPersonal &&
                    entry.status === "SUBMITTED" && (
                      <Button
                        type="button"
                        size="small"
                        variant="outlined"
                        color="success"
                        onClick={() => handleReviewOwnEntry(entry)}
                        disabled={
                          reviewingId !== null ||
                          saving ||
                          editingEntryId !== null
                        }
                        sx={{
                          ml: 1,
                          textTransform: "none",
                          fontWeight: 600,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {reviewingId === entry.id
                          ? "Reviewing..."
                          : "Mark as Reviewed"}
                      </Button>
                    )}
                  {entry.status === "LOCKED" && (
                    <Button
                      // Keeps the existing correction request functionality unchanged.
                      type="button"
                      size="small"
                      variant="outlined"
                      onClick={() =>
                        handleRequestCorrection(entry)
                      }
                      disabled={!entry.canRequestCorrection}
                      sx={{
                        // Gives Request correction a clear clickable button appearance.
                        minWidth: "auto",
                        height: 32,
                        px: 1.5,
                        fontSize: 12,
                        fontWeight: 600,
                        textTransform: "none",
                        whiteSpace: "nowrap",
                        color: "#3169e8",
                        borderColor: "#bcd2ff",
                        bgcolor: "#f5f8ff",
                        borderRadius: "6px",

                        // Adds a stronger blue appearance on hover.
                        "&:hover": {
                          bgcolor: "#eaf1ff",
                          borderColor: "#3169e8",
                        },
                      }}
                    >
                      Request correction
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {Math.ceil(entries.length / DAILY_ROWS_PER_PAGE) > 1 && (
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 1, px: 2, py: 1, mt: 0.5, border: "1px solid #dbe3ec", borderTop: "none", borderRadius: "0 0 14px 14px", bgcolor: "#fff" }}>
          <Typography sx={{ fontSize: 12, color: "#64748b" }}>
            {entriesPage * DAILY_ROWS_PER_PAGE + 1}–{Math.min((entriesPage + 1) * DAILY_ROWS_PER_PAGE, entries.length)} of {entries.length}
          </Typography>
          <Button size="small" disabled={entriesPage === 0} onClick={() => setEntriesPage((p) => p - 1)} sx={{ minWidth: 28, height: 28, p: 0, fontSize: 16, color: "#64748b" }}>‹</Button>
          <Button size="small" disabled={entriesPage >= Math.ceil(entries.length / DAILY_ROWS_PER_PAGE) - 1} onClick={() => setEntriesPage((p) => p + 1)} sx={{ minWidth: 28, height: 28, p: 0, fontSize: 16, color: "#64748b" }}>›</Button>
        </Box>
      )}

      {ConfirmElement}

      {/* CORRECTION REQUEST DIALOG */}
      <Dialog
        open={correctionOpen}
        onClose={() => {
          if (!correctionSaving) {
            setCorrectionOpen(false);
          }
        }}
        fullWidth
        maxWidth={false}
        aria-labelledby="correction-dialog-title"
        sx={{
          "& .MuiDialog-paper": {
            width: 600,
            maxWidth: "94vw",
            borderRadius: "16px",
            overflow: "hidden",
            boxShadow:
              "0 20px 60px rgba(15, 23, 42, 0.25)",
          },
        }}
        slotProps={{
          backdrop: {
            sx: {
              backgroundColor: "rgba(15, 23, 42, 0.48)",
            },
          },
        }}
      >
        {/* HEADER */}
        <DialogTitle
          id="correction-dialog-title"
          sx={{
            px: 2.75,
            py: 2.1,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            color: "#1a2434",
            fontSize: 18,
            fontWeight: 800,
          }}
        >
          New correction request

          <IconButton
            size="small"
            disabled={correctionSaving}
            onClick={() => setCorrectionOpen(false)}
            sx={{ color: "#6a7585" }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <Divider />

        {/* FORM */}
        <DialogContent
          sx={{
            px: 2.75,
            py: 2.75,
          }}
        >
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              gap: 2.25,
            }}
          >
            {/* PROJECT */}
            <Box>
              <Typography
                sx={{
                  mb: 0.7,
                  color: "#3b5068",
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Project
              </Typography>

              <TextField
                fullWidth
                size="small"
                value={correctionEntry?.project || ""}
                slotProps={{
                  input: {
                    readOnly: true,
                  },
                }}
                sx={{
                  "& .MuiOutlinedInput-root": {
                    height: 51,
                    borderRadius: "9px",
                    backgroundColor: "#fff",
                  },
                }}
              />
            </Box>

            {/* DATE AND FIELD */}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "1fr 1fr",
                },
                gap: 2,
              }}
            >
              <Box>
                <Typography
                  sx={{
                    mb: 0.7,
                    color: "#3b5068",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  Production date
                </Typography>

                <TextField
                  fullWidth
                  size="small"
                  value={
                    correctionEntry?.raw?.production_date ||
                    correctionEntry?.date ||
                    ""
                  }
                  slotProps={{
                    input: {
                      readOnly: true,
                    },
                  }}
                  sx={{
                    "& .MuiOutlinedInput-root": {
                      height: 51,
                      borderRadius: "9px",
                    },
                  }}
                />
              </Box>

              <Box>
                <Typography
                  sx={{
                    mb: 0.7,
                    color: "#3b5068",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  Field name
                </Typography>

                <TextField
                  select
                  fullWidth
                  size="small"
                  name="fieldName"
                  value={correctionForm.fieldName}
                  onChange={handleCorrectionFieldChange}
                  error={Boolean(correctionErrors.fieldName)}
                  helperText={correctionErrors.fieldName}
                  sx={{
                    "& .MuiOutlinedInput-root": {
                      minHeight: 51,
                      borderRadius: "9px",
                    },
                  }}
                >
                  <MenuItem value="docs_completed">
                    Documents completed
                  </MenuItem>
                  <MenuItem value="batches_processed">
                    Batches processed
                  </MenuItem>
                </TextField>
              </Box>
            </Box>

            {/* OLD AND NEW VALUE */}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "1fr 1fr",
                },
                gap: 2,
              }}
            >
              <Box>
                <Typography
                  sx={{
                    mb: 0.7,
                    color: "#3b5068",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  Old value
                </Typography>

                <TextField
                  fullWidth
                  size="small"
                  value={
                    correctionForm.fieldName === "docs_completed"
                      ? correctionEntry?.completed ?? ""
                      : correctionEntry?.batchesProcessed ?? ""
                  }
                  slotProps={{
                    input: {
                      readOnly: true,
                    },
                  }}
                  sx={{
                    "& .MuiOutlinedInput-root": {
                      height: 51,
                      borderRadius: "9px",
                      backgroundColor: "#f8fafc",
                    },
                  }}
                />
              </Box>

              <Box>
                <Typography
                  sx={{
                    mb: 0.7,
                    color: "#3b5068",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  New value
                </Typography>

                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  name="newValue"
                  placeholder="Corrected value"
                  value={correctionForm.newValue}
                  onChange={handleCorrectionFieldChange}
                  error={Boolean(correctionErrors.newValue)}
                  helperText={correctionErrors.newValue}
                  slotProps={{
                    htmlInput: {
                      min: 0,
                      step: 1,
                    },
                  }}
                  sx={{
                    "& .MuiOutlinedInput-root": {
                      minHeight: 51,
                      borderRadius: "9px",
                    },
                  }}
                />
              </Box>
            </Box>

            {/* REASON */}
            <Box>
              <Typography
                sx={{
                  mb: 0.7,
                  color: "#3b5068",
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Reason for change
              </Typography>

              <TextField
                fullWidth
                multiline
                minRows={3}
                name="reason"
                placeholder="Why this correction is needed"
                value={correctionForm.reason}
                onChange={handleCorrectionFieldChange}
                error={Boolean(correctionErrors.reason)}
                helperText={correctionErrors.reason}
                sx={{
                  "& .MuiOutlinedInput-root": {
                    borderRadius: "9px",
                  },
                }}
              />
            </Box>
          </Box>
        </DialogContent>

        <Divider />

        {/* BUTTONS */}
        <DialogActions
          sx={{
            px: 2.75,
            py: 2,
            gap: 1,
            backgroundColor: "#f8fafc",
          }}
        >
          <Button
            variant="outlined"
            disabled={correctionSaving}
            onClick={() => setCorrectionOpen(false)}
            sx={{
              height: 46,
              px: 2.4,
              borderRadius: "9px",
              borderColor: "#d0d7e2",
              color: "#1a2434",
              textTransform: "none",
              fontWeight: 600,
            }}
          >
            Cancel
          </Button>

          <Button
            variant="contained"
            disabled={correctionSaving}
            onClick={handleCorrectionSubmit}
            sx={{
              height: 46,
              px: 2.4,
              borderRadius: "9px",
              backgroundColor: "#2f6df0",
              textTransform: "none",
              fontWeight: 700,
              boxShadow: "none",
              "&:hover": {
                backgroundColor: "#255dd8",
                boxShadow: "none",
              },
            }}
          >
            {correctionSaving
              ? "Submitting…"
              : "Submit request"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

// =========================================================
// TEAM LEAD DATA
// =========================================================

const entriesTeamLead = [
  {
    date: "20 May",
    project: "ABC Medical Imaging",
    batch: "ABC-__-13",
    received: "60",
    completed: "45",
    status: "DRAFT",
  },
  {
    date: "20 May",
    project: "Ortho Kids",
    batch: "ORT-__-08",
    received: "40",
    completed: "40",
    status: "SUBMITTED",
  },
  {
    date: "19 May",
    project: "Spine Indexing",
    batch: "SPN-__-22",
    received: "55",
    completed: "55",
    status: "REVIEWED",
  },
  {
    date: "19 May",
    project: "ABC Medical Imaging",
    batch: "ABC-__-11",
    received: "50",
    completed: "50",
    status: "LOCKED",
  },
];

// =========================================================
// TEAM LEAD STATUS CHIP
// =========================================================

function StatusChipTeamLead({ status }) {
  const styles = {
    DRAFT: {
      bgcolor: "#eef2ff",
      color: "#315fd4",
      borderColor: "#c7d2fe",
    },
    SUBMITTED: {
      bgcolor: "#eaf2ff",
      color: "#2563eb",
      borderColor: "#bfdbfe",
    },
    REVIEWED: {
      bgcolor: "#e0f7fa",
      color: "#00838f",
      borderColor: "#b2ebf2",
    },
    LOCKED: {
      bgcolor: "#f0e9ff",
      color: "#6d28d9",
      borderColor: "#ddd6fe",
    },
  };

  return (
    <Chip
      label={status}
      size="small"
      variant="outlined"
      sx={{
        height: 26,
        borderRadius: "13px",
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: 0.2,
        px: 0.5,
        ...styles[status],
      }}
    />
  );
}


// Receives the project opened from the Team Lead Projects page.
function TeamPendingEntries({ projectId, projectName, onReviewSuccess }) {
  const toast = useToast();
  const { confirm, ConfirmElement } = useConfirm();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pendingPage, setPendingPage] = useState(0);
  const PENDING_ROWS_PER_PAGE = 10;

  const loadPendingEntries = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await apiRequest("/daily-entries/team/pending");

      if (!data.success) {
        throw new Error(data.message || "Failed to load team entries");
      }

      // Keeps only entries belonging to the project opened by the Team Lead.
      const projectEntries = (data.entries || []).filter(
        (entry) =>
          String(entry.project_id) === String(projectId)
      );

      setEntries(projectEntries);
    } catch (err) {
      setError(err.message || "Failed to load team entries");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadPendingEntries();
  }, [loadPendingEntries]);

  const handleReview = async (entry) => {
    if (reviewingId !== null) return;

    const confirmed = await confirm({
      title: "Mark as reviewed?",
      message: `Have you checked entry #${entry.entry_id} from ${entry.employee_name}?`,
      confirmLabel: "Mark as reviewed",
    });

    if (!confirmed) return;

    setReviewingId(entry.entry_id);
    setError("");
    setMessage("");

    try {
      const data = await apiRequest(
        `/daily-entries/${entry.entry_id}/review`,
        { method: "PATCH" }
      );

      if (!data.success) {
        throw new Error(data.message || "Failed to review entry");
      }

      // Remove it only after the backend confirms the review.
      setEntries((current) =>
        current.filter((item) => item.entry_id !== entry.entry_id)
      );

      setMessage(`Entry #${entry.entry_id} marked as Reviewed.`);

      // Notify the parent to refresh Project Daily Summary.
      await onReviewSuccess?.();
    } catch (err) {
      setError(err.message || "Failed to review entry");
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <Card
      elevation={0}
      sx={{
        mb: 3,
        p: 2,
        border: "1px solid #dbe3ec",
        borderRadius: "14px",
      }}
    >
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 2,
          mb: 2,
        }}
      >
        <Box>
          <Typography sx={{ fontSize: 18, fontWeight: 800 }}>
            Team entries awaiting review
          </Typography>

          <Typography sx={{ fontSize: 13, color: "#64748b" }}>
            {loading
              ? "Loading..."
              : `${entries.length} submitted entries awaiting review`}
          </Typography>
        </Box>

        <Button
          type="button"
          variant="outlined"
          disabled={loading || reviewingId !== null}
          onClick={async () => {
            setMessage("");
            await loadPendingEntries();
            await onReviewSuccess?.();
          }}
          sx={{ textTransform: "none" }}
        >
          Refresh
        </Button>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {message && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {message}
        </Alert>
      )}

      {loading ? (
        <Typography>Loading team entries...</Typography>
      ) : (
        <>
          {!error && entries.length === 0 && (
            <Alert severity="info">
              No submitted entries are waiting for review.
            </Alert>
          )}

          {entries.length > 0 && (
            <TableContainer>
              <Table size="small" sx={{ minWidth: 950 }}>
                <TableHead>
                  <TableRow sx={{ bgcolor: "#f8fafc" }}>
                    {[
                      "Employee",
                      "Date / Batch",
                      "Project",
                      "Production",
                      "Notes",
                      "Action",
                    ].map((heading) => (
                      <TableCell key={heading} sx={{ fontWeight: 700 }}>
                        {heading}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>

                <TableBody>
                  {entries.slice(pendingPage * PENDING_ROWS_PER_PAGE, (pendingPage + 1) * PENDING_ROWS_PER_PAGE).map((entry) => (
                    <TableRow key={entry.entry_id}>
                      <TableCell>
                        {entry.employee_name}
                        <Typography variant="caption" display="block">
                          {entry.employee_code} · Entry #{entry.entry_id}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        {entry.production_date}
                        <Typography variant="caption" display="block">
                          {entry.batch_job_id || "No batch ID"}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        {/* Displays Project / Reporting Category on the same line. */}
                        {entry.project_name} / {entry.reporting_category || "—"}
                      </TableCell>

                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        <Typography variant="body2">
                          Completed: {entry.documents_completed}
                        </Typography>
                        <Typography variant="body2">
                          Batches: {entry.batches_processed}
                        </Typography>
                      </TableCell>

                      <TableCell
                        sx={{
                          minWidth: 160,
                          maxWidth: 280,
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {entry.notes || "—"}
                      </TableCell>

                      <TableCell>
                        <Button
                          type="button"
                          variant="contained"
                          size="small"
                          disabled={reviewingId !== null}
                          onClick={() => handleReview(entry)}
                          sx={{
                            textTransform: "none",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {reviewingId === entry.entry_id
                            ? "Saving..."
                            : "Mark as Reviewed"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
          {entries.length > 0 && Math.ceil(entries.length / PENDING_ROWS_PER_PAGE) > 1 && (
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 1, px: 2, py: 1, borderTop: "1px solid #e2e8f0" }}>
              <Typography sx={{ fontSize: 12, color: "#64748b" }}>
                {pendingPage * PENDING_ROWS_PER_PAGE + 1}–{Math.min((pendingPage + 1) * PENDING_ROWS_PER_PAGE, entries.length)} of {entries.length}
              </Typography>
              <Button size="small" disabled={pendingPage === 0} onClick={() => setPendingPage((p) => p - 1)} sx={{ minWidth: 28, height: 28, p: 0, fontSize: 16, color: "#64748b" }}>‹</Button>
              <Button size="small" disabled={pendingPage >= Math.ceil(entries.length / PENDING_ROWS_PER_PAGE) - 1} onClick={() => setPendingPage((p) => p + 1)} sx={{ minWidth: 28, height: 28, p: 0, fontSize: 16, color: "#64748b" }}>›</Button>
            </Box>
          )}
        </>
      )}
      {ConfirmElement}
    </Card>

  );
}
// =========================================================
// TEAM LEAD DAILY ENTRY
// =========================================================

function TeamLeadDailyEntryTeamLead({ navigationData }) {
  const MANUAL_COUNTS_FROM = "2026-11-18";
  const AUTO_COUNTS_FROM = "2026-12-07";

  const toast = useToast();

  const entryFormRef = useRef(null);

  // Stable notification function for loading projects.
  const showToast = toast.show;

  const [projects, setProjects] = useState([]);
  const [saving, setSaving] = useState(false);

  const [editingEntryStatus, setEditingEntryStatus] =
    useState(null);

  const [projectSummary, setProjectSummary] = useState({
    projectName: "",
    received: 0,
    completed: 0,
    backlog: 0,
    pending: 0,
    categorySummaries: [],
  });

  const [summaryLoading, setSummaryLoading] =
    useState(false);

  const [entries, setEntries] = useState([]);
  const [entriesLoading, setEntriesLoading] = useState(true);
  const [entriesError, setEntriesError] = useState("");

  const [editingEntryId, setEditingEntryId] = useState(null);

  const [tlEntriesPage, setTlEntriesPage] = useState(0);

  const TL_ROWS_PER_PAGE = 5;

  // ===================================================
  // TEAM LEAD FORM STATE
  // ===================================================

  const [formData, setFormData] = useState({

    productionDate: new Date(
      Date.now() + 330 * 60000
    ).toISOString().slice(0, 10),

    projectId: "",
    reportingCategory: "",

    documentsReceived: "",
    documentsCompleted: "",
    extractedDocuments: "",

    batchesProcessed: "",

    documentsPending: "",
    batchesReceived: "",
    batchesPending: "",

    notes: "",
  });

  // Check Team Leader shift submission availability.

  const {
    shiftStatus,
    canSubmitShift,
  } = useShiftSubmission(formData.productionDate);

  // Determine whether automatic production counts are enabled.

  const useAutomaticCounts =
    formData.productionDate >= AUTO_COUNTS_FROM;

  // Find the selected reporting category.

  const selectedCategorySummary =
    !summaryLoading &&
      String(projectSummary.projectId) ===
      String(formData.projectId) &&
      projectSummary.productionDate ===
      formData.productionDate

      ? projectSummary.categorySummaries?.find(
        category =>
          category.categoryName ===
          formData.reportingCategory
      )

      : null;

  // Automatic reviewed Indexer totals.

  const automaticDocumentsCompleted =
    selectedCategorySummary
      ? Number(
        selectedCategorySummary.reviewedCompleted || 0
      )
      : "";

  const automaticBatchesProcessed =
    selectedCategorySummary
      ? Number(
        selectedCategorySummary.reviewedBatchesProcessed || 0
      )
      : "";


  // Automatically calculate total received documents.
  const automaticTotalReceived =
    Number(formData.documentsReceived || 0) +
    Number(formData.extractedDocuments || 0);

  // Automatically calculate pending documents.
  const automaticDocumentsPending =
    automaticDocumentsCompleted === ""
      ? ""
      : Math.max(
        0,
        automaticTotalReceived -
        Number(automaticDocumentsCompleted)
      );

  // ===================================================
  // LOAD ASSIGNED PROJECTS
  // ===================================================


  useEffect(() => {
    let active = true;

    const loadProjects = async () => {
      try {
        const data = await apiRequest("/projects/my");

        if (!data.success) {
          throw new Error(
            data.message || "Failed to load projects"
          );
        }

        if (!active) return;

        const assignedProjects = data.projects || [];

        setProjects(assignedProjects);

        if (assignedProjects.length === 0) return;

        // Respect navigation from the Projects page.
        const requestedProjectId = navigationData?.projectId;

        const requestedProject =
          requestedProjectId != null
            ? assignedProjects.find(
              (project) =>
                String(project.project_id ?? project.id) ===
                String(requestedProjectId)
            )
            : null;

        if (
          requestedProjectId != null &&
          !requestedProject
        ) {
          showToast(
            "The selected project is not assigned to you.",
            "error"
          );
          return;
        }

        setFormData((current) => {
          // Keep the project already selected by the Team Lead.
          const currentProject = assignedProjects.find(
            (project) =>
              String(project.project_id ?? project.id) ===
              String(current.projectId)
          );

          const selectedProject =
            requestedProject ||
            currentProject ||
            assignedProjects[0];

          const nextProjectId =
            selectedProject.project_id ?? selectedProject.id;

          // Do not reset anything if the project is unchanged.
          if (
            String(current.projectId) ===
            String(nextProjectId)
          ) {
            return current;
          }

          // Reset category only when the project actually changes.
          return {
            ...current,
            projectId: nextProjectId,
            reportingCategory: "",
          };
        });
      } catch (error) {
        if (!active) return;

        showToast(
          error.message || "Failed to load projects",
          "error"
        );
      }
    };

    loadProjects();

    return () => {
      active = false;
    };
  }, [navigationData?.projectId, showToast]);



  // ===================================================
  // FORM INPUT HANDLERS
  // ===================================================

  const handleProjectChange = (event) => {
    const projectId = event.target.value;

    setFormData((current) => ({
      ...current,
      projectId,
      reportingCategory: "",
    }));
  };

  const handleInputChange = (event) => {
    const { name, value } = event.target;

    setFormData((current) => ({
      ...current,
      [name]: value,
    }));
  };

  // ===================================================
  // LOAD PROJECT DAILY SUMMARY
  // ===================================================

  const loadProjectSummary = async () => {
    if (!formData.projectId || !formData.productionDate) {
      setProjectSummary({
        received: 0,
        completed: 0,
        backlog: 0,
        pending: 0,
      });

      return;
    }

    setSummaryLoading(true);

    try {
      const data = await apiRequest(
        `/daily-entries/projects/${formData.projectId}/summary?date=${formData.productionDate}`
      );

      setProjectSummary({
        projectId: data.projectId,
        productionDate: data.productionDate,

        projectName: data.projectName || "",

        received: Number(data.received || 0),

        completed: Number(data.completed || 0),

        backlog: Number(data.backlog || 0),

        pending: Number(data.pending || 0),

        categorySummaries: Array.isArray(
          data.categorySummaries
        )
          ? data.categorySummaries
          : [],
      });
    } catch (error) {
      console.error(
        "Project summary loading error:",
        error
      );

      setProjectSummary({
        projectName: "",
        received: 0,
        completed: 0,
        backlog: 0,
        pending: 0,
        categorySummaries: [],
      });
    } finally {
      setSummaryLoading(false);
    }
  };

  // Reload project summary when date or project changes.
  useEffect(() => {
    loadProjectSummary();
  }, [
    formData.projectId,
    formData.productionDate,
    editingEntryId,
  ]);

  // ===================================================
  // LOAD MY ENTRIES
  // ===================================================

  const loadEntries = useCallback(async () => {
    setEntriesLoading(true);
    setEntriesError("");

    try {
      const data = await apiRequest(
        "/daily-entries/my"
      );

      if (!data.success) {
        throw new Error(
          data.message || "Failed to load entries"
        );
      }

      setEntries(
        (data.entries || []).map((entry) => ({
          id: entry.entry_id,
          raw: entry,

          date: entry.production_date,
          project: entry.project_name,

          reportingCategory:
            entry.reporting_category || "—",

          batch: entry.batch_ref || "—",

          received: entry.documents_received,

          // NEW: Manual Team Lead counts.

          completed:
            entry.team_lead_docs_completed,

          extractedDocuments:
            entry.extracted_documents,

          batchesProcessed:
            entry.team_lead_batches_processed,

          batchesReceived:
            entry.batches_received,

          documentsPending:
            entry.documents_pending,

          batchesPending:
            entry.batches_pending,

          status: String(
            entry.status || ""
          ).toUpperCase(),
        }))
      );
    } catch (error) {
      setEntriesError(
        error.message || "Failed to load entries"
      );
    } finally {
      setEntriesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  // ===================================================
  // EDIT EXISTING ENTRY
  // ===================================================

  const handleEditEntry = (entry) => {
    if (
      saving ||
      !["DRAFT", "SUBMITTED"].includes(entry.status)
    ) {
      return;
    }

    const original = entry.raw;

    setEditingEntryId(entry.id);
    setEditingEntryStatus(entry.status);

    setFormData({
      productionDate: original.production_date,

      projectId: original.project_id,

      reportingCategory:
        original.reporting_category || "",

      documentsReceived:
        original.base_docs_received ??
        original.documents_received ??
        "",

      // NEW: Restore previously saved manual counts.

      documentsCompleted:
        original.team_lead_docs_completed ?? "",

      extractedDocuments:
        original.extracted_documents ?? "",

      batchesProcessed:
        original.team_lead_batches_processed ?? "",

      documentsPending:
        original.documents_pending ?? "",

      batchesReceived:
        original.batches_received ?? "",

      batchesPending:
        original.batches_pending ?? "",

      notes: original.notes || "",
    });


    requestAnimationFrame(() => {
      entryFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });

  };

  // ===================================================
  // SAVE DRAFT / SUBMIT / UPDATE ENTRY
  // ===================================================

  const handleSaveEntry = async (status) => {
    if (saving) return;

    // Validate required project details.

    if (
      !formData.projectId ||
      !formData.productionDate ||
      !formData.reportingCategory
    ) {
      toast.warning(
        "Select a project, production date, and reporting category."
      );

      return;
    }

    // Manual counts apply from the new workflow date.

    const useManualCounts =
      formData.productionDate >= MANUAL_COUNTS_FROM;

    const readCount = (value) =>
      !useManualCounts ||
        value == null ||
        String(value).trim() === ""
        ? null
        : Number(value);

    const numbers = {
      // NEW: Documents Completed.

      documentsCompleted: useAutomaticCounts
        ? null
        : readCount(formData.documentsCompleted),

      // NEW: Extracted Documents.

      extractedDocuments: readCount(
        formData.extractedDocuments
      ),

      // NEW: Batches Processed.

      batchesProcessed: useAutomaticCounts
        ? null
        : readCount(formData.batchesProcessed),
      // Existing Team Lead counts.

      baseDocumentsReceived: readCount(
        formData.documentsReceived
      ),

      documentsReceived: useAutomaticCounts
        ? automaticTotalReceived
        : Number(formData.documentsReceived || 0),

      batchesReceived: Number(
        formData.batchesReceived || 0
      ),

      documentsPending: useAutomaticCounts
        ? automaticDocumentsPending === ""
          ? null
          : automaticDocumentsPending
        : formData.documentsPending === ""
          ? null
          : Number(formData.documentsPending),

      batchesPending:
        formData.batchesPending === ""
          ? null
          : Number(formData.batchesPending),
    };

    // Validate all production values.

    if (
      Object.values(numbers)
        .filter((value) => value !== null)
        .some(
          (value) =>
            !Number.isInteger(value) ||
            value < 0 ||
            value > 4294967295
        )
    ) {
      toast.warning(
        "Enter valid non-negative whole numbers."
      );

      return;
    }

    // A submitted entry remains submitted while editing.

    const statusToSend =
      editingEntryId !== null &&
        editingEntryStatus === "SUBMITTED"
        ? "submitted"
        : status;

    // Check Team Leader shift submission time.

    if (
      statusToSend === "submitted" &&
      !canSubmitShift
    ) {
      toast.warning(
        shiftStatus?.message ||
        "Checking shift submission time. Please try again."
      );

      return;
    }

    // NEW: Require all three manual counts on submission.
    // Empty values are allowed while saving a draft.

    if (
      useAutomaticCounts &&
      statusToSend === "submitted"
    ) {

      const requiredFields = [
        ["documentsReceived", "Documents Received"],
        ["batchesReceived", "Batches Received"],
        ["batchesPending", "Batches Pending"],
        ["extractedDocuments", "Extracted Documents"],
      ];

      const missingField = requiredFields.find(
        ([key]) =>
          formData[key] == null ||
          String(formData[key]).trim() === ""
      );

      if (missingField) {

        toast.warning(
          `Enter ${missingField[1]}. Use 0 if none.`
        );

        return;

      }

      if (!selectedCategorySummary) {

        toast.warning(
          "Automatic production counts are not available. Refresh the page and try again."
        );

        return;

      }

    }

    // Preserve historical manual validation.

    if (
      !useAutomaticCounts &&
      useManualCounts &&
      statusToSend === "submitted" &&
      [
        numbers.documentsCompleted,
        numbers.extractedDocuments,
        numbers.batchesProcessed,
      ].some((value) => value === null)
    ) {

      toast.warning(
        "Enter Documents Completed, Extracted Documents and Batches Processed. Use 0 if none."
      );

      return;

    }

    setSaving(true);

    try {
      const data = await apiRequest(
        editingEntryId !== null
          ? `/daily-entries/${editingEntryId}`
          : "/daily-entries",

        {
          method:
            editingEntryId !== null
              ? "PATCH"
              : "POST",

          body: JSON.stringify({
            projectId: Number(formData.projectId),

            productionDate: formData.productionDate,

            reportingCategory:
              formData.reportingCategory,

            baseDocumentsReceived:
              numbers.baseDocumentsReceived,

            documentsReceived:
              numbers.documentsReceived,

            // NEW: Send independent Team Lead counts.

            teamLeadDocumentsCompleted:
              numbers.documentsCompleted,

            extractedDocuments:
              numbers.extractedDocuments,

            teamLeadBatchesProcessed:
              numbers.batchesProcessed,

            // Existing counts.

            batchesReceived: numbers.batchesReceived,

            documentsPending: numbers.documentsPending,

            batchesPending: numbers.batchesPending,

            notes: formData.notes,

            status: statusToSend,
          }),
        }
      );

      if (!data.success) {
        throw new Error(
          data.message || "Failed to save draft"
        );
      }

      toast.success(
        `${data.message}. Entry ID: ${data.entryId}`
      );

      setEditingEntryId(null);
      setEditingEntryStatus(null);

      // Refresh My Entries and Project Daily Summary.

      await loadEntries();

      await loadProjectSummary();

      // Reset production fields after saving.

      setFormData((current) => ({
        ...current,

        reportingCategory: "",

        documentsReceived: "",
        documentsCompleted: "",
        extractedDocuments: "",

        batchesProcessed: "",

        documentsPending: "",
        batchesReceived: "",
        batchesPending: "",

        notes: "",
      }));
    } catch (error) {
      toast.error(
        error.message || "Failed to save draft"
      );
    } finally {
      setSaving(false);
    }
  };

  // ===================================================
  // TEAM LEAD DAILY ENTRY UI
  // ===================================================

  return (
    <Box sx={{ width: "100%" }}>

      {/* EDITING ENTRY MESSAGE */}

      {editingEntryId !== null && (
        <Typography
          sx={{
            mb: 2,
            color: "#2563eb",
            fontWeight: 600,
          }}
        >
          Editing {editingEntryStatus?.toLowerCase()} entry #
          {editingEntryId}
        </Typography>
      )}

      {/* =================================================
          TOP SECTION
       ================================================= */}

      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",

          alignItems: {
            xs: "stretch",
            md: "flex-start",
          },

          flexDirection: {
            xs: "column",
            md: "row",
          },

          gap: {
            xs: 2.5,
            md: 1,
          },

          mb: 2.25,
        }}
      >
        <Box sx={{ minWidth: 0 }}>

          <Typography
            sx={{
              color: "#64748b",
              fontSize: 14,
              mb: 0.5,
            }}
          >
            ProdTrack · Team Lead
          </Typography>

          <Typography
            sx={{
              color: "#0f172a",

              fontSize: {
                xs: 23,
                sm: 28,
              },

              fontWeight: 800,
              lineHeight: 1.2,
            }}
          >
            Daily production entry
          </Typography>

          <Typography
            sx={{
              color: "#64748b",

              fontSize: {
                xs: 13,
                sm: 16,
              },

              mt: 0.5,
            }}
          >
            Log today&apos;s production. Draft → Submitted →
            Reviewed → Locked.
          </Typography>
        </Box>

        {/* ACTION BUTTONS */}

        <Box
          sx={{
            display: "flex",
            gap: 1,

            mt: {
              xs: 0,
              md: 1.5,
            },

            width: {
              xs: "100%",
              md: "auto",
            },

            flexWrap: "wrap",
          }}
        >
          {/* SAVE DRAFT BUTTON */}

          <Button
            variant="contained"
            type="button"
            onClick={() => handleSaveEntry("draft")}
            disabled={
              saving ||
              (
                editingEntryStatus === "SUBMITTED" &&
                !canSubmitShift
              )
            }
            sx={{
              bgcolor: "#3169e8",
              color: "#fff",
              textTransform: "none",
              fontSize: 14,
              fontWeight: 600,
              borderRadius: "10px",
              px: 2.25,
              height: 46,
              minWidth: {
                xs: 0,
                sm: 125,
              },
              flex: {
                xs: 1,
                sm: "unset",
              },
              boxShadow: "none",
              "&:hover": {
                bgcolor: "#2458cf",
                boxShadow: "none",
              },
            }}
          >
            {saving
              ? "Saving..."
              : editingEntryStatus === "SUBMITTED"
                ? "Save changes"
                : "Save draft"}
          </Button>

          {/* SUBMIT ENTRY BUTTON */}

          <Button
            variant="contained"
            type="button"
            onClick={() =>
              handleSaveEntry("submitted")
            }
            disabled={
              saving ||
              projects.length === 0 ||
              !canSubmitShift
            }
            sx={{
              bgcolor: "#3169e8",
              textTransform: "none",
              fontSize: 14,
              fontWeight: 600,
              borderRadius: "10px",
              px: 2.25,
              height: 46,

              minWidth: {
                xs: 0,
                sm: 140,
              },

              flex: {
                xs: 1,
                sm: "unset",
              },

              boxShadow: "none",

              "&:hover": {
                bgcolor: "#2458cf",
                boxShadow: "none",
              },
            }}
          >
            {saving
              ? "Please wait..."
              : "Submit entry"}
          </Button>
        </Box>
      </Box>


      {/* Team Leader shift submission availability */}

      <Alert
        severity={
          shiftStatus?.error
            ? "error"
            : canSubmitShift
              ? "success"
              : shiftStatus
                ? "warning"
                : "info"
        }
        sx={{
          mb: 2,
          borderRadius: "10px",
        }}
      >
        {shiftStatus?.shiftName && (
          <strong>
            {shiftStatus.shiftName} —{" "}
          </strong>
        )}

        {!formData.productionDate
          ? "Select a production date."
          : shiftStatus?.message ||
          "Checking shift submission time..."}
      </Alert>
      {/* =================================================
          STATUS STEPS
       ================================================= */}

      <Box
        sx={{
          display: "flex",
          alignItems: "center",

          gap: {
            xs: 0.75,
            sm: 1.1,
          },

          mb: 2.5,
          flexWrap: "wrap",
        }}
      >
        <Chip
          label="Draft"
          size="small"
          sx={{
            bgcolor: "#3169e8",
            color: "#FFF",
            fontSize: 16,
            fontWeight: 700,
            height: 56,

            minWidth: {
              xs: 84,
              sm: 100,
            },

            px: {
              xs: 2,
              sm: 2.5,
            },

            borderRadius: "11px",

            "& .MuiChip-label": {
              color: "#000",
            },
          }}
        />

        <Typography
          sx={{
            color: "#94a3b8",
            fontSize: 12,
          }}
        >
          →
        </Typography>

        <Chip
          label="Submitted"
          size="small"
          variant="outlined"
          sx={{
            bgcolor: "#fff",
            color: "#000",
            borderColor: "#dbe3ec",
            fontSize: 16,
            fontWeight: 600,
            height: 56,

            minWidth: {
              xs: 112,
              sm: 135,
            },

            px: {
              xs: 2,
              sm: 2.5,
            },

            borderRadius: "11px",

            "& .MuiChip-label": {
              color: "#000",
            },
          }}
        />

        <Typography
          sx={{
            color: "#94a3b8",
            fontSize: 12,
          }}
        >
          →
        </Typography>

        <Chip
          label="Reviewed"
          size="small"
          variant="outlined"
          sx={{
            bgcolor: "#fff",
            color: "#000",
            borderColor: "#dbe3ec",
            fontSize: 16,
            fontWeight: 600,
            height: 56,

            minWidth: {
              xs: 108,
              sm: 125,
            },

            px: {
              xs: 2,
              sm: 2.5,
            },

            borderRadius: "11px",

            "& .MuiChip-label": {
              color: "#000",
            },
          }}
        />

        <Typography
          sx={{
            color: "#94a3b8",
            fontSize: 12,
          }}
        >
          →
        </Typography>

        <Chip
          label="Locked"
          size="small"
          variant="outlined"
          sx={{
            bgcolor: "#fff",
            color: "#000",
            borderColor: "#dbe3ec",
            fontSize: 16,
            fontWeight: 600,
            height: 56,

            minWidth: {
              xs: 90,
              sm: 108,
            },

            px: {
              xs: 2,
              sm: 2.5,
            },

            borderRadius: "11px",

            "& .MuiChip-label": {
              color: "#000",
            },
          }}
        />

        <Box
          sx={{
            flex: 1,
            minWidth: 16,
          }}
        />

        <Typography
          sx={{
            fontSize: 9,
            fontWeight: 700,
            color: "#64748b",
            border: "1px solid #dbe3ec",
            bgcolor: "#fff",
            borderRadius: 1,
            px: 1,
            py: 0.5,
          }}
        >
          EDITABLE — DRAFT
        </Typography>
      </Box>

      {/* =================================================
          TEAM MEMBERS' SUBMITTED ENTRIES FOR REVIEW
       ================================================= */}

      <TeamPendingEntries
        key={formData.projectId}
        projectId={formData.projectId}
        projectName={
          projects.find(
            (project) =>
              String(project.project_id || project.id) ===
              String(formData.projectId)
          )?.project_name || ""
        }
        onReviewSuccess={loadProjectSummary}
      />

      {/* =================================================
          ENTRY FORM
       ================================================= */}
      <Card
        ref={entryFormRef}
        elevation={0}
        sx={{
          scrollMarginTop: "110px",
          borderRadius: "14px",
          border: "1px solid #dbe3ec",
          bgcolor: "#fff",

          p: {
            xs: 2,
            sm: 2.5,
            md: 2.75,
          },

          mb: 2.5,

          boxShadow:
            "0 2px 8px rgba(15,23,42,0.05)",
        }}
      >
        <Box
          sx={{
            display: "grid",

            gridTemplateColumns: {
              xs: "1fr",
              sm: "repeat(4, 1fr)",
            },

            columnGap: 2.5,
            rowGap: 2.75,
          }}
        >

          {/* PRODUCTION DATE */}

          <Field label="Production date">
            <TextField
              type="date"
              value={formData.productionDate}
              onChange={(event) =>
                setFormData((current) => ({
                  ...current,

                  productionDate:
                    event.target.value,
                }))
              }
              fullWidth
              size="small"
              sx={inputSx}
            />
          </Field>

          {/* PROJECT DROPDOWN */}

          <Field label="Project">
            <TextField
              select
              value={formData.projectId}
              onChange={handleProjectChange}
              fullWidth
              size="small"
              sx={inputSx}
            >
              <MenuItem value="">
                Select project
              </MenuItem>

              {projects.map((project) => (
                <MenuItem
                  key={
                    project.project_id ||
                    project.id
                  }
                  value={
                    project.project_id ||
                    project.id
                  }
                >
                  {project.project_name}
                </MenuItem>
              ))}
            </TextField>
          </Field>

          {/* REPORTING CATEGORY */}

          <Field label="Reporting category">
            <TextField
              select
              name="reportingCategory"
              value={formData.reportingCategory}
              onChange={handleInputChange}
              fullWidth
              size="small"
              sx={inputSx}
            >
              <MenuItem value="">
                Select reporting category
              </MenuItem>

              {(
                projects.find(
                  (project) =>
                    String(
                      project.project_id ||
                      project.id
                    ) === String(formData.projectId)
                )?.category_names || []
              ).map((categoryName) => (
                <MenuItem
                  key={categoryName}
                  value={categoryName}
                >
                  {categoryName}
                </MenuItem>
              ))}
            </TextField>
          </Field>

          {/* DOCUMENTS RECEIVED */}

          <Field label="Documents received">
            <TextField
              name="documentsReceived"
              type="number"
              value={formData.documentsReceived}
              onChange={handleInputChange}
              fullWidth
              size="small"
              sx={inputSx}
            />
          </Field>

          {/* AUTOMATIC DOCUMENTS COMPLETED */}

          {formData.productionDate >= MANUAL_COUNTS_FROM && (

            <Field label="Documents Completed">

              <TextField
                name="documentsCompleted"
                type="number"

                value={
                  useAutomaticCounts
                    ? automaticDocumentsCompleted
                    : formData.documentsCompleted
                }

                onChange={
                  useAutomaticCounts
                    ? undefined
                    : handleInputChange
                }

                fullWidth
                size="small"

                slotProps={{
                  htmlInput: {
                    min: 0,
                    step: 1,
                    readOnly: useAutomaticCounts,
                  },
                }}

                helperText={
                  useAutomaticCounts
                    ? "Automatically calculated from submitted personal entries"
                    : undefined
                }

                sx={{
                  ...inputSx,

                  ...(useAutomaticCounts && {
                    "& .MuiOutlinedInput-root": {
                      ...inputSx["& .MuiOutlinedInput-root"],
                      bgcolor: "#f0fdf4",
                      color: "#15803d",
                      fontWeight: 700,
                    },
                  }),
                }}

              />

            </Field>

          )}

          {/* NEW: MANUAL EXTRACTED DOCUMENTS */}

          {formData.productionDate >=
            MANUAL_COUNTS_FROM && (
              <Field label="Extracted Documents">
                <TextField
                  name="extractedDocuments"
                  type="number"
                  value={formData.extractedDocuments}
                  onChange={handleInputChange}
                  fullWidth
                  size="small"
                  slotProps={{
                    htmlInput: {
                      min: 0,
                      step: 1,
                    },
                  }}
                  sx={inputSx}
                />
              </Field>
            )}


          {/* AUTOMATIC TOTAL RECEIVED DOCUMENTS */}

          {useAutomaticCounts && (
            <Field label="Total Received Documents">
              <TextField
                type="number"
                value={automaticTotalReceived}
                fullWidth
                size="small"
                slotProps={{
                  htmlInput: {
                    readOnly: true,
                    min: 0,
                  },
                }}
                helperText="Documents Received + Extracted Documents"
                sx={{
                  ...inputSx,
                  "& .MuiOutlinedInput-root": {
                    ...inputSx["& .MuiOutlinedInput-root"],
                    bgcolor: "#f0fdf4",
                    color: "#15803d",
                    fontWeight: 700,
                  },
                }}
              />
            </Field>
          )}

          {/* BATCHES RECEIVED */}

          <Field label="Batches Received">
            <TextField
              name="batchesReceived"
              type="number"
              value={formData.batchesReceived ?? ""}
              onChange={handleInputChange}
              fullWidth
              size="small"
              inputProps={{ min: 0 }}
              sx={inputSx}
            />
          </Field>

          {/* AUTOMATIC DOCUMENTS PENDING */}

          <Field label="Documents Pending">
            <TextField
              name="documentsPending"
              type="number"
              value={
                useAutomaticCounts
                  ? automaticDocumentsPending
                  : formData.documentsPending
              }
              onChange={
                useAutomaticCounts
                  ? undefined
                  : handleInputChange
              }
              fullWidth
              size="small"
              slotProps={{
                htmlInput: {
                  min: 0,
                  step: 1,
                  readOnly: useAutomaticCounts,
                },
              }}
              helperText={
                useAutomaticCounts
                  ? "Total Received - Documents Completed"
                  : undefined
              }
              sx={{
                ...inputSx,

                ...(useAutomaticCounts && {
                  "& .MuiOutlinedInput-root": {
                    ...inputSx["& .MuiOutlinedInput-root"],
                    bgcolor: "#f0fdf4",
                    color: "#15803d",
                    fontWeight: 700,
                  },
                }),
              }}
            />
          </Field>


          {/* AUTOMATIC BATCHES PROCESSED */}

          {formData.productionDate >= MANUAL_COUNTS_FROM && (

            <Field label="Batches Processed">

              <TextField
                name="batchesProcessed"
                type="number"

                value={
                  useAutomaticCounts
                    ? automaticBatchesProcessed
                    : formData.batchesProcessed
                }

                onChange={
                  useAutomaticCounts
                    ? undefined
                    : handleInputChange
                }

                fullWidth
                size="small"

                slotProps={{
                  htmlInput: {
                    min: 0,
                    step: 1,
                    readOnly: useAutomaticCounts,
                  },
                }}

                helperText={
                  useAutomaticCounts
                    ? "Automatically calculated from submitted personal entries"
                    : undefined
                }

                sx={{
                  ...inputSx,

                  ...(useAutomaticCounts && {
                    "& .MuiOutlinedInput-root": {
                      ...inputSx["& .MuiOutlinedInput-root"],
                      bgcolor: "#f0fdf4",
                      color: "#15803d",
                      fontWeight: 700,
                    },
                  }),
                }}

              />

            </Field>

          )}

          {/* BATCHES PENDING */}

          <Field label="Batches Pending">
            <TextField
              name="batchesPending"
              type="number"
              value={formData.batchesPending}
              onChange={handleInputChange}
              fullWidth
              size="small"
              slotProps={{
                htmlInput: {
                  min: 0,
                  step: 1,
                },
              }}
              sx={inputSx}
            />
          </Field>

          {/* NOTES / REMARKS */}

          <Field
            label="Notes / remarks"
            gridColumn={{
              xs: "auto",
              md: "1 / -1",
            }}
          >
            <TextField
              name="notes"
              value={formData.notes}
              onChange={handleInputChange}
              placeholder="Optional — anything the reviewer should know"
              multiline
              rows={1}
              fullWidth
              size="small"
              sx={textareaSx}
            />
          </Field>
        </Box>
      </Card>

      {/* =================================================
          PROJECT DAILY SUMMARY
       ================================================= */}

      <Card
        elevation={0}
        sx={{
          borderRadius: "12px",
          border: "1px solid #dbe3ec",
          bgcolor: "#fff",
          p: 1.5,
          mb: 2,
        }}
      >
        <Typography
          sx={{
            fontSize: 16,
            fontWeight: 800,
            color: "#0f172a",
            mb: 1.5,
          }}
        >
          Project Daily Summary
        </Typography>

        <Box sx={{ mt: 1 }}>

          <Typography
            variant="h6"
            fontWeight={700}
            sx={{ mb: 2 }}
          >
            {projectSummary.projectName ||
              "Select a Project"}
          </Typography>

          {(projectSummary.categorySummaries ?? [])
            .length === 0 ? (

            <Alert severity="info">
              No reporting categories or production
              data available.
            </Alert>

          ) : (
            (projectSummary.categorySummaries ?? []).map(
              (category) => (
                <Box
                  key={category.categoryId}
                  sx={{ mb: 2 }}
                >
                  <Typography
                    variant="subtitle1"
                    fontWeight={700}
                    sx={{ mb: 1.5 }}
                  >
                    {category.categoryName}
                  </Typography>

                  <Box
                    sx={{
                      display: "grid",

                      gridTemplateColumns: {
                        xs: "repeat(2, minmax(0, 1fr))",
                        md: "repeat(4, minmax(0, 1fr))",
                      },

                      gap: 1.5,
                    }}
                  >
                    {[
                      {
                        label: "Documents Received",
                        value: category.received,
                      },

                      {
                        label: "Documents Completed",
                        value: category.completed,
                        reference: category.hasManualCompleted
                          ? `Reviewed Indexer: ${Number(category.reviewedCompleted || 0).toLocaleString()}`
                          : undefined,
                      },

                      {
                        label: "Extracted Documents",
                        value: category.extractedDocuments,
                      },

                      {
                        label: "Backlog",
                        value: category.backlog,
                      },

                      {
                        label: "Pending",
                        value: category.pending,
                      },

                      {
                        label: "Batches Received",
                        value: category.batchesReceived,
                      },

                      {
                        label: "Batches Processed",
                        value: category.batchesProcessed,
                        reference: category.hasManualBatches
                          ? `Reviewed Indexer: ${Number(category.reviewedBatchesProcessed || 0).toLocaleString()}`
                          : undefined,
                      },

                      {
                        label: "Pending Batches",
                        value: category.pendingBatches,
                      },

                    ].map((item) => (
                      <Card
                        key={item.label}
                        variant="outlined"
                        sx={{
                          p: 1.5,
                          borderRadius: 2,
                          minHeight: 65,
                        }}
                      >
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{
                            fontSize: 11,
                            mb: 0.5,
                            display: "block",
                          }}
                        >
                          {item.label}
                        </Typography>

                        <Typography sx={{ fontSize: 19, fontWeight: 700 }}>
                          {Number(item.value || 0).toLocaleString()}
                        </Typography>

                        {item.reference && (
                          <Typography
                            variant="caption"
                            color="text.secondary"
                          >
                            {item.reference}
                          </Typography>
                        )}
                      </Card>
                    ))}
                  </Box>
                </Box>
              )
            )
          )}
        </Box>
      </Card>

      {/* =================================================
          MY ENTRIES
       ================================================= */}

      <Typography
        sx={{
          color: "#0f172a",
          fontSize: 13,
          fontWeight: 700,
          mb: 0.75,
        }}
      >
        My entries
      </Typography>

      <TableContainer
        component={Card}
        elevation={0}
        sx={{
          borderRadius: "14px",
          border: "1px solid #dbe3ec",
          overflowX: "auto",
          overflowY: "hidden",

          boxShadow:
            "0 2px 8px rgba(15,23,42,0.05)",
        }}
      >
        <Table
          size="small"
          sx={{
            minWidth: 1450,
          }}
        >
          {/* TABLE HEADINGS */}

          <TableHead>
            <TableRow
              sx={{
                bgcolor: "#f8fafc",
              }}
            >
              {[
                "DATE",
                "PROJECT",
                "REPORTING CATEGORY",
                "RECEIVED",
                "COMPLETED",
                "EXTRACTED DOCUMENTS",
                "BATCH RECEIVED",
                "BATCHES PROCESSED",
                "DOCUMENTS PENDING",
                "BATCHES PENDING",
                "STATUS",
                "",
              ].map((heading, index) => (
                <TableCell
                  key={`${heading}-${index}`}
                  sx={{
                    color: "#64748b",
                    fontSize: 11,
                    fontWeight: 700,
                    py: 1,

                    borderBottom:
                      "1px solid #e2e8f0",
                  }}
                >
                  {heading}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>

          {/* TABLE BODY */}

          <TableBody>

            {/* LOADING STATE */}

            {entriesLoading && (
              <TableRow>
                <TableCell colSpan={12}>
                  Loading entries...
                </TableCell>
              </TableRow>
            )}

            {/* ERROR STATE */}

            {!entriesLoading && entriesError && (
              <TableRow>
                <TableCell
                  colSpan={12}
                  sx={{ color: "error.main" }}
                >
                  {entriesError}
                </TableCell>
              </TableRow>
            )}

            {/* EMPTY STATE */}

            {!entriesLoading &&
              !entriesError &&
              entries.length === 0 && (
                <TableRow>
                  <TableCell colSpan={12}>
                    No entries yet. Save your first draft above.
                  </TableCell>
                </TableRow>
              )}

            {/* DISPLAY TEAM LEAD ENTRIES */}

            {entries
              .slice(
                tlEntriesPage * TL_ROWS_PER_PAGE,

                (tlEntriesPage + 1) *
                TL_ROWS_PER_PAGE
              )
              .map((entry) => (
                <TableRow key={entry.id}>

                  {/* PRODUCTION DATE */}

                  <TableCell
                    sx={{
                      fontSize: 13,
                      color: "#475569",
                      py: 1.15,
                    }}
                  >
                    {entry.date}
                  </TableCell>

                  {/* PROJECT */}

                  <TableCell
                    sx={{
                      fontSize: 13,
                      color: "#334155",
                      py: 1.15,
                    }}
                  >
                    {entry.project}
                  </TableCell>

                  {/* REPORTING CATEGORY */}

                  <TableCell
                    sx={{
                      fontSize: 13,
                      color: "#334155",
                      py: 1.15,
                    }}
                  >
                    {entry.reportingCategory}
                  </TableCell>

                  {/* DOCUMENTS RECEIVED */}

                  <TableCell
                    sx={{
                      fontSize: 13,
                      color: "#334155",
                      py: 1.15,
                    }}
                  >
                    {entry.received}
                  </TableCell>

                  {/* NEW: DOCUMENTS COMPLETED */}

                  <TableCell
                    sx={{
                      fontSize: 13,
                      color: "#334155",
                      py: 1.15,
                    }}
                  >
                    {entry.completed ?? "—"}
                  </TableCell>

                  {/* NEW: EXTRACTED DOCUMENTS */}

                  <TableCell
                    sx={{
                      fontSize: 13,
                      color: "#334155",
                      py: 1.15,
                    }}
                  >
                    {entry.extractedDocuments ?? "—"}
                  </TableCell>

                  {/* BATCHES RECEIVED */}

                  <TableCell
                    sx={{
                      fontSize: 13,
                      color: "#334155",
                      py: 1.15,
                    }}
                  >
                    {entry.batchesReceived ?? 0}
                  </TableCell>

                  {/* NEW: BATCHES PROCESSED */}

                  <TableCell
                    sx={{
                      fontSize: 13,
                      color: "#334155",
                      py: 1.15,
                    }}
                  >
                    {entry.batchesProcessed ?? "—"}
                  </TableCell>

                  {/* DOCUMENTS PENDING */}

                  <TableCell
                    sx={{
                      fontSize: 13,
                      color: "#334155",
                      py: 1.15,
                    }}
                  >
                    {entry.documentsPending ?? "—"}
                  </TableCell>

                  {/* BATCHES PENDING */}

                  <TableCell
                    sx={{
                      fontSize: 13,
                      color: "#334155",
                      py: 1.15,
                    }}
                  >
                    {entry.batchesPending ?? "—"}
                  </TableCell>

                  {/* STATUS */}

                  <TableCell sx={{ py: 1.15 }}>
                    <StatusChipTeamLead
                      status={entry.status}
                    />
                  </TableCell>

                  {/* EDIT ACTION */}

                  <TableCell sx={{ py: 0.8 }}>
                    {["DRAFT", "SUBMITTED"].includes(
                      entry.status
                    ) && (
                        <Button
                          size="small"
                          variant="outlined"
                          type="button"

                          onClick={() =>
                            handleEditEntry(entry)
                          }

                          disabled={
                            saving ||
                            projects.length === 0
                          }

                          sx={{
                            minWidth: 28,
                            height: 28,
                            p: 0,
                            fontSize: 11,
                            textTransform: "none",

                            borderColor: "#e2e8f0",
                            color: "#475569",
                          }}
                        >
                          Edit
                        </Button>
                      )}
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </TableContainer>

      {/* =================================================
          MY ENTRIES PAGINATION
       ================================================= */}

      {Math.ceil(
        entries.length / TL_ROWS_PER_PAGE
      ) > 1 && (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",

              gap: 1,
              px: 2,
              py: 1,
              mt: 0.5,

              border: "1px solid #dbe3ec",
              borderTop: "none",
              borderRadius: "0 0 14px 14px",
              bgcolor: "#fff",
            }}
          >
            <Typography
              sx={{
                fontSize: 12,
                color: "#64748b",
              }}
            >
              {tlEntriesPage * TL_ROWS_PER_PAGE + 1}
              –
              {Math.min(
                (tlEntriesPage + 1) *
                TL_ROWS_PER_PAGE,

                entries.length
              )}{" "}
              of {entries.length}
            </Typography>

            {/* PREVIOUS PAGE */}

            <Button
              size="small"
              disabled={tlEntriesPage === 0}
              onClick={() =>
                setTlEntriesPage((p) => p - 1)
              }
              sx={{
                minWidth: 28,
                height: 28,
                p: 0,
                fontSize: 16,
                color: "#64748b",
              }}
            >
              ‹
            </Button>

            {/* NEXT PAGE */}

            <Button
              size="small"
              disabled={
                tlEntriesPage >=
                Math.ceil(
                  entries.length / TL_ROWS_PER_PAGE
                ) - 1
              }
              onClick={() =>
                setTlEntriesPage((p) => p + 1)
              }
              sx={{
                minWidth: 28,
                height: 28,
                p: 0,
                fontSize: 16,
                color: "#64748b",
              }}
            >
              ›
            </Button>
          </Box>
        )}
    </Box>
  );
}


export function MyDailyEntry(props) {
  return <IndexerDailyEntryIndexer {...props} />;
}
// =========================================================
// EXPORT DAILY ENTRY BASED ON USER ROLE
// =========================================================

export default function DailyEntry(props) {
  switch (props.roleKey) {
    case "indexer":
      return <IndexerDailyEntryIndexer {...props} />;

    case "teamLead":
      return <TeamLeadDailyEntryTeamLead {...props} />;

    default:
      return <IndexerDailyEntryIndexer {...props} />;
  }
}

// Done

// Imports React hooks for component state and API loading.
import { useEffect, useState } from "react";

// Imports the existing MUI components used by this page.
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Snackbar,
  TextField,
  Typography,
  Paper,
} from "@mui/material";

// Imports the close icon used by dialogs.
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";

import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import ShieldRoundedIcon from "@mui/icons-material/ShieldRounded";

// Imports the existing shared Core Team page components.
import CorePageShell, {
  CoreTable,
  UploadAction,
  CoreFormDialog,
} from "../components/CorePageShell.jsx";

// Imports the shared API helper so authentication is handled automatically.
import { apiRequest } from "../lib/api.js";

// ======================================================
// ACKNOWLEDGEMENT PROGRESS
// Keeps the same acknowledgement percentage UI.
// ======================================================

function AcknowledgementCoreTeam({ value }) {
  const percentage = Number(value) || 0;

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        minWidth: 145,
      }}
    >
      <Box
        sx={{
          width: 105,
          height: 8,
          bgcolor: "#edf1f6",
          borderRadius: 4,
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            width: `${percentage}%`,
            height: "100%",
            bgcolor: "#7251d6",
            borderRadius: 4,
          }}
        />
      </Box>

      <Typography
        sx={{
          fontSize: 12,
        }}
      >
        {percentage}%
      </Typography>
    </Box>
  );
}

// ======================================================
// CORE TEAM GUIDE MANAGER
// ======================================================

function GuideManagerCoreTeam({ roleKey, onNavigate }) {
  // Stores the Guide Manager table data returned by the backend.
  const [guides, setGuides] = useState([]);
  // Stores the projects loaded dynamically from the backend.
  const [projects, setProjects] = useState([]);

  // Controls the existing Upload Guide dialog.
  const [uploadOpen, setUploadOpen] =
    useState(false);

  // Controls the Compliance details dialog.
  const [complianceOpen, setComplianceOpen] =
    useState(false);

  // Stores the selected guide's compliance response.
  const [complianceData, setComplianceData] =
    useState(null);

  // Stores the selected guide ID for the upload request.
  const [guideId, setGuideId] = useState("");

  // Switches between uploading an existing guide and creating a new guide.
  const [guideMode, setGuideMode] = useState("existing");

  // Stores the project selected for a new guide.
  const [newProjectId, setNewProjectId] = useState("");

  // Stores the name entered for a new guide.
  const [newGuideName, setNewGuideName] = useState("");

  // Stores the selected PDF file.
  const [guideFile, setGuideFile] =
    useState(null);

  // Stores the new guide version label.
  const [version, setVersion] = useState("");

  // Stores the selected PDF filename for display.
  const [
    selectedFileName,
    setSelectedFileName,
  ] = useState("");

  // Tracks whether the Guide Manager table is loading.
  const [loading, setLoading] = useState(false);

  // Stores field-level validation errors for the upload dialog.
  const [uploadErrors, setUploadErrors] = useState({
    guideId: false,
    guideFile: false,
    version: false,
  });

  // Tracks whether a PDF upload is currently running.
  const [uploading, setUploading] =
    useState(false);
  const [
    complianceLoading,
    setComplianceLoading,
  ] = useState(false);

  // Controls the success/error Snackbar.
  const [notice, setNotice] = useState(false);

  // Stores the Snackbar message.
  const [
    noticeMessage,
    setNoticeMessage,
  ] = useState("");

  // Stores the Snackbar severity.
  const [
    noticeSeverity,
    setNoticeSeverity,
  ] = useState("success");

  // Stores the six sections belonging to the selected guide version.
  const [
    guideSections,
    setGuideSections,
  ] = useState([]);

  // Stores the guide version whose sections are currently being managed.
  const [
    sectionVersionId,
    setSectionVersionId,
  ] = useState(null);

  // Tracks section loading while data is fetched from the backend.
  const [
    sectionsLoading,
    setSectionsLoading,
  ] = useState(false);

  // Stores the currently selected section in the section editor.
  const [
    selectedSectionId,
    setSelectedSectionId,
  ] = useState(null);

  // Tracks whether the selected guide section is currently being saved.
  const [
    sectionSaving,
    setSectionSaving,
  ] = useState(false);

  const [announcementOpen, setAnnouncementOpen] =
    useState(false);

  const [announcementTitle, setAnnouncementTitle] =
    useState("");

  const [announcementBody, setAnnouncementBody] =
    useState("");

  const [announcementSaving, setAnnouncementSaving] =
    useState(false);

  // Publishes announcements to all Indexers.
  const handlePublishAnnouncement = async () => {
    const title = announcementTitle.trim();
    const body = announcementBody.trim();

    if (!title || !body) {
      setNoticeMessage("Please enter title and message.");
      setNoticeSeverity("error");
      setNotice(true);
      return;
    }

    try {
      setAnnouncementSaving(true);

      const response = await apiRequest(
        "/guides/manage/announcement",
        {
          method: "POST",
          body: JSON.stringify({
            title,
            body,
          }),
        }
      );

      setNoticeMessage(
        response.message ||
        "Announcement published successfully."
      );

      setNoticeSeverity("success");
      setNotice(true);

      setAnnouncementOpen(false);
      setAnnouncementTitle("");
      setAnnouncementBody("");

    } catch (error) {
      setNoticeMessage(
        error.message ||
        "Failed to publish announcement."
      );

      setNoticeSeverity("error");
      setNotice(true);

    } finally {
      setAnnouncementSaving(false);
    }
  };
  // ======================================================
  // LOAD GUIDE MANAGER DATA
  // ======================================================

  // Loads the latest Guide Manager data from the backend.
  const loadGuides = async () => {
    try {
      // Shows loading state while the request is running.
      setLoading(true);

      // Calls the Core Team Guide Manager API.
      const data = await apiRequest(
        "/guides/manage"
      );

      // Stores the returned guide list.
      setGuides(data.guides || []);
    } catch (error) {
      // Logs the complete error for development debugging.
      console.error(
        "Load Guide Manager Error:",
        error
      );

      // Shows the API error in the existing Snackbar.
      setNoticeMessage(
        error.message ||
        "Failed to load guides"
      );

      // Changes the Snackbar to error mode.
      setNoticeSeverity("error");

      // Opens the Snackbar.
      setNotice(true);
    } finally {
      // Stops the loading state.
      setLoading(false);
    }
  };


  // Fetches the project list from the existing Project Master API.
  const loadProjects = async () => {
    try {
      // Calls the backend using the existing API helper.
      const data = await apiRequest("/core-team/projects");

      // Stores active projects in React state.
      setProjects(
        (data.projects || []).filter(
          (project) => project.status === "active"
        )
      );
    } catch (error) {
      // Displays the error in the browser console.
      console.error("Load Projects Error:", error);

      // Shows an error notification.
      setNoticeMessage(error.message || "Failed to load projects");
      setNoticeSeverity("error");
      setNotice(true);
    }
  };


  // ======================================================
  // LOAD GUIDE SECTIONS
  // ======================================================

  // Loads all editable sections for one selected guide version.
  const loadGuideSections = async (
    versionId
  ) => {
    // Stops when no valid version ID was supplied.
    if (!versionId) {
      setGuideSections([]);
      setSectionVersionId(null);
      setSelectedSectionId(null);
      return;
    }

    try {
      // Shows loading state while section data is requested.
      setSectionsLoading(true);

      // Remembers which guide version is currently being managed.
      setSectionVersionId(
        Number(versionId)
      );

      // Calls the backend section API for the selected guide version.
      const data = await apiRequest(
        `/guides/${versionId}/sections`
      );

      // Stops when the backend reports failure.
      if (!data.success) {
        throw new Error(
          data.message ||
          "Failed to load guide sections"
        );
      }

      // Stores the complete section list returned by the backend.
      const sections =
        data.sections || [];

      setGuideSections(sections);

      // Automatically selects the first section, normally Overview.
      setSelectedSectionId(
        sections.length
          ? Number(
            sections[0].section_id
          )
          : null
      );
    } catch (error) {
      // Logs the loading error for debugging.
      console.error(
        "Load Guide Sections Error:",
        error
      );

      // Clears stale section data when loading fails.
      setGuideSections([]);
      setSelectedSectionId(null);

      // Shows the error using the existing Snackbar.
      setNoticeMessage(
        error.message ||
        "Failed to load guide sections"
      );

      // Uses error Snackbar styling.
      setNoticeSeverity("error");

      // Opens the existing Snackbar.
      setNotice(true);
    } finally {
      // Ends section loading state.
      setSectionsLoading(false);
    }
  };

  // Loads Guide Manager data when the page first opens.
  useEffect(() => {
    loadGuides();
    loadProjects();
  }, []);

  // ======================================================
  // TABLE DATA
  // ======================================================

  // Formats the API timestamp using the same date style as the existing UI.
  const formatDate = (dateValue) => {
    // Returns a dash when no date is available.
    if (!dateValue) {
      return "-";
    }

    // Converts the backend timestamp into a readable date.
    return new Date(
      dateValue
    ).toLocaleDateString(
      "en-GB",
      {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }
    );
  };

  // Converts live backend guide objects into the existing CoreTable row format.
  const rows = guides.map(
    (guide) => [
      // Shows the project name in the PROJECT column.
      guide.project,

      // Shows the actual guide title in the GUIDE column.
      guide.guide,

      // Keeps the existing bold version appearance.
      <strong
        key={`version-${guide.version_id}`}
      >
        {guide.version}
      </strong>,

      // Shows the latest upload date.
      formatDate(guide.updated),

      // Keeps the existing acknowledgement progress UI.
      <AcknowledgementCoreTeam
        key={`ack-${guide.version_id}`}
        value={
          guide.acknowledgement_percentage
        }
      />,

      // Shows the backend project status.
      guide.status,
    ]
  );

  // ======================================================
  // OPEN UPLOAD DIALOG
  // ======================================================

  // Opens the upload dialog and clears previous form values.
  const openUploadDialog = () => {
    // Resets the form to the existing-guide upload mode.
    setGuideMode("existing");

    // Clears the new-guide project selection.
    setNewProjectId("");

    // Clears the new-guide name.
    setNewGuideName("");
    setGuideId("");
    setVersion("");
    setGuideFile(null);
    setSelectedFileName("");
    setUploadErrors({ guideId: false, guideFile: false, version: false });
    setUploadOpen(true);
  };

  // ======================================================
  // FILE SELECTION
  // ======================================================

  // Handles PDF selection from the existing Choose guide file button.
  const handleFileChange = (
    event
  ) => {
    // Gets the first selected file.
    const file =
      event.target.files?.[0];

    // Stops when no file was selected.
    if (!file) {
      return;
    }

    // Verifies that the selected file has a PDF extension.
    // Allow PDF and Microsoft Word documents.
    // Allow PDF, Word, and Excel guide files.
    const allowedExtensions = [
      ".pdf",
      ".doc",
      ".docx",
      ".xls",
      ".xlsx",
    ];

    // Check whether the selected file has an allowed extension.
    const isValidFile = allowedExtensions.some((extension) =>
      file.name.toLowerCase().endsWith(extension)
    );

    // Reject files that are not PDF or Word documents.
    if (!isValidFile) {
      // Clears the invalid file.
      setGuideFile(null);

      // Clears the displayed filename.
      setSelectedFileName("");

      // Shows the validation message.
      setNoticeMessage(
        "Please select a PDF or Word guide file"
      );

      // Uses error Snackbar styling.
      setNoticeSeverity("error");

      // Opens the Snackbar.
      setNotice(true);

      return;
    }

    // Stores the actual File object for FormData.
    setGuideFile(file);

    // Displays the selected filename.
    setSelectedFileName(
      file.name
    );
  };

  // ======================================================
  // UPLOAD GUIDE
  // ======================================================

  // Uploads a new version of the selected existing guide.
  const upload = async () => {
    // Inline field-level validation.

    const errors = {
      // Require an existing guide only in existing-guide mode.
      guideId: guideMode === "existing" && !guideId,

      // Require a file and version in both modes.
      guideFile: !guideFile,
      version: !version.trim(),
    };

    // Validate the project and guide name in new-guide mode.
    if (guideMode === "new" && (!newProjectId || !newGuideName.trim())) {
      setNoticeMessage("Please select a project and enter a guide name.");
      setNoticeSeverity("error");
      setNotice(true);
      return;
    }


    if (errors.guideId || errors.guideFile || errors.version) {
      setUploadErrors(errors);
      return;
    }

    setUploadErrors({ guideId: false, guideFile: false, version: false });

    try {
      // Disables the Upload button while the request is running.
      setUploading(true);

      // Creates multipart/form-data for the PDF upload.

      // Creates the multipart form data for the guide upload.
      const formData = new FormData();

      // Adds the fields required by the selected upload mode.
      if (guideMode === "new") {
        // Sends the selected database project ID.
        formData.append("projectId", newProjectId);

        // Sends the new guide name.
        formData.append("title", newGuideName.trim());
      } else {
        // Sends the selected existing guide ID.
        formData.append("guideId", guideId);
      }

      // Adds the version, acknowledgement requirement and file.
      formData.append("version", version.trim());
      formData.append("requiresAck", "true");
      formData.append("file", guideFile);

      // Selects the appropriate backend endpoint.
      const endpoint =
        guideMode === "new"
          ? "/guides/manage/create"
          : "/guides/manage/upload";

      // Submits the form to the selected endpoint.
      const data = await apiRequest(endpoint, {
        method: "POST",
        body: formData,
      });


      // Closes the existing upload dialog after successful upload.
      setUploadOpen(false);

      // Shows the backend success message.
      setNoticeMessage(
        data.message ||
        "New guide version uploaded successfully"
      );

      // Uses success Snackbar styling.
      setNoticeSeverity(
        "success"
      );

      // Opens the Snackbar.
      setNotice(true);

      // Reloads the Guide Manager so the new version appears immediately.
      await loadGuides();
    } catch (error) {
      // Logs the upload error for development debugging.
      console.error(
        "Guide Upload Error:",
        error
      );

      // Shows the backend error to the user.
      setNoticeMessage(
        error.message ||
        "Failed to upload guide"
      );

      // Uses error Snackbar styling.
      setNoticeSeverity("error");

      // Opens the Snackbar.
      setNotice(true);
    } finally {
      // Re-enables the Upload button.
      setUploading(false);
    }
  };

  // ======================================================
  // MANAGE GUIDE SECTIONS
  // ======================================================

  // Loads the selected guide version so its six sections can be managed.
  const handleManageSections =
    async (row, rowIndex) => {
      // Gets the original backend guide object for the selected table row.
      const selectedGuide =
        guides[rowIndex];

      // Stops when the selected guide cannot be found.
      if (!selectedGuide) {
        return;
      }

      // Loads all sections belonging to this exact guide version.
      await loadGuideSections(
        selectedGuide.version_id
      );
    };

  // ======================================================
  // COMPLIANCE
  // ======================================================

  // Loads detailed compliance for the selected table row.
  const handleCompliance =
    async (row, rowIndex) => {
      // Gets the original guide object using the CoreTable row index.
      const selectedGuide =
        guides[rowIndex];

      // Stops if the selected guide cannot be found.
      if (!selectedGuide) {
        return;
      }

      try {
        // Opens the dialog immediately so loading feedback is visible.
        setComplianceOpen(true);

        // Clears old compliance information.
        setComplianceData(null);

        // Starts the compliance loading state.
        setComplianceLoading(
          true
        );

        // Calls the compliance API using the selected version ID.
        const data =
          await apiRequest(
            `/guides/manage/${selectedGuide.version_id}/compliance`
          );

        // Stores the complete compliance response.
        setComplianceData(data);
      } catch (error) {
        // Closes the compliance dialog when loading fails.
        setComplianceOpen(false);

        // Logs the complete compliance error.
        console.error(
          "Guide Compliance Error:",
          error
        );

        // Shows the backend error.
        setNoticeMessage(
          error.message ||
          "Failed to load guide compliance"
        );

        // Uses error Snackbar styling.
        setNoticeSeverity(
          "error"
        );

        // Opens the Snackbar.
        setNotice(true);
      } finally {
        // Stops the compliance loading state.
        setComplianceLoading(
          false
        );
      }
    };

  // Gets the currently selected guide section from the loaded section list.
  const selectedGuideSection =
    guideSections.find(
      (section) =>
        Number(
          section.section_id
        ) ===
        Number(selectedSectionId)
    ) || null;

  // ======================================================
  // SAVE GUIDE SECTION
  // ======================================================
  // Converts stored HTML into normal readable text for the Core Team editor.
  const htmlToPlainText = (html = "") => {
    // Creates a temporary browser element so HTML tags are not shown to the user.
    const element = document.createElement("div");

    // Loads the stored HTML into the temporary element.
    element.innerHTML = html;

    // Converts block elements into readable line breaks.
    element.querySelectorAll(
      "p, h1, h2, h3, h4, h5, h6, li"
    ).forEach((node) => {
      node.insertAdjacentText("beforeend", "\n");
    });

    // Returns only the readable text.
    return (element.textContent || "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  };

  // Converts normal text entered by Core Team back into safe basic HTML paragraphs.
  const plainTextToHtml = (text = "") => {
    // Escapes special HTML characters so typed content cannot become HTML code.
    const escapeHtml = (value) =>
      value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

    // Converts separate text paragraphs into paragraph HTML for the Indexer preview.
    return text
      .split(/\n\s*\n/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean)
      .map(
        (paragraph) =>
          `<p>${escapeHtml(paragraph).replace(
            /\n/g,
            "<br>"
          )}</p>`
      )
      .join("");
  };
  // Saves the currently selected guide section to the backend.
  const handleSaveSection =
    async () => {
      // Stops when no guide version or section is selected.
      if (
        !sectionVersionId ||
        !selectedGuideSection ||
        sectionSaving
      ) {
        return;
      }

      try {
        // Disables the save action while the request is running.
        setSectionSaving(true);

        // Sends the edited section data to the backend.
        const data =
          await apiRequest(
            `/guides/${sectionVersionId}/sections/${selectedGuideSection.section_id}`,
            {
              method: "PUT",

              // Sends the section title and HTML content.
              body: JSON.stringify(
                {
                  title:
                    selectedGuideSection.title,
                  content:
                    selectedGuideSection.content,
                }
              ),
            }
          );

        // Stops when backend reports failure.
        if (!data.success) {
          throw new Error(
            data.message ||
            "Failed to update guide section"
          );
        }

        // Replaces only the saved section with backend-confirmed data.
        setGuideSections(
          (currentSections) =>
            currentSections.map(
              (section) =>
                Number(
                  section.section_id
                ) ===
                  Number(
                    data.section
                      .section_id
                  )
                  ? data.section
                  : section
            )
        );

        // Shows success message using the existing Snackbar.
        setNoticeMessage(
          data.message ||
          "Guide section updated successfully"
        );

        // Uses existing success Snackbar styling.
        setNoticeSeverity(
          "success"
        );

        // Opens existing Snackbar.
        setNotice(true);
      } catch (error) {
        // Logs save errors.
        console.error(
          "Save Guide Section Error:",
          error
        );

        // Shows backend error using existing Snackbar.
        setNoticeMessage(
          error.message ||
          "Failed to update guide section"
        );

        // Uses existing error Snackbar styling.
        setNoticeSeverity(
          "error"
        );

        // Opens existing Snackbar.
        setNotice(true);
      } finally {
        // Re-enables the save button.
        setSectionSaving(
          false
        );
      }
    };

  // ======================================================
  // CORE TEAM UI
  // Existing visual layout is preserved.
  // ======================================================

  return (
    <>

      <CorePageShell
        title="Guide manager"
        description="Upload guide versions, track acknowledgements and send updates to assigned indexers."
        actionLabel="Upload new version"
        actionIcon={<UploadAction />}
        actionHandler={openUploadDialog}
        headerExtra={
          roleKey === "administrator" && (
            <>
              <Button
                variant="contained"
                startIcon={<ShieldRoundedIcon />}
                onClick={() => onNavigate("compliance")}
              >
                Compliance
              </Button>

              <Button
                variant="contained"
                startIcon={<CampaignRoundedIcon />}
                onClick={() => setAnnouncementOpen(true)}
              >
                Announcement
              </Button>
            </>
          )
        }
      >

        <Typography
          sx={{
            fontSize: 14,
            fontWeight: 800,
            mb: 1.2,
          }}
        >
          Mandatory acknowledgement
          workflow
        </Typography>

        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            mb: 2,
            flexWrap: "wrap",
          }}
        >
          {[
            "Upload guide",
            "Notify indexers",
            "Shown on login",
            "Read & acknowledge",
            "System records",
          ].map(
            (step, index) => (
              <Box
                key={step}
                sx={{
                  display:
                    "flex",
                  alignItems:
                    "center",
                  gap: 1,
                }}
              >
                <Box
                  sx={{
                    minHeight: 38,
                    px: 1.7,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: "8px",
                    border: "1px solid",
                    borderColor: index === 4 ? "#3169e8" : "#85a7ff",
                    bgcolor: index === 4 ? "#3169e8" : "transparent",
                    color: index === 4 ? "#fff" : "#3169e8",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    cursor: "default",
                    userSelect: "none",
                    whiteSpace: "nowrap",
                    boxSizing: "border-box",
                  }}
                >
                  {step}
                </Box>

                {index < 4 && (
                  <Typography
                    sx={{
                      color:
                        "#94a3b8",
                      fontSize: 18,
                    }}
                  >
                    →
                  </Typography>
                )}
              </Box>
            )
          )}
        </Box>

        <Box
          sx={{
            border:
              "1px solid #dbe3ec",
            borderRadius: 1.5,
            overflow: "hidden",
            bgcolor: "#fff",
          }}
        >
          {/* Keeps the existing Guides heading and adds section management without changing the table. */}
          <Box
            sx={{
              px: 2,
              py: 1.2,
              borderBottom:
                "1px solid #e3e8ef",
              display: "flex",
              alignItems:
                "center",
              justifyContent:
                "space-between",
              gap: 2,
              flexWrap:
                "wrap",
            }}
          >
            {/* Keeps the original Guides heading. */}
            <Typography
              sx={{
                fontWeight: 800,
              }}
            >
              Guides
            </Typography>
          </Box>

          <Box
            sx={{
              "& > .MuiPaper-root": {
                borderTopLeftRadius: 0,
                borderTopRightRadius: 0,
              },
            }}
          >
            <CoreTable
              columns={[
                "PROJECT",
                "GUIDE",
                "VERSION",
                "UPDATED",
                "ACK. %",
                "STATUS",
              ]}
              rows={rows}
              rowsPerPage={6}
              alwaysShowPagination
              actionLabel={
                loading
                  ? "Loading..."
                  : "Compliance"
              }
              actionVariant="outlined"
              onAction={
                handleCompliance
              }
            />
          </Box>

          {/* Shows the section editor only after a guide version has been selected. */}
          {sectionVersionId && (
            <Box
              sx={{
                borderTop:
                  "1px solid #e3e8ef",
                p: 2,
              }}
            >
              {/* Section editor heading. */}
              <Typography
                sx={{
                  fontSize: 15,
                  fontWeight: 800,
                  mb: 1.5,
                }}
              >
                Guide sections
              </Typography>

              {/* Shows loading feedback while sections are fetched. */}
              {sectionsLoading ? (
                <Typography
                  sx={{
                    color:
                      "#64748b",
                    fontSize: 13,
                  }}
                >
                  Loading guide
                  sections...
                </Typography>
              ) : guideSections.length ===
                0 ? (
                <Alert severity="info">
                  No guide sections
                  are available for
                  this version.
                </Alert>
              ) : (
                <>
                  {/* Displays all six section buttons using backend data. */}
                  <Box
                    sx={{
                      display:
                        "flex",
                      flexWrap:
                        "wrap",
                      gap: 1,
                      mb: 2,
                    }}
                  >
                    {guideSections.map(
                      (
                        section
                      ) => (
                        <Button
                          key={
                            section.section_id
                          }
                          type="button"
                          size="small"
                          variant={
                            Number(
                              selectedSectionId
                            ) ===
                              Number(
                                section.section_id
                              )
                              ? "contained"
                              : "outlined"
                          }
                          onClick={() =>
                            setSelectedSectionId(
                              Number(
                                section.section_id
                              )
                            )
                          }
                          sx={{
                            textTransform:
                              "none",
                            borderRadius:
                              "8px",
                          }}
                        >
                          {
                            section.title
                          }
                        </Button>
                      )
                    )}
                  </Box>

                  {/* Shows the currently selected section. */}
                  {selectedGuideSection && (
                    <Box
                      sx={{
                        display: "grid",
                        gap: 1.5,
                      }}
                    >
                      {/* Section title */}
                      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
                        <Typography component="label" sx={{ fontSize: 12.5, fontWeight: 600, color: "#374151" }}>
                          Section title
                        </Typography>
                        <TextField
                          value={selectedGuideSection.title || ""}
                          onChange={(event) => {
                            setGuideSections((currentSections) =>
                              currentSections.map((section) =>
                                Number(section.section_id) === Number(selectedSectionId)
                                  ? { ...section, title: event.target.value }
                                  : section
                              )
                            );
                          }}
                          fullWidth
                          size="small"
                        />
                      </Box>

                      {/* Section content */}
                      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
                        <Typography component="label" sx={{ fontSize: 12.5, fontWeight: 600, color: "#374151" }}>
                          Section content
                        </Typography>
                        <TextField
                          value={htmlToPlainText(selectedGuideSection.content || "")}
                          onChange={(event) => {
                            setGuideSections((currentSections) =>
                              currentSections.map((section) =>
                                Number(section.section_id) === Number(selectedSectionId)
                                  ? { ...section, content: plainTextToHtml(event.target.value) }
                                  : section
                              )
                            );
                          }}
                          multiline
                          minRows={8}
                          fullWidth
                          size="small"
                        />
                      </Box>

                      {/* Saves the selected guide section to the backend. */}
                      <Box
                        sx={{
                          display:
                            "flex",
                          justifyContent:
                            "flex-end",
                        }}
                      >
                        <Button
                          variant="contained"
                          disabled={
                            sectionSaving
                          }
                          onClick={
                            handleSaveSection
                          }
                          sx={{
                            textTransform:
                              "none",
                            borderRadius:
                              "8px",
                          }}
                        >
                          {sectionSaving
                            ? "Saving..."
                            : "Save section"}
                        </Button>
                      </Box>
                    </Box>
                  )}
                </>
              )}
            </Box>
          )}
        </Box>
      </CorePageShell>


      {/* Administrator Announcement Dialog */}

      <Dialog
        open={announcementOpen}
        onClose={() => {
          if (!announcementSaving) {
            setAnnouncementOpen(false);
          }
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle
          sx={{
            fontWeight: 800,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
            }}
          >
            <CampaignRoundedIcon color="primary" />
            Create Announcement
          </Box>

          <IconButton
            disabled={announcementSaving}
            onClick={() => setAnnouncementOpen(false)}
          >
            <CloseRoundedIcon />
          </IconButton>
        </DialogTitle>

        <Divider />

        <DialogContent>
          <Typography
            sx={{
              fontSize: 13,
              color: "#64748b",
              mb: 3,
            }}
          >
            Publish an announcement to all Indexers.
          </Typography>

          <TextField
            fullWidth
            required
            label="Announcement Title"
            placeholder="e.g. Holiday Notice"
            value={announcementTitle}
            disabled={announcementSaving}
            onChange={(e) =>
              setAnnouncementTitle(e.target.value)
            }
            inputProps={{ maxLength: 160 }}
            sx={{ mb: 3 }}
          />

          <TextField
            fullWidth
            required
            multiline
            rows={5}
            label="Announcement Message"
            placeholder="Enter your announcement here..."
            value={announcementBody}
            disabled={announcementSaving}
            onChange={(e) =>
              setAnnouncementBody(e.target.value)
            }
            inputProps={{ maxLength: 500 }}
            helperText={`${announcementBody.length}/500 characters`}
          />

          <Alert severity="info" sx={{ mt: 2 }}>
            This announcement will be visible to all
            Indexers on their dashboard.
          </Alert>
        </DialogContent>

        <Divider />

        <DialogActions
          sx={{
            p: 2,
            bgcolor: "#f8fafc",
          }}
        >
          <Button
            disabled={announcementSaving}
            onClick={() => setAnnouncementOpen(false)}
          >
            Cancel
          </Button>

          <Button
            variant="contained"
            startIcon={<CampaignRoundedIcon />}
            onClick={handlePublishAnnouncement}
            disabled={
              announcementSaving ||
              !announcementTitle.trim() ||
              !announcementBody.trim()
            }
          >
            {announcementSaving
              ? "Publishing..."
              : "Publish Announcement"}
          </Button>
        </DialogActions>
      </Dialog>


      {/* Keeps the existing Upload Guide dialog design. */}
      <Dialog
        open={uploadOpen}
        onClose={() => {
          if (!uploading) {
            setUploadOpen(false);
            setUploadErrors({ guideId: false, guideFile: false, version: false });
          }
        }}
        fullWidth
        maxWidth="xs"
        PaperProps={{
          sx: {
            borderRadius: 2,
          },
        }}
      >
        <DialogTitle
          sx={{
            fontWeight: 800,
            display: "flex",
            justifyContent:
              "space-between",
          }}
        >
          Upload guide

          <IconButton
            size="small"
            disabled={uploading}
            onClick={() => {
              setUploadOpen(false);
              setUploadErrors({ guideId: false, guideFile: false, version: false });
            }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <Divider />

        <DialogContent
          sx={{
            display: "grid",
            gap: 2,
            pt: 2,
          }}
        >
          {/* Choose whether to upload an existing guide or create a new one. */}
          <TextField
            select
            label="Upload type"
            value={guideMode}
            onChange={(event) => {
              setGuideMode(event.target.value);
              setGuideId("");
              setNewProjectId("");
              setNewGuideName("");
            }}
            fullWidth
          >
            <MenuItem value="existing">Upload existing guide</MenuItem>
            <MenuItem value="new">Create new guide</MenuItem>
          </TextField>
          {/* Guide name */}

          {/* Show the existing guide dropdown only in existing-guide mode. */}
          {guideMode === "existing" && (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
              <Typography
                component="label"
                sx={{ fontSize: 12.5, fontWeight: 600, color: "#374151" }}
              >
                Guide name <Box component="span" sx={{ color: "#d32f2f" }}>*</Box>
              </Typography>

              <TextField
                select
                value={guideId}
                onChange={(event) => {
                  setGuideId(event.target.value);
                  setUploadErrors((prev) => ({ ...prev, guideId: false }));
                }}
                fullWidth
                error={uploadErrors.guideId}
                helperText={uploadErrors.guideId ? "Please select a guide." : ""}
              >
                {guides.map((guide) => (
                  <MenuItem key={guide.guide_id} value={guide.guide_id}>
                    {guide.guide}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
          )}

          {/* Show these fields only when creating a new guide. */}
          {guideMode === "new" && (
            <>
              {/* Select the project to which the new guide belongs. */}

              {/* Loads project options from the backend instead of hardcoding them. */}
              <TextField
                select
                label="Project"
                value={newProjectId}
                onChange={(event) => setNewProjectId(event.target.value)}
                fullWidth
                required
              >
                {/* Placeholder shown before a project is selected. */}
                <MenuItem value="">Select project</MenuItem>

                {/* Creates one option for each active project from the API. */}
                {projects.map((project) => (
                  <MenuItem key={project.id} value={project.id}>
                    {project.project_name}
                  </MenuItem>
                ))}
              </TextField>


              {/* Enter the name of the new guide. */}
              <TextField
                label="New guide name"
                placeholder="e.g. Spine Indexing QC Guide"
                value={newGuideName}
                onChange={(event) => setNewGuideName(event.target.value)}
                inputProps={{ maxLength: 160 }}
                fullWidth
                required
              />
            </>
          )}


          {/* Choose guide file */}
          <Box>
            <Typography component="label" sx={{ fontSize: 12.5, fontWeight: 600, color: "#374151", display: "block", mb: 0.5 }}>
              Guide file <Box component="span" sx={{ color: "#d32f2f" }}>*</Box>
            </Typography>
            <Button
              component="label"
              variant="outlined"
              sx={{
                justifyContent: "flex-start",
                py: 1.5,
                width: "100%",
                borderColor: uploadErrors.guideFile ? "error.main" : "#c4cdd6",
                color: uploadErrors.guideFile
                  ? "error.main"
                  : selectedFileName
                    ? "text.primary"
                    : "text.secondary",
                "&:hover": {
                  borderColor: uploadErrors.guideFile ? "error.main" : "#888",
                },
              }}
            >
              {selectedFileName || "Choose guide file (PDF, Word or Excel)"}
              <input
                hidden
                type="file"
                // Allow PDF, Word, and Excel documents.
                accept=".pdf,.doc,.docx,.xls,.xlsx"
                onChange={(e) => {
                  handleFileChange(e);
                  setUploadErrors((prev) => ({ ...prev, guideFile: false }));
                }}
              />
            </Button>
            {uploadErrors.guideFile && (
              <Typography sx={{ fontSize: 12, color: "error.main", mt: 0.5, ml: 1.5 }}>
                Please choose a PDF or Word guide file.
              </Typography>
            )}
          </Box>

          {/* Version */}
          <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
            <Typography component="label" sx={{ fontSize: 12.5, fontWeight: 600, color: "#374151" }}>
              Version <Box component="span" sx={{ color: "#d32f2f" }}>*</Box>
            </Typography>
            <TextField
              placeholder="e.g. v2.4"
              value={version}
              onChange={(event) => {
                setVersion(event.target.value);
                setUploadErrors((prev) => ({ ...prev, version: false }));
              }}
              fullWidth
              error={uploadErrors.version}
              helperText={uploadErrors.version ? "Please enter a version." : ""}
            />
          </Box>
        </DialogContent>

        <Divider />

        <DialogActions
          sx={{
            p: 2,
            bgcolor: "#f8fafc",
          }}
        >
          <Button
            disabled={uploading}
            onClick={() => {
              setUploadOpen(false);
              setUploadErrors({ guideId: false, guideFile: false, version: false });
            }}
          >
            Cancel
          </Button>

          <Button
            variant="contained"
            disabled={
              uploading
            }
            onClick={upload}
          >
            {uploading
              ? "Uploading..."
              : "Upload guide"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Shows live acknowledgement details when Compliance is clicked. */}
      <Dialog
        open={
          complianceOpen
        }
        onClose={() =>
          setComplianceOpen(
            false
          )
        }
        fullWidth
        maxWidth="sm"
        PaperProps={{
          sx: {
            borderRadius: 2,
          },
        }}
      >
        <DialogTitle
          sx={{
            fontWeight: 800,
            display: "flex",
            justifyContent:
              "space-between",
          }}
        >
          Guide compliance

          <IconButton
            size="small"
            onClick={() =>
              setComplianceOpen(
                false
              )
            }
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <Divider />

        <DialogContent
          sx={{
            pt: 2,
          }}
        >
          {/* Shows a loading message while compliance data is being requested. */}
          {complianceLoading && (
            <Typography
              sx={{
                color:
                  "#64748b",
                py: 2,
              }}
            >
              Loading
              compliance...
            </Typography>
          )}

          {/* Shows the selected guide's live compliance information. */}
          {!complianceLoading &&
            complianceData && (
              <>
                <Typography
                  sx={{
                    fontWeight: 800,
                    fontSize: 15,
                  }}
                >
                  {
                    complianceData
                      .guide
                      ?.guide
                  }
                </Typography>

                <Typography
                  sx={{
                    color:
                      "#64748b",
                    fontSize: 13,
                    mt: 0.4,
                  }}
                >
                  {
                    complianceData
                      .guide
                      ?.project
                  }{" "}
                  •{" "}
                  {
                    complianceData
                      .guide
                      ?.version
                  }
                </Typography>

                <Box
                  sx={{
                    display:
                      "grid",
                    gridTemplateColumns:
                      "repeat(3, 1fr)",
                    gap: 1.5,
                    my: 2,
                  }}
                >
                  <Paper
                    elevation={0}
                    sx={{
                      p: 1.5,
                      border:
                        "1px solid #dbe3ec",
                      borderRadius:
                        1.5,
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: 12,
                        color:
                          "#64748b",
                      }}
                    >
                      Assigned
                    </Typography>

                    <Typography
                      sx={{
                        fontSize: 20,
                        fontWeight:
                          800,
                      }}
                    >
                      {
                        complianceData
                          .compliance
                          ?.total_assigned
                      }
                    </Typography>
                  </Paper>

                  <Paper
                    elevation={0}
                    sx={{
                      p: 1.5,
                      border:
                        "1px solid #dbe3ec",
                      borderRadius:
                        1.5,
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: 12,
                        color:
                          "#64748b",
                      }}
                    >
                      Acknowledged
                    </Typography>

                    <Typography
                      sx={{
                        fontSize: 20,
                        fontWeight:
                          800,
                      }}
                    >
                      {
                        complianceData
                          .compliance
                          ?.acknowledged
                      }
                    </Typography>
                  </Paper>

                  <Paper
                    elevation={0}
                    sx={{
                      p: 1.5,
                      border:
                        "1px solid #dbe3ec",
                      borderRadius:
                        1.5,
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: 12,
                        color:
                          "#64748b",
                      }}
                    >
                      Pending
                    </Typography>

                    <Typography
                      sx={{
                        fontSize: 20,
                        fontWeight:
                          800,
                      }}
                    >
                      {
                        complianceData
                          .compliance
                          ?.pending
                      }
                    </Typography>
                  </Paper>
                </Box>

                <Divider
                  sx={{
                    mb: 1,
                  }}
                />

                {/* Shows each active Indexer's acknowledgement status. */}
                {complianceData.users?.map(
                  (user) => (
                    <Box
                      key={
                        user.user_id
                      }
                      sx={{
                        py: 1.2,
                        display:
                          "flex",
                        alignItems:
                          "center",
                        justifyContent:
                          "space-between",
                        borderBottom:
                          "1px solid #edf1f6",
                      }}
                    >
                      <Box>
                        <Typography
                          sx={{
                            fontSize:
                              14,
                            fontWeight:
                              700,
                          }}
                        >
                          {
                            user.full_name
                          }
                        </Typography>

                        <Typography
                          sx={{
                            fontSize:
                              12,
                            color:
                              "#64748b",
                          }}
                        >
                          {
                            user.emp_code
                          }
                        </Typography>
                      </Box>

                      <Typography
                        sx={{
                          fontSize: 12,
                          fontWeight:
                            800,
                          color:
                            user.acknowledgement_status ===
                              "ACKNOWLEDGED"
                              ? "#20a36f"
                              : "#e09a22",
                        }}
                      >
                        {
                          user.acknowledgement_status
                        }
                      </Typography>
                    </Box>
                  )
                )}
              </>
            )}
        </DialogContent>

        <Divider />

        <DialogActions
          sx={{
            p: 2,
            bgcolor: "#f8fafc",
          }}
        >
          <Button
            onClick={() =>
              setComplianceOpen(
                false
              )
            }
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {/* Reuses the existing Snackbar for API success and error messages. */}
      <Snackbar
        open={notice}
        autoHideDuration={
          2800
        }
        onClose={() =>
          setNotice(false)
        }
        anchorOrigin={{
          vertical: "bottom",
          horizontal: "right",
        }}
      >
        <Alert
          severity={
            noticeSeverity
          }
          variant="filled"
          onClose={() =>
            setNotice(false)
          }
        >
          {noticeMessage}
        </Alert>
      </Snackbar>
    </>
  );
}

// ======================================================
// ADMINISTRATOR EXISTING DATA
// Kept unchanged so its existing UI remains available.
// ======================================================

const rowsAdministrator = [
  [
    "ABC Medical v2.3",
    "ABC Medical Imaging",
    "20 May 2026",
    "50 / 50",
    "ACTIVE",
  ],
  [
    "Ortho Kids v1.1",
    "Ortho Kids",
    "14 Apr 2026",
    "9 / 9",
    "ACTIVE",
  ],
  [
    "Spine Guide v3.0",
    "Spine Indexing",
    "02 Mar 2026",
    "11 / 12",
    "ACTIVE",
  ],
  [
    "Cardio v1.0",
    "Cardio Records",
    "10 Jan 2026",
    "7 / 7",
    "ACTIVE",
  ],
  [
    "Neuro Guide v2.0",
    "Neuro Scan",
    "01 Jun 2025",
    "5 / 5",
    "INACTIVE",
  ],
];

// Defines the existing Administrator upload form fields.
const fieldsAdministrator = [
  {
    name: "title",
    label: "Guide title",
    placeholder:
      "e.g. ABC Medical v2.4",
  },
  {
    name: "project",
    label: "Project",
    placeholder:
      "Select project",
    options: [
      "ABC Medical Imaging",
      "Ortho Kids",
      "Spine Indexing",
      "Cardio Records",
      "Neuro Scan",
    ],
  },
  {
    name: "version",
    label: "Version",
    placeholder:
      "e.g. 2.4",
  },
  {
    name: "status",
    label: "Status",
    placeholder: "Active",
    options: [
      "Active",
      "Inactive",
    ],
  },
];

// ======================================================
// ADMINISTRATOR GUIDE MANAGER
// Existing Administrator UI is preserved.
// ======================================================

function GuideManagerAdministrator() {
  // Controls the existing Administrator form dialog.
  const [open, setOpen] =
    useState(false);

  // Controls the Administrator success Snackbar.
  const [saved, setSaved] =
    useState(false);

  return (
    <>
      <CorePageShell
        breadcrumb="Administrator"
        title="Guide Manager"
        description="Manage guide versions and acknowledgement rules."
        actionLabel="Upload guide"
        actionHandler={() =>
          setOpen(true)
        }
      >
        {/* Keeps the existing Administrator compliance summary UI. */}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns:
            {
              xs: "1fr",
              sm: "repeat(3, 1fr)",
            },
            gap: 2,
            mb: 2,
          }}
        >
          {[
            [
              "Total guides",
              "5",
              "#3475ee",
            ],
            [
              "Fully acknowledged",
              "4",
              "#20a36f",
            ],
            [
              "Pending acknowledgement",
              "1",
              "#e09a22",
            ],
          ].map(
            ([
              label,
              value,
              color,
            ]) => (
              <Paper
                key={label}
                elevation={0}
                sx={{
                  p: 2,
                  border:
                    "1px solid #dbe3ec",
                  borderRadius:
                    1.5,
                  bgcolor:
                    "#fff",
                  display:
                    "flex",
                  alignItems:
                    "center",
                  gap: 2,
                }}
              >
                <Typography
                  sx={{
                    fontSize:
                      28,
                    fontWeight:
                      800,
                    color,
                  }}
                >
                  {value}
                </Typography>

                <Typography
                  sx={{
                    fontSize:
                      13,
                    color:
                      "#526581",
                  }}
                >
                  {label}
                </Typography>
              </Paper>
            )
          )}
        </Box>

        <Box
          sx={{
            width: "100%",
            overflowX:
              "auto",
          }}
        >
          <CoreTable
            columns={[
              "GUIDE",
              "PROJECT",
              "UPLOADED",
              "ACKNOWLEDGED",
              "STATUS",
            ]}
            rows={
              rowsAdministrator
            }
            actionLabel="View"
            actionVariant="text"
            onAction={() => { }}
          />
        </Box>
      </CorePageShell>

      {/* Keeps the existing Administrator form dialog unchanged. */}
      <CoreFormDialog
        open={open}
        onClose={() => {
          setOpen(false);
          setSaved(true);
        }}
        title="Upload guide"
        fields={
          fieldsAdministrator
        }
        submitLabel="Upload"
      />

      {/* Keeps the existing Administrator success Snackbar. */}
      <Snackbar
        open={saved}
        autoHideDuration={
          2500
        }
        onClose={() =>
          setSaved(false)
        }
        anchorOrigin={{
          vertical: "bottom",
          horizontal: "right",
        }}
      >
        <Alert
          severity="success"
          variant="filled"
          onClose={() =>
            setSaved(false)
          }
        >
          Guide uploaded
          successfully
        </Alert>
      </Snackbar>
    </>
  );
}

// Keeps the Administrator component referenced in this module.
void GuideManagerAdministrator;

// ======================================================
// ROLE PAGE EXPORT
// Keeps your existing role routing behavior unchanged.
// ======================================================

export default function GuideManager(
  props
) {
  switch (props.roleKey) {
    case "coreTeam":
      return (
        <GuideManagerCoreTeam
          {...props}
        />
      );

    case "administrator":
      return (
        <GuideManagerCoreTeam
          {...props}
        />
      );

    default:
      return (
        <GuideManagerCoreTeam
          {...props}
        />
      );
  }
}
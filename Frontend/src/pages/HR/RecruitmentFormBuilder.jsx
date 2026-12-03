
import { useEffect, useState } from "react";

import {
  Box,
  Paper,
  Typography,
  Button,
  TextField,
  MenuItem,
  Stack,
  Switch,
  FormControlLabel,
  IconButton,
  Divider,
  Alert,
  CircularProgress,
  Chip,
  Tooltip,
} from "@mui/material";

import AddRoundedIcon from "@mui/icons-material/AddRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ArrowUpwardRoundedIcon from "@mui/icons-material/ArrowUpwardRounded";
import ArrowDownwardRoundedIcon from "@mui/icons-material/ArrowDownwardRounded";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import PublishRoundedIcon from "@mui/icons-material/PublishRounded";

import apiRequest from "../../lib/api.js";

// ======================================================
// QUESTION TYPES
// ======================================================

const QUESTION_TYPES = [
  { value: "SHORT_TEXT", label: "Short Text" },
  { value: "LONG_TEXT", label: "Long Text" },
  { value: "NUMBER", label: "Number" },
  { value: "EMAIL", label: "Email" },
  { value: "PHONE", label: "Phone Number" },
  { value: "RADIO", label: "Multiple Choice" },
  { value: "CHECKBOX", label: "Checkboxes" },
  { value: "DROPDOWN", label: "Dropdown" },
  { value: "DATE", label: "Date" },
  { value: "FILE", label: "File Upload" },
];

const OPTION_TYPES = [
  "RADIO",
  "CHECKBOX",
  "DROPDOWN",
];

const createQuestion = () => ({
  local_id: crypto.randomUUID(),
  question_text: "",
  question_type: "SHORT_TEXT",
  options_json: [],
  placeholder: "",
  is_required: false,
});

const cardStyle = {
  p: { xs: 2, md: 3 },
  borderRadius: 3,
  border: "1px solid",
  borderColor: "divider",
};

// ======================================================
// FORM BUILDER COMPONENT
// ======================================================

export default function RecruitmentFormBuilder({
  formId = null,
  onBack,
  onSaved,
}) {
  const [savedFormId, setSavedFormId] = useState(formId);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [retentionDays, setRetentionDays] = useState(90);
  const [version, setVersion] = useState(1);
  const [status, setStatus] = useState("DRAFT");

  const [questions, setQuestions] = useState([
    createQuestion(),
  ]);

  const [loading, setLoading] = useState(Boolean(formId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);

  // ====================================================
  // LOAD EXISTING FORM
  // ====================================================

  useEffect(() => {
    if (!formId) return;

    let active = true;

    const loadForm = async () => {
      setLoading(true);

      try {
        const data = await apiRequest(
          `/recruitment/forms/${formId}`
        );

        if (!data.success) {
          throw new Error(data.message || "Unable to load form.");
        }

        if (!active) return;

        setTitle(data.form.title || "");
        setDescription(data.form.description || "");
        setRetentionDays(Number(data.form.retention_days || 90));
        setVersion(Number(data.form.version_no));
        setStatus(data.form.status);

        setQuestions(
          (data.questions || []).map((question) => ({
            local_id: crypto.randomUUID(),

            question_text:
              question.question_text || "",

            question_type:
              question.question_type || "SHORT_TEXT",

            options_json: Array.isArray(question.options_json)
              ? question.options_json
              : [],

            placeholder: question.placeholder || "",

            is_required:
              Number(question.is_required) === 1,
          }))
        );

      } catch (err) {
        if (active) {
          setLoadFailed(true);
          setError(err.message || "Unable to load recruitment form.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadForm();

    return () => {
      active = false;
    };
  }, [formId]);

  // ====================================================
  // QUESTION MANAGEMENT
  // ====================================================

  const updateQuestion = (id, changes) => {
    setQuestions((previous) =>
      previous.map((question) =>
        question.local_id === id
          ? { ...question, ...changes }
          : question
      )
    );
  };

  const addQuestion = () => {
    if (questions.length >= 50) {
      setError("A maximum of 50 questions is allowed.");
      return;
    }

    setQuestions((previous) => [
      ...previous,
      createQuestion(),
    ]);
  };

  const removeQuestion = (id) => {
    setQuestions((previous) =>
      previous.filter(
        (question) => question.local_id !== id
      )
    );
  };

  const duplicateQuestion = (index) => {
    if (questions.length >= 50) {
      setError("A maximum of 50 questions is allowed.");
      return;
    }

    setQuestions((previous) => {
      const updated = [...previous];

      const duplicate = {
        ...updated[index],
        local_id: crypto.randomUUID(),
        options_json: [...updated[index].options_json],
      };

      updated.splice(index + 1, 0, duplicate);

      return updated;
    });
  };

  const moveQuestion = (index, direction) => {
    const targetIndex = index + direction;

    if (
      targetIndex < 0 ||
      targetIndex >= questions.length
    ) {
      return;
    }

    setQuestions((previous) => {
      const updated = [...previous];

      [
        updated[index],
        updated[targetIndex],
      ] = [
        updated[targetIndex],
        updated[index],
      ];

      return updated;
    });
  };

  const changeQuestionType = (question, type) => {
    const options = OPTION_TYPES.includes(type)
      ? question.options_json.length >= 2
        ? question.options_json
        : ["Option 1", "Option 2"]
      : [];

    updateQuestion(question.local_id, {
      question_type: type,
      options_json: options,
    });
  };

  // ====================================================
  // OPTION MANAGEMENT
  // ====================================================

  const addOption = (question) => {
    if (question.options_json.length >= 50) return;

    updateQuestion(question.local_id, {
      options_json: [
        ...question.options_json,
        "",
      ],
    });
  };

  const updateOption = (question, index, value) => {
    const updated = [...question.options_json];

    updated[index] = value;

    updateQuestion(question.local_id, {
      options_json: updated,
    });
  };

  const removeOption = (question, index) => {
    updateQuestion(question.local_id, {
      options_json: question.options_json.filter(
        (_, optionIndex) => optionIndex !== index
      ),
    });
  };

  // ====================================================
  // VALIDATION
  // ====================================================

  const validateForm = (publish) => {
    if (!title.trim()) {
      throw new Error("Form title is required.");
    }

    if (title.trim().length > 200) {
      throw new Error("Form title is too long.");
    }

    const days = Number(retentionDays);

    if (
      !Number.isInteger(days) ||
      days < 1 ||
      days > 3650
    ) {
      throw new Error(
        "Retention period must be between 1 and 3650 days."
      );
    }

    if (publish && questions.length === 0) {
      throw new Error(
        "Add at least one question before publishing."
      );
    }

    const fileQuestions = questions.filter(
      (question) => question.question_type === "FILE"
    );

    if (fileQuestions.length > 3) {
      throw new Error(
        "A maximum of 3 file upload questions is allowed."
      );
    }

    questions.forEach((question, index) => {
      if (!question.question_text.trim()) {
        throw new Error(
          `Enter the text for Question ${index + 1}.`
        );
      }

      if (
        OPTION_TYPES.includes(question.question_type)
      ) {
        const options = question.options_json
          .map((option) => option.trim())
          .filter(Boolean);

        if (options.length < 2) {
          throw new Error(
            `Question ${index + 1} requires at least two options.`
          );
        }

        if (new Set(options).size !== options.length) {
          throw new Error(
            `Question ${index + 1} contains duplicate options.`
          );
        }
      }
    });
  };

  // ====================================================
  // SAVE AND PUBLISH FORM
  // ====================================================

  const saveForm = async (publish = false) => {
    if (saving || loadFailed || status === "PUBLISHED") return;

    setError("");
    setSaving(true);

    try {
      validateForm(publish);

      const payload = {
        title: title.trim(),

        description: description.trim(),

        retention_days: Number(retentionDays),

        version_no: version,

        questions: questions.map((question) => ({
          question_text:
            question.question_text.trim(),

          question_type:
            question.question_type,

          options_json: OPTION_TYPES.includes(
            question.question_type
          )
            ? question.options_json
                .map((option) => option.trim())
                .filter(Boolean)
            : [],

          placeholder:
            question.placeholder.trim(),

          is_required:
            question.is_required,
        })),
      };

      let response;

      if (savedFormId) {
        response = await apiRequest(
          `/recruitment/forms/${savedFormId}`,
          {
            method: "PUT",
            body: JSON.stringify(payload),
          }
        );
      } else {
        response = await apiRequest(
          "/recruitment/forms",
          {
            method: "POST",
            body: JSON.stringify(payload),
          }
        );
      }

      if (!response.success) {
        throw new Error(
          response.message || "Unable to save form."
        );
      }

      const currentFormId =
        response.form_id || savedFormId;

      setSavedFormId(currentFormId);

      setVersion(
        Number(response.version_no)
      );

      if (publish) {
        const publishResponse = await apiRequest(
          `/recruitment/forms/${currentFormId}/publish`,
          {
            method: "POST",
          }
        );

        if (!publishResponse.success) {
          throw new Error(
            publishResponse.message ||
              "Form saved but publishing failed."
          );
        }

        setStatus("PUBLISHED");
      }

      onSaved?.(currentFormId);

    } catch (err) {
      setError(
        err.message || "Unable to save recruitment form."
      );
    } finally {
      setSaving(false);
    }
  };

  const readOnly =
    saving ||
    loadFailed ||
    status === "PUBLISHED";

  // ====================================================
  // LOADING
  // ====================================================

  if (loading) {
    return (
      <Box sx={{ py: 8, textAlign: "center" }}>
        <CircularProgress />
      </Box>
    );
  }

  // ====================================================
  // FORM BUILDER UI
  // ====================================================

  return (
    <Box
      sx={{
        p: { xs: 2, md: 3 },
        maxWidth: 1100,
        mx: "auto",
      }}
    >
      {/* PAGE HEADER */}

      <Stack
        direction="row"
        alignItems="center"
        spacing={2}
        sx={{ mb: 3 }}
      >
        <IconButton
          onClick={onBack}
          disabled={saving}
        >
          <ArrowBackRoundedIcon />
        </IconButton>

        <Box sx={{ flex: 1 }}>
          <Typography variant="h5" fontWeight={700}>
            {savedFormId
              ? "Edit Recruitment Form"
              : "Create Recruitment Form"}
          </Typography>

          <Typography
            variant="body2"
            color="text.secondary"
          >
            Build a customized candidate registration form.
          </Typography>
        </Box>

        <Chip
          label={status}
          size="small"
          sx={{
            bgcolor:
              status === "PUBLISHED"
                ? "#dcfce7"
                : "#fef3c7",

            color:
              status === "PUBLISHED"
                ? "#166534"
                : "#92400e",

            fontWeight: 700,
          }}
        />
      </Stack>

      {error && (
        <Alert
          severity="error"
          onClose={() => setError("")}
          sx={{ mb: 2 }}
        >
          {error}
        </Alert>
      )}

      {status === "PUBLISHED" && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Close this published form before editing.
        </Alert>
      )}

      {/* FORM DETAILS */}

      <Paper
        elevation={0}
        sx={{
          ...cardStyle,
          borderTop: "5px solid #3478ed",
          mb: 2,
        }}
      >
        <Typography
          variant="h6"
          fontWeight={700}
          sx={{ mb: 2 }}
        >
          Form Details
        </Typography>

        <Stack spacing={2}>
          <TextField
            label="Form Title"
            value={title}
            onChange={(event) =>
              setTitle(event.target.value)
            }
            disabled={readOnly}
            fullWidth
            required
            inputProps={{ maxLength: 200 }}
          />

          <TextField
            label="Form Description"
            value={description}
            onChange={(event) =>
              setDescription(event.target.value)
            }
            disabled={readOnly}
            multiline
            minRows={3}
            fullWidth
            inputProps={{ maxLength: 10000 }}
          />

          <TextField
            label="Data Retention Period (Days)"
            type="number"
            value={retentionDays}
            onChange={(event) =>
              setRetentionDays(event.target.value)
            }
            disabled={readOnly}
            inputProps={{
              min: 1,
              max: 3650,
            }}
            helperText="Automatic deletion is managed separately."
            sx={{ maxWidth: 320 }}
          />
        </Stack>
      </Paper>

      {/* STANDARD CANDIDATE FIELDS */}

      <Paper
        elevation={0}
        sx={{ ...cardStyle, mb: 2 }}
      >
        <Typography variant="h6" fontWeight={700}>
          Standard Candidate Details
        </Typography>

        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mb: 2 }}
        >
          These mandatory fields are automatically included.
        </Typography>

        <Stack spacing={2}>
          {[
            "Full Name",
            "Email Address",
            "Mobile Number",
          ].map((label) => (
            <TextField
              key={label}
              label={label}
              disabled
              required
              fullWidth
              size="small"
            />
          ))}
        </Stack>
      </Paper>

      {/* DYNAMIC QUESTIONS */}

      <Stack spacing={2}>
        {questions.map((question, index) => (
          <Paper
            key={question.local_id}
            elevation={0}
            sx={{
              ...cardStyle,
              borderLeft: "4px solid #3478ed",
            }}
          >
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              sx={{ mb: 2 }}
            >
              <Typography fontWeight={700}>
                Question {index + 1}
              </Typography>

              <Stack direction="row" spacing={0.25}>
                <Tooltip title="Move up">
                  <span>
                    <IconButton
                      disabled={readOnly || index === 0}
                      onClick={() => moveQuestion(index, -1)}
                      size="small"
                    >
                      <ArrowUpwardRoundedIcon />
                    </IconButton>
                  </span>
                </Tooltip>

                <Tooltip title="Move down">
                  <span>
                    <IconButton
                      disabled={
                        readOnly ||
                        index === questions.length - 1
                      }
                      onClick={() => moveQuestion(index, 1)}
                      size="small"
                    >
                      <ArrowDownwardRoundedIcon />
                    </IconButton>
                  </span>
                </Tooltip>

                <Tooltip title="Duplicate question">
                  <span>
                    <IconButton
                      disabled={readOnly}
                      onClick={() => duplicateQuestion(index)}
                      size="small"
                    >
                      <ContentCopyRoundedIcon />
                    </IconButton>
                  </span>
                </Tooltip>

                <Tooltip title="Delete question">
                  <span>
                    <IconButton
                      disabled={readOnly}
                      color="error"
                      onClick={() =>
                        removeQuestion(question.local_id)
                      }
                      size="small"
                    >
                      <DeleteOutlineRoundedIcon />
                    </IconButton>
                  </span>
                </Tooltip>
              </Stack>
            </Stack>

            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={2}
              sx={{ mb: 2 }}
            >
              <TextField
                label="Question Text"
                value={question.question_text}
                disabled={readOnly}
                onChange={(event) =>
                  updateQuestion(question.local_id, {
                    question_text: event.target.value,
                  })
                }
                inputProps={{ maxLength: 500 }}
                fullWidth
              />

              <TextField
                select
                label="Question Type"
                value={question.question_type}
                disabled={readOnly}
                onChange={(event) =>
                  changeQuestionType(
                    question,
                    event.target.value
                  )
                }
                sx={{
                  width: { xs: "100%", md: 260 },
                  flexShrink: 0,
                }}
              >
                {QUESTION_TYPES.map((type) => (
                  <MenuItem
                    key={type.value}
                    value={type.value}
                  >
                    {type.label}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>

            {/* OPTIONS */}

            {OPTION_TYPES.includes(
              question.question_type
            ) ? (
              <Stack spacing={1.5}>
                {question.options_json.map(
                  (option, optionIndex) => (
                    <Stack
                      key={optionIndex}
                      direction="row"
                      alignItems="center"
                      spacing={1}
                    >
                      <Typography
                        color="text.secondary"
                        sx={{ minWidth: 22 }}
                      >
                        {question.question_type === "CHECKBOX"
                          ? "□"
                          : question.question_type === "RADIO"
                            ? "○"
                            : `${optionIndex + 1}.`}
                      </Typography>

                      <TextField
                        value={option}
                        disabled={readOnly}
                        placeholder={`Option ${optionIndex + 1}`}
                        onChange={(event) =>
                          updateOption(
                            question,
                            optionIndex,
                            event.target.value
                          )
                        }
                        inputProps={{ maxLength: 200 }}
                        size="small"
                        fullWidth
                      />

                      <IconButton
                        disabled={
                          readOnly ||
                          question.options_json.length <= 2
                        }
                        color="error"
                        onClick={() =>
                          removeOption(question, optionIndex)
                        }
                      >
                        <DeleteOutlineRoundedIcon />
                      </IconButton>
                    </Stack>
                  )
                )}

                <Button
                  startIcon={<AddRoundedIcon />}
                  onClick={() => addOption(question)}
                  disabled={
                    readOnly ||
                    question.options_json.length >= 50
                  }
                  sx={{
                    alignSelf: "flex-start",
                    textTransform: "none",
                  }}
                >
                  Add Option
                </Button>
              </Stack>
            ) : question.question_type === "FILE" ? (
              <Alert severity="info">
                Allowed formats: PDF and DOCX.
                The upload limit is configured on the server.
              </Alert>
            ) : question.question_type === "DATE" ? (
              <TextField
                type="date"
                disabled
                fullWidth
                size="small"
              />
            ) : (
              <TextField
                label="Placeholder (Optional)"
                value={question.placeholder}
                disabled={readOnly}
                onChange={(event) =>
                  updateQuestion(question.local_id, {
                    placeholder: event.target.value,
                  })
                }
                inputProps={{ maxLength: 200 }}
                size="small"
                fullWidth
              />
            )}

            <Divider sx={{ my: 2 }} />

            <Stack
              direction="row"
              justifyContent="flex-end"
            >
              <FormControlLabel
                label="Required"
                control={
                  <Switch
                    checked={question.is_required}
                    disabled={readOnly}
                    onChange={(event) =>
                      updateQuestion(question.local_id, {
                        is_required: event.target.checked,
                      })
                    }
                  />
                }
              />
            </Stack>
          </Paper>
        ))}
      </Stack>

      {/* ADD QUESTION BUTTON */}

      <Button
        variant="outlined"
        startIcon={<AddRoundedIcon />}
        onClick={addQuestion}
        disabled={readOnly}
        fullWidth
        sx={{
          mt: 2,
          py: 1.8,
          borderStyle: "dashed",
          borderRadius: 2,
          textTransform: "none",
          fontWeight: 600,
        }}
      >
        Add Question
      </Button>

      {/* FORM ACTIONS */}

      <Paper
        elevation={0}
        sx={{
          ...cardStyle,
          mt: 3,
        }}
      >
        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="space-between"
          alignItems={{ xs: "stretch", sm: "center" }}
          spacing={2}
        >
          <Typography
            variant="body2"
            color="text.secondary"
          >
            Total Questions: {questions.length}
          </Typography>

          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
          >
            <Button
              variant="outlined"
              onClick={onBack}
              disabled={saving}
              sx={{ textTransform: "none" }}
            >
              Cancel
            </Button>

            <Button
              variant="outlined"
              startIcon={<SaveRoundedIcon />}
              onClick={() => saveForm(false)}
              disabled={readOnly}
              sx={{ textTransform: "none" }}
            >
              {saving ? "Saving..." : "Save Draft"}
            </Button>

            <Button
              variant="contained"
              startIcon={<PublishRoundedIcon />}
              onClick={() => saveForm(true)}
              disabled={readOnly}
              sx={{ textTransform: "none" }}
            >
              Publish Form
            </Button>
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
}

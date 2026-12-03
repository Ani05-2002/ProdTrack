
import { useEffect, useState } from "react";

import {
  Box,
  Paper,
  Typography,
  TextField,
  Button,
  Stack,
  Alert,
  CircularProgress,
  Checkbox,
  FormControlLabel,
  Divider,
} from "@mui/material";

import WorkOutlineRoundedIcon from "@mui/icons-material/WorkOutlineRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import SendRoundedIcon from "@mui/icons-material/SendRounded";

import DynamicQuestion from "../../components/recruitment/DynamicQuestion.jsx";
import { API_URL } from "../../lib/api.js";

// ======================================================
// API CONFIGURATION
// ======================================================
const PUBLIC_API = `${API_URL}/public/recruitment`;

// ======================================================
// INPUT STYLING
// ======================================================

const inputStyle = {
  "& .MuiOutlinedInput-root": {
    borderRadius: "9px",
    backgroundColor: "#ffffff",

    "& fieldset": {
      borderColor: "#cbd5e1",
    },

    "&:hover fieldset": {
      borderColor: "#3478ed",
    },
  },

  "& .MuiInputBase-input": {
    color: "#1e293b",
    fontSize: 14,
  },
};

// ======================================================
// PUBLIC RECRUITMENT FORM
// ======================================================

export default function PublicRecruitmentForm({
  slug: providedSlug,
}) {
  const slug =
    providedSlug ||
    window.location.pathname.split("/").filter(Boolean)[1];

  const [form, setForm] = useState(null);
  const [questions, setQuestions] = useState([]);

  const [configuration, setConfiguration] = useState({
    max_file_size_mb: 5,
    allowed_file_types: [".pdf", ".docx"],
    privacy_notice_version: "1.0",
  });

  const [candidate, setCandidate] = useState({
    candidate_name: "",
    email: "",
    mobile_number: "",
  });

  const [answers, setAnswers] = useState({});
  const [files, setFiles] = useState({});
  const [errors, setErrors] = useState({});

  const [consent, setConsent] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [loadError, setLoadError] = useState("");
  const [submitError, setSubmitError] = useState("");

  const [applicationRef, setApplicationRef] = useState("");

  // ====================================================
  // LOAD PUBLIC FORM WITHOUT AUTHENTICATION
  // ====================================================

  useEffect(() => {
    const controller = new AbortController();

    const loadForm = async () => {
      setLoading(true);
      setLoadError("");

      try {
        if (!slug) {
          throw new Error("Invalid recruitment form link.");
        }

        const response = await fetch(
          `${PUBLIC_API}/${encodeURIComponent(slug)}`,
          {
            method: "GET",
            credentials: "omit",
            signal: controller.signal,
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to load recruitment form."
          );
        }

        setForm(data.form);
        setQuestions(data.questions || []);
        setConfiguration(data.configuration);

      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(
            error.message || "Unable to load recruitment form."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    loadForm();

    return () => controller.abort();

  }, [slug]);

  // ====================================================
  // CLEAR FIELD ERROR
  // ====================================================

  const clearError = (key) => {
    setErrors((previous) => {
      const updated = { ...previous };

      delete updated[key];

      return updated;
    });
  };

  // ====================================================
  // STANDARD CANDIDATE FIELDS
  // ====================================================

  const handleCandidateChange = (field, value) => {
    setCandidate((previous) => ({
      ...previous,
      [field]: value,
    }));

    clearError(field);
  };

  // ====================================================
  // DYNAMIC ANSWERS
  // ====================================================

  const handleAnswerChange = (questionId, value) => {
    setAnswers((previous) => ({
      ...previous,
      [questionId]: value,
    }));

    clearError(`question_${questionId}`);
  };

  // ====================================================
  // FILE UPLOAD VALIDATION
  // ====================================================

  const handleFileChange = (questionId, file) => {
    const errorKey = `question_${questionId}`;

    clearError(errorKey);

    setFiles((previous) => {
      const updated = { ...previous };

      delete updated[questionId];

      return updated;
    });

    if (!file) return;

    const extension =
      "." + file.name.split(".").pop().toLowerCase();

    if (
      !configuration.allowed_file_types.includes(extension)
    ) {
      setErrors((previous) => ({
        ...previous,
        [errorKey]: "Only PDF and DOCX files are allowed.",
      }));

      return;
    }

    const maxSize =
      configuration.max_file_size_mb * 1024 * 1024;

    if (file.size === 0 || file.size > maxSize) {
      setErrors((previous) => ({
        ...previous,
        [errorKey]:
          `Choose a non-empty file under ${configuration.max_file_size_mb} MB.`,
      }));

      return;
    }

    setFiles((previous) => ({
      ...previous,
      [questionId]: file,
    }));
  };

  // ====================================================
  // FORM VALIDATION
  // ====================================================

  const validateForm = () => {
    const validationErrors = {};

    const emailPattern =
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    const validPhone = (value) => {
      const digits = value.replace(/\D/g, "");

      return (
        /^[+\d\s()-]+$/.test(value) &&
        digits.length >= 7 &&
        digits.length <= 15 &&
        value.length <= 20
      );
    };

    if (!candidate.candidate_name.trim()) {
      validationErrors.candidate_name =
        "Full name is required.";
    }

    if (
      !candidate.email.trim() ||
      !emailPattern.test(candidate.email.trim())
    ) {
      validationErrors.email =
        "Enter a valid email address.";
    }

    if (!validPhone(candidate.mobile_number.trim())) {
      validationErrors.mobile_number =
        "Enter a valid mobile number.";
    }

    for (const question of questions) {
      const id = question.question_id;

      const key = `question_${id}`;

      const required =
        Number(question.is_required) === 1;

      if (question.question_type === "FILE") {
        if (errors[key]) {
          validationErrors[key] = errors[key];
        } else if (required && !files[id]) {
          validationErrors[key] =
            "Please upload the required document.";
        }

        continue;
      }

      const value = answers[id];

      const isEmpty =
        value === undefined ||
        value === null ||
        (typeof value === "string" && !value.trim()) ||
        (Array.isArray(value) && value.length === 0);

      if (isEmpty) {
        if (required) {
          validationErrors[key] =
            "This question is required.";
        }

        continue;
      }

      if (
        question.question_type === "EMAIL" &&
        !emailPattern.test(String(value).trim())
      ) {
        validationErrors[key] =
          "Enter a valid email address.";
      }

      if (
        question.question_type === "PHONE" &&
        !validPhone(String(value).trim())
      ) {
        validationErrors[key] =
          "Enter a valid phone number.";
      }

      if (
        question.question_type === "NUMBER" &&
        !Number.isFinite(Number(value))
      ) {
        validationErrors[key] =
          "Enter a valid number.";
      }
    }

    if (!consent) {
      validationErrors.consent =
        "Please accept the privacy notice.";
    }

    setErrors(validationErrors);

    return Object.keys(validationErrors).length === 0;
  };

  // ====================================================
  // SUBMIT APPLICATION
  // ====================================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (submitting || applicationRef || !form) return;

    setSubmitError("");

    if (!validateForm()) {
      setSubmitError(
        "Please complete all required fields correctly."
      );

      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });

      return;
    }

    setSubmitting(true);

    try {
      const formData = new FormData();

      formData.append(
        "candidate_name",
        candidate.candidate_name.trim()
      );

      formData.append(
        "email",
        candidate.email.trim()
      );

      formData.append(
        "mobile_number",
        candidate.mobile_number.trim()
      );

      formData.append(
        "form_version",
        String(form.version_no)
      );

      formData.append(
        "consent_accepted",
        String(consent)
      );

      formData.append(
        "privacy_notice_version",
        configuration.privacy_notice_version
      );

      formData.append(
        "answers",
        JSON.stringify(answers)
      );

      Object.entries(files).forEach(
        ([questionId, file]) => {
          formData.append(
            `file_${questionId}`,
            file
          );
        }
      );

      const response = await fetch(
        `${PUBLIC_API}/${encodeURIComponent(slug)}/submit`,
        {
          method: "POST",
          credentials: "omit",
          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to submit application."
        );
      }

      setApplicationRef(data.application_ref);

      // Clear personal details after successful submission.
      setCandidate({
        candidate_name: "",
        email: "",
        mobile_number: "",
      });

      setAnswers({});
      setFiles({});
      setErrors({});
      setConsent(false);

      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });

    } catch (error) {
      setSubmitError(
        error.message ||
          "Submission could not be confirmed. Please contact HR before submitting again."
      );

      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });

    } finally {
      setSubmitting(false);
    }
  };

  // ====================================================
  // STANDARD FIELD RENDERER
  // ====================================================

  const renderCandidateField = (
    field,
    label,
    placeholder,
    type,
    maxLength,
    autoComplete
  ) => (
    <Box>
      <Typography
        sx={{
          fontSize: 14,
          fontWeight: 600,
          color: "#334155",
          mb: 1,
        }}
      >
        {label}

        <Box
          component="span"
          sx={{ color: "#dc2626", ml: 0.5 }}
        >
          *
        </Box>
      </Typography>

      <TextField
        fullWidth
        size="small"
        type={type}
        required
        value={candidate[field]}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled={submitting}
        error={Boolean(errors[field])}
        helperText={errors[field]}
        onChange={(event) =>
          handleCandidateChange(
            field,
            event.target.value
          )
        }
        inputProps={{
          maxLength,
          "aria-label": label,
        }}
        sx={inputStyle}
      />
    </Box>
  );

  // ====================================================
  // PUBLIC PAGE UI
  // ====================================================

  return (
    <Box
      sx={{
        minHeight: "100vh",
        bgcolor: "#eef2f7",
        py: { xs: 0, sm: 4 },
        px: { xs: 0, sm: 2 },
        color: "#1e293b",
        boxSizing: "border-box",
      }}
    >
      <Paper
        elevation={0}
        sx={{
          width: "100%",
          maxWidth: 720,
          mx: "auto",
          borderRadius: { xs: 0, sm: 4 },
          overflow: "hidden",
          bgcolor: "#ffffff",
          boxShadow: "0 8px 35px rgba(15,23,42,0.08)",
        }}
      >
        {/* COMPANY HEADER */}

        <Box
          sx={{
            bgcolor: "#10253f",
            background:
              "linear-gradient(135deg, #10253f, #1d4774)",
            color: "#ffffff",
            textAlign: "center",
            py: 4,
            px: 2,
          }}
        >
          <WorkOutlineRoundedIcon
            sx={{
              fontSize: 42,
              color: "#ffffff",
              mb: 1,
            }}
          />

          <Typography
            variant="h5"
            sx={{
              fontWeight: 800,
              color: "#ffffff",
            }}
          >
            Kavya Consultancy
          </Typography>

          <Typography
            sx={{
              fontSize: 14,
              color: "#cbd5e1",
              mt: 0.5,
            }}
          >
            Career Opportunities
          </Typography>
        </Box>

        {/* LOADING SCREEN */}

        {loading ? (
          <Box
            sx={{
              py: 10,
              textAlign: "center",
            }}
          >
            <CircularProgress />

            <Typography
              sx={{ color: "#64748b", mt: 2 }}
            >
              Loading recruitment form...
            </Typography>
          </Box>
        ) : loadError ? (

          /* FORM UNAVAILABLE SCREEN */

          <Box
            sx={{
              py: 7,
              px: 3,
              textAlign: "center",
            }}
          >
            <ErrorOutlineRoundedIcon
              sx={{
                color: "#dc2626",
                fontSize: 60,
                mb: 2,
              }}
            />

            <Typography
              variant="h5"
              fontWeight={700}
              sx={{ color: "#1e293b", mb: 2 }}
            >
              Form Unavailable
            </Typography>

            <Alert severity="warning">
              {loadError}
            </Alert>

            <Typography
              sx={{
                color: "#64748b",
                fontSize: 14,
                mt: 2,
              }}
            >
              Please contact the HR department for assistance.
            </Typography>

            <Button
              variant="outlined"
              onClick={() => window.location.reload()}
              sx={{
                mt: 2,
                textTransform: "none",
              }}
            >
              Try Again
            </Button>
          </Box>

        ) : applicationRef ? (

          /* APPLICATION SUCCESS SCREEN */

          <Box
            sx={{
              py: 7,
              px: 3,
              textAlign: "center",
            }}
          >
            <CheckCircleRoundedIcon
              sx={{
                color: "#16a34a",
                fontSize: 85,
                mb: 2,
              }}
            />

            <Typography
              variant="h5"
              fontWeight={800}
              sx={{
                color: "#166534",
                mb: 2,
              }}
            >
              Application Submitted!
            </Typography>

            <Typography
              sx={{
                color: "#475569",
                mb: 3,
              }}
            >
              Thank you for applying. Your application has
              been received by our recruitment team.
            </Typography>

            <Box
              sx={{
                bgcolor: "#f0fdf4",
                border: "1px solid #bbf7d0",
                borderRadius: 3,
                p: 2.5,
                mb: 3,
              }}
            >
              <Typography
                sx={{
                  fontSize: 13,
                  color: "#166534",
                  mb: 1,
                }}
              >
                Your Application Reference
              </Typography>

              <Typography
                sx={{
                  fontSize: 16,
                  fontWeight: 700,
                  color: "#14532d",
                  overflowWrap: "anywhere",
                }}
              >
                {applicationRef}
              </Typography>
            </Box>

            <Typography
              sx={{
                color: "#64748b",
                fontSize: 14,
              }}
            >
              Please save your application reference for
              future communication with HR.
            </Typography>

            <Button
              variant="outlined"
              onClick={() => window.print()}
              sx={{
                mt: 3,
                textTransform: "none",
              }}
            >
              Print Confirmation
            </Button>
          </Box>

        ) : (

          /* CANDIDATE REGISTRATION FORM */

          <Box
            component="form"
            noValidate
            onSubmit={handleSubmit}
            sx={{
              p: { xs: 2.5, sm: 4 },
            }}
          >
            <Typography
              variant="h5"
              sx={{
                color: "#10253f",
                fontWeight: 800,
                overflowWrap: "anywhere",
              }}
            >
              {form?.title}
            </Typography>

            {form?.description && (
              <Typography
                sx={{
                  color: "#64748b",
                  fontSize: 14,
                  mt: 1,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                }}
              >
                {form.description}
              </Typography>
            )}

            <Typography
              sx={{
                color: "#dc2626",
                fontSize: 12,
                mt: 2,
              }}
            >
              * Indicates required fields
            </Typography>

            {submitError && (
              <Alert
                severity="error"
                sx={{ mt: 2 }}
              >
                {submitError}
              </Alert>
            )}

            <Divider sx={{ my: 3 }} />

            {/* PERSONAL DETAILS */}

            <Typography
              variant="h6"
              sx={{
                fontWeight: 700,
                color: "#10253f",
                mb: 2.5,
              }}
            >
              Personal Details
            </Typography>

            <Stack spacing={2.5}>
              {renderCandidateField(
                "candidate_name",
                "Full Name",
                "Enter your full name",
                "text",
                150,
                "name"
              )}

              {renderCandidateField(
                "email",
                "Email Address",
                "Enter your email address",
                "email",
                160,
                "email"
              )}

              {renderCandidateField(
                "mobile_number",
                "Mobile Number",
                "Enter your mobile number",
                "tel",
                20,
                "tel"
              )}
            </Stack>

            {/* DYNAMIC QUESTIONS */}

            {questions.length > 0 && (
              <>
                <Divider sx={{ my: 3 }} />

                <Typography
                  variant="h6"
                  sx={{
                    fontWeight: 700,
                    color: "#10253f",
                    mb: 2.5,
                  }}
                >
                  Additional Information
                </Typography>

                {questions.map((question) => (
                  <DynamicQuestion
                    key={question.question_id}
                    question={question}
                    value={answers[question.question_id]}
                    file={files[question.question_id]}
                    onChange={handleAnswerChange}
                    onFileChange={handleFileChange}
                    error={
                      errors[
                        `question_${question.question_id}`
                      ]
                    }
                    disabled={submitting}
                    maxFileSizeMB={
                      configuration.max_file_size_mb
                    }
                    allowedFileTypes={
                      configuration.allowed_file_types
                    }
                  />
                ))}
              </>
            )}

            {/* PRIVACY NOTICE AND CONSENT */}

            <Divider sx={{ my: 3 }} />

            <Box
              sx={{
                bgcolor: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: 2,
                p: 2,
              }}
            >
              <Typography
                sx={{
                  fontSize: 14,
                  color: "#334155",
                  fontWeight: 700,
                  mb: 1,
                }}
              >
                Privacy Notice
              </Typography>

              <Typography
                sx={{
                  fontSize: 13,
                  color: "#64748b",
                  lineHeight: 1.8,
                }}
              >
                Your submitted personal information and
                documents will be collected and processed
                for recruitment, candidate evaluation and
                interview communication by the authorized
                recruitment team.
              </Typography>

              <Typography
                sx={{
                  fontSize: 12,
                  color: "#64748b",
                  mt: 1,
                }}
              >
                For questions regarding your personal
                information or its retention, please
                contact the HR department.
              </Typography>

              <FormControlLabel
                sx={{
                  mt: 1,
                  alignItems: "flex-start",
                  mr: 0,
                }}
                control={
                  <Checkbox
                    checked={consent}
                    disabled={submitting}
                    onChange={(event) => {
                      setConsent(event.target.checked);
                      clearError("consent");
                    }}
                    sx={{
                      color: "#94a3b8",
                      "&.Mui-checked": {
                        color: "#3478ed",
                      },
                    }}
                  />
                }
                label={
                  <Typography
                    sx={{
                      fontSize: 13,
                      color: "#334155",
                      pt: 1,
                    }}
                  >
                    I have read the privacy notice and
                    agree to the processing of my
                    information for recruitment purposes.
                  </Typography>
                }
              />

              {errors.consent && (
                <Typography
                  sx={{
                    color: "#dc2626",
                    fontSize: 12,
                  }}
                >
                  {errors.consent}
                </Typography>
              )}
            </Box>

            {/* SUBMIT BUTTON */}

            <Button
              type="submit"
              variant="contained"
              fullWidth
              disabled={submitting}
              startIcon={
                submitting ? (
                  <CircularProgress
                    size={20}
                    color="inherit"
                  />
                ) : (
                  <SendRoundedIcon />
                )
              }
              sx={{
                mt: 3,
                py: 1.6,
                borderRadius: 2,
                fontSize: 15,
                fontWeight: 700,
                textTransform: "none",
                bgcolor: "#3478ed",
                color: "#ffffff",

                "&:hover": {
                  bgcolor: "#2563eb",
                },
              }}
            >
              {submitting
                ? "Submitting Application..."
                : "Submit Application"}
            </Button>
          </Box>
        )}

        {/* FOOTER */}

        <Box
          sx={{
            textAlign: "center",
            borderTop: "1px solid #e2e8f0",
            bgcolor: "#f8fafc",
            p: 2.5,
          }}
        >
          <Typography
            sx={{
              fontSize: 12,
              color: "#64748b",
            }}
          >
            Powered by ProdTrack
          </Typography>
        </Box>
      </Paper>
    </Box>
  );
}

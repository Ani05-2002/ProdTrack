
import {
  Box,
  Typography,
  TextField,
  MenuItem,
  Radio,
  RadioGroup,
  Checkbox,
  FormControl,
  FormControlLabel,
  FormGroup,
  Button,
  Stack,
  FormHelperText,
} from "@mui/material";

import CloudUploadOutlinedIcon from "@mui/icons-material/CloudUploadOutlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";

// ======================================================
// DYNAMIC QUESTION COMPONENT
// ======================================================

export default function DynamicQuestion({
  question,
  value,
  onChange,
  file,
  onFileChange,
  error = "",
  disabled = false,
  maxFileSizeMB = 5,
  allowedFileTypes = [".pdf", ".docx"],
}) {
  const questionId = question.question_id;

  const required = Number(question.is_required) === 1;

  const options = Array.isArray(question.options_json)
    ? question.options_json
    : [];

  const type = question.question_type;

  const inputStyle = {
    "& .MuiOutlinedInput-root": {
      borderRadius: "9px",
      backgroundColor: "#ffffff",

      "& fieldset": {
        borderColor: error ? "#dc2626" : "#cbd5e1",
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

  // ====================================================
  // HANDLE CHECKBOX SELECTION
  // ====================================================

  const handleCheckboxChange = (option, checked) => {
    const selected = Array.isArray(value)
      ? value
      : [];

    const updated = checked
      ? [...new Set([...selected, option])]
      : selected.filter((item) => item !== option);

    onChange(questionId, updated);
  };

  // ====================================================
  // HANDLE FILE SELECTION
  // ====================================================

  const handleFileSelection = (event) => {
    const selectedFile = event.target.files?.[0];

    if (selectedFile) {
      onFileChange(questionId, selectedFile);
    }

    // Allows the same file to be selected again.
    event.target.value = "";
  };

  // ====================================================
  // RENDER QUESTION INPUT
  // ====================================================

  const renderInput = () => {
    switch (type) {
      // ================================================
      // SHORT TEXT
      // ================================================

      case "SHORT_TEXT":
        return (
          <TextField
            fullWidth
            size="small"
            value={value ?? ""}
            placeholder={
              question.placeholder || "Your answer"
            }
            onChange={(event) =>
              onChange(questionId, event.target.value)
            }
            disabled={disabled}
            required={required}
            error={Boolean(error)}
            inputProps={{
              maxLength: 500,
              "aria-label": question.question_text,
            }}
            sx={inputStyle}
          />
        );

      // ================================================
      // LONG TEXT
      // ================================================

      case "LONG_TEXT":
        return (
          <TextField
            fullWidth
            multiline
            minRows={4}
            value={value ?? ""}
            placeholder={
              question.placeholder || "Your answer"
            }
            onChange={(event) =>
              onChange(questionId, event.target.value)
            }
            disabled={disabled}
            required={required}
            error={Boolean(error)}
            inputProps={{
              maxLength: 5000,
              "aria-label": question.question_text,
            }}
            sx={inputStyle}
          />
        );

      // ================================================
      // NUMBER
      // ================================================

      case "NUMBER":
        return (
          <TextField
            fullWidth
            size="small"
            type="number"
            value={value ?? ""}
            placeholder={
              question.placeholder || "Enter a number"
            }
            onChange={(event) =>
              onChange(questionId, event.target.value)
            }
            disabled={disabled}
            required={required}
            error={Boolean(error)}
            inputProps={{
              step: "any",
              inputMode: "decimal",
              "aria-label": question.question_text,
            }}
            sx={inputStyle}
          />
        );

      // ================================================
      // EMAIL
      // ================================================

      case "EMAIL":
        return (
          <TextField
            fullWidth
            size="small"
            type="email"
            value={value ?? ""}
            placeholder={
              question.placeholder || "Enter email address"
            }
            onChange={(event) =>
              onChange(questionId, event.target.value)
            }
            disabled={disabled}
            required={required}
            error={Boolean(error)}
            inputProps={{
              maxLength: 160,
              "aria-label": question.question_text,
            }}
            sx={inputStyle}
          />
        );

      // ================================================
      // PHONE NUMBER
      // ================================================

      case "PHONE":
        return (
          <TextField
            fullWidth
            size="small"
            type="tel"
            value={value ?? ""}
            placeholder={
              question.placeholder || "Enter phone number"
            }
            onChange={(event) =>
              onChange(questionId, event.target.value)
            }
            disabled={disabled}
            required={required}
            error={Boolean(error)}
            inputProps={{
              maxLength: 20,
              inputMode: "tel",
              "aria-label": question.question_text,
            }}
            sx={inputStyle}
          />
        );

      // ================================================
      // MULTIPLE CHOICE
      // ================================================

      case "RADIO":
        return (
          <FormControl
            fullWidth
            disabled={disabled}
            error={Boolean(error)}
          >
            <RadioGroup
              name={`question_${questionId}`}
              aria-label={question.question_text}
              value={value ?? ""}
              onChange={(event) =>
                onChange(questionId, event.target.value)
              }
            >
              {options.map((option, index) => (
                <FormControlLabel
                  key={index}
                  value={option}
                  control={
                    <Radio
                      size="small"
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
                        fontSize: 14,
                        color: "#334155",
                      }}
                    >
                      {option}
                    </Typography>
                  }
                />
              ))}
            </RadioGroup>
          </FormControl>
        );

      // ================================================
      // CHECKBOXES
      // ================================================

      case "CHECKBOX":
        return (
          <FormControl
            fullWidth
            disabled={disabled}
            error={Boolean(error)}
          >
            <FormGroup
              role="group"
              aria-label={question.question_text}
            >
              {options.map((option, index) => (
                <FormControlLabel
                  key={index}
                  control={
                    <Checkbox
                      size="small"
                      checked={
                        Array.isArray(value) &&
                        value.includes(option)
                      }
                      onChange={(event) =>
                        handleCheckboxChange(
                          option,
                          event.target.checked
                        )
                      }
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
                        fontSize: 14,
                        color: "#334155",
                      }}
                    >
                      {option}
                    </Typography>
                  }
                />
              ))}
            </FormGroup>
          </FormControl>
        );

      // ================================================
      // DROPDOWN
      // ================================================

      case "DROPDOWN":
        return (
          <TextField
            select
            fullWidth
            size="small"
            value={value ?? ""}
            onChange={(event) =>
              onChange(questionId, event.target.value)
            }
            disabled={disabled}
            required={required}
            error={Boolean(error)}
            SelectProps={{
              displayEmpty: true,
              inputProps: {
                "aria-label": question.question_text,
              },
            }}
            sx={inputStyle}
          >
            <MenuItem value="" disabled>
              Select an option
            </MenuItem>

            {options.map((option, index) => (
              <MenuItem key={index} value={option}>
                {option}
              </MenuItem>
            ))}
          </TextField>
        );

      // ================================================
      // DATE
      // ================================================

      case "DATE":
        return (
          <TextField
            fullWidth
            size="small"
            type="date"
            value={value ?? ""}
            onChange={(event) =>
              onChange(questionId, event.target.value)
            }
            disabled={disabled}
            required={required}
            error={Boolean(error)}
            inputProps={{
              "aria-label": question.question_text,
            }}
            sx={inputStyle}
          />
        );

      // ================================================
      // FILE UPLOAD
      // ================================================

      case "FILE":
        return (
          <Box
            sx={{
              border: "1.5px dashed",
              borderColor: error
                ? "#dc2626"
                : "#94a3b8",

              borderRadius: "12px",
              bgcolor: "#f8fafc",
              p: 2.5,
              textAlign: "center",
            }}
          >
            {file ? (
              <Stack
                direction="row"
                alignItems="center"
                spacing={1.5}
                sx={{
                  bgcolor: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: 2,
                  p: 1.5,
                }}
              >
                <DescriptionOutlinedIcon
                  sx={{
                    color: "#3478ed",
                    fontSize: 30,
                  }}
                />

                <Box
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    textAlign: "left",
                  }}
                >
                  <Typography
                    sx={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#1e293b",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {file.name}
                  </Typography>

                  <Typography
                    sx={{
                      fontSize: 12,
                      color: "#64748b",
                    }}
                  >
                    {(file.size / 1024).toFixed(1)} KB
                  </Typography>
                </Box>

                <Button
                  color="error"
                  disabled={disabled}
                  aria-label="Remove selected file"
                  onClick={() =>
                    onFileChange(questionId, null)
                  }
                  sx={{ minWidth: 35 }}
                >
                  <DeleteOutlineRoundedIcon />
                </Button>
              </Stack>
            ) : (
              <>
                <CloudUploadOutlinedIcon
                  sx={{
                    fontSize: 40,
                    color: "#3478ed",
                    mb: 1,
                  }}
                />

                <Typography
                  sx={{
                    fontSize: 14,
                    fontWeight: 600,
                    color: "#334155",
                    mb: 1,
                  }}
                >
                  Upload your document
                </Typography>

                <Button
                  component="label"
                  variant="outlined"
                  disabled={disabled}
                  sx={{
                    textTransform: "none",
                    borderRadius: 2,
                    bgcolor: "#ffffff",
                  }}
                >
                  Choose File

                  <input
                    hidden
                    type="file"
                    accept={allowedFileTypes.join(",")}
                    onChange={handleFileSelection}
                    disabled={disabled}
                  />
                </Button>
              </>
            )}

            <Typography
              sx={{
                fontSize: 12,
                color: "#64748b",
                mt: 1.5,
              }}
            >
              {allowedFileTypes
                .map((extension) =>
                  extension.replace(".", "").toUpperCase()
                )
                .join(", ")}
              {" • Maximum "}
              {maxFileSizeMB} MB
            </Typography>
          </Box>
        );

      default:
        return (
          <Typography color="error">
            Unsupported question type.
          </Typography>
        );
    }
  };

  // ====================================================
  // QUESTION CONTAINER
  // ====================================================

  return (
    <Box sx={{ mb: 2.5 }}>
      <Typography
        sx={{
          fontSize: 14,
          fontWeight: 600,
          color: "#334155",
          mb: 1,
          overflowWrap: "anywhere",
        }}
      >
        {question.question_text}

        {required && (
          <Box
            component="span"
            sx={{ color: "#dc2626", ml: 0.5 }}
          >
            *
          </Box>
        )}
      </Typography>

      {renderInput()}

      {error && (
        <FormHelperText
          error
          sx={{ ml: 0, mt: 0.75 }}
        >
          {error}
        </FormHelperText>
      )}
    </Box>
  );
}

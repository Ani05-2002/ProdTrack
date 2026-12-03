
import { useEffect, useRef, useState } from "react";

import {
  Box,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  Button,
  IconButton,
  TextField,
  Stack,
  Alert,
  Divider,
  Tooltip,
} from "@mui/material";

import { QRCodeCanvas } from "qrcode.react";

import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import PrintRoundedIcon from "@mui/icons-material/PrintRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import QrCode2RoundedIcon from "@mui/icons-material/QrCode2Rounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";

// ======================================================
// RECRUITMENT QR CODE DIALOG
// ======================================================

export default function RecruitmentQRDialog({
  open,
  onClose,
  form,
}) {
  const qrRef = useRef(null);

  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const publicLink = form?.public_link || "";

  // ====================================================
  // RESET DIALOG STATE
  // ====================================================

  useEffect(() => {
    setCopied(false);
    setError("");
  }, [open, publicLink]);

  // ====================================================
  // VALIDATE PUBLIC LINK
  // ====================================================

  const getValidLink = () => {
    try {
      const url = new URL(publicLink);

      if (
        url.protocol !== "http:" &&
        url.protocol !== "https:"
      ) {
        return "";
      }

      return url.href;

    } catch {
      return "";
    }
  };

  const validLink = getValidLink();

  const isLocalLink =
    /^(https?:\/\/)(localhost|127\.0\.0\.1)(:|\/|$)/i.test(
      validLink
    );

  // ====================================================
  // GET QR CANVAS
  // ====================================================

  const getQRCanvas = () => {
    return qrRef.current?.querySelector("canvas");
  };

  // ====================================================
  // COPY REGISTRATION LINK
  // ====================================================

  const handleCopyLink = async () => {
    if (!validLink) return;

    setError("");

    try {
      await navigator.clipboard.writeText(validLink);

      setCopied(true);

    } catch {
      setError(
        "Unable to copy automatically. Please select and copy the registration link manually."
      );
    }
  };

  // ====================================================
  // OPEN PUBLIC REGISTRATION FORM
  // ====================================================

  const handleOpenForm = () => {
    if (!validLink) return;

    window.open(
      validLink,
      "_blank",
      "noopener,noreferrer"
    );
  };

  // ====================================================
  // DOWNLOAD QR CODE AS PNG
  // ====================================================

  const handleDownloadQR = () => {
    setError("");

    const canvas = getQRCanvas();

    if (!canvas) {
      setError("QR code is not available.");
      return;
    }

    try {
      const image = canvas.toDataURL("image/png");

      const fileName = (
        form?.title || "recruitment"
      )
        .replace(/[^a-zA-Z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .toLowerCase()
        .slice(0, 100);

      const downloadLink = document.createElement("a");

      downloadLink.href = image;

      downloadLink.download =
        `${fileName || "recruitment"}-qr-code.png`;

      document.body.appendChild(downloadLink);

      downloadLink.click();

      downloadLink.remove();

    } catch {
      setError("Unable to download QR code.");
    }
  };

  // ====================================================
  // PRINT QR CODE
  // ====================================================

  const handlePrintQR = () => {
    setError("");

    const canvas = getQRCanvas();

    if (!canvas) {
      setError("QR code is not available.");
      return;
    }

    const printWindow = window.open(
      "",
      "_blank",
      "width=700,height=850"
    );

    if (!printWindow) {
      setError(
        "Print window was blocked. Please allow popups and try again."
      );

      return;
    }

    try {
      printWindow.opener = null;

      const printDocument = printWindow.document;

      printDocument.open();

      printDocument.write(`
        <!DOCTYPE html>
        <html lang="en">
          <head>
            <meta charset="UTF-8" />
            <meta name="viewport"
              content="width=device-width, initial-scale=1.0" />

            <title>Recruitment QR Code</title>

            <style>
              * {
                box-sizing: border-box;
              }

              body {
                font-family: Arial, sans-serif;
                background: white;
                color: #10253f;
                text-align: center;
                margin: 0;
                padding: 40px 20px;
              }

              .poster {
                max-width: 600px;
                margin: 0 auto;
                border: 2px solid #10253f;
                border-radius: 15px;
                padding: 40px 25px;
              }

              h1 {
                font-size: 30px;
                margin: 0 0 10px;
              }

              h2 {
                font-size: 24px;
                margin: 25px 0;
                overflow-wrap: anywhere;
              }

              h3 {
                font-size: 24px;
                margin: 20px 0 10px;
              }

              .subtitle {
                color: #475569;
                font-size: 17px;
              }

              .qr-image {
                width: 300px;
                max-width: 100%;
                height: auto;
                display: block;
                margin: 20px auto;
              }

              .instructions {
                font-size: 16px;
                line-height: 1.7;
                color: #334155;
              }

              .registration-link {
                font-size: 12px;
                overflow-wrap: anywhere;
                margin-top: 20px;
                color: #475569;
              }

              .footer {
                margin-top: 30px;
                padding-top: 20px;
                border-top: 1px solid #cbd5e1;
                color: #64748b;
                font-size: 12px;
              }

              @media print {
                body {
                  padding: 10px;
                }

                .poster {
                  break-inside: avoid;
                }
              }
            </style>
          </head>

          <body>
            <div class="poster">

              <h1>Kavya Consultancy</h1>

              <div class="subtitle">
                Career Opportunities
              </div>

              <h2 id="form-title"></h2>

              <img
                id="qr-image"
                class="qr-image"
                alt="Recruitment QR Code"
              />

              <h3>Scan to Register</h3>

              <div class="instructions">
                Open your mobile camera and scan the QR code.
                <br />
                Complete the registration form to apply.
                <br />
                No login required.
              </div>

              <div
                id="registration-link"
                class="registration-link"
              ></div>

              <div class="footer">
                Powered by ProdTrack
              </div>

            </div>
          </body>
        </html>
      `);

      printDocument.close();

      printDocument.getElementById(
        "form-title"
      ).textContent =
        form?.title || "Recruitment Registration";

      printDocument.getElementById(
        "registration-link"
      ).textContent = validLink;

      const qrImage =
        printDocument.getElementById("qr-image");

      qrImage.onload = () => {
        printWindow.focus();
        printWindow.print();
      };

      qrImage.onerror = () => {
        setError("Unable to prepare QR code for printing.");
        printWindow.close();
      };

      qrImage.src = canvas.toDataURL("image/png");

      printWindow.onafterprint = () => {
        printWindow.close();
      };

    } catch {
      printWindow.close();
      setError("Unable to print QR code.");
    }
  };

  // ====================================================
  // QR CODE DIALOG UI
  // ====================================================

  return (
    <Dialog
      open={Boolean(open)}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 3,
        },
      }}
    >
      {/* DIALOG HEADER */}

      <DialogTitle
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontWeight: 700,
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          spacing={1}
        >
          <QrCode2RoundedIcon
            sx={{ color: "#2563eb" }}
          />

          <Typography
            variant="h6"
            fontWeight={700}
          >
            Recruitment QR Code
          </Typography>
        </Stack>

        <IconButton
          size="small"
          onClick={onClose}
          aria-label="Close QR code dialog"
        >
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <Divider />

      <DialogContent>
        {error && (
          <Alert
            severity="error"
            sx={{ mb: 2 }}
          >
            {error}
          </Alert>
        )}

        {!validLink ? (
          <Alert severity="warning">
            Registration link is not available.
            Please check the recruitment form.
          </Alert>
        ) : (
          <>
            {/* QR CODE POSTER */}

            <Box
              sx={{
                bgcolor: "#ffffff",
                border: "1px solid #dbe3ed",
                borderRadius: 3,
                p: 3,
                textAlign: "center",
                color: "#10253f",
              }}
            >
              <Typography
                variant="h5"
                sx={{
                  fontWeight: 800,
                  color: "#10253f",
                }}
              >
                Kavya Consultancy
              </Typography>

              <Typography
                sx={{
                  fontSize: 13,
                  color: "#64748b",
                  mt: 0.5,
                }}
              >
                Career Opportunities
              </Typography>

              <Typography
                variant="h6"
                sx={{
                  fontWeight: 700,
                  color: "#1e293b",
                  mt: 2,
                  mb: 2,
                  overflowWrap: "anywhere",
                }}
              >
                {form?.title}
              </Typography>

              {/* GENERATED QR CODE */}

              <Box
                ref={qrRef}
                sx={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  bgcolor: "#ffffff",
                  mx: "auto",
                  width: "100%",
                  maxWidth: 260,

                  "& canvas": {
                    width: "100% !important",
                    height: "auto !important",
                    display: "block",
                  },
                }}
              >
                <QRCodeCanvas
                  value={validLink}
                  size={1024}
                  level="M"
                  marginSize={4}
                  bgColor="#ffffff"
                  fgColor="#000000"
                />
              </Box>

              <Typography
                variant="h6"
                sx={{
                  fontWeight: 800,
                  color: "#10253f",
                  mt: 2,
                }}
              >
                Scan to Register
              </Typography>

              <Typography
                sx={{
                  fontSize: 13,
                  color: "#64748b",
                  mt: 1,
                  lineHeight: 1.8,
                }}
              >
                Open your mobile camera and scan
                the QR code to complete registration.
              </Typography>

              <Typography
                sx={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#16a34a",
                  mt: 1,
                }}
              >
                No login required
              </Typography>
            </Box>

            {/* LOCALHOST WARNING */}

            {isLocalLink && (
              <Alert
                severity="warning"
                sx={{ mt: 2 }}
              >
                This QR code contains a localhost link.
                It will not work on other mobile devices.
                Use the live production URL or a
                network-accessible test URL for mobile scanning.
              </Alert>
            )}

            {/* REGISTRATION LINK */}

            <Typography
              sx={{
                fontSize: 14,
                fontWeight: 600,
                mt: 3,
                mb: 1,
              }}
            >
              Registration Link
            </Typography>

            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
            >
              <TextField
                fullWidth
                size="small"
                value={validLink}
                inputProps={{
                  "aria-label": "Registration link",
                }}
                InputProps={{
                  readOnly: true,
                }}
                sx={{
                  "& .MuiOutlinedInput-root": {
                    borderRadius: 2,
                  },

                  "& input": {
                    fontSize: 13,
                  },
                }}
              />

              <Tooltip
                title={
                  copied
                    ? "Link Copied"
                    : "Copy Registration Link"
                }
              >
                <IconButton
                  onClick={handleCopyLink}
                  aria-label="Copy registration link"
                  sx={{
                    color: copied
                      ? "#16a34a"
                      : "#2563eb",

                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 2,
                  }}
                >
                  {copied ? (
                    <CheckCircleRoundedIcon />
                  ) : (
                    <ContentCopyRoundedIcon />
                  )}
                </IconButton>
              </Tooltip>
            </Stack>

            {copied && (
              <Typography
                sx={{
                  color: "#16a34a",
                  fontSize: 12,
                  mt: 1,
                }}
              >
                Registration link copied successfully.
              </Typography>
            )}

            {/* OPEN REGISTRATION PAGE */}

            <Button
              fullWidth
              variant="outlined"
              startIcon={<OpenInNewRoundedIcon />}
              onClick={handleOpenForm}
              sx={{
                mt: 2,
                textTransform: "none",
                borderRadius: 2,
              }}
            >
              Open Registration Form
            </Button>

            <Divider sx={{ my: 2.5 }} />

            {/* DOWNLOAD AND PRINT BUTTONS */}

            <Stack
              direction={{
                xs: "column",
                sm: "row",
              }}
              spacing={1.5}
            >
              <Button
                fullWidth
                variant="contained"
                startIcon={<DownloadRoundedIcon />}
                onClick={handleDownloadQR}
                sx={{
                  textTransform: "none",
                  borderRadius: 2,
                  py: 1.2,
                }}
              >
                Download QR Code
              </Button>

              <Button
                fullWidth
                variant="outlined"
                startIcon={<PrintRoundedIcon />}
                onClick={handlePrintQR}
                sx={{
                  textTransform: "none",
                  borderRadius: 2,
                  py: 1.2,
                }}
              >
                Print QR Code
              </Button>
            </Stack>
          </>
        )}
      </DialogContent>

      <DialogActions
        sx={{
          px: 3,
          pb: 2,
        }}
      >
        <Button
          onClick={onClose}
          sx={{
            textTransform: "none",
          }}
        >
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

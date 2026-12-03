
import { useEffect, useState } from "react";

import {
    Box,
    Stack,
    Typography,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Button,
    IconButton,
    CircularProgress,
    Alert,
    Chip,
    Divider,
} from "@mui/material";

import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";

import { renderAsync } from "docx-preview";

import { apiDownload } from "../../lib/api.js";

// ======================================================
// FILE TYPE DETECTION
// ======================================================

function getFileType(file) {
    const name = String(
        file?.original_filename || ""
    ).toLowerCase();

    if (name.endsWith(".pdf")) {
        return "PDF";
    }

    if (name.endsWith(".docx")) {
        return "DOCX";
    }

    return "UNSUPPORTED";
}

// ======================================================
// FORMAT FILE SIZE
// ======================================================

function formatFileSize(bytes) {
    const size = Number(bytes || 0);

    if (size >= 1024 * 1024) {
        return `${(size / (1024 * 1024)).toFixed(2)} MB`;
    }

    return `${(size / 1024).toFixed(2)} KB`;
}

// ======================================================
// CREATE ISOLATED DOCX PREVIEW
// ======================================================

async function createDocxPreview(blob) {
    const container = document.createElement("div");

    const styles = document.createElement("div");

    await renderAsync(blob, container, styles, {
        className: "docx",
        inWrapper: true,
        ignoreWidth: false,
        ignoreHeight: false,
        ignoreFonts: false,
        breakPages: true,
        renderHeaders: true,
        renderFooters: true,
        renderFootnotes: true,
        renderEndnotes: true,
        renderChanges: false,
        renderComments: false,
        renderAltChunks: false,
        useBase64URL: true,
    });

    // Remove active and embedded document elements.

    container
        .querySelectorAll(
            "script, iframe, object, embed, form, link, meta, base"
        )
        .forEach((element) => element.remove());

    // Disable document hyperlinks.

    container.querySelectorAll("a").forEach((element) => {
        element.removeAttribute("href");
        element.removeAttribute("target");
    });

    // Remove inline event handlers.

    container.querySelectorAll("*").forEach((element) => {
        Array.from(element.attributes).forEach((attribute) => {
            if (attribute.name.toLowerCase().startsWith("on")) {
                element.removeAttribute(attribute.name);
            }
        });
    });

    // Render the document inside an isolated iframe.
    // Block external resources and scripts.

    return `
        <!DOCTYPE html>
        <html lang="en">
            <head>
                <meta charset="UTF-8">

                <meta
                    http-equiv="Content-Security-Policy"
                    content="
                        default-src 'none';
                        style-src 'unsafe-inline';
                        img-src data:;
                        font-src data:;
                        script-src 'none';
                        connect-src 'none';
                        object-src 'none';
                        frame-src 'none';
                        form-action 'none';
                        base-uri 'none';
                    "
                >

                <style>
                    html, body {
                        margin: 0;
                        padding: 0;
                        background: #e2e8f0;
                    }

                    body {
                        overflow: auto;
                    }

                    .docx-wrapper {
                        padding: 20px !important;
                        background: #e2e8f0 !important;
                        overflow: auto;
                    }

                    .docx-wrapper > section.docx {
                        margin-bottom: 20px !important;
                    }
                </style>

                ${styles.innerHTML}
            </head>

            <body>
                ${container.innerHTML}
            </body>
        </html>
    `;
}

// ======================================================
// MAIN RESUME VIEWER COMPONENT
// ======================================================

export default function CandidateResumeViewer({
    open,
    applicationId,
    file,
    onClose,
}) {
    const [loading, setLoading] = useState(false);

    const [error, setError] = useState("");

    const [pdfUrl, setPdfUrl] = useState("");

    const [docxHtml, setDocxHtml] = useState("");

    const [refreshKey, setRefreshKey] = useState(0);

    const fileType = getFileType(file);

    const answerId = file?.answer_id;

    const filename =
        file?.original_filename || "Candidate Resume";

    // ==================================================
    // LOAD RESUME
    // ==================================================

    useEffect(() => {
        if (!open || !applicationId || !answerId) {
            return;
        }

        let active = true;

        let objectUrl = "";

        const loadResume = async () => {
            setLoading(true);
            setError("");
            setPdfUrl("");
            setDocxHtml("");

            try {
                if (fileType === "UNSUPPORTED") {
                    throw new Error(
                        "Only PDF and DOCX documents are supported."
                    );
                }

                // Retrieve file through authenticated HR API.

                const blob = await apiDownload(
                    `/recruitment/applications/${applicationId}/documents/${answerId}/view`
                );

                if (!active) return;

                if (!(blob instanceof Blob) || blob.size === 0) {
                    throw new Error(
                        "The document is empty or unavailable."
                    );
                }

                // ======================================
                // PDF PREVIEW
                // ======================================

                if (fileType === "PDF") {
                    const signature = await blob
                        .slice(0, 5)
                        .text();

                    if (signature !== "%PDF-") {
                        throw new Error(
                            "The uploaded document is not a valid PDF."
                        );
                    }

                    if (!active) return;

                    const pdfBlob = new Blob([blob], {
                        type: "application/pdf",
                    });

                    objectUrl = URL.createObjectURL(pdfBlob);

                    setPdfUrl(objectUrl);
                }

                // ======================================
                // DOCX PREVIEW
                // ======================================

                if (fileType === "DOCX") {
                    const html = await createDocxPreview(blob);

                    if (!active) return;

                    setDocxHtml(html);
                }

            } catch (err) {
                console.error("Resume preview error:", err);

                if (active) {
                    setError(
                        err.message ||
                        "Unable to display the candidate resume."
                    );
                }

            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        };

        loadResume();

        // Release temporary document resources.

        return () => {
            active = false;

            if (objectUrl) {
                URL.revokeObjectURL(objectUrl);
            }
        };

    }, [
        open,
        applicationId,
        answerId,
        fileType,
        refreshKey,
    ]);

    // ==================================================
    // RETRY LOADING
    // ==================================================

    const handleRetry = () => {
        setRefreshKey((previous) => previous + 1);
    };

    // ==================================================
    // CLOSE VIEWER
    // ==================================================

    const handleClose = () => {
        setPdfUrl("");
        setDocxHtml("");
        setError("");

        onClose?.();
    };

    // ==================================================
    // VIEWER UI
    // ==================================================

    return (
        <Dialog
            open={open}
            onClose={handleClose}
            fullWidth
            maxWidth="lg"
            slotProps={{
                paper: {
                    sx: {
                        borderRadius: 3,
                        height: "90vh",
                        maxHeight: "90vh",
                    },
                },
            }}
        >
            {/* HEADER */}

            <DialogTitle sx={{ position: "relative" }}>
                <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    spacing={2}
                >
                    <Stack
                        direction="row"
                        alignItems="center"
                        spacing={1.5}
                        sx={{ minWidth: 0 }}
                    >
                        <DescriptionRoundedIcon
                            sx={{
                                fontSize: 32,
                                color: "primary.main",
                            }}
                        />

                        <Box sx={{ minWidth: 0 }}>
                            <Typography
                                component="span"
                                variant="h6"
                                fontWeight={700}
                            >
                                Resume Viewer
                            </Typography>

                            <Typography
                                variant="body2"
                                color="text.secondary"
                                sx={{
                                    overflowWrap: "anywhere",
                                }}
                            >
                                {filename}
                            </Typography>

                            <Stack
                                direction="row"
                                alignItems="center"
                                spacing={1}
                                sx={{ mt: 0.7 }}
                            >
                                <Chip
                                    label={fileType}
                                    size="small"
                                    sx={{
                                        bgcolor: "#dbeafe",
                                        color: "#1d4ed8",
                                        fontWeight: 700,
                                    }}
                                />

                                <Typography
                                    variant="caption"
                                    color="text.secondary"
                                >
                                    {formatFileSize(
                                        file?.file_size_bytes
                                    )}
                                </Typography>
                            </Stack>
                        </Box>
                    </Stack>

                    <IconButton
                        onClick={handleClose}
                        aria-label="Close resume viewer"
                        sx={{
                            position: "absolute",
                            top: 16,
                            right: 16,
                            color: "text.secondary",
                        }}
                    >
                        <CloseRoundedIcon />
                    </IconButton>
                </Stack>
            </DialogTitle>

            <Divider />

            {/* DOCUMENT CONTENT */}

            <DialogContent
                sx={{
                    p: 0,
                    flex: 1,
                    minHeight: 0,
                    overflow: "hidden",
                    bgcolor: "#e2e8f0",
                    position: "relative",
                }}
            >
                {/* LOADING STATE */}

                {loading && (
                    <Stack
                        alignItems="center"
                        justifyContent="center"
                        spacing={2}
                        sx={{ height: "100%" }}
                    >
                        <CircularProgress size={36} />

                        <Typography
                            variant="body2"
                            color="text.secondary"
                        >
                            Loading candidate resume...
                        </Typography>
                    </Stack>
                )}

                {/* ERROR STATE */}

                {!loading && error && (
                    <Box sx={{ p: 3 }}>
                        <Alert severity="error">
                            {error}
                        </Alert>

                        <Button
                            variant="outlined"
                            startIcon={<RefreshRoundedIcon />}
                            onClick={handleRetry}
                            sx={{
                                mt: 2,
                                textTransform: "none",
                            }}
                        >
                            Retry
                        </Button>
                    </Box>
                )}

                {/* PDF VIEWER */}

                {!loading &&
                    !error &&
                    fileType === "PDF" &&
                    pdfUrl && (
                        <Box
                            component="iframe"
                            title="Candidate PDF Resume"
                            src={`${pdfUrl}#toolbar=0&navpanes=0`}
                            referrerPolicy="no-referrer"
                            sx={{
                                width: "100%",
                                height: "100%",
                                border: "none",
                                display: "block",
                            }}
                        />
                    )}

                {/* DOCX VIEWER */}

                {!loading &&
                    !error &&
                    fileType === "DOCX" &&
                    docxHtml && (
                        <Box
                            component="iframe"
                            title="Candidate DOCX Resume"
                            srcDoc={docxHtml}
                            sandbox=""
                            referrerPolicy="no-referrer"
                            sx={{
                                width: "100%",
                                height: "100%",
                                border: "none",
                                display: "block",
                            }}
                        />
                    )}
            </DialogContent>

            <Divider />

            {/* FOOTER */}

            <DialogActions sx={{ p: 2 }}>
                <Button
                    variant="contained"
                    onClick={handleClose}
                    sx={{
                        textTransform: "none",
                        borderRadius: 2,
                    }}
                >
                    Close
                </Button>
            </DialogActions>
        </Dialog>
    );
}

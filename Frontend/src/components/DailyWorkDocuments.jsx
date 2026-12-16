
import { useEffect, useRef, useState } from "react";

import {
    Box,
    Paper,
    Typography,
    Button,
    Alert,
    IconButton,
    Chip,
    LinearProgress,
    TextField
} from "@mui/material";

import CloudUploadRoundedIcon from
    "@mui/icons-material/CloudUploadRounded";

import DescriptionRoundedIcon from
    "@mui/icons-material/DescriptionRounded";

import CloseRoundedIcon from
    "@mui/icons-material/CloseRounded";

import CheckCircleRoundedIcon from
    "@mui/icons-material/CheckCircleRounded";

import { uploadDailyWorkDocument } from
    "../lib/dailyWorkDocumentApi.js";

import apiRequest from "../lib/api.js";
// ======================================================
// CONFIGURATION
// ======================================================

const MAX_FILE_SIZE = 200 * 1024 * 1024;

const MAX_CONCURRENT_UPLOADS = 2;

const getTodayIST = () => {
    return new Date(
        Date.now() + 330 * 60 * 1000
    ).toISOString().slice(0, 10);
};

const ALLOWED_EXTENSIONS = new Set([
    ".pdf",
    ".docx",
    ".xlsx",
    ".jpg",
    ".jpeg",
    ".png",
    ".tif",
    ".tiff"
]);

const STATUS_CONFIG = {
    pending: {
        label: "Pending",
        color: "warning"
    },
    uploading: {
        label: "Uploading",
        color: "primary"
    },
    uploaded: {
        label: "Uploaded",
        color: "success"
    },
    failed: {
        label: "Failed",
        color: "error"
    },
    unconfirmed: {
        label: "Check Upload",
        color: "warning"
    }
};

// ======================================================
// FORMAT FILE SIZE
// ======================================================

const formatFileSize = (bytes) => {

    if (bytes < 1024) {
        return `${bytes} B`;
    }

    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

};

// ======================================================
// DAILY WORK DOCUMENTS COMPONENT
// ======================================================

export default function DailyWorkDocuments() {

    const inputRef = useRef(null);

    const uploadRunningRef = useRef(false);

    const abortControllerRef = useRef(null);

    const mountedRef = useRef(true);

    const [files, setFiles] = useState([]);

    const [errors, setErrors] = useState([]);

    const [uploading, setUploading] = useState(false);

    const [uploadedDocuments, setUploadedDocuments] = useState([]);

    const [documentsLoading, setDocumentsLoading] = useState(true);

    const [documentsError, setDocumentsError] = useState("");

    const [documentsReload, setDocumentsReload] = useState(0);

    const [documentsPage, setDocumentsPage] = useState(1);

    const [documentsDate, setDocumentsDate] = useState(getTodayIST);

    const [documentsHasMore, setDocumentsHasMore] = useState(false);



    // ======================================================
    // LOAD SUCCESSFULLY UPLOADED DOCUMENTS
    // ======================================================

    useEffect(() => {

        let cancelled = false;

        const loadUploadedDocuments = async () => {

            setDocumentsLoading(true);

            setDocumentsError("");

            try {

                const response = await apiRequest(
                    `/daily-work-documents/my?date=${encodeURIComponent(documentsDate)}&page=${documentsPage}&pageSize=10`
                );

                if (!response.success) {

                    throw new Error(
                        response.message ||
                        "Unable to load uploaded documents."
                    );

                }

                if (cancelled) return;

                setUploadedDocuments(
                    response.documents || []
                );

                setDocumentsHasMore(
                    Boolean(response.hasMore)
                );

            } catch (error) {

                if (cancelled) return;

                setDocumentsError(
                    error.message ||
                    "Unable to load uploaded documents."
                );

            } finally {

                if (!cancelled) {

                    setDocumentsLoading(false);

                }

            }

        };

        loadUploadedDocuments();

        return () => {

            cancelled = true;

        };

    }, [documentsReload, documentsPage, documentsDate]);


    // ==================================================
    // COMPONENT CLEANUP
    // ==================================================

    useEffect(() => {

        mountedRef.current = true;

        return () => {

            mountedRef.current = false;

            abortControllerRef.current?.abort();

        };

    }, []);

    // ==================================================
    // PROTECT AGAINST ACCIDENTAL PAGE REFRESH
    // ==================================================

    useEffect(() => {

        if (!uploading) return;

        const handleBeforeUnload = (event) => {

            event.preventDefault();

            event.returnValue = "";

        };

        window.addEventListener(
            "beforeunload",
            handleBeforeUnload
        );

        return () => {

            window.removeEventListener(
                "beforeunload",
                handleBeforeUnload
            );

        };

    }, [uploading]);

    // ==================================================
    // SELECT MULTIPLE DOCUMENTS
    // ==================================================

    const handleFileSelection = (event) => {

        if (uploadRunningRef.current) {

            event.target.value = "";

            return;

        }

        const selectedFiles = Array.from(
            event.target.files || []
        );

        const validFiles = [];

        const validationErrors = [];

        for (const file of selectedFiles) {

            const extension = file.name
                .slice(file.name.lastIndexOf("."))
                .toLowerCase();

            if (!ALLOWED_EXTENSIONS.has(extension)) {

                validationErrors.push(
                    `${file.name}: Unsupported file format.`
                );

                continue;

            }

            if (file.size > MAX_FILE_SIZE) {

                validationErrors.push(
                    `${file.name}: Maximum file size is 200 MB.`
                );

                continue;

            }

            if (file.size === 0) {

                validationErrors.push(
                    `${file.name}: Empty files are not allowed.`
                );

                continue;

            }

            validFiles.push({

                id: crypto.randomUUID(),

                file,

                name: file.name,

                size: file.size,

                status: "pending",

                progress: 0,

                error: "",

                retryable: false

            });

        }

        setFiles(previous => [
            ...previous,
            ...validFiles
        ]);

        setErrors(validationErrors);

        event.target.value = "";

    };

    // ==================================================
    // UPDATE INDIVIDUAL DOCUMENT
    // ==================================================

    const updateFile = (id, changes) => {

        if (!mountedRef.current) return;

        setFiles(previous =>
            previous.map(item =>
                item.id === id
                    ? { ...item, ...changes }
                    : item
            )
        );

    };

    // ==================================================
    // REMOVE DOCUMENT FROM LOCAL QUEUE
    // ==================================================

    const removeFile = (id) => {

        if (uploadRunningRef.current) return;

        setFiles(previous =>
            previous.filter(item => item.id !== id)
        );

    };

    // ==================================================
    // RETRY SERVER-REJECTED DOCUMENT
    // ==================================================

    const retryFile = (id) => {

        if (uploadRunningRef.current) return;

        setFiles(previous =>
            previous.map(item => {

                if (
                    item.id !== id ||
                    !item.retryable
                ) {

                    return item;

                }

                return {
                    ...item,
                    status: "pending",
                    progress: 0,
                    error: "",
                    retryable: false
                };

            })
        );

    };

    // ==================================================
    // UPLOAD ALL SELECTED DOCUMENTS
    // ==================================================

    const handleUploadAll = async () => {

        if (uploadRunningRef.current) return;

        const pendingFiles = files.filter(
            item => item.status === "pending"
        );

        if (!pendingFiles.length) return;

        const getToken = () =>
            localStorage.getItem("prodtrackToken") ||
            sessionStorage.getItem("prodtrackToken");

        const originalToken = getToken();

        if (!originalToken) {

            setErrors(["Please login again."]);

            return;

        }

        uploadRunningRef.current = true;

        setUploading(true);

        setErrors([]);

        const controller = new AbortController();

        abortControllerRef.current = controller;

        let cursor = 0;

        // ==============================================
        // UPLOAD WORKER
        // ==============================================

        const uploadNext = async () => {

            while (!controller.signal.aborted) {

                if (getToken() !== originalToken) {

                    controller.abort();

                    break;

                }

                const index = cursor++;

                if (index >= pendingFiles.length) {

                    break;

                }

                const item = pendingFiles[index];

                updateFile(item.id, {

                    status: "uploading",

                    progress: 0,

                    error: ""

                });

                try {

                    const response =
                        await uploadDailyWorkDocument(
                            item.file,
                            {
                                signal: controller.signal,

                                onProgress: (progress) => {

                                    updateFile(item.id, {
                                        progress
                                    });

                                }
                            }
                        );

                    updateFile(item.id, {

                        status: "uploaded",

                        progress: 100,

                        documentId:
                            response.document.documentId,

                        file: null,

                        retryable: false,

                        error: ""

                    });

                } catch (error) {

                    const status = Number(
                        error.status || 0
                    );

                    // Connection failures may occur after
                    // the server has saved the document.
                    // Do not automatically upload it again.

                    const uncertain =
                        status === 0 ||
                        status >= 500 &&
                        status !== 507 ||
                        status >= 200 &&
                        status < 300;

                    updateFile(item.id, {

                        status: uncertain
                            ? "unconfirmed"
                            : "failed",

                        error:
                            error.message ||
                            "Unable to upload document.",

                        retryable:
                            status === 429 ||
                            status === 507

                    });

                    if (status === 401) {

                        controller.abort();

                        if (mountedRef.current) {

                            setErrors([
                                "Session expired. Please login again."
                            ]);

                        }

                    }

                }

            }

        };

        // ==============================================
        // START MAXIMUM TWO PARALLEL WORKERS
        // ==============================================

        try {

            const workerCount = Math.min(

                MAX_CONCURRENT_UPLOADS,

                pendingFiles.length

            );

            await Promise.all(

                Array.from(
                    { length: workerCount },
                    () => uploadNext()
                )

            );

        } finally {

            uploadRunningRef.current = false;

            abortControllerRef.current = null;

            if (mountedRef.current) {

                setUploading(false);

                // Remove successful documents from the
                // temporary selection queue.

                setFiles(previous =>
                    previous.filter(
                        item => item.status !== "uploaded"
                    )
                );



                // Refresh uploaded documents from MySQL.

                setDocumentsDate(getTodayIST());

                setDocumentsPage(1);

                setDocumentsReload(previous => previous + 1);

            }

        }

    };

    // ==================================================
    // CANCEL ACTIVE UPLOADS
    // ==================================================

    const cancelUploads = () => {

        abortControllerRef.current?.abort();

    };

    // ==================================================
    // QUEUE SUMMARY
    // ==================================================

    const pendingCount = files.filter(
        item => item.status === "pending"
    ).length;

    const uploadedCount = files.filter(
        item => item.status === "uploaded"
    ).length;

    const activeCount = files.filter(
        item => item.status === "uploading"
    ).length;

    const failedCount = files.filter(
        item =>
            item.status === "failed" ||
            item.status === "unconfirmed"
    ).length;

    // ==================================================
    // USER INTERFACE
    // ==================================================

    return (

        <Paper
            elevation={0}
            sx={{
                background: "rgba(255,255,255,0.75)",
                backdropFilter: "blur(16px)",
                border: "1px solid rgba(255,255,255,0.65)",
                borderRadius: "16px",
                boxShadow: "0 8px 24px rgba(15,23,42,0.06)",
                p: 2.5,
                mb: 2.5
            }}
        >

            {/* HEADER */}

            <Box
                sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 2
                }}
            >

                <Box>

                    <Typography
                        sx={{
                            fontSize: 17,
                            fontWeight: 700,
                            color: "#10243e"
                        }}
                    >
                        Daily Work Documents
                    </Typography>

                    <Typography
                        sx={{
                            fontSize: 12,
                            color: "#64748b",
                            mt: 0.5
                        }}
                    >
                        Select your daily work documents.
                        Maximum 200 MB per file.
                    </Typography>

                </Box>

                <input
                    ref={inputRef}
                    type="file"
                    multiple
                    hidden
                    disabled={uploading}
                    accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png,.tif,.tiff"
                    onChange={handleFileSelection}
                />

                <Button
                    variant="contained"
                    startIcon={<CloudUploadRoundedIcon />}
                    disabled={uploading}
                    onClick={() => inputRef.current?.click()}
                    sx={{
                        textTransform: "none",
                        borderRadius: "9px",
                        fontWeight: 600,
                        px: 2.5,
                        py: 1
                    }}
                >
                    Select Documents
                </Button>

            </Box>

            {/* RETENTION INFORMATION */}

            <Alert
                severity="info"
                sx={{
                    mt: 2,
                    borderRadius: "8px",
                    fontSize: 12
                }}
            >
                Uploaded documents expire after 7 days
                and are automatically removed.
                Documents are recorded against the actual
                upload date in IST.
            </Alert>

            {/* VALIDATION ERRORS */}

            {errors.length > 0 && (

                <Alert severity="error" sx={{ mt: 2 }}>

                    {errors.map((error, index) => (

                        <Typography
                            key={index}
                            sx={{ fontSize: 12 }}
                        >
                            {error}
                        </Typography>

                    ))}

                </Alert>

            )}

            {/* UPLOAD QUEUE */}

            {files.length > 0 && (

                <Box sx={{ mt: 2 }}>

                    <Typography
                        sx={{
                            fontWeight: 600,
                            fontSize: 13,
                            mb: 1
                        }}
                    >
                        Selected Documents ({files.length})
                    </Typography>

                    <Box
                        sx={{
                            maxHeight: 350,
                            overflowY: "auto",
                            scrollbarWidth: "thin"
                        }}
                    >

                        {files.map(item => (

                            <Box
                                key={item.id}
                                sx={{
                                    p: 1.5,
                                    mb: 1,
                                    border: "1px solid #e2e8f0",
                                    borderRadius: "9px",
                                    background: "rgba(255,255,255,0.45)"
                                }}
                            >

                                <Box
                                    sx={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 1.5
                                    }}
                                >

                                    {item.status === "uploaded" ? (

                                        <CheckCircleRoundedIcon
                                            color="success"
                                        />

                                    ) : (

                                        <DescriptionRoundedIcon
                                            sx={{
                                                color: "#64748b"
                                            }}
                                        />

                                    )}

                                    <Box
                                        sx={{
                                            flex: 1,
                                            minWidth: 0
                                        }}
                                    >

                                        <Typography
                                            noWrap
                                            title={item.name}
                                            sx={{
                                                fontSize: 13,
                                                fontWeight: 600
                                            }}
                                        >
                                            {item.name}
                                        </Typography>

                                        <Typography
                                            sx={{
                                                fontSize: 11,
                                                color: "#64748b"
                                            }}
                                        >
                                            {formatFileSize(item.size)}
                                        </Typography>

                                    </Box>

                                    <Chip
                                        label={
                                            STATUS_CONFIG[
                                                item.status
                                            ].label
                                        }
                                        color={
                                            STATUS_CONFIG[
                                                item.status
                                            ].color
                                        }
                                        size="small"
                                        variant="outlined"
                                    />

                                    {item.retryable && (

                                        <Button
                                            size="small"
                                            disabled={uploading}
                                            onClick={() =>
                                                retryFile(item.id)
                                            }
                                            sx={{
                                                textTransform: "none"
                                            }}
                                        >
                                            Retry
                                        </Button>

                                    )}

                                    <IconButton
                                        size="small"
                                        disabled={uploading}
                                        aria-label="Remove from upload list"
                                        onClick={() =>
                                            removeFile(item.id)
                                        }
                                    >
                                        <CloseRoundedIcon
                                            fontSize="small"
                                        />
                                    </IconButton>

                                </Box>

                                {/* PROGRESS BAR */}

                                {(
                                    item.status === "uploading" ||
                                    item.status === "uploaded"
                                ) && (

                                        <Box
                                            sx={{
                                                display: "flex",
                                                alignItems: "center",
                                                gap: 1.5,
                                                mt: 1.5
                                            }}
                                        >

                                            <LinearProgress
                                                variant={
                                                    item.status === "uploading" &&
                                                        item.progress === 99
                                                        ? "indeterminate"
                                                        : "determinate"
                                                }
                                                value={item.progress}
                                                color={
                                                    item.status === "uploaded"
                                                        ? "success"
                                                        : "primary"
                                                }
                                                sx={{
                                                    flex: 1,
                                                    height: 7,
                                                    borderRadius: 10
                                                }}
                                            />

                                            <Typography
                                                sx={{
                                                    fontSize: 11,
                                                    fontWeight: 600
                                                }}
                                            >

                                                {item.status === "uploading" &&
                                                    item.progress === 99
                                                    ? "Processing..."
                                                    : `${item.progress}%`}

                                            </Typography>

                                        </Box>

                                    )}

                                {/* DOCUMENT ERROR */}

                                {item.error && (

                                    <Typography
                                        sx={{
                                            mt: 1,
                                            fontSize: 12,
                                            color: "#dc2626"
                                        }}
                                    >
                                        {item.error}
                                    </Typography>

                                )}

                            </Box>

                        ))}

                    </Box>

                    {/* UPLOAD SUMMARY AND BUTTONS */}

                    <Box
                        sx={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: 2,
                            mt: 2
                        }}
                    >

                        <Box>

                            <Typography
                                sx={{
                                    fontSize: 13,
                                    fontWeight: 600,
                                    color: "#10243e"
                                }}
                            >
                                {uploadedCount} of {files.length}
                                {" "}uploaded
                            </Typography>

                            <Typography
                                sx={{
                                    fontSize: 11,
                                    color: "#64748b",
                                    mt: 0.5
                                }}
                            >
                                {pendingCount} pending
                                {" · "}
                                {activeCount} uploading
                                {" · "}
                                {failedCount} need attention
                            </Typography>

                        </Box>

                        <Box
                            sx={{
                                display: "flex",
                                gap: 1
                            }}
                        >

                            {uploading && (

                                <Button
                                    variant="outlined"
                                    color="error"
                                    onClick={cancelUploads}
                                    sx={{
                                        textTransform: "none"
                                    }}
                                >
                                    Cancel Uploads
                                </Button>

                            )}

                            <Button
                                variant="contained"
                                startIcon={
                                    <CloudUploadRoundedIcon />
                                }
                                disabled={
                                    uploading ||
                                    pendingCount === 0
                                }
                                onClick={handleUploadAll}
                                sx={{
                                    textTransform: "none",
                                    borderRadius: "9px",
                                    fontWeight: 600,
                                    px: 2.5
                                }}
                            >

                                {uploading
                                    ? "Uploading..."
                                    : `Upload All (${pendingCount})`}

                            </Button>

                        </Box>

                    </Box>

                    {!uploading &&
                        uploadedCount === files.length && (

                            <Alert
                                severity="success"
                                sx={{
                                    mt: 2,
                                    fontSize: 12
                                }}
                            >
                                All selected documents uploaded
                                successfully.
                            </Alert>

                        )}

                </Box>

            )}


            {/* SUCCESSFULLY UPLOADED DOCUMENTS */}

            <Box
                sx={{
                    mt: 2.5,
                    pt: 2,
                    borderTop: "1px solid #dce4f0"
                }}
            >

                <Box
                    sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 2,
                        mb: 2
                    }}
                >
                    <Typography
                        sx={{
                            fontSize: 14,
                            fontWeight: 700,
                            color: "#10243e"
                        }}
                    >
                        Uploaded Documents
                    </Typography>

                    <Box
                        sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 1.5
                        }}
                    >
                        <TextField
                            type="date"
                            label="Select Date"
                            size="small"
                            value={documentsDate}
                            onChange={(event) => {
                                setDocumentsDate(
                                    event.target.value || getTodayIST()
                                );
                                setDocumentsPage(1);
                            }}
                            InputLabelProps={{
                                shrink: true
                            }}
                            inputProps={{
                                max: getTodayIST()
                            }}
                            sx={{
                                width: 180
                            }}
                        />
                    </Box>
                </Box>

                {documentsLoading ? (

                    <LinearProgress
                        sx={{
                            height: 4,
                            borderRadius: 5
                        }}
                    />

                ) : documentsError ? (

                    <Alert
                        severity="error"
                        action={
                            <Button
                                size="small"
                                color="inherit"
                                onClick={() =>
                                    setDocumentsReload(
                                        previous => previous + 1
                                    )
                                }
                            >
                                Retry
                            </Button>
                        }
                    >
                        {documentsError}
                    </Alert>

                ) : uploadedDocuments.length === 0 ? (

                    <Typography
                        sx={{
                            fontSize: 12,
                            color: "#64748b",
                            py: 1
                        }}
                    >
                        No documents uploaded on the selected date.
                    </Typography>

                ) : (
                    <Box
                        sx={{
                            maxHeight: 250,
                            overflowY: "auto",
                            scrollbarWidth: "none",
                            msOverflowStyle: "none",

                            "&::-webkit-scrollbar": {
                                display: "none"
                            }
                        }}
                    >

                        {uploadedDocuments.map(document => (

                            <Box
                                key={document.documentId}
                                sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 1.5,
                                    px: 1.5,
                                    py: 1.2,
                                    mb: 0.8,
                                    border: "1px solid #e2e8f0",
                                    borderRadius: "8px",
                                    background:
                                        "rgba(255,255,255,0.45)"
                                }}
                            >

                                <DescriptionRoundedIcon
                                    sx={{
                                        fontSize: 22,
                                        color: "#64748b"
                                    }}
                                />

                                <Typography
                                    noWrap
                                    title={document.originalName}
                                    sx={{
                                        flex: 1,
                                        minWidth: 0,
                                        fontSize: 13,
                                        fontWeight: 500,
                                        color: "#10243e"
                                    }}
                                >
                                    {document.originalName}
                                </Typography>

                                <CheckCircleRoundedIcon
                                    sx={{
                                        fontSize: 19,
                                        color: "#16a34a"
                                    }}
                                />

                                <Typography
                                    sx={{
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: "#16a34a"
                                    }}
                                >
                                    Uploaded
                                </Typography>

                            </Box>

                        ))}

                    </Box>

                )}

                {!documentsLoading &&
                    !documentsError &&
                    (documentsPage > 1 || documentsHasMore) && (

                        <Box
                            sx={{
                                display: "flex",
                                justifyContent: "flex-end",
                                alignItems: "center",
                                gap: 1,
                                mt: 1
                            }}
                        >

                            <Button
                                size="small"
                                disabled={documentsPage === 1}
                                onClick={() =>
                                    setDocumentsPage(
                                        previous => previous - 1
                                    )
                                }
                                sx={{ textTransform: "none" }}
                            >
                                Previous
                            </Button>

                            <Typography sx={{ fontSize: 12 }}>
                                Page {documentsPage}
                            </Typography>

                            <Button
                                size="small"
                                disabled={!documentsHasMore}
                                onClick={() =>
                                    setDocumentsPage(
                                        previous => previous + 1
                                    )
                                }
                                sx={{ textTransform: "none" }}
                            >
                                Next
                            </Button>

                        </Box>

                    )}

            </Box>


        </Paper>

    );

}

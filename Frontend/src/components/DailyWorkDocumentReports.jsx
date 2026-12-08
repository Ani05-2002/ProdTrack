
import { useEffect, useRef, useState } from "react";

import {
    Box,
    Paper,
    Typography,
    Button,
    TextField,
    Alert,
    LinearProgress,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow
} from "@mui/material";

import DescriptionRoundedIcon from
    "@mui/icons-material/DescriptionRounded";

import RefreshRoundedIcon from
    "@mui/icons-material/RefreshRounded";

import SearchRoundedIcon from
    "@mui/icons-material/SearchRounded";

import apiRequest from "../lib/api.js";

import FileDownloadRoundedIcon from
    "@mui/icons-material/FileDownloadRounded";

import {
    downloadDailyWorkDocument,
    downloadAllDailyWorkDocuments
} from "../lib/dailyWorkDocumentDownload.js";

// ======================================================
// CONFIGURATION
// ======================================================

const PAGE_SIZE = 10;

const todayIST = () =>
    new Date(Date.now() + 330 * 60000)
        .toISOString()
        .slice(0, 10);

const glassSx = {
    background: "rgba(255,255,255,0.75)",
    backdropFilter: "blur(16px)",
    border: "1px solid rgba(255,255,255,0.65)",
    borderRadius: "16px",
    boxShadow: "0 8px 24px rgba(15,23,42,0.06)"
};

const buttonSx = {
    textTransform: "none",
    borderRadius: "9px",
    fontWeight: 600
};

// ======================================================
// FORMAT FILE SIZE
// ======================================================

const formatFileSize = (bytes) => {

    const size = Number(bytes || 0);

    if (size < 1024) {
        return `${size} B`;
    }

    if (size < 1024 * 1024) {
        return `${(size / 1024).toFixed(1)} KB`;
    }

    return `${(size / (1024 * 1024)).toFixed(2)} MB`;

};

// ======================================================
// FORMAT DATE AND TIME IN IST
// ======================================================

const formatDateTime = (value) => {

    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "—";
    }

    return date.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
    });

};

// ======================================================
// MANAGEMENT DOCUMENT REPORTS
// ======================================================

export default function DailyWorkDocumentReports() {

    const [date, setDate] = useState(todayIST);

    const [search, setSearch] = useState("");

    const [filters, setFilters] = useState(() => ({
        date: todayIST(),
        search: ""
    }));

    const [documents, setDocuments] = useState([]);

    const [page, setPage] = useState(1);

    const [hasMore, setHasMore] = useState(false);

    const [loading, setLoading] = useState(true);

    const [error, setError] = useState("");

    const [reload, setReload] = useState(0);

    const [downloading, setDownloading] = useState(null);

    const [downloadError, setDownloadError] = useState("");

    const [downloadMessage, setDownloadMessage] = useState("");

    const downloadControllerRef = useRef(null);

    useEffect(() => {

        return () => {

            downloadControllerRef.current?.abort();

        };

    }, []);

    // ==================================================
    // LOAD DOCUMENT METADATA
    // ==================================================

    useEffect(() => {

        let cancelled = false;

        const loadDocuments = async () => {

            setLoading(true);

            setError("");

            setDocuments([]);

            setHasMore(false);

            try {

                const params = new URLSearchParams({
                    page: String(page),
                    pageSize: String(PAGE_SIZE)
                });

                if (filters.date) {

                    params.set(
                        "date",
                        filters.date
                    );

                }

                if (filters.search) {

                    params.set(
                        "search",
                        filters.search
                    );

                }

                const response = await apiRequest(
                    `/daily-work-documents?${params.toString()}`
                );

                if (!response.success) {

                    throw new Error(
                        response.message ||
                        "Unable to load documents."
                    );

                }

                if (cancelled) return;

                setDocuments(
                    response.documents || []
                );

                setHasMore(
                    Boolean(response.hasMore)
                );

            } catch (error) {

                if (cancelled) return;

                setError(
                    error.message ||
                    "Unable to load documents."
                );

            } finally {

                if (!cancelled) {

                    setLoading(false);

                }

            }

        };

        loadDocuments();

        return () => {

            cancelled = true;

        };

    }, [filters, page, reload]);

    // ==================================================
    // APPLY FILTERS
    // ==================================================

    const applyFilters = (event) => {

        event.preventDefault();

        setLoading(true);

        setPage(1);

        setFilters({
            date,
            search: search.trim()
        });

    };

    // ==================================================
    // RESET FILTERS
    // ==================================================

    const resetFilters = () => {

        const currentDate = todayIST();

        setDate(currentDate);

        setSearch("");

        setPage(1);

        setLoading(true);

        setFilters({
            date: currentDate,
            search: ""
        });

    };

    // ==================================================
    // REFRESH DOCUMENTS
    // ==================================================
    const refreshDocuments = () => {

        setLoading(true);

        setPage(1);

        setFilters({
            date,
            search: search.trim()
        });

        setReload(previous => previous + 1);

    };
 // ======================================================
    // HANDLE DOCUMENT DOWNLOADS
    // ======================================================

    const handleDownload = async (document = null) => {

        if (downloadControllerRef.current) return;

        const controller = new AbortController();

        downloadControllerRef.current = controller;

        setDownloading(
            document
                ? document.documentId
                : "all"
        );

        setDownloadError("");

        setDownloadMessage("");

        try {

            if (document) {

                await downloadDailyWorkDocument({

                    documentId: document.documentId,

                    originalName: document.originalName,

                    signal: controller.signal

                });

            } else {

                await downloadAllDailyWorkDocuments({

                    filters,

                    signal: controller.signal

                });

            }

            setDownloadMessage(

                document

                    ? `${document.originalName} downloaded successfully.`

                    : "ZIP downloaded successfully."

            );

        } catch (error) {

            if (
                error.name !== "AbortError" &&
                !controller.signal.aborted
            ) {

                setDownloadError(
                    error.message ||
                    "Unable to download documents."
                );

            }

        } finally {

            downloadControllerRef.current = null;

            setDownloading(null);

        }

    };

    const cancelDownload = () => {

        downloadControllerRef.current?.abort();

    };

    // ==================================================
    // USER INTERFACE
    // ==================================================

    return (

        <Box
            sx={{
                width: "100%",
                minWidth: 0,
                pb: 3
            }}
        >

            {/* PAGE HEADER */}

            <Typography
                sx={{
                    fontSize: 24,
                    fontWeight: 800,
                    color: "#10243e"
                }}
            >
                Daily Work Documents
            </Typography>

            <Typography
                sx={{
                    fontSize: 13,
                    color: "#64748b",
                    mb: 2.5,
                    mt: 0.5
                }}
            >
                View documents you are authorized to access.
                Documents are available for 7 days.
            </Typography>

            {/* DOCUMENT FILTERS */}

            <Paper
                elevation={0}
                sx={{
                    ...glassSx,
                    p: 2.5,
                    mb: 2.5
                }}
            >

                <Box
                    component="form"
                    onSubmit={applyFilters}
                    sx={{
                        display: "grid",
                        gridTemplateColumns: {
                            xs: "1fr",
                            md: "2fr 1fr auto auto auto"
                        },
                        alignItems: "center",
                        gap: 2
                    }}
                >

                    <TextField
                        size="small"
                        fullWidth
                        label="Search Employee / Document"
                        placeholder="Name, employee code or filename"
                        value={search}
                        inputProps={{ maxLength: 150 }}
                        onChange={event =>
                            setSearch(event.target.value)
                        }
                    />

                    <TextField
                        size="small"
                        fullWidth
                        type="date"
                        label="Upload Date"
                        value={date}
                        InputLabelProps={{
                            shrink: true
                        }}
                        inputProps={{
                            max: todayIST()
                        }}
                        onChange={event => {

                            const selectedDate = event.target.value;

                            setDate(selectedDate);

                            setPage(1);

                            setLoading(true);

                            setFilters(previous => ({
                                ...previous,
                                date: selectedDate,
                                search: search.trim()
                            }));

                        }}
                        sx={{
                            "& input": {
                                colorScheme: "light"
                            }
                        }}
                    />

                    <Button
                        type="submit"
                        variant="contained"
                        startIcon={<SearchRoundedIcon />}
                        disabled={loading}
                        sx={buttonSx}
                    >
                        Search
                    </Button>

                    <Button
                        variant="outlined"
                        onClick={resetFilters}
                        disabled={loading}
                        sx={buttonSx}
                    >
                        Reset
                    </Button>

                    <Button
                        variant="outlined"
                        startIcon={<RefreshRoundedIcon />}
                        disabled={loading}
                        onClick={refreshDocuments}
                        sx={buttonSx}
                    >
                        Refresh
                    </Button>

                </Box>

                <Typography
                    sx={{
                        mt: 1.5,
                        fontSize: 12,
                        color: "#64748b"
                    }}
                >
                    Clear the upload date to view documents
                    from all available dates.
                </Typography>

            </Paper>

            {/* DOCUMENT TABLE */}

            <Paper
                elevation={0}
                sx={{
                    ...glassSx,
                    p: 2.5,
                    minWidth: 0
                }}
            >

                <Box
                    sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 2,
                        mb: 2
                    }}
                >

                    <Typography
                        sx={{
                            fontSize: 17,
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
                            flexWrap: "wrap",
                            gap: 1.5
                        }}
                    >

                        <Typography
                            sx={{
                                fontSize: 12,
                                color: "#64748b"
                            }}
                        >
                            {loading
                                ? "Loading..."
                                : `${documents.length} documents on this page`}
                        </Typography>

                        {downloading && (

                            <Button
                                variant="outlined"
                                color="error"
                                onClick={cancelDownload}
                                sx={buttonSx}
                            >
                                Cancel Download
                            </Button>

                        )}

                        <Button
                            variant="contained"
                            startIcon={<FileDownloadRoundedIcon />}
                            disabled={
                                loading ||
                                Boolean(error) ||
                                Boolean(downloading) ||
                                documents.length === 0
                            }
                            onClick={() => handleDownload()}
                            sx={buttonSx}
                        >
                            {downloading === "all"
                                ? "Downloading ZIP..."
                                : "Download All (ZIP)"}
                        </Button>

                    </Box>

                </Box>

                {downloading && (

                    <LinearProgress sx={{ mb: 2 }} />

                )}

                {downloadError && (

                    <Alert
                        severity="error"
                        sx={{ mb: 2 }}
                        onClose={() => setDownloadError("")}
                    >
                        {downloadError}
                    </Alert>

                )}

                {downloadMessage && (

                    <Alert
                        severity="success"
                        sx={{ mb: 2 }}
                        onClose={() => setDownloadMessage("")}
                    >
                        {downloadMessage}
                    </Alert>

                )}
                {loading && (

                    <LinearProgress sx={{ mb: 2 }} />

                )}

                {error && (

                    <Alert
                        severity="error"
                        sx={{ mb: 2 }}
                    >
                        {error}
                    </Alert>

                )}

                {!loading && !error && (

                    <TableContainer
                        sx={{
                            border: "1px solid #dce4f0",
                            borderRadius: "10px"
                        }}
                    >

                        <Table
                            size="small"
                            sx={{ minWidth: 950 }}
                        >

                            <TableHead>

                                <TableRow
                                    sx={{
                                        background: "#e7eefb"
                                    }}
                                >

                                    {[
                                        "Sr. No.",
                                        "Employee Code",
                                        "Employee Name",
                                        "Document Name",
                                        "File Size",
                                        "Uploaded At",
                                        "Expires At",
                                        "Action"
                                    ].map(heading => (

                                        <TableCell
                                            key={heading}
                                            sx={{
                                                fontWeight: 700,
                                                color: "#10243e",
                                                whiteSpace: "nowrap",
                                                py: 1.6
                                            }}
                                        >
                                            {heading}
                                        </TableCell>

                                    ))}

                                </TableRow>

                            </TableHead>

                            <TableBody>

                                {documents.length === 0 ? (

                                    <TableRow>

                                        <TableCell
                                            colSpan={8}
                                            align="center"
                                            sx={{
                                                py: 5,
                                                color: "#64748b"
                                            }}
                                        >
                                            No uploaded documents found.
                                        </TableCell>

                                    </TableRow>

                                ) : (

                                    documents.map(
                                        (document, index) => (

                                            <TableRow
                                                hover
                                                key={
                                                    document.documentId
                                                }
                                                sx={{
                                                    "& td": {
                                                        borderBottom:
                                                            "1px solid #dce4f0",
                                                        py: 1.5
                                                    }
                                                }}
                                            >

                                                <TableCell>
                                                    {(page - 1) *
                                                        PAGE_SIZE +
                                                        index + 1}
                                                </TableCell>

                                                <TableCell>
                                                    {document.employeeCode || "—"}
                                                </TableCell>

                                                <TableCell
                                                    sx={{
                                                        fontWeight: 600,
                                                        whiteSpace: "nowrap"
                                                    }}
                                                >
                                                    {document.employeeName}
                                                </TableCell>

                                                <TableCell>

                                                    <Box
                                                        sx={{
                                                            display: "flex",
                                                            alignItems: "center",
                                                            gap: 1
                                                        }}
                                                    >

                                                        <DescriptionRoundedIcon
                                                            sx={{
                                                                color: "#3169e8",
                                                                fontSize: 21
                                                            }}
                                                        />

                                                        <Typography
                                                            title={
                                                                document.originalName
                                                            }
                                                            sx={{
                                                                fontSize: 13,
                                                                overflowWrap:
                                                                    "anywhere"
                                                            }}
                                                        >
                                                            {document.originalName}
                                                        </Typography>

                                                    </Box>

                                                </TableCell>

                                                <TableCell
                                                    sx={{
                                                        whiteSpace: "nowrap"
                                                    }}
                                                >
                                                    {formatFileSize(
                                                        document.fileSize
                                                    )}
                                                </TableCell>

                                                <TableCell
                                                    sx={{
                                                        whiteSpace: "nowrap"
                                                    }}
                                                >
                                                    {formatDateTime(
                                                        document.uploadedAtUtc
                                                    )}
                                                </TableCell>
                                                <TableCell align="center">

                                                    <Button
                                                        size="small"
                                                        variant="outlined"
                                                        startIcon={<FileDownloadRoundedIcon />}
                                                        disabled={Boolean(downloading)}
                                                        onClick={() =>
                                                            handleDownload(document)
                                                        }
                                                        sx={{
                                                            ...buttonSx,
                                                            whiteSpace: "nowrap"
                                                        }}
                                                    >
                                                        {downloading === document.documentId
                                                            ? "Downloading..."
                                                            : "Download"}
                                                    </Button>

                                                </TableCell>

                                                <TableCell
                                                    sx={{
                                                        whiteSpace: "nowrap"
                                                    }}
                                                >
                                                    {formatDateTime(
                                                        document.expiresAtUtc
                                                    )}
                                                </TableCell>

                                            </TableRow>

                                        )
                                    )

                                )}

                            </TableBody>

                        </Table>

                    </TableContainer>

                )}

                {/* PAGINATION */}

                {!error && (page > 1 || hasMore) && (

                    <Box
                        sx={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "flex-end",
                            gap: 1.5,
                            mt: 2
                        }}
                    >

                        <Button
                            size="small"
                            variant="outlined"
                            disabled={loading || page === 1}
                            onClick={() => {
                                setLoading(true);
                                setPage(previous => previous - 1);
                            }}
                            sx={buttonSx}
                        >
                            Previous
                        </Button>

                        <Typography sx={{ fontSize: 13 }}>
                            Page {page}
                        </Typography>

                        <Button
                            size="small"
                            variant="outlined"
                            disabled={loading || !hasMore}
                            onClick={() => {
                                setLoading(true);
                                setPage(previous => previous + 1);
                            }}
                            sx={buttonSx}
                        >
                            Next
                        </Button>

                    </Box>

                )}

            </Paper>

        </Box>

    );

}

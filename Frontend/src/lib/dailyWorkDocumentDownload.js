import {
    API_URL,
    handleApiError
} from "./api.js";

// ======================================================
// AUTHENTICATED STREAMING DOWNLOAD
// ======================================================

const downloadToDisk = async ({
    endpoint,
    filename,
    signal
}) => {

    const token =
        localStorage.getItem("prodtrackToken") ||
        sessionStorage.getItem("prodtrackToken");
    // ==============================================
    // AUTHENTICATION AND OFFICE NETWORK RESTRICTION
    // ==============================================

    if (
        response.status === 401 ||
        response.status === 403
    ) {

        throw handleApiError(
            response,
            data,
            token,
            endpoint
        );

    }
    // Avoid loading large files into browser memory.

    if (
        typeof window.showSaveFilePicker !== "function"
    ) {

        throw new Error(
            "Please use a supported version of Chrome or Microsoft Edge to download documents."
        );

    }

    // Open the Save As dialog directly from
    // the user's button click.

    const fileHandle = await window.showSaveFilePicker({

        suggestedName: filename

    });

    signal?.throwIfAborted();

    const currentToken =
        localStorage.getItem("prodtrackToken") ||
        sessionStorage.getItem("prodtrackToken");

    if (currentToken !== token) {

        throw new Error(
            "Your login session has changed."
        );

    }

    let response;

    try {

        response = await fetch(
            `${API_URL}${endpoint}`,
            {
                method: "GET",

                headers: {
                    Authorization: `Bearer ${token}`
                },

                cache: "no-store",

                signal
            }
        );

        // ==============================================
        // HANDLE SERVER ERRORS
        // ==============================================

        if (!response.ok) {

            let data = null;

            try {

                data = await response.json();

            } catch {

                // Server may return a non-JSON error.

            }

            if (response.status === 401) {

                throw new Error(
                    "Session expired. Please login again."
                );

            }
            // ==============================================
            // AUTHENTICATION AND OFFICE NETWORK RESTRICTION
            // ==============================================

            if (
                response.status === 401 ||
                response.status === 403
            ) {

                throw handleApiError(
                    response,
                    data,
                    token,
                    endpoint
                );

            }

            if (response.status === 404) {

                throw new Error(
                    data?.message ||
                    "Documents are unavailable or expired."
                );

            }

            if (response.status === 429) {

                throw new Error(
                    data?.message ||
                    "Another download is currently in progress."
                );

            }

            throw new Error(
                data?.message ||
                `Download failed. HTTP ${response.status}`
            );

        }

        // ==============================================
        // VALIDATE DOWNLOAD RESPONSE
        // ==============================================

        const disposition =
            response.headers.get(
                "Content-Disposition"
            );

        if (
            !disposition ||
            !/^attachment\b/i.test(disposition)
        ) {

            throw new Error(
                "Invalid document download response."
            );

        }

        if (!response.body) {

            throw new Error(
                "Download stream is unavailable."
            );

        }

        signal?.throwIfAborted();

        // ==============================================
        // STREAM DIRECTLY TO THE SELECTED FILE
        // ==============================================

        const writable =
            await fileHandle.createWritable();

        await response.body.pipeTo(
            writable,
            {
                signal
            }
        );

        return {
            success: true,
            filename
        };

    } catch (error) {

        if (
            response?.body &&
            !response.body.locked
        ) {

            await response.body.cancel()
                .catch(() => { });

        }

        throw error;

    }

};

// ======================================================
// DOWNLOAD INDIVIDUAL DOCUMENT
// ======================================================

export const downloadDailyWorkDocument = ({
    documentId,
    originalName,
    signal
}) => {

    return downloadToDisk({

        endpoint:
            `/daily-work-documents/${encodeURIComponent(documentId)}/download`,

        filename: originalName,

        signal

    });

};

// ======================================================
// DOWNLOAD ALL FILTERED DOCUMENTS AS ZIP
// ======================================================

export const downloadAllDailyWorkDocuments = ({
    filters = {},
    signal
} = {}) => {

    const params = new URLSearchParams();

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

    if (filters.userId) {

        params.set(
            "userId",
            filters.userId
        );

    }

    const query = params.toString();

    const filename = filters.date

        ? `Daily_Work_Documents_${filters.date}.zip`

        : "Daily_Work_Documents.zip";

    return downloadToDisk({

        endpoint:
            `/daily-work-documents/download-all${query ? `?${query}` : ""}`,

        filename,

        signal

    });

};

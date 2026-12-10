
import {
    API_URL,
    handleApiError
} from "./api.js";

const MAX_FILE_SIZE = 200 * 1024 * 1024;

// Allow slow uploads, but stop if there is
// no progress for five minutes.

const INACTIVITY_TIMEOUT = 5 * 60 * 1000;

// ======================================================
// GET AUTHENTICATION TOKEN
// ======================================================

const getToken = () => {

    return (
        localStorage.getItem("prodtrackToken") ||
        sessionStorage.getItem("prodtrackToken")
    );

};

// ======================================================
// UPLOAD INDIVIDUAL DOCUMENT
// ======================================================

export const uploadDailyWorkDocument = (
    file,
    {
        onProgress,
        signal
    } = {}
) => {

    return new Promise((resolve, reject) => {

        const token = getToken();

        if (!token) {

            reject(
                new Error("Please login again.")
            );

            return;

        }

        if (!file || file.size === 0) {

            reject(
                new Error("Please select a valid file.")
            );

            return;

        }

        if (file.size > MAX_FILE_SIZE) {

            reject(
                new Error(
                    "Maximum file size is 200 MB."
                )
            );

            return;

        }

        if (signal?.aborted) {

            reject(
                new Error("Upload cancelled.")
            );

            return;

        }

        const xhr = new XMLHttpRequest();

        const formData = new FormData();

        formData.append(
            "file",
            file,
            file.name
        );

        let inactivityTimer = null;

        let settled = false;

        let abortMessage = "Upload cancelled.";

        // ==============================================
        // CLEANUP
        // ==============================================

        const cleanup = () => {

            clearTimeout(inactivityTimer);

            signal?.removeEventListener(
                "abort",
                cancelUpload
            );

        };

        const succeed = (data) => {

            if (settled) return;

            settled = true;

            cleanup();

            resolve(data);

        };

        const fail = (message, status = 0) => {

            if (settled) return;

            settled = true;

            cleanup();

            const error = message instanceof Error
                ? message
                : new Error(message);

            error.status = error.status || status;

            reject(error);

        };

        // ==============================================
        // CANCEL UPLOAD
        // ==============================================

        const cancelUpload = () => {

            abortMessage = "Upload cancelled.";

            xhr.abort();

        };

        // ==============================================
        // INACTIVITY PROTECTION
        // ==============================================

        const resetInactivityTimer = () => {

            clearTimeout(inactivityTimer);

            inactivityTimer = setTimeout(() => {

                abortMessage =
                    "Upload timed out. Check uploaded documents before retrying.";

                xhr.abort();

            }, INACTIVITY_TIMEOUT);

        };

        // ==============================================
        // UPLOAD PROGRESS
        // ==============================================

        xhr.upload.onprogress = (event) => {

            resetInactivityTimer();

            if (event.lengthComputable) {

                const progress = Math.min(
                    99,
                    Math.round(
                        (event.loaded / event.total) * 100
                    )
                );

                onProgress?.(progress);

            }

        };

        // File transferred. Wait for server validation.

        xhr.upload.onload = () => {

            resetInactivityTimer();

            onProgress?.(99);

        };

        // ==============================================
        // HANDLE SERVER RESPONSE
        // ==============================================

        xhr.onload = () => {

            let data;

            try {

                data = JSON.parse(xhr.responseText);

            } catch {

                data = null;

            }

            if (
                xhr.status === 201 &&
                data?.success === true &&
                data?.document?.documentId
            ) {

                onProgress?.(100);

                succeed(data);

                return;

            }

            // ==============================================
            // AUTHENTICATION AND OFFICE NETWORK RESTRICTION
            // ==============================================

            if (
                xhr.status === 401 ||
                xhr.status === 403
            ) {

                if (settled) return;

                const error = handleApiError(
                    { status: xhr.status },
                    data,
                    token,
                    "/daily-work-documents/upload"
                );

                fail(error, xhr.status);

                return;

            }

            if (xhr.status === 429) {

                fail(
                    data?.message ||
                    "Upload server is busy. Please try again.",
                    429
                );

                return;

            }

            if (xhr.status === 413) {

                fail(
                    "The file exceeds the allowed upload size.",
                    413
                );

                return;

            }

            if (xhr.status === 507) {

                fail(
                    "Server storage is currently full.",
                    507
                );

                return;

            }

            if ([502, 503, 504].includes(xhr.status)) {

                fail(
                    "Upload server is temporarily unavailable. Check uploaded documents before retrying.",
                    xhr.status
                );

                return;

            }

            fail(
                data?.message ||
                `Upload failed. HTTP ${xhr.status}`,
                xhr.status
            );

        };

        // ==============================================
        // NETWORK ERROR
        // ==============================================

        xhr.onerror = () => {

            fail(
                "Network error. Check uploaded documents before retrying."
            );

        };

        xhr.onabort = () => {

            fail(abortMessage);

        };

        // ==============================================
        // SEND REQUEST
        // ==============================================

        try {

            xhr.open(
                "POST",
                `${API_URL}/daily-work-documents/upload`
            );

            xhr.setRequestHeader(
                "Authorization",
                `Bearer ${token}`
            );

            // Do not manually set Content-Type.
            // The browser handles multipart boundaries.

            signal?.addEventListener(
                "abort",
                cancelUpload,
                { once: true }
            );

            resetInactivityTimer();

            xhr.send(formData);

        } catch (error) {

            fail(
                error.message ||
                "Unable to start upload."
            );

        }

    });

};

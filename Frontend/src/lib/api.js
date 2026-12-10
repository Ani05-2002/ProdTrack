const API_URL = (
  import.meta.env.VITE_API_URL || "https://api.prod.kavyaconsultancy.com/api"
).replace(/\/+$/, "");
const AUTH_EVENT = "prodtrack:unauthorized";
const NETWORK_ACCESS_EVENT = "prodtrack:network-access-denied";

const getToken = () =>
  localStorage.getItem("prodtrackToken") ||
  sessionStorage.getItem("prodtrackToken");

const clearAuthStorage = () => {
  localStorage.removeItem("prodtrackToken");
  localStorage.removeItem("prodtrackUser");
  localStorage.removeItem("prodtrackSessionTimeout");
  sessionStorage.removeItem("prodtrackToken");
  sessionStorage.removeItem("prodtrackUser");
  sessionStorage.removeItem("prodtrackSessionTimeout");
};

const readResponseBody = async (response) => {
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    return response.json().catch(() => ({}));
  }

  const text = await response.text().catch(() => "");
  return { raw: text };
};

const statusHint = (status) => {
  if (status === 502) {
    return "Bad gateway — CWP reverse proxy cannot reach the Node app. Check the Node.js Selector / Passenger app and the proxy port.";
  }

  if (status === 503) {
    return "Backend is not running (HTTP 503). In CWP: start the Node app, confirm Passenger/startup file is backend/index.js, and read backend/logs/app-error.log.";
  }

  if (status === 504) {
    return "Gateway timeout — the Node app did not answer in time. Check CWP Node logs and MySQL.";
  }

  return "";
};

const buildErrorMessage = (response, data) => {
  if (data?.error?.hint) {
    return `${data.message || "Request failed"} (${data.error.code}: ${data.error.hint})`;
  }

  if (data?.message) {
    return data.message;
  }

  const hint = statusHint(response.status);
  if (hint) {
    return hint;
  }

  if (data?.raw && /service unavailable/i.test(data.raw)) {
    return statusHint(503);
  }

  return `API request failed (HTTP ${response.status})`;
};

// ======================================================
// HANDLE AUTHENTICATION AND NETWORK ACCESS ERRORS
// ======================================================

export const handleApiError = (response, data, token, endpoint) => {

  const error = new Error(
    buildErrorMessage(response, data)
  );

  error.status = response.status;
  error.code = data?.code;

  // Ignore session events from outdated requests.
  const currentToken = getToken();

  const isCurrentSession =
    currentToken === token;

  // Office network access restriction.

  if (
    response.status === 403 &&
    data?.code === "NETWORK_ACCESS_DENIED"
  ) {
    if (
      isCurrentSession &&
      (token || endpoint === "/auth/login")
    ) {
      clearAuthStorage();

      window.dispatchEvent(
        new Event(NETWORK_ACCESS_EVENT)
      );
    }

    return error;
  }

  // Preserve existing expired session handling.

  if (
    response.status === 401 &&
    token &&
    isCurrentSession
  ) {
    clearAuthStorage();

    window.dispatchEvent(
      new Event(AUTH_EVENT)
    );
  }

  return error;
};

export const apiRequest = async (endpoint, options = {}) => {
  const token = getToken();
  const isFormData = options.body instanceof FormData;
  const { timeoutMs: timeoutOverride, signal, headers, ...fetchOptions } = options;
  const controller = new AbortController();
  const timeoutMs = Number(timeoutOverride || 30000);
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const requestedMethod = String(fetchOptions.method || "GET").toUpperCase();
  const proxyBlockedMethods = new Set(["PUT", "PATCH", "DELETE"]);
  const sendAsPost = proxyBlockedMethods.has(requestedMethod);

  let response;

  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      ...fetchOptions,
      method: sendAsPost ? "POST" : requestedMethod,
      signal: signal || controller.signal,
      headers: {
        ...(!isFormData ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(sendAsPost ? { "X-HTTP-Method-Override": requestedMethod } : {}),
        ...headers,
      },
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(
        `API request timed out after ${timeoutMs / 1000}s. The CWP Node app may be down or overloaded.`
      );
    }

    throw new Error(
      `Cannot reach API at ${API_URL}. Check VITE_API_URL, HTTPS/CORS, and that the Node app is running.`
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const data = await readResponseBody(response);

  if (!response.ok) {
    throw handleApiError(
      response,
      data,
      token,
      endpoint
    );
  }

  return data;
};


export const apiDownload = async (endpoint) => {
  const token = getToken();

  const controller = new AbortController();

  const timeoutId = setTimeout(
    () => controller.abort(),
    30000
  );

  try {
    const response = await fetch(
      `${API_URL}${endpoint}`,
      {
        signal: controller.signal,
        headers: token
          ? { Authorization: `Bearer ${token}` }
          : {},
      }
    );

    if (!response.ok) {
  const data = await readResponseBody(response);

  throw handleApiError(
    response,
    data,
    token,
    endpoint
  );
}

    // Return the authenticated file as a Blob.
    return await response.blob();

  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(
        "File download timed out. Please try again."
      );
    }

    if (error instanceof TypeError) {
      throw new Error(
        `Cannot reach API at ${API_URL}. Check that the Node app is running.`
      );
    }

    throw error;

  } finally {
    clearTimeout(timeoutId);
  }
};

export {
  API_URL,
  AUTH_EVENT,
  NETWORK_ACCESS_EVENT
};

export default apiRequest;

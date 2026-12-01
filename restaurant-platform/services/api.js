const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api/v1";

export function getStoredBranchId() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("tableos_branch_id");
}

let refreshPromise = null;

async function attemptSessionRefresh() {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include"
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function apiRequest(path, options = {}, _retried = false) {
  const branchId = options.branchId || getStoredBranchId();

  const headers = {
    ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
    ...(branchId ? { "X-Branch-Id": branchId } : {}),
    ...(options.headers || {})
  };

  const response = await fetch(`${API_BASE}${path}`, {
    method: options.method || "GET",
    credentials: "include",
    headers,
    body:
      options.body instanceof FormData
        ? options.body
        : options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined
  });

  if (
    response.status === 401 &&
    !_retried &&
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/register") &&
    !path.startsWith("/auth/refresh")
  ) {
    const refreshed = await attemptSessionRefresh();
    if (refreshed) {
      return apiRequest(path, options, true);
    }
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok || !payload?.success) {
    const message = payload?.error?.message || `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.code = payload?.error?.code;
    throw error;
  }

  return payload.data;
}

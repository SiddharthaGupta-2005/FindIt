export class ApiError extends Error {
  constructor(status, message, code = null, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const TRANSIENT_GATEWAY_STATUSES = new Set([502, 503, 504]);
const SLOW_REQUEST_DELAY_MS = 4500;
let activeWakingCount = 0;

function emitServerStatus(detail) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return;
  }
  window.dispatchEvent(new CustomEvent('findit:server-status', { detail }));
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        reject(signal.reason || new DOMException('Aborted', 'AbortError'));
        return;
      }
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(signal.reason || new DOMException('Aborted', 'AbortError'));
        },
        { once: true }
      );
    }
  });
}

export async function apiRequest(
  path,
  { method = 'GET', body, isFormData = false, signal, retries, retryDelayMs = 1500 } = {}
) {
  const base = import.meta.env.VITE_API_BASE_URL || '';
  const headers = {};
  let payload;

  if (body !== undefined) {
    if (isFormData) {
      payload = body;
    } else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }

  const isGet = method.toUpperCase() === 'GET';
  const maxRetries =
    typeof retries === 'number'
      ? retries
      : isGet
        ? 2
        : 0;

  let response;
  let emittedWaking = false;
  let delayTimer = null;

  function markWaking(detail) {
    if (!emittedWaking) {
      emittedWaking = true;
      activeWakingCount += 1;
    }
    emitServerStatus({ waking: true, ...detail });
  }

  try {
    if (typeof window !== 'undefined') {
      delayTimer = setTimeout(() => {
        delayTimer = null;
        if (signal?.aborted) return;
        markWaking({ delayed: true });
      }, SLOW_REQUEST_DELAY_MS);
    }

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      response = await fetch(`${base}${path}`, {
        method,
        headers,
        body: payload,
        credentials: 'include',
        signal,
      });

      if (
        !TRANSIENT_GATEWAY_STATUSES.has(response.status) ||
        attempt === maxRetries
      ) {
        break;
      }

      if (isGet) {
        if (delayTimer !== null) {
          clearTimeout(delayTimer);
          delayTimer = null;
        }
        markWaking({ attempt: attempt + 1, maxRetries });
      }

      await wait(retryDelayMs * (attempt + 1), signal);
    }
  } finally {
    if (delayTimer !== null) {
      clearTimeout(delayTimer);
      delayTimer = null;
    }
    if (emittedWaking) {
      activeWakingCount = Math.max(0, activeWakingCount - 1);
      if (activeWakingCount === 0) {
        emitServerStatus({ waking: false });
      }
    }
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const fallbackMessage = TRANSIENT_GATEWAY_STATUSES.has(response.status)
      ? 'The server is waking up or temporarily unavailable. Please wait a few seconds and try again.'
      : response.status >= 500
        ? "We couldn't complete that request right now. Please try again in a moment."
        : `Request failed with status ${response.status}`;
    const message = data?.error || fallbackMessage;
    throw new ApiError(response.status, message, data?.code ?? null, data?.details ?? null);
  }

  return data;
}

export const authApi = {
  me: (signal) => apiRequest('/api/auth/me', { signal }),
  googleLogin: (idToken) =>
    apiRequest('/api/auth/google', { method: 'POST', body: { idToken } }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),
};

export const itemsApi = {
  list: (params = {}, signal) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        search.set(key, String(value));
      }
    }
    const qs = search.toString();
    return apiRequest(`/api/items${qs ? `?${qs}` : ''}`, { signal });
  },
  listMine: (signal) => apiRequest('/api/items/mine', { signal }),
  getById: (id, signal) => apiRequest(`/api/items/${id}`, { signal }),
  create: (formData) =>
    apiRequest('/api/items', { method: 'POST', body: formData, isFormData: true }),
  update: (id, body, isFormData = false) =>
    apiRequest(`/api/items/${id}`, { method: 'PATCH', body, isFormData }),
  timeline: (id, signal) => apiRequest(`/api/items/${id}/timeline`, { signal }),
  visualSearch: (formData, signal) =>
    apiRequest('/api/items/search/visual', {
      method: 'POST',
      body: formData,
      isFormData: true,
      signal,
    }),
  analyzeDraft: (formData, signal) =>
    apiRequest('/api/items/analyze-draft', {
      method: 'POST',
      body: formData,
      isFormData: true,
      signal,
    }),
  confirmHandoff: (id, code) =>
    apiRequest(`/api/items/${id}/confirm-handoff`, {
      method: 'POST',
      body: { code },
    }),
  report: (id, body) =>
    apiRequest(`/api/items/${id}/report`, { method: 'POST', body }),
  remove: (id) => apiRequest(`/api/items/${id}`, { method: 'DELETE' }),
  resolve: (id) => apiRequest(`/api/items/${id}/resolve`, { method: 'PATCH' }),
};

export const matchesApi = {
  listMine: (signal) => apiRequest('/api/matches', { signal }),
  listForItem: (itemId, signal) => apiRequest(`/api/items/${itemId}/matches`, { signal }),
  dismiss: (matchId, dismissReason) =>
    apiRequest(`/api/matches/${matchId}`, {
      method: 'PATCH',
      body: dismissReason ? { status: 'dismissed', dismissReason } : { status: 'dismissed' },
    }),
};

export const claimsApi = {
  create: (itemId, answer) =>
    apiRequest(`/api/items/${itemId}/claims`, {
      method: 'POST',
      body: { answer },
    }),
  listForItem: (itemId, signal) => apiRequest(`/api/items/${itemId}/claims`, { signal }),
  listMine: (signal) => apiRequest('/api/claims/mine', { signal }),
  clarify: (claimId, question) =>
    apiRequest(`/api/claims/${claimId}/clarify`, {
      method: 'POST',
      body: { question },
    }),
  reply: (claimId, answer) =>
    apiRequest(`/api/claims/${claimId}/reply`, {
      method: 'POST',
      body: { answer },
    }),
  review: (claimId, status) =>
    apiRequest(`/api/claims/${claimId}`, {
      method: 'PATCH',
      body: { status },
    }),
};

export const notificationsApi = {
  list: (signal) => apiRequest('/api/notifications', { signal }),
  markRead: (id) => apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => apiRequest('/api/notifications/read-all', { method: 'PATCH' }),
};

export const statsApi = {
  public: (signal) => apiRequest('/api/stats/public', { signal }),
};

export const adminApi = {
  metrics: (signal) => apiRequest('/api/admin/metrics', { signal }),
  jobs: (signal) => apiRequest('/api/admin/jobs', { signal }),
  retryJob: (id) => apiRequest(`/api/admin/jobs/${id}/retry`, { method: 'POST' }),
  reports: (signal) => apiRequest('/api/admin/reports', { signal }),
  resolveReport: (id, action) =>
    apiRequest(`/api/admin/reports/${id}`, {
      method: 'PATCH',
      body: { action },
    }),
};

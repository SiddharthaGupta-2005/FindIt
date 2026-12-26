export class ApiError extends Error {
  constructor(status, message, code = null, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest(
  path,
  { method = 'GET', body, isFormData = false, signal } = {}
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

  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: payload,
    credentials: 'include',
    signal,
  });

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
    const message = data?.error || `Request failed with status ${response.status}`;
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
  remove: (id) => apiRequest(`/api/items/${id}`, { method: 'DELETE' }),
  resolve: (id) => apiRequest(`/api/items/${id}/resolve`, { method: 'PATCH' }),
};

export const matchesApi = {
  listMine: (signal) => apiRequest('/api/matches', { signal }),
  listForItem: (itemId, signal) => apiRequest(`/api/items/${itemId}/matches`, { signal }),
  dismiss: (matchId) =>
    apiRequest(`/api/matches/${matchId}`, {
      method: 'PATCH',
      body: { status: 'dismissed' },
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
  review: (claimId, status) =>
    apiRequest(`/api/claims/${claimId}`, {
      method: 'PATCH',
      body: { status },
    }),
};

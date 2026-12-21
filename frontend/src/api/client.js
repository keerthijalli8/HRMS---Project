
// frontend/src/api/client.js

import { getDeviceHash } from '../utils/deviceFingerprint.js';

// ============================================================
// EXISTING API CONFIGURATION
// ============================================================

export const API_BASE = '/api';

export const TOKEN_STORAGE_KEY = 'hrms_face_jwt';
export const REFRESH_TOKEN_STORAGE_KEY = 'hrms_refresh_jwt';

// ============================================================
// TOKEN MANAGEMENT
// ============================================================

export function getTokenExpirationMs(token) {
  if (typeof token !== 'string' || !token || token.startsWith('hrms-test-only:')) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = atob(padded);
    const payload = JSON.parse(json);
    return typeof payload?.exp === 'number' && Number.isFinite(payload.exp)
      ? payload.exp * 1000
      : null;
  } catch {
    return null;
  }
}

export function isJwtExpired(token) {
  const expMs = getTokenExpirationMs(token);
  return expMs !== null && expMs <= Date.now();
}

export function getStoredToken() {
  if (typeof window === 'undefined') return null;
  let tabToken = null;
  try {
    tabToken = window.sessionStorage?.getItem(TOKEN_STORAGE_KEY);
    if (tabToken) {
      if (!isJwtExpired(tabToken)) return tabToken;
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
  const sharedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (!sharedToken) return null;
  if (isJwtExpired(sharedToken)) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    return null;
  }
  return sharedToken;
}

export function hasBackendSession() {
  const token = getStoredToken();
  return Boolean(token && !token.startsWith('hrms-test-only:'));
}

export function pinStoredTokenToTab(token) {
  if (typeof window === 'undefined' || !token) return;
  try {
    window.sessionStorage?.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore sessionStorage restrictions
  }
}

export function setStoredToken(token) {
  if (token) {
    try {
      window.sessionStorage?.setItem(TOKEN_STORAGE_KEY, token);
    } catch {
      // Ignore sessionStorage restrictions
    }
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    try {
      window.sessionStorage?.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Ignore sessionStorage restrictions
    }
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function getStoredRefreshToken() {
  if (typeof window === 'undefined') return null;
  let tabToken = null;
  try {
    tabToken = window.sessionStorage?.getItem(REFRESH_TOKEN_STORAGE_KEY);
    if (tabToken) {
      if (!isJwtExpired(tabToken)) return tabToken;
      window.sessionStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
  const sharedToken = localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
  if (!sharedToken) return null;
  if (isJwtExpired(sharedToken)) {
    localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    return null;
  }
  return sharedToken;
}

export function setStoredRefreshToken(refreshToken) {
  if (typeof window === 'undefined') return;
  if (refreshToken) {
    try {
      window.sessionStorage?.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshToken);
    } catch {
      // Ignore sessionStorage restrictions
    }
    localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshToken);
  } else {
    try {
      window.sessionStorage?.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore sessionStorage restrictions
    }
    localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
  }
}

// ============================================================
// REQUEST HEADERS
// ============================================================

export async function buildHeaders(
  extra = {},
  includeAuth = true
) {
  const deviceHash = await getDeviceHash();

  const token = includeAuth
    ? getStoredToken()
    : null;

  return {
    'X-Device-Hash': deviceHash,

    ...(token
      ? { Authorization: `Bearer ${token}` }
      : {}),

    ...extra
  };
}

// ============================================================
// RESPONSE HANDLER
// ============================================================

export async function handleResponse(res) {
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    if (typeof window !== 'undefined') {
      const code = String(data?.code || '').toUpperCase();
      const authCodes = [
        'EMPLOYEE_NOT_FOUND',
        'ACCOUNT_TERMINATED',
        'ACCOUNT_INACTIVE',
        'ROLE_CHANGED',
      ];
      if (res.status === 401 || (res.status === 403 && authCodes.includes(code))) {
        window.dispatchEvent(
          new CustomEvent('hrms:auth-error', {
            detail: { status: res.status, code, message: data?.error || '' },
          })
        );
      } else if (res.status === 403) {
        window.dispatchEvent(
          new CustomEvent('hrms:permission-denied', {
            detail: { status: 403, code, message: data?.error || '' },
          })
        );
      }
    }

    const isProxyUnreachable =
      res.status === 502 ||
      res.status === 503 ||
      res.status === 504;

    const fallbackMessage = isProxyUnreachable
      ? 'Backend API server is unreachable. Start the backend server and try again.'
      : res.status === 500
        ? 'Backend API returned an internal server error (HTTP 500).'
      : `HTTP error ${res.status}`;

    const error = new Error(
      data.error || data.message || fallbackMessage
    );

    error.status = res.status;
    error.code = data.code;
    error.data = data;

    throw error;
  }

  return data;
}

// ============================================================
// EXISTING API REQUEST
// ============================================================

export async function apiRequest(
  path,
  {
    method = 'GET',
    body,
    headers = {},
    includeAuth = true,
    signal
  } = {}
) {
  if (includeAuth && !getStoredToken()) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('hrms:auth-error', {
          detail: { status: 401, code: 'TOKEN_EXPIRED', message: 'Authentication required. Please sign in again.' },
        })
      );
    }
    const authError = new Error('Authentication required. Please sign in again.');
    authError.status = 401;
    authError.data = { code: 'TOKEN_EXPIRED' };
    throw authError;
  }

  const isJsonBody =
    body !== undefined &&
    !(body instanceof FormData);

  const finalHeaders = await buildHeaders(
    {
      ...(isJsonBody
        ? { 'Content-Type': 'application/json' }
        : {}),

      ...headers
    },
    includeAuth
  );

  const res = await fetch(
    `${API_BASE}${path}`,
    {
      method,
      headers: finalHeaders,
      body: isJsonBody
        ? JSON.stringify(body)
        : body,
      signal
    }
  );

  const data = await handleResponse(res);
  if (
    typeof window !== 'undefined' &&
    ['POST', 'PATCH', 'PUT', 'DELETE'].includes(String(method).toUpperCase())
  ) {
    window.dispatchEvent(
      new CustomEvent('hrms:api-mutated', {
        detail: { path, method: String(method).toUpperCase() },
      })
    );
  }
  return data;
}

// ============================================================
// EXISTING API CLIENT
// ============================================================

export const apiClient = {
  get: (path, opts = {}) =>
    apiRequest(path, {
      ...opts,
      method: 'GET'
    }),

  post: (path, body, opts = {}) =>
    apiRequest(path, {
      ...opts,
      method: 'POST',
      body
    }),

  patch: (path, body, opts = {}) =>
    apiRequest(path, {
      ...opts,
      method: 'PATCH',
      body
    }),

  put: (path, body, opts = {}) =>
    apiRequest(path, {
      ...opts,
      method: 'PUT',
      body
    }),

  delete: (path, opts = {}) =>
    apiRequest(path, {
      ...opts,
      method: 'DELETE'
    })
};

// ============================================================
// NEW: EMPLOYEE ACCESS MANAGEMENT CONFIGURATION
// ============================================================

const HRMS_ACCESS_BASE = '/hrms';

function validateEmployeeId(employeeId) {
  const id = String(employeeId ?? '').trim();

  if (!id) {
    throw new Error('Employee ID is required.');
  }

  return encodeURIComponent(id);
}

function validateRecordId(recordId) {
  const id = String(recordId ?? '').trim();

  if (!id) {
    throw new Error('Record ID is required.');
  }

  return encodeURIComponent(id);
}

function buildQuery(filters = {}) {
  const params = new URLSearchParams();

  Object.entries(filters).forEach(
    ([key, value]) => {
      if (
        value !== undefined &&
        value !== null &&
        value !== '' &&
        value !== 'ALL' &&
        value !== 'All'
      ) {
        params.set(key, String(value));
      }
    }
  );

  const query = params.toString();

  return query ? `?${query}` : '';
}

// ============================================================
// REQUIRE REAL BACKEND AUTHENTICATION
// ============================================================

function requireBackendSession() {
  const token = getStoredToken();

  if (!token) {
    const error = new Error(
      'Please sign in to continue.'
    );

    error.status = 401;

    throw error;
  }

  if (token.startsWith('hrms-test-only:')) {
    const error = new Error(
      'Employee access management requires a backend authenticated account. Local demo accounts are not supported.'
    );

    error.status = 403;

    throw error;
  }
}

// ============================================================
// EMPLOYEE ACCESS REQUEST HELPER
// ============================================================

async function accessRequest(
  path,
  options = {}
) {
  requireBackendSession();

  return apiRequest(
    `${HRMS_ACCESS_BASE}${path}`,
    {
      ...options,
      includeAuth: true
    }
  );
}

// ============================================================
// NEW: SUSPENSION AND TERMINATION API
// ============================================================

export const employeeAccessApi = {

  // ----------------------------------------------------------
  // VERIFY EMPLOYEE ID
  // ----------------------------------------------------------

  verifyEmployee(employeeId, options = {}) {
    const id = validateEmployeeId(employeeId);

    return accessRequest(
      `/employees/${id}/access-profile`,
      {
        ...options,
        method: 'GET'
      }
    );
  },

  // ----------------------------------------------------------
  // GET CURRENT EMPLOYEE ACCESS STATUS
  // ----------------------------------------------------------

  getAccessStatus(employeeId, options = {}) {
    const id = validateEmployeeId(employeeId);

    return accessRequest(
      `/employees/${id}/access-status`,
      {
        ...options,
        method: 'GET'
      }
    );
  },

  // ----------------------------------------------------------
  // GET EMPLOYEE RECORDS
  // ----------------------------------------------------------

  getEmployees(options = {}) {
    return accessRequest(
      '/employees',
      {
        ...options,
        method: 'GET'
      }
    );
  },

  // ----------------------------------------------------------
  // GET SUSPENSION STATISTICS
  // ----------------------------------------------------------

  getSummary(options = {}) {
    return accessRequest(
      '/suspensions/summary',
      {
        ...options,
        method: 'GET'
      }
    );
  },

  // ----------------------------------------------------------
  // GET SUSPENSION AND TERMINATION RECORDS
  // ----------------------------------------------------------

  getSuspensions(filters = {}, options = {}) {
    const query = buildQuery(filters);

    return accessRequest(
      `/suspensions${query}`,
      {
        ...options,
        method: 'GET'
      }
    );
  },

  // ----------------------------------------------------------
  // CREATE TEMPORARY SUSPENSION
  // ----------------------------------------------------------

  suspendEmployee(payload) {
    return accessRequest(
      '/suspensions',
      {
        method: 'POST',

        body: {
          employeeId: String(
            payload.employeeId ?? ''
          ).trim(),

          confirmEmployeeId: String(
            payload.confirmEmployeeId ?? ''
          ).trim(),

          actionType: 'TEMPORARY_SUSPENSION',

          reason: String(
            payload.reason ?? ''
          ).trim(),

          remarks: String(
            payload.remarks ?? ''
          ).trim(),

          startDate: payload.startDate,

          endDate: payload.endDate
        }
      }
    );
  },

  // ----------------------------------------------------------
  // PERMANENT TERMINATION
  // ----------------------------------------------------------

  terminateEmployee(payload) {
    return accessRequest(
      '/suspensions',
      {
        method: 'POST',

        body: {
          employeeId: String(
            payload.employeeId ?? ''
          ).trim(),

          confirmEmployeeId: String(
            payload.confirmEmployeeId ?? ''
          ).trim(),

          actionType: 'PERMANENT_TERMINATION',

          reason: String(
            payload.reason ?? ''
          ).trim(),

          remarks: String(
            payload.remarks ?? ''
          ).trim(),

          startDate: payload.startDate,

          endDate: null
        }
      }
    );
  },

  // ----------------------------------------------------------
  // REQUEST SUSPENSION CANCELLATION
  // OR TERMINATION REVERSAL
  // ----------------------------------------------------------

  requestCancellation(
    actionId,
    payload = {}
  ) {
    const id = validateRecordId(actionId);

    return accessRequest(
      `/suspensions/${id}/requests`,
      {
        method: 'POST',

        body: {
          reason: String(
            payload.reason ?? ''
          ).trim(),

          remarks: String(
            payload.remarks ?? ''
          ).trim()
        }
      }
    );
  },

  // ----------------------------------------------------------
  // GET APPROVAL REQUESTS
  // ----------------------------------------------------------

  getApprovalRequests(
    filters = {},
    options = {}
  ) {
    const query = buildQuery(filters);

    return accessRequest(
      `/approval-requests${query}`,
      {
        ...options,
        method: 'GET'
      }
    );
  },

  // ----------------------------------------------------------
  // APPROVE CANCELLATION REQUEST
  // ----------------------------------------------------------

  approveRequest(
    requestId,
    reviewReason
  ) {
    const id = validateRecordId(requestId);

    return accessRequest(
      `/approval-requests/${id}`,
      {
        method: 'PATCH',

        body: {
          decision: 'APPROVED',

          reviewReason: String(
            reviewReason ?? ''
          ).trim()
        }
      }
    );
  },

  // ----------------------------------------------------------
  // REJECT CANCELLATION REQUEST
  // ----------------------------------------------------------

  rejectRequest(
    requestId,
    reviewReason
  ) {
    const id = validateRecordId(requestId);

    return accessRequest(
      `/approval-requests/${id}`,
      {
        method: 'PATCH',

        body: {
          decision: 'REJECTED',

          reviewReason: String(
            reviewReason ?? ''
          ).trim()
        }
      }
    );
  },

  // ----------------------------------------------------------
  // WITHDRAW PENDING REQUEST
  // ----------------------------------------------------------

  withdrawRequest(requestId) {
    const id = validateRecordId(requestId);

    return accessRequest(
      `/approval-requests/${id}/withdraw`,
      {
        method: 'PATCH'
      }
    );
  }
};

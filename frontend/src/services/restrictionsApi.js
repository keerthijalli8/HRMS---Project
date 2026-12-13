import axios from 'axios';
import { getStoredToken, setStoredToken, hasBackendSession } from '../api/client.js';

const REFRESH_TOKEN_KEY = 'hrms_refresh_jwt';

export function getStoredRefreshToken() {
  if (typeof window === 'undefined') return null;
  return (
    window.sessionStorage?.getItem(REFRESH_TOKEN_KEY) ||
    window.localStorage?.getItem(REFRESH_TOKEN_KEY) ||
    null
  );
}

export function setStoredRefreshToken(token) {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.sessionStorage?.setItem(REFRESH_TOKEN_KEY, token);
      window.localStorage?.setItem(REFRESH_TOKEN_KEY, token);
    } else {
      window.sessionStorage?.removeItem(REFRESH_TOKEN_KEY);
      window.localStorage?.removeItem(REFRESH_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export const restrictionsHttp = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

restrictionsHttp.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token && !token.startsWith('hrms-test-only:')) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise = null;

async function tryRefreshAccessToken() {
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;
  if (!refreshPromise) {
    refreshPromise = axios
      .post('/api/v1/auth/refresh', { refreshToken })
      .then((res) => {
        const nextAccess = res?.data?.accessToken;
        if (nextAccess) {
          setStoredToken(nextAccess);
          return nextAccess;
        }
        return null;
      })
      .catch(() => {
        setStoredToken(null);
        setStoredRefreshToken(null);
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

restrictionsHttp.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error?.config;
    const status = error?.response?.status;
    if (status === 401 && original && !original._retried) {
      original._retried = true;
      const newToken = await tryRefreshAccessToken();
      if (newToken) {
        original.headers = original.headers || {};
        original.headers.Authorization = `Bearer ${newToken}`;
        return restrictionsHttp(original);
      }
    }

    if (!error?.response) {
      const netErr = new Error(
        'Cannot reach the HRMS API server (Network Error). Please refresh the page and ensure the dev server (http://localhost:5174) and FastAPI backend (:5006) are running.'
      );
      netErr.status = 0;
      netErr.code = 'NETWORK_ERROR';
      return Promise.reject(netErr);
    }

    const payload = error?.response?.data || {};
    const message =
      payload.message ||
      payload.error ||
      (Array.isArray(payload.details) && payload.details[0]?.msg) ||
      error?.message ||
      'Request failed';

    const wrapped = new Error(message);
    wrapped.status = status || 0;
    wrapped.code = payload.code || `HTTP_${status || 0}`;
    wrapped.until = payload.until || null;
    wrapped.eligibility = payload.eligibility || null;
    wrapped.data = payload;
    return Promise.reject(wrapped);
  }
);

export const restrictionsApi = {
  async suspendEmployee(employeeId, payload) {
    const res = await restrictionsHttp.post(
      `/admin/employees/${encodeURIComponent(employeeId)}/suspend`,
      payload
    );
    return res.data;
  },

  async updateRestriction(restrictionId, payload) {
    const res = await restrictionsHttp.patch(
      `/admin/restrictions/${encodeURIComponent(restrictionId)}`,
      payload
    );
    return res.data;
  },

  async revokeRestriction(restrictionId, payload) {
    const res = await restrictionsHttp.post(
      `/admin/restrictions/${encodeURIComponent(restrictionId)}/revoke`,
      payload || {}
    );
    return res.data;
  },

  async terminateEmployee(employeeId, payload) {
    const res = await restrictionsHttp.post(
      `/admin/employees/${encodeURIComponent(employeeId)}/terminate`,
      payload
    );
    return res.data;
  },

  async getEmployeeRestrictions(employeeId, { page = 1, page_size = 20 } = {}) {
    if (!hasBackendSession()) {
      return {
        success: true,
        employee_id: employeeId,
        employment_status: 'ACTIVE',
        last_working_date: null,
        termination_type: null,
        page,
        page_size,
        total: 0,
        data: [],
      };
    }
    const res = await restrictionsHttp.get(
      `/admin/employees/${encodeURIComponent(employeeId)}/restrictions`,
      { params: { page, page_size } }
    );
    return res.data;
  },

  async getMyAttendanceStatus() {
    if (!hasBackendSession()) {
      return {
        allowed: true,
        code: 'ALLOWED',
        message: 'Eligible for attendance check-in.',
        until: null,
      };
    }
    const res = await restrictionsHttp.get('/me/attendance-status');
    return res.data;
  },

  async checkIn(payload = {}) {
    const res = await restrictionsHttp.post('/attendance/check-in', payload);
    return res.data;
  },
};

export default restrictionsApi;

// src/services/pgStateSync.js
import { API_BASE, buildHeaders, getStoredToken } from '../api/client.js';

const LOCAL_ONLY_KEYS = new Set([
  'hrms_face_jwt',
  'hrms_device_hash',
  'hrms_pending_2fa',
  'hrms_theme',
  'hrms_color_scheme',
  'theme',
  'loglevel',
  'hrms_test_only_face_enrollment_v1',
  'hrms_emp_attendance_today',
  'hrms_emp_attendance_history',
  'hrms_emp_regularisations',
  'hrms_employee_profile_overrides',
  'hrms_employee_avatar_url',
  'hrms_live_sync_ping',
  'hrms_employees_v1',
  'hrms_employees_data_version',
  'hrms_custom_departments_v1',
  'hrms_leave_requests_v1',
  'hrms_leave_balances_v1',
  'hrms_tasks_v1',
  'hrms_announcements_v1',
  'hrms_meetings_v1',
  'hrms_holidays_v1',
  'hrms_shifts_v1',
  'hrms_benefits_config_v1',
  'hrms_attendance_regularizations_v1',
  'hrdesk_audit_v1',
  'hrdesk_audit_settings_v1',
  'hrms_admin_employees_v1',
  'hrms_admin_leaves_v1',
  'hrms_admin_payroll_v1',
  'hrms_admin_departments_v1',
  'hrms_admin_announcements_v1'
]);

const LOCAL_ONLY_PREFIXES = [
  'hrms_test_only_',
  'hrms_user_theme_',
  'hrms_emp_attendance_',
  'hrms_emp_regularisations',
  'vite-',
  '__'
];

let installed = false;
let isHydrating = false;
let flushTimer = null;
let authInvalidated = false;
let lastStateFlushAt = 0;
const pendingUpserts = new Map();
const pendingDeletes = new Set();

export function wasRecentStateFlush(windowMs = 3000) {
  return Date.now() - lastStateFlushAt < windowMs;
}

export function runWithoutStateSync(fn) {
  const prev = isHydrating;
  isHydrating = true;
  try {
    return fn();
  } finally {
    isHydrating = prev;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('hrms:auth-error', () => {
    authInvalidated = true;
    pendingUpserts.clear();
    pendingDeletes.clear();
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
  });
  window.addEventListener('hrms:auth-changed', (evt) => {
    if (evt?.detail?.employeeId) {
      authInvalidated = false;
    }
  });
}

function isSyncableKey(key) {
  if (!key || typeof key !== 'string') return false;
  if (LOCAL_ONLY_KEYS.has(key)) return false;
  return !LOCAL_ONLY_PREFIXES.some(prefix => key.startsWith(prefix));
}

function hasRealBackendSession() {
  if (authInvalidated) return false;
  const token = getStoredToken();
  return Boolean(token && !token.startsWith('hrms-test-only:'));
}

export async function flushPendingStateWrites({ keepalive = false } = {}) {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  if (!hasRealBackendSession()) {
    pendingUpserts.clear();
    pendingDeletes.clear();
    return;
  }

  const entries = Object.fromEntries(pendingUpserts.entries());
  const deletes = Array.from(pendingDeletes.values());
  pendingUpserts.clear();
  pendingDeletes.clear();

  const keysToUpsert = Object.keys(entries);
  if (keysToUpsert.length > 0) {
    try {
      lastStateFlushAt = Date.now();
      const headers = await buildHeaders({ 'Content-Type': 'application/json' }, true);
      await fetch(`${API_BASE}/state/bulk`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ entries }),
        keepalive
      });
      lastStateFlushAt = Date.now();
    } catch (err) {
      console.warn('Failed to sync dashboard state batch to PostgreSQL:', err);
    }
  }

  for (const key of deletes) {
    try {
      const headers = await buildHeaders({}, true);
      await fetch(`${API_BASE}/state/${encodeURIComponent(key)}`, {
        method: 'DELETE',
        headers,
        keepalive
      });
    } catch (err) {
      console.warn(`Failed to delete dashboard key "${key}" in PostgreSQL:`, err);
    }
  }
}

function scheduleFlush() {
  if (flushTimer) {
    clearTimeout(flushTimer);
  }
  flushTimer = setTimeout(() => {
    flushPendingStateWrites();
  }, 150);
}

export async function hydrateDashboardStateFromServer() {
  if (typeof window === 'undefined' || !hasRealBackendSession()) {
    return false;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 4000) : null;
  try {
    const headers = await buildHeaders({}, true);
    const res = await fetch(`${API_BASE}/state`, {
      method: 'GET',
      headers,
      signal: controller ? controller.signal : undefined
    });

    if (!res.ok) {
      return false;
    }

    const json = await res.json();
    const entries = json?.data;
    if (!entries || typeof entries !== 'object') {
      return false;
    }

    isHydrating = true;
    const changedKeys = [];
    try {
      for (const [key, value] of Object.entries(entries)) {
        if (isSyncableKey(key) && typeof value === 'string') {
          const prev = window.localStorage.getItem(key);
          if (prev !== value) {
            window.localStorage.setItem(key, value);
            changedKeys.push(key);
          }
        }
      }
    } finally {
      isHydrating = false;
    }

    if (changedKeys.length > 0) {
      window.dispatchEvent(
        new CustomEvent('hrms:state-hydrated', {
          detail: { count: Object.keys(entries).length, changedKeys }
        })
      );
    }
    return true;
  } catch (err) {
    console.warn('Unable to hydrate dashboard state from PostgreSQL:', err);
    return false;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

function clearEmployeeCachedStorage() {
  if (typeof window === 'undefined' || !window.localStorage) return;

  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  pendingUpserts.clear();
  pendingDeletes.clear();

  const keysToClear = [];
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const k = window.localStorage.key(i);
    if (!k) continue;
    if (
      k.startsWith('hrms_emp_attendance_') ||
      k.startsWith('hrms_emp_regularisations') ||
      k.startsWith('hrms_emp_') ||
      k.startsWith('technomold_teamlead_') ||
      k.startsWith('nexora_') ||
      k.startsWith('hrms-admin-') ||
      k === 'hrms_employee_avatar_url' ||
      k === 'hrms_employee_profile_overrides' ||
      k === 'hrms_employee_settings' ||
      k === 'hrms_employee_sessions' ||
      k === 'hrms_profile' ||
      k === 'hrms_settings' ||
      k === 'hrms_sessions' ||
      k === 'superAdminProfile' ||
      k === 'superAdminFirstName'
    ) {
      keysToClear.push(k);
    }
  }

  const prevHydrating = isHydrating;
  isHydrating = true;
  try {
    for (const k of keysToClear) {
      window.localStorage.removeItem(k);
    }
  } finally {
    isHydrating = prevHydrating;
  }
}

export { clearEmployeeCachedStorage };

export function installPgStateSync() {
  if (installed || typeof window === 'undefined' || typeof Storage === 'undefined') {
    return;
  }
  installed = true;

  const origSetItem = Storage.prototype.setItem;
  const origGetItem = Storage.prototype.getItem;
  const origRemoveItem = Storage.prototype.removeItem;

  Storage.prototype.setItem = function patchedSetItem(key, value) {
    const strValue = String(value);
    const prevValue = this === window.localStorage ? origGetItem.call(this, key) : null;
    origSetItem.call(this, key, strValue);

    if (this === window.localStorage && !isHydrating && key !== 'hrms_live_sync_ping' && prevValue !== strValue) {
      if (isSyncableKey(key) && hasRealBackendSession()) {
        pendingDeletes.delete(key);
        pendingUpserts.set(key, strValue);
        scheduleFlush();
      }
      window.dispatchEvent(
        new CustomEvent('hrms:local-storage-mutated', {
          detail: { key, action: 'set' }
        })
      );
    }
  };

  Storage.prototype.removeItem = function patchedRemoveItem(key) {
    const hadKey = this === window.localStorage ? origGetItem.call(this, key) !== null : false;
    origRemoveItem.call(this, key);

    if (this === window.localStorage && !isHydrating && key !== 'hrms_live_sync_ping') {
      if (isSyncableKey(key) && hasRealBackendSession()) {
        pendingUpserts.delete(key);
        pendingDeletes.add(key);
        scheduleFlush();
      }
      if (hadKey) {
        window.dispatchEvent(
          new CustomEvent('hrms:local-storage-mutated', {
            detail: { key, action: 'remove' }
          })
        );
      }
    }
  };

  window.addEventListener('pagehide', () => {
    flushPendingStateWrites({ keepalive: true });
  });
}

installPgStateSync();

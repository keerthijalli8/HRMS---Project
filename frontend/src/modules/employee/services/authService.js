// src/modules/employee/services/authService.js
// Profile & local preference helpers for Employee module (authentication is owned by shared AuthContext).

import { INITIAL_EMPLOYEE } from '../data/employee.js';
import { getStoredToken, hasBackendSession } from '../../../api/index.js';

const AVATAR_STORAGE_KEY = 'hrms_employee_avatar_url';
const PROFILE_STORAGE_KEY = 'hrms_employee_profile_overrides';

function getActiveProfileScope(authUser = null) {
  const directId = authUser?.employeeId || authUser?.employee_id || authUser?.id;
  if (directId) return String(directId).trim();

  const token = getStoredToken();
  if (!token) return 'anonymous';
  if (token.startsWith('hrms-test-only:')) {
    return `test_${token.slice('hrms-test-only:'.length).toLowerCase()}`;
  }
  try {
    const parts = token.split('.');
    if (parts.length === 3 && typeof atob === 'function') {
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const jsonStr = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
          .join('')
      );
      const payload = JSON.parse(jsonStr);
      const empId = payload?.employeeId || payload?.employee_id || payload?.userId;
      if (empId) return String(empId).trim();
    }
  } catch {
    // ignore malformed token
  }
  return 'anonymous';
}

function scopedKey(baseKey, authUser = null) {
  return `${baseKey}::${getActiveProfileScope(authUser)}`;
}

function readProfileOverrides(authUser = null) {
  try {
    const scopedRaw = localStorage.getItem(scopedKey(PROFILE_STORAGE_KEY, authUser));
    if (scopedRaw) return JSON.parse(scopedRaw);
    if (!authUser) {
      const legacyRaw = localStorage.getItem(PROFILE_STORAGE_KEY);
      return legacyRaw ? JSON.parse(legacyRaw) : {};
    }
    return {};
  } catch {
    return {};
  }
}

export const authService = {
  getStoredProfile(authUser = null) {
    const backend = hasBackendSession();
    const overrides = readProfileOverrides(authUser);
    const savedAvatar = localStorage.getItem(scopedKey(AVATAR_STORAGE_KEY, authUser)) || null;
    const dbProfile = authUser?.profile && typeof authUser.profile === 'object' ? authUser.profile : {};

    const resolvedName =
      overrides.name ||
      dbProfile.name ||
      authUser?.name ||
      (backend ? 'Employee' : INITIAL_EMPLOYEE.name);
    const resolvedPreferred =
      overrides.preferredName ||
      dbProfile.preferredName ||
      authUser?.preferredName ||
      resolvedName.trim().split(/\s+/)[0] ||
      (backend ? 'Employee' : INITIAL_EMPLOYEE.preferredName);
    const resolvedId =
      authUser?.employeeId ||
      authUser?.employee_id ||
      authUser?.id ||
      (backend ? '' : INITIAL_EMPLOYEE.id);
    const resolvedEmail =
      authUser?.email ||
      authUser?.work_email ||
      authUser?.workEmail ||
      (backend ? '' : INITIAL_EMPLOYEE.workEmail);

    const baseProfile = backend ? {} : INITIAL_EMPLOYEE;

    return {
      ...baseProfile,
      ...dbProfile,
      ...overrides,
      id: resolvedId,
      name: resolvedName,
      preferredName: resolvedPreferred,
      role: authUser?.role || authUser?.primaryRole || (backend ? 'EMPLOYEE' : INITIAL_EMPLOYEE.role),
      designation: authUser?.designation || (backend ? '' : INITIAL_EMPLOYEE.designation),
      department: authUser?.department || (backend ? '' : INITIAL_EMPLOYEE.department),
      workEmail: resolvedEmail,
      personalEmail:
        overrides.personalEmail ||
        dbProfile.personalEmail ||
        authUser?.personalEmail ||
        resolvedEmail ||
        (backend ? '' : INITIAL_EMPLOYEE.personalEmail),
      mobile:
        overrides.mobile ||
        dbProfile.mobile ||
        authUser?.phone ||
        authUser?.mobile ||
        (backend ? '' : INITIAL_EMPLOYEE.mobile),
      location:
        overrides.city ||
        dbProfile.city ||
        authUser?.location ||
        (backend ? '' : INITIAL_EMPLOYEE.location),
      avatarUrl:
        savedAvatar ||
        overrides.avatarUrl ||
        dbProfile.avatarUrl ||
        authUser?.avatarUrl ||
        (backend ? null : INITIAL_EMPLOYEE.avatarUrl) ||
        null
    };
  },

  async updateProfile(updates = {}, authUser = null) {
    const currentOverrides = readProfileOverrides(authUser);
    localStorage.setItem(
      scopedKey(PROFILE_STORAGE_KEY, authUser),
      JSON.stringify({ ...currentOverrides, ...updates })
    );
    return { user: this.getStoredProfile(authUser) };
  },

  async updateAvatar(avatarUrl, authUser = null) {
    const key = scopedKey(AVATAR_STORAGE_KEY, authUser);
    if (avatarUrl) {
      localStorage.setItem(key, avatarUrl);
    } else {
      localStorage.removeItem(key);
    }
    return { user: this.getStoredProfile(authUser) };
  }
};

export default authService;

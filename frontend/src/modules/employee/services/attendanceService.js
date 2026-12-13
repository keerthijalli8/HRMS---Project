// src/services/attendanceService.js
// Mock only. Replace with real API; enforce scope and rules on the server.

import {
  INITIAL_ATTENDANCE_TODAY,
  INITIAL_ATTENDANCE_HISTORY,
  INITIAL_REGULARISATIONS
} from '../data/employee.js';
import { evaluateDay } from '../utils/attendanceEngine.js';
import { ATTENDANCE_RULES } from '../config/attendanceRules.js';
import { getDeviceGPSLocation, normalizeGpsLocation } from '../utils/geo.js';
import { apiClient, getStoredToken, hasBackendSession } from '../../../api/index.js';

function getActiveEmployeeScope() {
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
    // ignore malformed JWT payload
  }
  return 'anonymous';
}

const STORAGE_TODAY_KEY = 'hrms_emp_attendance_today';
const STORAGE_HISTORY_KEY = 'hrms_emp_attendance_history';
const STORAGE_REG_KEY = 'hrms_emp_regularisations';

function scopedKey(baseKey) {
  return `${baseKey}::${getActiveEmployeeScope()}`;
}

function toHMS24(timeVal) {
  if (!timeVal || typeof timeVal !== 'string') return timeVal || null;
  const trimmed = timeVal.trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    const dt = new Date(trimmed);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(dt);
    }
  }
  const match12 = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (match12) {
    let hh = Number(match12[1]);
    const mm = match12[2];
    const ss = match12[3] || '00';
    const meridiem = match12[4].toUpperCase();
    if (meridiem === 'PM' && hh < 12) hh += 12;
    if (meridiem === 'AM' && hh === 12) hh = 0;
    return `${String(hh).padStart(2, '0')}:${mm}:${ss}`;
  }
  return trimmed;
}

async function syncAttendanceToBackend(payload) {
  if (!hasBackendSession()) return null;
  return apiClient.post('/hrms/attendance', payload);
}

function load(key, defaultVal) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : defaultVal;
  } catch {
    return defaultVal;
  }
}

function save(key, val) {
  const next = JSON.stringify(val);
  try {
    if (localStorage.getItem(key) === next) return;
  } catch {
    // ignore storage read error
  }
  localStorage.setItem(key, next);
}

function clearLegacyUnscopedAttendanceKeys() {
  try {
    localStorage.removeItem(STORAGE_TODAY_KEY);
    localStorage.removeItem(STORAGE_HISTORY_KEY);
    localStorage.removeItem(STORAGE_REG_KEY);
  } catch {
    // ignore storage errors
  }
}

function formatNowHMS(d = new Date()) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export function getTodayDateKey(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createFreshToday(dateKey = getTodayDateKey()) {
  const base = hasBackendSession()
    ? { workMode: 'Office', workModeNote: '' }
    : INITIAL_ATTENDANCE_TODAY;
  return {
    ...base,
    date: dateKey,
    checkIn: null,
    checkOut: null,
    inProgress: false,
    checkInLocation: null,
    checkOutLocation: null,
    earlyCheckOutReason: null,
    breaks: []
  };
}

function loadToday() {
  const todayKey = getTodayDateKey();
  const key = scopedKey(STORAGE_TODAY_KEY);
  const stored = load(key, null);
  if (!stored || stored.date !== todayKey) {
    const fresh = createFreshToday(todayKey);
    save(key, fresh);
    return fresh;
  }
  return stored;
}

function isValidCoordinateLoc(loc) {
  return Boolean(
    loc &&
    typeof loc.latitude === 'number' &&
    !isNaN(loc.latitude) &&
    typeof loc.longitude === 'number' &&
    !isNaN(loc.longitude)
  );
}

/**
 * Stamps the GPS location snapshot with the exact punch timestamp.
 */
function attachPunchTimestamp(loc, timeStr, now) {
  return {
    ...loc,
    punchTime: timeStr,
    capturedAt: loc?.capturedAt || now.toISOString()
  };
}

/**
 * Keeps today's live attendance + Check-In/Check-Out GPS coordinates synchronized in history.
 */
function upsertHistoryFromToday(record) {
  if (!record?.date || !record?.checkIn) return;
  const histKey = scopedKey(STORAGE_HISTORY_KEY);
  const defaultHist = hasBackendSession() ? [] : INITIAL_ATTENDANCE_HISTORY;
  const history = load(histKey, defaultHist);
  const filtered = history.filter(h => h.date !== record.date);
  filtered.unshift({
    date: record.date,
    checkIn: record.checkIn,
    checkOut: record.checkOut || null,
    breaks: record.breaks || [],
    workMode: record.workMode || 'Office',
    checkInLocation: record.checkInLocation || null,
    checkOutLocation: record.checkOutLocation || null,
    earlyCheckOutReason: record.earlyCheckOutReason || null,
    inProgress: Boolean(record.inProgress && !record.checkOut),
    type: 'work'
  });
  save(histKey, filtered);
}

function closeOpenBreaksAt(breaks = [], now = new Date()) {
  const timeStr = formatNowHMS(now);
  const endSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();

  return (breaks || []).map((b) => {
    if (b.end) return b;
    const parts = String(b.start || '').split(':').map(Number);
    const startSec = (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
    const durationSeconds = Math.max(1, endSec - startSec);
    return {
      ...b,
      end: timeStr,
      duration: Math.floor(durationSeconds / 60),
      durationSeconds
    };
  });
}

export const attendanceService = {
  getTodayStorageKey() {
    return scopedKey(STORAGE_TODAY_KEY);
  },

  async getToday() {
    clearLegacyUnscopedAttendanceKeys();
    const todayKey = getTodayDateKey();
    const todayKeyScoped = scopedKey(STORAGE_TODAY_KEY);
    const local = loadToday();
    if (hasBackendSession()) {
      try {
        const res = await apiClient.get(`/hrms/attendance?workDate=${encodeURIComponent(todayKey)}`);
        const row = Array.isArray(res?.data) ? res.data[0] : null;
        if (row && row.check_in) {
          const checkInNorm = toHMS24(row.check_in);
          const checkOutNorm = row.check_out ? toHMS24(row.check_out) : null;
          const serverRawBreaks = Array.isArray(row.breaks) ? row.breaks : [];
          const serverBreaks = serverRawBreaks.map((b) => ({
            id: b.id || `brk-${Date.now()}`,
            type: b.type || 'Break',
            start: toHMS24(b.startIso || b.start),
            end: b.end ? toHMS24(b.endIso || b.end) : null,
            duration: b.duration ?? b.durationMin ?? null,
            durationSeconds: b.durationSeconds ?? null,
          }));
          const mergedBreaks =
            serverBreaks.length > 0
              ? serverBreaks
              : (local.date === (row.work_date || todayKey) && Array.isArray(local.breaks) ? local.breaks : []);
          const serverInLoc = normalizeGpsLocation(
            row.checkInLocation || row.check_in_location || row.location?.checkInLocation || row.location,
            { workMode: row.work_mode || local.workMode || 'Office' }
          );
          const serverOutLoc = normalizeGpsLocation(
            row.checkOutLocation || row.check_out_location || row.location?.checkOutLocation,
            { workMode: row.work_mode || local.workMode || 'Office' }
          );
          const synced = {
            ...local,
            date: row.work_date || todayKey,
            checkIn: checkInNorm,
            checkOut: checkOutNorm,
            workMode: row.work_mode || local.workMode || 'Office',
            checkInLocation: serverInLoc || local.checkInLocation || null,
            checkOutLocation: serverOutLoc || local.checkOutLocation || null,
            inProgress: Boolean(checkInNorm && !checkOutNorm),
            breaks: mergedBreaks,
          };
          save(todayKeyScoped, synced);
          upsertHistoryFromToday(synced);
          return synced;
        }
        const fresh = createFreshToday(todayKey);
        save(todayKeyScoped, fresh);
        return fresh;
      } catch {
        // Fallback to this user's own scoped local state if server is temporarily unavailable
      }
    }
    return local;
  },

  async punchIn(workMode = 'Office', note = '', customLocation = null) {
    const todayKey = getTodayDateKey();
    const todayKeyScoped = scopedKey(STORAGE_TODAY_KEY);
    const current = hasBackendSession() ? await this.getToday() : loadToday();

    // Enforce single daily check-in policy: once checked in (or checked out) for today, no second check-in is allowed.
    if (current && current.date === todayKey && current.checkIn) {
      if (current.checkOut) {
        throw new Error('Daily check-in policy: Only one check-in is allowed per day. You cannot check in again after checking out today — submit Attendance Regularisation if needed.');
      }
      throw new Error('You are already checked in for today.');
    }

    // Acquire GPS location FIRST so check-in timestamp and GPS coordinate snapshot align
    const rawLocation = isValidCoordinateLoc(customLocation)
      ? customLocation
      : await getDeviceGPSLocation({ workMode });

    const now = new Date();
    const timeStr = formatNowHMS(now);
    const location = attachPunchTimestamp(rawLocation, timeStr, now);

    await syncAttendanceToBackend({
      workDate: todayKey,
      checkIn: timeStr,
      checkOut: null,
      workMode: String(workMode || 'office').toLowerCase(),
      status: 'Present',
      notes: note || null,
      location,
      checkInLocation: location,
    });

    const updated = {
      date: todayKey,
      checkIn: timeStr,
      checkOut: null,
      workMode,
      workModeNote: note,
      checkInLocation: location,
      checkOutLocation: null,
      earlyCheckOutReason: null,
      inProgress: true,
      breaks: []
    };

    save(todayKeyScoped, updated);
    upsertHistoryFromToday(updated);
    return updated;
  },

  async punchOut(customLocationOrOpts = null, reasonArg = '') {
    const todayKeyScoped = scopedKey(STORAGE_TODAY_KEY);
    const current = hasBackendSession() ? await this.getToday() : loadToday();
    if (!current || !current.checkIn) {
      throw new Error('No active check-in record found for today.');
    }

    const hasOptionsObj =
      customLocationOrOpts &&
      typeof customLocationOrOpts === 'object' &&
      ('location' in customLocationOrOpts || 'earlyReason' in customLocationOrOpts);

    const customLocCandidate = hasOptionsObj ? customLocationOrOpts.location : customLocationOrOpts;
    const rawReason = hasOptionsObj ? customLocationOrOpts.earlyReason : reasonArg;
    const earlyCheckOutReason = typeof rawReason === 'string' ? rawReason.trim() : '';

    // Acquire GPS location for check-out (ignore non-coordinate DOM events if accidentally passed)
    const rawLocation = isValidCoordinateLoc(customLocCandidate)
      ? customLocCandidate
      : await getDeviceGPSLocation({ workMode: current.workMode || 'Office' });

    const now = new Date();
    const timeStr = formatNowHMS(now);
    const location = attachPunchTimestamp(rawLocation, timeStr, now);

    // Close any ongoing break automatically on checkout
    const finalizedBreaks = closeOpenBreaksAt(current.breaks, now);

    await syncAttendanceToBackend({
      workDate: current.date || getTodayDateKey(),
      checkIn: current.checkIn || null,
      checkOut: timeStr,
      workMode: String(current.workMode || 'office').toLowerCase(),
      status: 'Present',
      notes: earlyCheckOutReason || null,
      location,
      checkOutLocation: location,
    });

    const updated = {
      ...current,
      breaks: finalizedBreaks,
      checkOut: timeStr,
      checkOutLocation: location,
      earlyCheckOutReason: earlyCheckOutReason || null,
      inProgress: false
    };
    save(todayKeyScoped, updated);
    upsertHistoryFromToday(updated);

    return updated;
  },

  async startBreak(type = 'Lunch') {
    const startNow = new Date();
    const timeStr = formatNowHMS(startNow);
    const current = loadToday();
    // Avoid creating a second open break if one is already active
    if (Array.isArray(current.breaks) && current.breaks.some(b => !b.end)) {
      return current;
    }

    const newBreak = {
      id: 'brk-' + Date.now(),
      type,
      start: timeStr,
      end: null,
      duration: null,
      durationSeconds: null
    };

    const updated = {
      ...current,
      inProgress: current.checkIn && !current.checkOut ? true : current.inProgress,
      breaks: [...(current.breaks || []), newBreak]
    };
    save(scopedKey(STORAGE_TODAY_KEY), updated);
    upsertHistoryFromToday(updated);
    if (hasBackendSession()) {
      await apiClient
        .post('/v1/attendance/break-start', {
          workDate: current.date || getTodayDateKey(),
          type,
          start: timeStr,
        })
        .catch(() => {});
    }
    return updated;
  },

  async endBreak() {
    const endNow = new Date();
    const current = loadToday();
    const breaks = closeOpenBreaksAt(current.breaks, endNow);

    const updated = {
      ...current,
      breaks
    };
    save(scopedKey(STORAGE_TODAY_KEY), updated);
    upsertHistoryFromToday(updated);
    if (hasBackendSession()) {
      const totalBreakMin = Math.round(
        breaks.reduce((sum, b) => sum + Number(b.durationSeconds || (Number(b.duration || 0) * 60)), 0) / 60
      );
      await apiClient
        .post('/v1/attendance/break-end', {
          workDate: current.date || getTodayDateKey(),
          end: formatNowHMS(endNow),
          breakMinutes: totalBreakMin,
        })
        .catch(() => {});
    }
    return updated;
  },

  async setWorkMode(mode, note = '') {
    await new Promise(r => setTimeout(r, 200));
    const current = loadToday();
    const updated = {
      ...current,
      workMode: mode,
      workModeNote: note
    };
    save(scopedKey(STORAGE_TODAY_KEY), updated);
    upsertHistoryFromToday(updated);
    return updated;
  },

  async updateTodayLocation(location) {
    await new Promise(r => setTimeout(r, 150));
    if (!isValidCoordinateLoc(location)) {
      return loadToday();
    }
    const current = loadToday();
    const updated = {
      ...current,
      checkInLocation: current.checkOut ? current.checkInLocation : location,
      checkOutLocation: current.checkOut ? location : current.checkOutLocation
    };
    save(scopedKey(STORAGE_TODAY_KEY), updated);
    upsertHistoryFromToday(updated);
    return updated;
  },

  async getHistory() {
    clearLegacyUnscopedAttendanceKeys();
    const histKey = scopedKey(STORAGE_HISTORY_KEY);
    if (hasBackendSession()) {
      try {
        const res = await apiClient.get('/v1/attendance');
        const rows = Array.isArray(res?.data) ? res.data : [];
        const localHist = load(histKey, []);
        const localByDate = new Map(localHist.map(item => [item.date, item]));
        const mapped = rows.map(r => {
          const cached = localByDate.get(r.workDate) || {};
          const checkInNorm = toHMS24(r.checkIn);
          const checkOutNorm = r.checkOut ? toHMS24(r.checkOut) : null;
          const serverInLoc = normalizeGpsLocation(
            r.checkInLocation || r.location?.checkInLocation || r.location,
            { workMode: r.workMode || cached.workMode || 'Office' }
          );
          const serverOutLoc = normalizeGpsLocation(
            r.checkOutLocation || r.location?.checkOutLocation,
            { workMode: r.workMode || cached.workMode || 'Office' }
          );
          return {
            ...cached,
            id: r.id,
            employeeId: r.employeeId,
            date: r.workDate,
            checkIn: checkInNorm,
            checkOut: checkOutNorm,
            workMode: r.workMode || cached.workMode || 'Office',
            checkInLocation: serverInLoc || cached.checkInLocation || null,
            checkOutLocation: serverOutLoc || cached.checkOutLocation || null,
            breaks: cached.breaks || [],
            inProgress: Boolean(checkInNorm && !checkOutNorm),
            type: 'work'
          };
        });
        save(histKey, mapped);
        return mapped.map(h => ({
          ...h,
          evaluation: evaluateDay(h, ATTENDANCE_RULES)
        }));
      } catch (err) {
        console.warn('Failed to fetch attendance history from backend:', err);
      }
      const fallback = load(histKey, []);
      return fallback.map(h => ({
        ...h,
        evaluation: evaluateDay(h, ATTENDANCE_RULES)
      }));
    }

    await new Promise(r => setTimeout(r, 300));
    const history = load(histKey, INITIAL_ATTENDANCE_HISTORY);
    return history.map(h => {
      const evaluation = evaluateDay(h, ATTENDANCE_RULES);
      return {
        ...h,
        evaluation
      };
    });
  },

  async getRegularisations() {
    const regKey = scopedKey(STORAGE_REG_KEY);
    if (hasBackendSession()) {
      try {
        const res = await apiClient.get('/v1/attendance/regularizations');
        const rows = Array.isArray(res?.data) ? res.data : [];
        const mapped = rows.map(r => ({
          id: r.id,
          date: r.workDate || r.date,
          issueType: r.issueType,
          correctedCheckIn: r.correctedCheckIn,
          correctedCheckOut: r.correctedCheckOut,
          reason: r.reason,
          status: r.status || 'Pending',
          appliedOn: (r.createdAt || getTodayDateKey()).slice(0, 10),
          approver: r.reviewedBy || 'Priya Nair',
          approverComment: r.reviewComment || (r.status === 'Pending' ? 'Awaiting manager review' : '')
        }));
        save(regKey, mapped);
        return mapped;
      } catch (err) {
        console.warn('Failed to fetch regularizations from backend:', err);
      }
    }
    return load(regKey, hasBackendSession() ? [] : INITIAL_REGULARISATIONS);
  },

  async submitRegularisation(req) {
    const regKey = scopedKey(STORAGE_REG_KEY);
    if (hasBackendSession()) {
      const res = await apiClient.post('/v1/attendance/regularizations', {
        workDate: req.date,
        issueType: req.issueType,
        correctedCheckIn: req.correctedCheckIn || null,
        correctedCheckOut: req.correctedCheckOut || null,
        reason: req.reason
      });
      const r = res?.data;
      if (r) {
        const created = {
          id: r.id,
          date: r.workDate || req.date,
          issueType: r.issueType,
          correctedCheckIn: r.correctedCheckIn,
          correctedCheckOut: r.correctedCheckOut,
          reason: r.reason,
          status: r.status || 'Pending',
          appliedOn: getTodayDateKey(),
          approver: 'Priya Nair',
          approverComment: 'Awaiting manager review'
        };
        const current = load(regKey, []);
        save(regKey, [created, ...current.filter(item => item.id !== created.id)]);
        return created;
      }
    }
    await new Promise(r => setTimeout(r, 400));
    const current = load(regKey, hasBackendSession() ? [] : INITIAL_REGULARISATIONS);
    const newReq = {
      id: `REG-2026-${String(current.length + 42).padStart(3, '0')}`,
      date: req.date,
      issueType: req.issueType,
      correctedCheckIn: req.correctedCheckIn,
      correctedCheckOut: req.correctedCheckOut,
      reason: req.reason,
      status: 'Pending',
      appliedOn: getTodayDateKey(),
      approver: 'Priya Nair',
      approverComment: 'Awaiting manager review'
    };
    const updated = [newReq, ...current];
    save(regKey, updated);
    return newReq;
  },

  async withdrawRegularisation(id) {
    const regKey = scopedKey(STORAGE_REG_KEY);
    await new Promise(r => setTimeout(r, 300));
    const current = load(regKey, hasBackendSession() ? [] : INITIAL_REGULARISATIONS);
    const updated = current.filter(r => r.id !== id);
    save(regKey, updated);
    return true;
  }
};

export default attendanceService;


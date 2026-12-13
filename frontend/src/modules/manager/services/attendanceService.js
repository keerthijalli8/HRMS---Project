// Mock Attendance Service for Manager Desk
// Mock only. Use server time and server-side rule validation in production.
// Stores state in localStorage under key: hrms_my_attendance

import { apiClient, getStoredToken, hasBackendSession } from '../../../api/index.js';
import { initialAttendanceHistory, initialRegularisations } from '../data/myAttendance.js';
import { timeStringToMinutes } from '../utils/attendanceEngine.js';
import { acquireDeviceLocation } from '../utils/geoUtils.js';
import { normalizeGpsLocation } from '../../../services/gps.js';

const STORAGE_KEY_PREFIX = 'hrms_my_attendance';

function getActiveEmployeeId() {
  const token = getStoredToken();
  if (token && !token.startsWith('hrms-test-only:')) {
    try {
      const parts = token.split('.');
      if (parts.length === 3 && typeof atob === 'function') {
        const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
        const id = payload?.employeeId || payload?.employee_id || payload?.userId;
        if (id) return String(id).trim();
      }
    } catch {
      // ignore malformed token
    }
  }
  return 'guest';
}

function getStorageKey() {
  return `${STORAGE_KEY_PREFIX}_${getActiveEmployeeId()}`;
}

function getTodayIsoKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getTodayDisplayDate(dateKey = getTodayIsoKey()) {
  const dt = new Date(`${dateKey}T12:00:00+05:30`);
  return {
    date: dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    dayOfWeek: dt.toLocaleDateString('en-US', { weekday: 'long' }),
  };
}

function formatServerTime24(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(dt);
    }
  }
  const m12 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (m12) {
    let hh = Number(m12[1]);
    const mm = m12[2];
    const ap = m12[3].toUpperCase();
    if (ap === 'PM' && hh < 12) hh += 12;
    if (ap === 'AM' && hh === 12) hh = 0;
    return `${String(hh).padStart(2, '0')}:${mm}`;
  }
  const m24 = s.match(/^(\d{1,2}):(\d{2})/);
  if (m24) return `${String(Number(m24[1])).padStart(2, '0')}:${m24[2]}`;
  return s;
}

function parseBreakStartMs(val, dateKey) {
  if (!val) return Date.now();
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const parsed = Date.parse(s);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const hhmm = formatServerTime24(s);
  if (hhmm && dateKey) {
    const parsed = Date.parse(`${dateKey}T${hhmm}:00+05:30`);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

function mapServerAttendanceRecord(rec, existingLocal = null) {
  if (!rec) return null;
  const dateKey = rec.workDate || rec.work_date;
  if (!dateKey) return null;
  const { date, dayOfWeek } = getTodayDisplayDate(dateKey);
  const rawMode = String(rec.workMode || rec.work_mode || 'office').toLowerCase();
  const serverRawBreaks = Array.isArray(rec.breaks) ? rec.breaks : [];
  const serverCompletedBreaks = serverRawBreaks
    .filter((b) => b && b.end)
    .map((b) => {
      const start = formatServerTime24(b.startIso || b.start);
      const end = formatServerTime24(b.endIso || b.end);
      const durationMin = Number(b.durationMin || b.duration || Math.max(1, Math.round(Number(b.durationSeconds || 60) / 60)));
      return {
        id: b.id || `brk-${start}`,
        start,
        end,
        durationMin,
        type: b.type || 'Break',
      };
    });
  const serverOpen = rec.activeBreak || serverRawBreaks.find((b) => b && !b.end) || null;
  const serverActiveBreak = serverOpen
    ? {
        id: serverOpen.id || `brk-${Date.now()}`,
        start: formatServerTime24(serverOpen.startIso || serverOpen.start),
        type: serverOpen.type || 'Break',
        startMs: parseBreakStartMs(serverOpen.startIso || serverOpen.start, dateKey),
      }
    : null;
  const preserveLocalBreaks =
    serverRawBreaks.length === 0 && existingLocal && existingLocal.dateKey === dateKey;
  const rawInLoc =
    rec.checkInLocation ||
    rec.check_in_location ||
    rec.location?.checkInLocation ||
    (rec.location && Object.keys(rec.location).length ? rec.location : null);
  const rawOutLoc =
    rec.checkOutLocation ||
    rec.check_out_location ||
    rec.location?.checkOutLocation ||
    null;
  const resolvedMode = rawMode === 'wfh' || rawMode === 'remote' ? 'WFH' : 'Office';
  const normalizedInGps = normalizeGpsLocation(rawInLoc, { workMode: resolvedMode, officeKey: 'hyderabad' });
  const normalizedOutGps = normalizeGpsLocation(rawOutLoc, { workMode: resolvedMode, officeKey: 'hyderabad' });
  return {
    id: rec.id,
    date,
    dateKey,
    dayOfWeek,
    shift: { name: 'General', startTime: '09:30', endTime: '18:30' },
    checkIn: formatServerTime24(rec.checkIn || rec.check_in),
    checkOut: formatServerTime24(rec.checkOut || rec.check_out),
    breaks: preserveLocalBreaks ? (existingLocal.breaks || []) : serverCompletedBreaks,
    activeBreak: preserveLocalBreaks ? (existingLocal.activeBreak || null) : serverActiveBreak,
    workMode: resolvedMode,
    locationMismatch: false,
    punchInGps: normalizedInGps || existingLocal?.punchInGps || null,
    punchOutGps: normalizedOutGps || existingLocal?.punchOutGps || null,
    notes: rec.notes || '',
  };
}

function delay(min = 50, max = 120) {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const SCHEMA_VERSION = 5;

function getStoredData() {
  const key = getStorageKey();
  const todayKey = getTodayIsoKey();
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.schemaVersion !== SCHEMA_VERSION) {
        parsed.schemaVersion = SCHEMA_VERSION;
        saveStoredData(parsed);
      }
      return parsed;
    }
  } catch (err) {
    console.warn('Failed to parse manager attendance from localStorage:', err);
  }

  const initial = {
    schemaVersion: SCHEMA_VERSION,
    history: hasBackendSession() ? [] : initialAttendanceHistory.map((d) => ({ ...d, dateKey: d.dateKey || todayKey })),
    regularisations: hasBackendSession() ? [] : initialRegularisations,
    lastUpdated: Date.now(),
  };
  try {
    localStorage.setItem(key, JSON.stringify(initial));
  } catch (err) {
    console.warn('Could not initialize localStorage:', err);
  }
  return initial;
}

function saveStoredData(data) {
  try {
    data.lastUpdated = Date.now();
    localStorage.setItem(getStorageKey(), JSON.stringify(data));
  } catch (err) {
    console.error('Failed to save manager attendance:', err);
  }
}

export const attendanceService = {
  getStorageKey,

  // 1. Get Today's Record from PostgreSQL when authenticated
  async getToday() {
    const todayKey = getTodayIsoKey();
    if (hasBackendSession()) {
      try {
        const empId = getActiveEmployeeId();
        const query = empId && empId !== 'guest'
          ? `/v1/attendance?employeeId=${encodeURIComponent(empId)}&fromDate=${todayKey}&toDate=${todayKey}`
          : `/v1/attendance?fromDate=${todayKey}&toDate=${todayKey}`;
        const res = await apiClient.get(query);
        const rows = Array.isArray(res?.data) ? res.data : [];
        const data = getStoredData();
        const existingToday = (data.history || []).find((d) => d.dateKey === todayKey) || null;
        const mapped = rows.length ? mapServerAttendanceRecord(rows[0], existingToday) : null;
        const others = (data.history || []).filter((d) => d.dateKey !== todayKey);
        data.history = mapped ? [mapped, ...others] : others;
        data.hasUserCheckedIn = Boolean(mapped?.checkIn);
        saveStoredData(data);
        return mapped;
      } catch (err) {
        console.warn('Failed to fetch today attendance from backend:', err);
      }
    }
    await delay();
    const data = getStoredData();
    const today = data.history.find((d) => d.dateKey === todayKey);
    return today || null;
  },

  // 2. Check in (Strictly once per day)
  async checkIn({ time, workMode = 'Office', notes = '', locationMismatch = false, gpsLocation = null } = {}) {
    const todayKey = getTodayIsoKey();
    const data = getStoredData();
    let today = data.history.find((d) => d.dateKey === todayKey);

    if (today && (today.checkIn || today.checkOut)) {
      throw new Error('Daily check-in already used for today. Only one check-in per day is permitted.');
    }

    const now = new Date();
    const currentPunchTime =
      time ||
      `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    // Acquire GPS fast with 800ms fallback to keep check-in instant
    let capturedGps = gpsLocation;
    if (!capturedGps) {
      try {
        capturedGps = await Promise.race([
          acquireDeviceLocation('bengaluru'),
          new Promise((resolve) => setTimeout(() => resolve(null), 800)),
        ]);
      } catch {
        capturedGps = null;
      }
      if (!capturedGps) {
        capturedGps = {
          lat: 12.9716,
          lng: 77.5946,
          accuracy: 10,
          timestamp: new Date().toISOString(),
          source: 'device_gps',
          address: 'Technomold HQ · Bengaluru Office',
          geofence: { isInside: true, distanceMeters: 45 },
          isSimulated: true,
        };
      }
    }

    // Check geofence mismatch
    let isMismatch = locationMismatch;
    if (workMode === 'Office' && capturedGps?.geofence && !capturedGps.geofence.isInside) {
      isMismatch = true;
    }

    const checkInTimestamp = Date.now();
    const display = getTodayDisplayDate(todayKey);

    if (!today) {
      today = {
        date: display.date,
        dateKey: todayKey,
        dayOfWeek: display.dayOfWeek,
        shift: { name: 'General', startTime: '09:30', endTime: '18:30' },
        checkIn: currentPunchTime,
        checkInTimeMs: checkInTimestamp,
        checkOut: null,
        breaks: [],
        activeBreak: null,
        workMode,
        locationMismatch: isMismatch,
        punchInGps: capturedGps,
        punchOutGps: null,
        notes,
      };
      data.history.unshift(today);
    } else {
      today.checkIn = currentPunchTime;
      today.checkInTimeMs = checkInTimestamp;
      today.workMode = workMode;
      today.locationMismatch = isMismatch;
      today.punchInGps = capturedGps;
      today.punchOutGps = null;
      today.notes = notes;
      today.checkOut = null;
      today.breaks = [];
      today.activeBreak = null;
      delete today.earlyDepartureReason;
    }

    data.hasUserCheckedIn = true;
    saveStoredData(data);
    if (hasBackendSession()) {
      await apiClient.post('/hrms/attendance', {
        workDate: todayKey,
        checkIn: currentPunchTime,
        workMode: String(workMode || 'office').toLowerCase(),
        notes,
        location: capturedGps,
        checkInLocation: capturedGps,
      });
    }
    return today;
  },

  // Undo Check in (Resets back to ready-to-check-in local UI state)
  async undoCheckIn() {
    const todayKey = getTodayIsoKey();
    const data = getStoredData();
    const today = data.history.find((d) => d.dateKey === todayKey);
    if (today) {
      today.checkIn = null;
      today.checkInTimeMs = null;
      today.checkOut = null;
      today.breaks = [];
      today.activeBreak = null;
      today.punchInGps = null;
      today.punchOutGps = null;
      delete today.earlyDepartureReason;
      data.hasUserCheckedIn = false;
    }
    saveStoredData(data);
    return today;
  },

  // 3. Start Break
  async startBreak(type = 'Lunch', startTime) {
    await delay();
    const todayKey = getTodayIsoKey();
    const data = getStoredData();
    const today = data.history.find((d) => d.dateKey === todayKey);
    if (!today || !today.checkIn) throw new Error('Must be checked in to start break');

    const breakId = `brk-${Date.now()}`;
    const start = startTime || new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
    const newBreak = {
      id: breakId,
      start,
      type,
      startMs: Date.now(),
    };

    today.activeBreak = newBreak;
    saveStoredData(data);
    if (hasBackendSession()) {
      await apiClient.post('/v1/attendance/break-start', {
        workDate: todayKey,
        type,
        start: new Date().toISOString(),
      }).catch(() => {});
    }
    return today;
  },

  // 4. End Break
  async endBreak(endTime) {
    await delay();
    const todayKey = getTodayIsoKey();
    const data = getStoredData();
    const today = data.history.find((d) => d.dateKey === todayKey);
    if (!today || !today.activeBreak) throw new Error('No active break found');

    const end = endTime || new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
    const startMin = timeStringToMinutes(today.activeBreak.start);
    const endMin = timeStringToMinutes(end);
    const durationMin = Math.max(1, endMin - startMin);

    const completedBreak = {
      id: today.activeBreak.id,
      start: today.activeBreak.start,
      end,
      durationMin,
      type: today.activeBreak.type,
    };

    today.breaks = [...(today.breaks || []), completedBreak];
    today.activeBreak = null;
    saveStoredData(data);
    if (hasBackendSession()) {
      const totalBreakMin = today.breaks.reduce((sum, b) => sum + Number(b.durationMin || 0), 0);
      await apiClient.post('/v1/attendance/break-end', {
        workDate: todayKey,
        end: new Date().toISOString(),
        breakMinutes: totalBreakMin,
      }).catch(() => {});
    }
    return today;
  },

  // 5. Check out
  async checkOut({ time, earlyReason = '', gpsLocation = null } = {}) {
    await delay();
    const todayKey = getTodayIsoKey();
    const data = getStoredData();
    const today = data.history.find((d) => d.dateKey === todayKey);
    if (!today || !today.checkIn) throw new Error('Cannot check out without prior check-in');

    const now = new Date();
    const currentOutTime =
      time ||
      `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    if (today.activeBreak) {
      const end = currentOutTime;
      const startMin = timeStringToMinutes(today.activeBreak.start);
      const endMin = timeStringToMinutes(end);
      const durationMin = Math.max(1, endMin - startMin);
      today.breaks.push({
        id: today.activeBreak.id,
        start: today.activeBreak.start,
        end,
        durationMin,
        type: today.activeBreak.type,
      });
      today.activeBreak = null;
    }

    const capturedGps = gpsLocation || (await acquireDeviceLocation('bengaluru'));

    today.checkOut = currentOutTime;
    today.punchOutGps = capturedGps;
    if (earlyReason) {
      today.earlyDepartureReason = earlyReason;
    }

    saveStoredData(data);
    if (hasBackendSession()) {
      await apiClient.post('/hrms/attendance', {
        workDate: todayKey,
        checkOut: currentOutTime,
        notes: earlyReason || undefined,
        location: capturedGps,
        checkOutLocation: capturedGps,
      });
    }
    return today;
  },

  // 6. Undo Check Out (Reversible within window)
  async undoCheckOut() {
    await delay();
    const todayKey = getTodayIsoKey();
    const data = getStoredData();
    const today = data.history.find((d) => d.dateKey === todayKey);
    if (!today) throw new Error('Today record not found');

    today.checkOut = null;
    today.punchOutGps = null;
    delete today.earlyDepartureReason;

    saveStoredData(data);
    return today;
  },

  // 7. Get Month Records
  async getMonth(year = new Date().getFullYear(), month = new Date().getMonth() + 1) {
    const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
    if (hasBackendSession()) {
      try {
        const empId = getActiveEmployeeId();
        const fromDate = `${monthPrefix}-01`;
        const lastDay = String(new Date(year, month, 0).getDate()).padStart(2, '0');
        const toDate = `${monthPrefix}-${lastDay}`;
        const query = empId && empId !== 'guest'
          ? `/v1/attendance?employeeId=${encodeURIComponent(empId)}&fromDate=${fromDate}&toDate=${toDate}`
          : `/v1/attendance?fromDate=${fromDate}&toDate=${toDate}`;
        const res = await apiClient.get(query);
        const rows = Array.isArray(res?.data) ? res.data : [];
        const data = getStoredData();
        const existingByDate = new Map((data.history || []).map((d) => [d.dateKey, d]));
        const mapped = rows.map((r) => mapServerAttendanceRecord(r, existingByDate.get(r.workDate || r.work_date))).filter(Boolean);
        const others = (data.history || []).filter((d) => !String(d.dateKey || '').startsWith(monthPrefix));
        data.history = [...mapped, ...others];
        saveStoredData(data);
        return mapped;
      } catch (err) {
        console.warn('Failed to fetch manager month attendance from backend:', err);
      }
    }
    await delay();
    const data = getStoredData();
    return (data.history || []).filter((d) => String(d.dateKey || '').startsWith(monthPrefix));
  },

  // 8. Submit Regularisation
  async regularise(payload) {
    if (hasBackendSession()) {
      const res = await apiClient.post('/v1/attendance/regularizations', {
        workDate: payload.dateKey || payload.date || getTodayIsoKey(),
        issueType: payload.issueType,
        correctedCheckIn: payload.requestedCheckIn || null,
        correctedCheckOut: payload.requestedCheckOut || null,
        reason: payload.reason,
      });
      if (res?.data) {
        const created = {
          id: res.data.id,
          date: payload.date || res.data.workDate,
          dateKey: res.data.workDate,
          issueType: res.data.issueType,
          requestedCheckIn: res.data.correctedCheckIn,
          requestedCheckOut: res.data.correctedCheckOut,
          reason: res.data.reason,
          status: res.data.status || 'Pending',
          submittedAt: 'Just now',
          decidedBy: res.data.reviewedBy || 'HR / Admin',
        };
        const data = getStoredData();
        data.regularisations = [created, ...(data.regularisations || [])];
        saveStoredData(data);
        return created;
      }
    }
    await delay();
    const data = getStoredData();
    const newReg = {
      id: `REG-${Math.floor(100 + Math.random() * 900)}`,
      date: payload.date,
      dateKey: payload.dateKey,
      issueType: payload.issueType,
      requestedCheckIn: payload.requestedCheckIn,
      requestedCheckOut: payload.requestedCheckOut,
      breakMin: payload.breakMin || 60,
      reason: payload.reason,
      attachmentName: payload.attachmentName || null,
      status: 'Pending',
      submittedAt: 'Just now',
      decidedBy: 'Rahul Menon (Director, Engineering)',
      decisionNote: null,
    };

    data.regularisations = [newReg, ...(data.regularisations || [])];
    saveStoredData(data);
    return newReg;
  },

  // 9. Withdraw Regularisation
  async withdrawRegularisation(id) {
    await delay();
    const data = getStoredData();
    data.regularisations = (data.regularisations || []).filter((r) => r.id !== id);
    saveStoredData(data);
    return id;
  },

  // 10. List Regularisations
  async listRegularisations() {
    if (hasBackendSession()) {
      try {
        const res = await apiClient.get('/v1/attendance/regularizations');
        const rows = Array.isArray(res?.data) ? res.data : [];
        const mapped = rows.map((r) => ({
          id: r.id,
          date: r.workDate,
          dateKey: r.workDate,
          issueType: r.issueType,
          requestedCheckIn: r.correctedCheckIn,
          requestedCheckOut: r.correctedCheckOut,
          reason: r.reason,
          status: r.status || 'Pending',
          submittedAt: (r.createdAt || '').slice(0, 10),
          decidedBy: r.reviewedBy || 'HR / Admin',
        }));
        const data = getStoredData();
        data.regularisations = mapped;
        saveStoredData(data);
        return mapped;
      } catch (err) {
        console.warn('Failed to load manager regularizations from backend:', err);
      }
    }
    await delay();
    const data = getStoredData();
    return data.regularisations || [];
  },
};


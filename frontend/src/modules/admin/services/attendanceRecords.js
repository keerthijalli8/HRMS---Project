import { apiClient, getStoredToken } from "../../../api/index.js";
import { normalizeGpsLocation } from "../../../services/gps.js";

const ATTENDANCE_RECORDS_KEY = "hrms-attendance-records-v2";

const recordKey = (record) => `${record.date}:${record.employeeId}`;

export async function syncAttendanceRecordsFromApi() {
  const token = getStoredToken();
  if (!token || token.startsWith("hrms-test-only:")) return readAttendanceRecords();
  try {
    const existingMap = new Map(readAttendanceRecords().map((rec) => [recordKey(rec), rec]));
    const res = await apiClient.get("/v1/attendance");
    const rows = Array.isArray(res?.data) ? res.data : [];
    const mapped = rows.map((r) => {
      const prev = existingMap.get(`${r.workDate}:${r.employeeId}`) || {};
      const serverBreaks = Array.isArray(r.breaks) ? r.breaks : [];
      const openServerBreak = r.activeBreak || serverBreaks.find((b) => b && !b.end) || null;
      const completedServerBreaks = serverBreaks
        .filter((b) => b && b.end)
        .map((b) => ({
          start: b.startIso || b.start,
          end: b.endIso || b.end,
          reason: b.reason || b.type || "",
          durationMs: Math.max(0, Number(b.durationSeconds || 0) * 1000),
        }));
      const hasServerBreakData = serverBreaks.length > 0 || Boolean(openServerBreak);
      const resolvedInLoc =
        normalizeGpsLocation(r.checkInLocation || r.location?.checkInLocation || r.location, { workMode: r.workMode || prev.workMode || "office" }) ||
        prev.checkInLocation ||
        null;
      const resolvedOutLoc =
        normalizeGpsLocation(r.checkOutLocation || r.location?.checkOutLocation, { workMode: r.workMode || prev.workMode || "office" }) ||
        prev.checkOutLocation ||
        null;
      return {
        ...prev,
        id: r.id,
        date: r.workDate,
        employeeId: r.employeeId,
        checkIn: r.checkIn || prev.checkIn || "",
        checkOut: r.checkOut || prev.checkOut || "",
        workMode: r.workMode || prev.workMode || "office",
        status: r.status || prev.status || "Present",
        notes: r.notes || prev.notes || "",
        breakMinutes: r.breakMinutes || prev.breakMinutes || 0,
        location: r.location && Object.keys(r.location).length ? r.location : (prev.location || {}),
        checkInLocation: resolvedInLoc,
        checkOutLocation: resolvedOutLoc,
        breaks: hasServerBreakData ? completedServerBreaks : (prev.breaks || []),
        activeBreakStart: hasServerBreakData
          ? (openServerBreak ? (openServerBreak.startIso || openServerBreak.start) : null)
          : (prev.activeBreakStart || null),
        activeBreakReason: hasServerBreakData
          ? (openServerBreak ? (openServerBreak.reason || openServerBreak.type || "") : "")
          : (prev.activeBreakReason || ""),
      };
    });
    localStorage.setItem(ATTENDANCE_RECORDS_KEY, JSON.stringify(mapped));
    window.dispatchEvent(new Event("hrms-attendance-updated"));
    return mapped;
  } catch (error) {
    console.warn("Unable to sync admin attendance records from API:", error);
    return readAttendanceRecords();
  }
}

export function readAttendanceRecords() {
  try {
    const saved = localStorage.getItem(ATTENDANCE_RECORDS_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) {
      throw new TypeError("Saved attendance records must be an array.");
    }

    const uniqueRecords = new Map();
    parsed.forEach((record) => {
      if (record?.date && record?.employeeId) uniqueRecords.set(recordKey(record), record);
    });
    return [...uniqueRecords.values()];
  } catch (error) {
    console.error("Unable to load attendance records.", error);
    return [];
  }
}

export function readAttendanceRecord(date, employeeId) {
  return readAttendanceRecords().find(
    (record) => record.date === date && record.employeeId === employeeId
  ) || null;
}

export function saveAttendanceRecord(record) {
  if (!record?.date || !record?.employeeId) {
    throw new TypeError("Attendance records require a date and employee ID.");
  }

  const records = readAttendanceRecords();
  const nextRecords = [
    ...records.filter((item) => recordKey(item) !== recordKey(record)),
    record,
  ];
  localStorage.setItem(ATTENDANCE_RECORDS_KEY, JSON.stringify(nextRecords));
  window.dispatchEvent(new Event("hrms-attendance-updated"));
  return record;
}

export async function punchInToApi(payload = {}) {
  const token = getStoredToken();
  if (!token || token.startsWith("hrms-test-only:")) return null;
  return apiClient.post("/v1/attendance/punch-in", payload);
}

export async function punchOutToApi(payload = {}) {
  const token = getStoredToken();
  if (!token || token.startsWith("hrms-test-only:")) return null;
  return apiClient.post("/v1/attendance/punch-out", payload);
}

export async function startBreakToApi(payload = {}) {
  const token = getStoredToken();
  if (!token || token.startsWith("hrms-test-only:")) return null;
  return apiClient.post("/v1/attendance/break-start", payload);
}

export async function endBreakToApi(payload = {}) {
  const token = getStoredToken();
  if (!token || token.startsWith("hrms-test-only:")) return null;
  return apiClient.post("/v1/attendance/break-end", payload);
}

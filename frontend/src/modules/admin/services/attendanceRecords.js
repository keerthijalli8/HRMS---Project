import { apiClient, getStoredToken } from "../../../api/index.js";

const ATTENDANCE_RECORDS_KEY = "hrms-attendance-records-v2";

const recordKey = (record) => `${record.date}:${record.employeeId}`;

export async function syncAttendanceRecordsFromApi() {
  const token = getStoredToken();
  if (!token || token.startsWith("hrms-test-only:")) return readAttendanceRecords();
  try {
    const res = await apiClient.get("/v1/attendance");
    const rows = Array.isArray(res?.data) ? res.data : [];
    const mapped = rows.map((r) => ({
      id: r.id,
      date: r.workDate,
      employeeId: r.employeeId,
      checkIn: r.checkIn || "",
      checkOut: r.checkOut || "",
      workMode: r.workMode || "office",
      status: r.status || "Present",
      notes: r.notes || "",
      breakMinutes: r.breakMinutes || 0,
      location: r.location || {},
    }));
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

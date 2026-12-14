import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, LogIn, LogOut, MapPin } from "lucide-react";
import { apiClient, hasBackendSession } from "../api/index.js";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  DEFAULT_OFFICE_KEY,
  captureUnifiedGpsLocation,
  formatCoordinates,
} from "../services/gps.js";
import "./HeaderGpsPunchButton.css";

const GPS_SESSION_CACHE_KEY = "hrms_header_gps_cache_v1";
const GPS_CACHE_TTL_MS = 2 * 60 * 1000;

function getKolkataDateKey(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function readCachedGps() {
  try {
    const raw = sessionStorage.getItem(GPS_SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.savedAt && Date.now() - parsed.savedAt < GPS_CACHE_TTL_MS && parsed?.loc) {
      return parsed.loc;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedGps(loc) {
  try {
    sessionStorage.setItem(
      GPS_SESSION_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), loc })
    );
  } catch {
    // ignore storage errors
  }
}

function readLocalPunchRecord(storageKey) {
  try {
    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeLocalPunchRecord(storageKey, record) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(record));
  } catch {
    // ignore storage errors
  }
}

function formatShortLocation(loc) {
  if (!loc) return "Detect GPS";
  return (
    loc.areaCity ||
    loc.label ||
    loc.address ||
    (Number.isFinite(Number(loc.latitude ?? loc.lat)) &&
    Number.isFinite(Number(loc.longitude ?? loc.lng))
      ? formatCoordinates(loc.latitude ?? loc.lat, loc.longitude ?? loc.lng)
      : "GPS Ready")
  );
}

export function HeaderGpsPunchButton() {
  const { user: authUser } = useAuth();
  const empId = authUser?.employeeId || authUser?.employee_id || authUser?.id || "";
  const todayKey = getKolkataDateKey();
  const localStorageKey = `hrms-header-punch-${empId || authUser?.role || "user"}-${todayKey}`;

  const [currentGps, setCurrentGps] = useState(() => readCachedGps());
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [todayRecord, setTodayRecord] = useState(() =>
    hasBackendSession() ? null : readLocalPunchRecord(localStorageKey)
  );
  const [feedback, setFeedback] = useState(null);

  const showToast = useCallback((message, isError = false) => {
    setFeedback({ message, isError });
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const refreshTodayStatus = useCallback(async () => {
    if (!hasBackendSession() || !empId) {
      setTodayRecord(readLocalPunchRecord(localStorageKey));
      return;
    }
    try {
      const qs = new URLSearchParams({
        employeeId: empId,
        fromDate: todayKey,
        toDate: todayKey,
      }).toString();
      const res = await apiClient.get(`/v1/attendance?${qs}`);
      const rows = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      const match =
        rows.find(
          (row) =>
            row.workDate === todayKey &&
            (!empId || String(row.employeeId || "").toLowerCase() === String(empId).toLowerCase())
        ) || null;
      setTodayRecord(match);
    } catch {
      // Keep current state if transient network error
    }
  }, [empId, localStorageKey, todayKey]);

  const detectCurrentLocation = useCallback(
    async ({ notify = false, force = false } = {}) => {
      if (!force) {
        const cached = readCachedGps();
        if (cached && !cached.isSimulated) {
          setCurrentGps(cached);
          return cached;
        }
      }
      setLocating(true);
      try {
        const gps = await captureUnifiedGpsLocation({
          workMode: "Office",
          officeKey: DEFAULT_OFFICE_KEY,
          allowFallback: true,
        });
        setCurrentGps(gps);
        writeCachedGps(gps);
        if (notify) {
          const coords = formatCoordinates(gps.latitude ?? gps.lat, gps.longitude ?? gps.lng);
          showToast(
            `${gps.isSimulated ? "Fallback" : "GPS"} location: ${formatShortLocation(gps)} (${coords})`
          );
        }
        return gps;
      } catch (err) {
        if (notify) {
          showToast(err?.message || "Unable to read GPS location.", true);
        }
        return null;
      } finally {
        setLocating(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    refreshTodayStatus();
    detectCurrentLocation({ notify: false, force: false });
  }, [refreshTodayStatus, detectCurrentLocation]);

  useEffect(() => {
    const onAttendanceUpdated = () => {
      refreshTodayStatus();
    };
    window.addEventListener("hrms-attendance-updated", onAttendanceUpdated);
    return () => window.removeEventListener("hrms-attendance-updated", onAttendanceUpdated);
  }, [refreshTodayStatus]);

  const isCheckedIn = Boolean(todayRecord?.checkIn);
  const isCheckedOut = Boolean(todayRecord?.checkOut);

  const handleCheckIn = async () => {
    if (submitting || isCheckedIn) return;
    setSubmitting(true);
    try {
      const gps = await detectCurrentLocation({ notify: false, force: true });
      const activeLoc = todayRecord?.checkInLocation || gps;
      if (hasBackendSession()) {
        const res = await apiClient.post("/v1/attendance/punch-in", {
          workDate: todayKey,
          workMode: "Office",
          location: activeLoc,
          checkInLocation: activeLoc,
        });
        const saved = res?.data || {
          workDate: todayKey,
          checkIn: new Date().toLocaleTimeString("en-GB", { hour12: false }),
          checkInLocation: activeLoc,
          location: activeLoc,
        };
        setTodayRecord(saved);
      } else {
        const localRec = {
          workDate: todayKey,
          employeeId: empId || "USER",
          checkIn: new Date().toISOString(),
          checkOut: null,
          checkInLocation: activeLoc,
          location: activeLoc,
        };
        writeLocalPunchRecord(localStorageKey, localRec);
        setTodayRecord(localRec);
      }
      window.dispatchEvent(new Event("hrms-attendance-updated"));
      showToast(`Checked in · ${formatShortLocation(activeLoc)}`);
    } catch (err) {
      showToast(err?.data?.message || err?.message || "Check-in failed.", true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async () => {
    if (submitting || !isCheckedIn || isCheckedOut) return;
    setSubmitting(true);
    try {
      const gps = await detectCurrentLocation({ notify: false, force: true });
      if (hasBackendSession()) {
        const res = await apiClient.post("/v1/attendance/punch-out", {
          workDate: todayKey,
          location: gps,
          checkOutLocation: gps,
        });
        const saved = res?.data || {
          ...todayRecord,
          checkOut: new Date().toLocaleTimeString("en-GB", { hour12: false }),
          checkOutLocation: gps,
          location: gps,
        };
        setTodayRecord(saved);
      } else {
        const localRec = {
          ...(todayRecord || { workDate: todayKey }),
          checkOut: new Date().toISOString(),
          checkOutLocation: gps,
          location: gps,
        };
        writeLocalPunchRecord(localStorageKey, localRec);
        setTodayRecord(localRec);
      }
      window.dispatchEvent(new Event("hrms-attendance-updated"));
      showToast(`Checked out · ${formatShortLocation(gps)}`);
    } catch (err) {
      showToast(err?.data?.message || err?.message || "Check-out failed.", true);
    } finally {
      setSubmitting(false);
    }
  };

  const gpsTitle = currentGps
    ? `${formatShortLocation(currentGps)} (${formatCoordinates(
        currentGps.latitude ?? currentGps.lat,
        currentGps.longitude ?? currentGps.lng
      )}) · ${currentGps.isSimulated ? "Simulated fallback" : `GPS ±${currentGps.accuracy || 15}m`} — click to refresh`
    : "Click to detect current GPS location";

  return (
    <div className="hrms-header-gps-wrap">
      <button
        type="button"
        className="hrms-header-gps-pill"
        onClick={() => detectCurrentLocation({ notify: true, force: true })}
        title={gpsTitle}
        aria-label={gpsTitle}
        disabled={locating}
      >
        {locating ? (
          <Loader2 size={13} className="hrms-header-gps-spin" />
        ) : (
          <MapPin size={13} />
        )}
        <span className="hrms-header-gps-pill-text">
          {locating ? "Locating..." : formatShortLocation(currentGps)}
        </span>
      </button>

      {isCheckedOut ? (
        <span
          className="hrms-header-gps-status-pill"
          title={`Checked out at ${todayRecord.checkOut}${
            todayRecord.checkOutLocation
              ? ` · ${formatShortLocation(todayRecord.checkOutLocation)}`
              : ""
          }`}
        >
          <Check size={13} />
          <span>Checked Out</span>
        </span>
      ) : isCheckedIn ? (
        <button
          type="button"
          className="hrms-header-gps-punch-btn is-checked-in"
          onClick={handleCheckOut}
          disabled={submitting}
          title={`Checked in at ${todayRecord.checkIn}. Click to Check Out with current GPS.`}
        >
          {submitting ? (
            <Loader2 size={13} className="hrms-header-gps-spin" />
          ) : (
            <LogOut size={13} />
          )}
          <span>{submitting ? "Checking Out..." : "Check Out"}</span>
        </button>
      ) : (
        <button
          type="button"
          className="hrms-header-gps-punch-btn"
          onClick={handleCheckIn}
          disabled={submitting}
          title="Check In and store current GPS location"
        >
          {submitting ? (
            <Loader2 size={13} className="hrms-header-gps-spin" />
          ) : (
            <LogIn size={13} />
          )}
          <span>{submitting ? "Checking In..." : "Check In"}</span>
        </button>
      )}

      {feedback && (
        <div
          className={`hrms-header-gps-toast${feedback.isError ? " is-error" : ""}`}
          role="status"
        >
          {feedback.message}
        </div>
      )}
    </div>
  );
}
export default HeaderGpsPunchButton;

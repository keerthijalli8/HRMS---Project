import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useAttendance } from '../../context/AttendanceContext.jsx';
import { WorkTimer } from './WorkTimer.jsx';
import { CheckInOutButton } from './CheckInOutButton.jsx';
import { formatDisplayDate, getTodayDateKey } from '../../services/attendanceLog.js';
import { WfhRequestModal } from '../wfo/WfhRequestModal.jsx';
import { Icon } from '../Icon.jsx';

const LOC_STORAGE_PREFIX = 'hrms_attendance_area_city_v1';
const DEFAULT_LOCATION = {
  areaCity: 'HITEC City, Hyderabad',
  lat: 17.4435,
  lng: 78.3772
};

async function fetchAreaAndCity(fallback = DEFAULT_LOCATION) {
  if (typeof window === 'undefined' || !('geolocation' in navigator)) {
    return { ...fallback };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
            latitude
          )}&lon=${encodeURIComponent(longitude)}`;
          const res = await fetch(url, {
            headers: { Accept: 'application/json' }
          });
          if (!res.ok) throw new Error('Reverse geocode failed');

          const data = await res.json();
          const addr = data?.address || {};
          const area =
            addr.suburb ||
            addr.neighbourhood ||
            addr.city_district ||
            addr.town ||
            addr.village ||
            '';
          const city =
            addr.city ||
            addr.state_district ||
            addr.county ||
            addr.state ||
            '';

          const areaCity =
            [...new Set([area, city].filter(Boolean))].join(', ') ||
            `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`;

          resolve({
            areaCity,
            lat: latitude,
            lng: longitude
          });
        } catch {
          resolve({
            areaCity: `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`,
            lat: latitude,
            lng: longitude
          });
        }
      },
      () => resolve({ ...fallback }),
      {
        enableHighAccuracy: true,
        timeout: 7000,
        maximumAge: 0
      }
    );
  });
}

function getExternalMapUrl(loc) {
  if (loc && typeof loc.lat === 'number' && typeof loc.lng === 'number') {
    return `https://www.google.com/maps?q=${loc.lat},${loc.lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    loc?.areaCity || DEFAULT_LOCATION.areaCity
  )}`;
}

function CompactLocationBox({ title, timeText, locData, isFetching, emptyText }) {
  const hasData = Boolean(locData && locData.areaCity);

  return (
    <div className="px-3 py-2.5 rounded-xl bg-surface2/70 border border-line/80 flex flex-col gap-1 min-w-0">
      <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-muted">
        <span>{title}</span>
        {timeText && <span className="font-mono text-ink/80">{timeText}</span>}
      </div>

      <div className="text-xs font-semibold text-ink truncate">
        {isFetching
          ? 'Fetching location...'
          : hasData
          ? locData.areaCity
          : emptyText}
      </div>

      {hasData && !isFetching && (
        <div className="pt-0.5">
          <a
            href={getExternalMapUrl(locData)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
          >
            <Icon name="map-pin" className="w-3 h-3" />
            <span>View on Maps</span>
          </a>
        </div>
      )}
    </div>
  );
}

export const TodayAttendanceCard = ({ currentUser, onTriggerToast }) => {
  const {
    state,
    checkInFormatted,
    checkOutFormatted
  } = useAttendance();

  const [selectedMode, setSelectedMode] = useState('office');
  const [wfhModalOpen, setWfhModalOpen] = useState(false);
  const [fetchingType, setFetchingType] = useState(null); // 'checkin' | 'checkout' | null

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const todayFormatted = useMemo(() => formatDisplayDate(todayKey), [todayKey]);

  const storageKey = `${LOC_STORAGE_PREFIX}_${
    currentUser?.id || currentUser?.employeeId || 'default'
  }_${todayKey}`;

  const [locations, setLocations] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : { checkIn: null, checkOut: null };
    } catch {
      return { checkIn: null, checkOut: null };
    }
  });

  const prevCheckInRef = useRef(checkInFormatted);
  const prevCheckOutRef = useRef(checkOutFormatted);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(locations));
    } catch {}
  }, [storageKey, locations]);

  // Capture Check-In area & city when checked in
  useEffect(() => {
    const hasCheckedIn = Boolean(checkInFormatted) || state === 'working' || state === 'on_break' || state === 'checked_out';
    const justChanged = !prevCheckInRef.current && Boolean(checkInFormatted);
    prevCheckInRef.current = checkInFormatted;

    if (hasCheckedIn && (!locations.checkIn || justChanged)) {
      let active = true;
      setFetchingType('checkin');
      fetchAreaAndCity().then((data) => {
        if (!active) return;
        setLocations((prev) => ({
          ...prev,
          checkIn: prev.checkIn && !justChanged ? prev.checkIn : data
        }));
        setFetchingType(null);
        if (justChanged) {
          onTriggerToast?.(`Check-In Location: ${data.areaCity}`);
        }
      });
      return () => {
        active = false;
      };
    }
  }, [checkInFormatted, state, locations.checkIn, onTriggerToast]);

  // Capture Check-Out area & city separately when checked out
  useEffect(() => {
    const hasCheckedOut = Boolean(checkOutFormatted) || state === 'checked_out';
    const justChanged = !prevCheckOutRef.current && Boolean(checkOutFormatted);
    prevCheckOutRef.current = checkOutFormatted;

    if (hasCheckedOut && (!locations.checkOut || justChanged)) {
      let active = true;
      setFetchingType('checkout');
      fetchAreaAndCity().then((data) => {
        if (!active) return;
        setLocations((prev) => ({
          ...prev,
          checkOut: data
        }));
        setFetchingType(null);
        if (justChanged) {
          onTriggerToast?.(`Check-Out Location: ${data.areaCity}`);
        }
      });
      return () => {
        active = false;
      };
    }
  }, [checkOutFormatted, state, locations.checkOut, onTriggerToast]);

  return (
    <div className="glass-card !p-4 border border-line rounded-xl flex flex-col gap-3 relative w-full min-w-0">
      {/* 1. Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1 text-left">
          <div className="flex flex-wrap items-center gap-2">
            <Icon name="clock" className="w-4 h-4 text-accent" />
            <h2 className="font-display text-sm sm:text-base font-semibold text-ink leading-tight">
              Today's Attendance
            </h2>
            <span className="text-[11px] font-medium text-muted bg-surface2 px-2.5 py-1 rounded-lg whitespace-nowrap">
              Shift: 09:00 AM – 06:00 PM
            </span>
          </div>
          <div className="text-xs text-muted font-medium">
            {todayFormatted} (Asia/Kolkata)
          </div>
        </div>

        {/* Status Badge */}
        <div className="flex flex-wrap items-center gap-2">
          {state === 'not_checked_in' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-muted bg-white/5">
              <span className="w-2 h-2 rounded-full bg-muted" />
              <span>Not Checked In</span>
            </span>
          )}
          {state === 'working' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold text-good bg-good/15">
              <span className="w-2 h-2 rounded-full bg-good" />
              <span>Working</span>
            </span>
          )}
          {state === 'on_break' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold text-warn bg-warn/15">
              <span className="w-2 h-2 rounded-full bg-warn" />
              <span>On Break</span>
            </span>
          )}
          {state === 'checked_out' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold text-info bg-info/15">
              <span className="w-2 h-2 rounded-full bg-info" />
              <span>Checked Out</span>
            </span>
          )}
        </div>
      </div>

      {/* 2. Live Timer */}
      <WorkTimer />

      {/* 3. Compact Check-In & Check-Out Area/City + View on Maps */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <CompactLocationBox
          title="Check-In Location"
          timeText={checkInFormatted}
          locData={locations.checkIn}
          isFetching={fetchingType === 'checkin'}
          emptyText="Not checked in yet"
        />

        <CompactLocationBox
          title="Check-Out Location"
          timeText={checkOutFormatted}
          locData={locations.checkOut}
          isFetching={fetchingType === 'checkout'}
          emptyText="Not checked out yet"
        />
      </div>

      {/* 4. Action Controls & WFH Request */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line">
        <div className="flex flex-wrap items-center gap-3">
          {state === 'not_checked_in' && (
            <div className="inline-flex items-center gap-1 bg-surface2 border border-line p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setSelectedMode('office')}
                className={`h-8 min-w-[64px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  selectedMode === 'office'
                    ? 'bg-accent text-on-accent'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Office
              </button>
              <button
                type="button"
                onClick={() => setSelectedMode('wfh')}
                className={`h-8 min-w-[64px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  selectedMode === 'wfh'
                    ? 'bg-accent text-on-accent'
                    : 'text-muted hover:text-ink'
                }`}
              >
                WFH
              </button>
            </div>
          )}

          {/* Core Check In / Check Out / Break Button Controller */}
          <CheckInOutButton
            selectedMode={selectedMode}
            onTriggerToast={onTriggerToast}
          />
        </div>

        {/* Right Action: Request WFH Pass */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setWfhModalOpen(true)}
            className="h-9 px-3 rounded-lg bg-surface2 border border-line hover:border-accent text-xs font-semibold text-ink flex items-center gap-1.5 transition cursor-pointer"
          >
            <Icon name="calendar" className="w-3.5 h-3.5 text-accent" />
            <span>Request WFH Pass</span>
          </button>
        </div>
      </div>

      {/* WFH Request Modal */}
      <WfhRequestModal
        isOpen={wfhModalOpen}
        onClose={() => setWfhModalOpen(false)}
        currentUser={currentUser}
        onTriggerToast={onTriggerToast}
      />
    </div>
  );
};
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { loadHolidays, syncHolidaysFromApi } from '../services/holidayStore.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';

const DEFAULT_FESTIVAL_HOLIDAYS = [
  // January
  { date: '2026-01-01', name: "New Year's Day", type: 'Public Holiday', category: 'Festival' },
  { date: '2026-01-14', name: 'Bhogi', type: 'Public Holiday', category: 'Festival' },
  { date: '2026-01-15', name: 'Makar Sankranti / Pongal', type: 'Public Holiday', category: 'Festival' },
  { date: '2026-01-26', name: 'Republic Day', type: 'Public Holiday', category: 'National Festival' },

  // February
  { date: '2026-02-15', name: 'Maha Shivaratri', type: 'Public Holiday', category: 'Festival' },

  // March
  { date: '2026-03-04', name: 'Holi', type: 'Public Holiday', category: 'Festival' },
  { date: '2026-03-19', name: 'Ugadi / Gudi Padwa', type: 'Public Holiday', category: 'Festival' },
  { date: '2026-03-20', name: 'Eid-ul-Fitr (Ramzan)', type: 'Public Holiday', category: 'Festival' },
  { date: '2026-03-27', name: 'Sri Rama Navami', type: 'Public Holiday', category: 'Festival' },

  // April
  { date: '2026-04-03', name: 'Good Friday', type: 'Public Holiday', category: 'Festival' },
  { date: '2026-04-14', name: 'Dr. B.R. Ambedkar Jayanti', type: 'Public Holiday', category: 'Public Holiday' },

  // May
  { date: '2026-05-01', name: 'May Day / Labour Day', type: 'Public Holiday', category: 'Public Holiday' },
  { date: '2026-05-27', name: 'Bakrid / Eid-ul-Adha', type: 'Public Holiday', category: 'Festival' },

  // June
  { date: '2026-06-26', name: 'Muharram', type: 'Public Holiday', category: 'Festival' },

  // July
  { date: '2026-07-16', name: 'Rath Yatra', type: 'Public Holiday', category: 'Festival' },

  // August
  { date: '2026-08-15', name: 'Independence Day', type: 'Public Holiday', category: 'National Festival' },
  { date: '2026-08-28', name: 'Raksha Bandhan', type: 'Public Holiday', category: 'Festival' },

  // September
  { date: '2026-09-04', name: 'Sri Krishna Janmashtami', type: 'Public Holiday', category: 'Festival' },
  { date: '2026-09-14', name: 'Vinayaka Chavithi (Ganesh Chaturthi)', type: 'Public Holiday', category: 'Festival' },

  // October
  { date: '2026-10-02', name: 'Gandhi Jayanti', type: 'Public Holiday', category: 'National Festival' },
  { date: '2026-10-20', name: 'Dussehra / Vijaya Dashami', type: 'Public Holiday', category: 'Festival' },

  // November
  { date: '2026-11-08', name: 'Diwali / Deepavali', type: 'Public Holiday', category: 'Festival' },
  { date: '2026-11-24', name: 'Guru Nanak Jayanti', type: 'Public Holiday', category: 'Festival' },

  // December
  { date: '2026-12-25', name: 'Christmas Day', type: 'Public Holiday', category: 'Festival' }
];

function getTodayParts() {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth(), // 0-indexed (0 = Jan, 11 = Dec)
    day: now.getDate()
  };
}

// Calendar Component synced dynamically with real-time current date, Public Holiday Festivals & Holiday Store
export const LeaveCalendar = ({ selectedDate, onSelectDate }) => {
  const [storedHolidays, setStoredHolidays] = useState(() => loadHolidays());
  const [liveToday, setLiveToday] = useState(() => getTodayParts());

  const [viewYear, setViewYear] = useState(() => getTodayParts().year);
  const [viewMonth, setViewMonth] = useState(() => getTodayParts().month);
  const lastLiveKeyRef = useRef(`${liveToday.year}-${liveToday.month}`);

  // Sync Holiday Store & PostgreSQL updates
  useEffect(() => {
    const handleSync = () => setStoredHolidays(loadHolidays());
    const syncRemote = () => syncHolidaysFromApi().then(handleSync).catch(() => {});
    syncRemote();
    const unsubLive = subscribeLiveSync(['holidays', 'state'], syncRemote);
    window.addEventListener('hrms_holidays_updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      unsubLive?.();
      window.removeEventListener('hrms_holidays_updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  // Automatically track current date & rollover when month/day changes
  useEffect(() => {
    const checkDateChange = () => {
      const next = getTodayParts();
      setLiveToday((prev) =>
        prev.year === next.year && prev.month === next.month && prev.day === next.day
          ? prev
          : next
      );
    };

    checkDateChange();
    const timer = setInterval(checkDateChange, 30000);
    window.addEventListener('focus', checkDateChange);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', checkDateChange);
    };
  }, []);

  // When system month changes, automatically advance calendar view to the new month
  useEffect(() => {
    const currentKey = `${liveToday.year}-${liveToday.month}`;
    if (lastLiveKeyRef.current !== currentKey) {
      lastLiveKeyRef.current = currentKey;
      setViewYear(liveToday.year);
      setViewMonth(liveToday.month);
      onSelectDate?.(liveToday.day);
    }
  }, [liveToday.year, liveToday.month, liveToday.day, onSelectDate]);

  // Select today's date on initial mount if none is selected
  useEffect(() => {
    if (!selectedDate) {
      onSelectDate?.(liveToday.day);
    }
  }, []);

  const daysInMonth = useMemo(
    () => new Date(viewYear, viewMonth + 1, 0).getDate(),
    [viewYear, viewMonth]
  );

  const startDayOffset = useMemo(
    () => new Date(viewYear, viewMonth, 1).getDay(),
    [viewYear, viewMonth]
  );

  const monthName = useMemo(
    () =>
      new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
        month: 'long'
      }),
    [viewYear, viewMonth]
  );

  const shortMonthName = useMemo(
    () =>
      new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
        month: 'short'
      }),
    [viewYear, viewMonth]
  );

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const mmddSuffix = `-${String(viewMonth + 1).padStart(2, '0')}-`;
  const isCurrentMonthView =
    viewYear === liveToday.year && viewMonth === liveToday.month;

  const approvedDays = [4, 12, 18, 25];
  const pendingDays = [9, 21];

  // Combine default public holiday festivals + holiday store items for the active month
  const monthHolidaysMap = useMemo(() => {
    const map = new Map();

    DEFAULT_FESTIVAL_HOLIDAYS.forEach((h) => {
      if (h.date && h.date.includes(mmddSuffix)) {
        const day = parseInt(h.date.split('-')[2], 10);
        if (!isNaN(day) && day <= daysInMonth) {
          map.set(day, {
            ...h,
            date: `${monthPrefix}-${String(day).padStart(2, '0')}`
          });
        }
      }
    });

    (storedHolidays || []).forEach((h) => {
      if (h.date && h.date.startsWith(monthPrefix)) {
        const day = parseInt(h.date.split('-')[2], 10);
        if (!isNaN(day) && day <= daysInMonth) {
          map.set(day, h);
        }
      }
    });

    return map;
  }, [storedHolidays, monthPrefix, mmddSuffix, daysInMonth]);

  const monthFestivalsList = useMemo(
    () => Array.from(monthHolidaysMap.entries()).sort((a, b) => a[0] - b[0]),
    [monthHolidaysMap]
  );

  const handlePrevMonth = () => {
    setViewMonth((prev) => {
      if (prev === 0) {
        setViewYear((y) => y - 1);
        return 11;
      }
      return prev - 1;
    });
  };

  const handleNextMonth = () => {
    setViewMonth((prev) => {
      if (prev === 11) {
        setViewYear((y) => y + 1);
        return 0;
      }
      return prev + 1;
    });
  };

  const handleResetToToday = () => {
    const current = getTodayParts();
    setLiveToday(current);
    setViewYear(current.year);
    setViewMonth(current.month);
    onSelectDate?.(current.day);
  };

  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const activeSelectedDay =
    selectedDate && selectedDate <= daysInMonth
      ? selectedDate
      : isCurrentMonthView
      ? liveToday.day
      : 1;

  const selectedHolidayInfo = monthHolidaysMap.get(activeSelectedDay);

  return (
    <div className="flex flex-col gap-3 w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line/50">
        <div className="flex items-center gap-2">
          <span className="font-display font-semibold text-ink text-sm">
            {monthName} <span className="font-num">{viewYear}</span>
          </span>

          <div className="flex items-center gap-1 ml-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="px-2 py-0.5 rounded bg-surface2 border border-line text-[11px] font-semibold text-muted hover:text-ink cursor-pointer"
            >
              ‹
            </button>
            {!isCurrentMonthView && (
              <button
                type="button"
                onClick={handleResetToToday}
                className="px-2 py-0.5 rounded bg-accent/15 border border-accent/30 text-[10px] font-bold text-accent hover:bg-accent/25 cursor-pointer"
              >
                Today
              </button>
            )}
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="px-2 py-0.5 rounded bg-surface2 border border-line text-[11px] font-semibold text-muted hover:text-ink cursor-pointer"
            >
              ›
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-muted">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-accent2"></span> Approved
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full border border-ink/80"></span> Pending
          </span>
          <span className="flex items-center gap-1 text-warn">▲ Public Holiday Festival</span>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center font-display text-[10px] sm:text-[11px] text-muted uppercase">
        <span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
      </div>

      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {/* Blank pad for start day */}
        {Array.from({ length: startDayOffset }).map((_, i) => (
          <div key={`empty-${i}`} className="min-h-[40px] sm:min-h-[48px] rounded-lg bg-surface/30 opacity-40"></div>
        ))}

        {days.map((d) => {
          const isToday = isCurrentMonthView && d === liveToday.day;
          const isSelected = activeSelectedDay === d;
          const isApproved = approvedDays.includes(d);
          const isPending = pendingDays.includes(d);
          const holidayInfo = monthHolidaysMap.get(d);
          const isHoliday = !!holidayInfo;
          const dayOfWeek = (d + startDayOffset - 1) % 7;
          const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

          return (
            <button
              key={d}
              type="button"
              data-touch="compact"
              onClick={() => onSelectDate?.(d)}
              className={`min-h-[40px] sm:min-h-[48px] p-1 sm:p-2 rounded-lg border min-w-0 cursor-pointer flex flex-col justify-between items-start transition text-left relative ${
                isWeekend ? 'opacity-55' : ''
              } ${
                isSelected
                  ? 'ring-1 ring-accent border-accent bg-accent/10'
                  : isHoliday
                  ? 'border-amber-500/40 bg-amber-500/5 hover:bg-amber-500/10'
                  : 'border-line bg-surface2 hover:bg-surface2/80'
              } ${
                isToday ? 'border-accent text-accent font-bold' : 'text-ink'
              }`}
              aria-pressed={isSelected}
            >
              <span
                className={`text-[12px] tabular-nums font-num font-semibold ${
                  isToday ? 'text-accent font-bold' : 'text-ink'
                }`}
              >
                {d}
              </span>

              <div className="w-full flex items-center justify-end gap-1 mt-auto">
                {isHoliday && (
                  <span
                    className={`text-[10px] leading-none ${
                      holidayInfo.isOptional ? 'text-amber-400' : 'text-warn'
                    }`}
                    title={`${holidayInfo.name} (${holidayInfo.type || 'Public Holiday'})`}
                  >
                    ▲
                  </span>
                )}
                {isApproved && (
                  <span className="w-2 h-2 rounded-full bg-accent2" title="Approved Leave"></span>
                )}
                {isPending && (
                  <span className="w-2 h-2 rounded-full border border-ink" title="Pending Approval"></span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Month Public Holiday Festivals Strip */}
      {monthFestivalsList.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] px-1">
          <span className="text-muted font-semibold">{monthName} Festivals:</span>
          {monthFestivalsList.map(([dayNum, fest]) => (
            <button
              key={fest.date}
              type="button"
              onClick={() => onSelectDate?.(dayNum)}
              className={`px-2 py-0.5 rounded-md border text-[11px] font-medium transition cursor-pointer ${
                activeSelectedDay === dayNum
                  ? 'bg-amber-500/20 border-amber-400 text-ink font-semibold'
                  : 'bg-surface2/70 border-line text-muted hover:text-ink'
              }`}
            >
              {dayNum} {shortMonthName} • {fest.name}
            </button>
          ))}
        </div>
      )}

      {/* Selected Date Information Box */}
      <div className="border border-line rounded-lg p-3 bg-surface2/40 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <div>
          <span className="text-ink font-semibold">
            {activeSelectedDay} {shortMonthName} {viewYear}:{' '}
          </span>
          {selectedHolidayInfo
            ? `Public Holiday Festival — ${selectedHolidayInfo.name} (${
                selectedHolidayInfo.type || 'Public Holiday'
              }${selectedHolidayInfo.category ? ` · ${selectedHolidayInfo.category}` : ''}).`
            : isCurrentMonthView && activeSelectedDay === liveToday.day
            ? 'Today — 4 Team members on approved annual leave.'
            : approvedDays.includes(activeSelectedDay)
            ? 'Approved: Rohan Sharma (Tech Lead) - Casual Leave.'
            : pendingDays.includes(activeSelectedDay)
            ? 'Pending HR Approval: Deepa Nair (DevOps) - Medical Leave (2 Days).'
            : 'No scheduled leaves for workforce.'}
        </div>
        <button
          type="button"
          className="text-accent text-[11px] font-semibold hover:underline cursor-pointer"
          onClick={() =>
            alert(
              `Opening details for ${activeSelectedDay} ${shortMonthName} ${viewYear}${
                selectedHolidayInfo ? ` — ${selectedHolidayInfo.name}` : ''
              }`
            )
          }
        >
          View Shift Details
        </button>
      </div>
    </div>
  );
};
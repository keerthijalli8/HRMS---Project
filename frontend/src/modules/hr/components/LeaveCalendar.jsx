import React, { useState, useEffect } from 'react';
import { loadHolidays } from '../services/holidayStore.js';

// Calendar Component with exact specs integrated with Holiday Store
export const LeaveCalendar = ({ selectedDate, onSelectDate }) => {
  const [holidays, setHolidays] = useState(() => loadHolidays());

  useEffect(() => {
    const handleSync = () => setHolidays(loadHolidays());
    window.addEventListener("hrms_holidays_updated", handleSync);
    window.addEventListener("storage", handleSync);
    return () => {
      window.removeEventListener("hrms_holidays_updated", handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, []);

  const daysInMonth = 30; // November
  const startDayOffset = new Date(2026, 10, 1).getDay(); // starts on Sunday
  const approvedDays = [4, 12, 18, 25];
  const pendingDays = [9, 21];
  const today = 5;

  // Build a map of November 2026 holidays from the holiday store
  const novHolidaysMap = React.useMemo(() => {
    const map = new Map();
    holidays.forEach(h => {
      if (h.date && h.date.startsWith("2026-11")) {
        const parts = h.date.split("-");
        const day = parseInt(parts[2], 10);
        if (!isNaN(day)) {
          map.set(day, h);
        }
      }
    });
    return map;
  }, [holidays]);

  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  return (
    <div className="flex flex-col gap-3 w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line/50">
        <span className="font-display font-semibold text-ink text-sm">November <span className="font-num">2026</span></span>
        <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-muted">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-accent2"></span> Approved
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full border border-ink/80"></span> Pending
          </span>
          <span className="flex items-center gap-1 text-warn">▲ Holiday</span>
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

        {days.map(d => {
          const isToday = d === today;
          const isSelected = selectedDate === d;
          const isApproved = approvedDays.includes(d);
          const isPending = pendingDays.includes(d);
          const holidayInfo = novHolidaysMap.get(d);
          const isHoliday = !!holidayInfo;
          const dayOfWeek = (d + startDayOffset - 1) % 7;
          const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

          return (
            <button
              key={d}
              type="button"
              data-touch="compact"
              onClick={() => onSelectDate(d)}
              className={`min-h-[40px] sm:min-h-[48px] p-1 sm:p-2 rounded-lg border min-w-0 cursor-pointer flex flex-col justify-between items-start transition text-left relative ${
                isWeekend ? "opacity-55" : ""
              } ${
                isSelected ? "ring-1 ring-accent border-accent bg-accent/10" : "border-line bg-surface2 hover:bg-surface2/80"
              } ${
                isToday ? "border-accent text-accent font-bold" : "text-ink"
              }`}
              aria-pressed={isSelected}
            >
              <span className={`text-[12px] tabular-nums font-num font-semibold ${isToday ? "text-accent font-bold" : "text-ink"}`}>{d}</span>
              
              <div className="w-full flex items-center justify-end gap-1 mt-auto">
                {isHoliday && (
                  <span
                    className={`text-[10px] leading-none ${holidayInfo.isOptional ? "text-amber-400" : "text-warn"}`}
                    title={`${holidayInfo.name} (${holidayInfo.type})`}
                  >
                    ▲
                  </span>
                )}
                {isApproved && <span className="w-2 h-2 rounded-full bg-accent2" title="Approved Leave"></span>}
                {isPending && <span className="w-2 h-2 rounded-full border border-ink" title="Pending Approval"></span>}
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Date Information Box */}
      <div className="border border-line rounded-lg p-3 bg-surface2/40 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <div>
          <span className="text-ink font-semibold">{selectedDate} Nov 2026: </span>
          {selectedDate === 5 ? "Today — 4 Team members on approved annual leave." :
           novHolidaysMap.has(selectedDate) ? `Official Holiday: ${novHolidaysMap.get(selectedDate).name} (${novHolidaysMap.get(selectedDate).type} · ${novHolidaysMap.get(selectedDate).category}).` :
           approvedDays.includes(selectedDate) ? "Approved: Rohan Sharma (Tech Lead) - Casual Leave." :
           pendingDays.includes(selectedDate) ? "Pending HR Approval: Deepa Nair (DevOps) - Medical Leave (2 Days)." :
           "No scheduled leaves for workforce."}
        </div>
        <button 
          className="text-accent text-[11px] font-semibold hover:underline cursor-pointer" 
          onClick={() => alert(`Opening details for ${selectedDate} Nov 2026`)}
        >
          View Shift Details
        </button>
      </div>
    </div>
  );
};

import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icon.jsx';
import { Avatar } from '../Avatar.jsx';
import { getMyHistory, getMyToday, getTodayDateKey } from '../../services/attendanceLog.js';

export const EmployeeAttendanceDrawer = ({
  employeeRecord,
  employee,
  isOpen,
  onClose,
  onEditEmployeeAttendance
}) => {
  const activeEmployee = employeeRecord || employee;
  // ఎప్పుడూ ఈ రోజు కరెంట్ తేదీని (2026-12-03) తీసుకోవడం
  const todayKey = getTodayDateKey(); // "2026-12-03"
  const currentMonthKey = todayKey.slice(0, 7); // "2026-12"

  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);

  // డ్రాయర్ ఓపెన్ అయిన ప్రతిసారీ ఈ రోజు నెలకు రీసెట్ చేయడం
  useEffect(() => {
    if (isOpen) {
      setSelectedMonth(getTodayDateKey().slice(0, 7));
    }
  }, [isOpen, activeEmployee]);

  // ఈ రోజు లైవ్/తాజా అటెండెన్స్ డేటాను తీసుకోవడం
  const todayRecord = useMemo(() => {
    if (!activeEmployee) return null;
    const empUserObj = {
      id: activeEmployee.employeeId || activeEmployee.id,
      employeeId: activeEmployee.employeeId || activeEmployee.id,
      name: activeEmployee.name,
      dept: activeEmployee.dept,
      role: activeEmployee.role
    };
    try {
      return getMyToday(empUserObj);
    } catch (e) {
      return null;
    }
  }, [activeEmployee]);

  // ఎంప్లాయ్ హిస్టరీ డేటా
  const employeeHistory = useMemo(() => {
    if (!activeEmployee) return [];
    const empUserObj = {
      id: activeEmployee.employeeId || activeEmployee.id,
      employeeId: activeEmployee.employeeId || activeEmployee.id,
      name: activeEmployee.name,
      dept: activeEmployee.dept,
      role: activeEmployee.role
    };
    try {
      return getMyHistory(empUserObj, 60) || [];
    } catch (e) {
      return [];
    }
  }, [activeEmployee]);

  const filteredLogs = useMemo(() => {
    if (!activeEmployee) return [];
    const matching = employeeHistory.filter(item =>
      (item.dateKey || "").startsWith(selectedMonth)
    );

    // కరెంట్ మంత్ అయితే, ఈ రోజు (`todayKey`) రికార్డ్ ఖచ్చితంగా టాప్‌లో ఉండేలా చూసుకోవడం
    if (selectedMonth === currentMonthKey) {
      const hasToday = matching.some(m => m.dateKey === todayKey);
      if (!hasToday) {
        const todayEntry = {
          dateKey: todayKey,
          formattedDate: todayKey,
          status: todayRecord?.state === "working" ? "Present" : todayRecord?.state === "checked_out" ? "Present" : (activeEmployee.status || "Not Checked In"),
          checkIn: todayRecord?.firstIn ? new Date(todayRecord.firstIn).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : (activeEmployee.checkIn || "--"),
          checkOut: todayRecord?.state === "working" ? "Working" : (todayRecord?.lastOut ? new Date(todayRecord.lastOut).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : (activeEmployee.checkOut || "--")),
          totalHours: activeEmployee.totalHours || "--",
          inLoc: todayRecord?.inLoc || activeEmployee.inLoc || activeEmployee.checkInLocation,
          outLoc: todayRecord?.outLoc || activeEmployee.outLoc || activeEmployee.checkOutLocation,
          mode: todayRecord?.mode || activeEmployee.mode || "Office"
        };
        return [todayEntry, ...matching];
      }
    }

    return matching;
  }, [employeeHistory, selectedMonth, activeEmployee, todayKey, currentMonthKey, todayRecord]);

  const stats = useMemo(() => {
    let present = 0, late = 0, wfh = 0, absent = 0;
    filteredLogs.forEach(log => {
      const st = (log.status || "").toLowerCase();
      const md = (log.mode || "").toLowerCase();
      if (st.includes("present") || st.includes("early")) present++;
      if (log.isLate || st.includes("late")) late++;
      if (md === "wfh" || st.includes("wfh")) wfh++;
      if (st.includes("absent")) absent++;
    });
    return { present, late, wfh, absent };
  }, [filteredLogs]);

  if (!isOpen || !activeEmployee) return null;

  const empName = activeEmployee.name || "Employee";
  const empId = activeEmployee.employeeId || activeEmployee.id || "EMP";

  const availableMonths = [
    { label: `December 2026 (Current)`, value: "2026-12" },
    { label: `November 2026`, value: "2026-11" },
    { label: `October 2026`, value: "2026-10" }
  ];

  const renderLoc = (locObj) => {
    if (!locObj) return null;
    const hasCoords = locObj.lat != null && locObj.lon != null;
    if (!locObj.shared && !hasCoords) return null;

    return (
      <div className="flex flex-col gap-0.5 mt-0.5">
        {locObj.label && (
          <span className="text-[10px] text-muted truncate max-w-[130px]" title={locObj.label}>
            📍 {locObj.label}
          </span>
        )}
        {hasCoords && (
          <a
            href={`https://www.google.com/maps?q=${locObj.lat},${locObj.lon}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] text-accent hover:underline font-semibold"
          >
            View on Map
          </a>
        )}
      </div>
    );
  };

  // ఈ రోజు రికార్డ్ వివరాలు పైన బ్యానర్ కోసం
  const todayDisplay = filteredLogs.find(l => l.dateKey === todayKey) || {
    status: activeEmployee.status || "Not Checked In",
    mode: activeEmployee.mode || "Office",
    checkIn: activeEmployee.checkIn || "--",
    checkOut: activeEmployee.checkOut || "--",
    totalHours: activeEmployee.totalHours || "--"
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl h-full bg-surface border-l border-line shadow-2xl flex flex-col overflow-hidden animate-slideLeft"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="p-4 md:p-5 border-b border-line bg-surface2/40 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Avatar name={empName} employeeId={empId} size="md" />
            <div>
              <h2 className="font-display font-bold text-ink text-base flex items-center gap-2">
                {empName}
              </h2>
              <p className="text-[11.5px] text-muted">
                {empId} · {activeEmployee.dept || "Department"} · {activeEmployee.role || "Employee"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onEditEmployeeAttendance && (
              <button
                type="button"
                onClick={() => onEditEmployeeAttendance(activeEmployee)}
                className="px-3 py-1.5 rounded-xl bg-surface2 border border-line hover:border-accent text-ink text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Icon name="edit" className="w-3.5 h-3.5 text-accent" />
                <span>Edit Today</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface2 transition cursor-pointer"
              title="Close drawer"
            >
              <Icon name="x" className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-4 md:p-5 space-y-4 text-xs">
          {/* Today's Date Highlight Banner */}
          <div className="p-3.5 rounded-xl bg-accent/10 border border-accent/30 flex items-center justify-between">
            <div>
              <div className="text-[10.5px] uppercase font-bold text-accent tracking-wider">
                Today's Attendance ({todayKey})
              </div>
              <div className="text-sm font-bold text-ink mt-0.5">
                {todayDisplay.status} · {todayDisplay.mode}
              </div>
            </div>
            <div className="text-right font-num">
              <div className="text-xs text-muted">
                In: <strong className="text-good">{todayDisplay.checkIn}</strong> | Out:{" "}
                <strong className="text-ink">{todayDisplay.checkOut}</strong>
              </div>
              <div className="text-[11px] font-bold text-ink mt-0.5">
                Total: {todayDisplay.totalHours}
              </div>
            </div>
          </div>

          {/* Month Selector */}
          <div className="p-3 rounded-xl bg-surface2/50 border border-line flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Icon name="calendar" className="w-4 h-4 text-accent shrink-0" />
              <span className="font-semibold text-ink">Attendance Month:</span>
            </div>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-surface border border-line text-ink text-xs font-semibold focus:outline-none focus:border-accent cursor-pointer"
            >
              {availableMonths.map(m => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {/* Summary Stat Cards */}
          <div className="grid grid-cols-4 gap-2">
            <div className="p-3 rounded-xl bg-surface2/30 border border-line flex flex-col gap-1">
              <span className="text-[18px] font-bold font-num text-good leading-none">{stats.present}</span>
              <span className="text-[10.5px] text-muted font-medium">Present</span>
            </div>
            <div className="p-3 rounded-xl bg-surface2/30 border border-line flex flex-col gap-1">
              <span className="text-[18px] font-bold font-num text-warn leading-none">{stats.late}</span>
              <span className="text-[10.5px] text-muted font-medium">Late</span>
            </div>
            <div className="p-3 rounded-xl bg-surface2/30 border border-line flex flex-col gap-1">
              <span className="text-[18px] font-bold font-num text-accent leading-none">{stats.wfh}</span>
              <span className="text-[10.5px] text-muted font-medium">WFH</span>
            </div>
            <div className="p-3 rounded-xl bg-surface2/30 border border-line flex flex-col gap-1">
              <span className="text-[18px] font-bold font-num text-bad leading-none">{stats.absent}</span>
              <span className="text-[10.5px] text-muted font-medium">Absent</span>
            </div>
          </div>

          {/* Detailed Daily Logs Table */}
          <div className="flex flex-col gap-2 pt-1">
            <h3 className="font-display font-bold text-ink text-xs uppercase tracking-wider">
              Attendance History ({selectedMonth})
            </h3>

            <div className="rounded-xl border border-line overflow-x-auto bg-surface2/20">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-surface2/60 text-[10px] text-muted uppercase font-semibold">
                    <th className="p-2.5">Date</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">Check-In & Loc</th>
                    <th className="p-2.5">Check-Out & Loc</th>
                    <th className="p-2.5 text-right">Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/40 text-xs">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-muted">
                        No records found for {selectedMonth}.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log, idx) => {
                      const isHighlighted = log.dateKey === todayKey;
                      const inLocObj = log.inLoc || log.checkInLocation;
                      const outLocObj = log.outLoc || log.checkOutLocation;

                      return (
                        <tr
                          key={log.dateKey || idx}
                          className={`transition align-top ${
                            isHighlighted ? "bg-accent/10" : "hover:bg-surface2/40"
                          }`}
                        >
                          <td className="p-2.5 font-num font-semibold text-ink whitespace-nowrap">
                            {log.formattedDate || log.dateKey}
                          </td>
                          <td className="p-2.5 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                (log.status || "").toLowerCase().includes("present")
                                  ? "text-good border-good/30 bg-good/10"
                                  : (log.status || "").toLowerCase().includes("early") || log.isLate
                                  ? "text-warn border-warn/30 bg-warn/10"
                                  : "text-muted border-line bg-surface2"
                              }`}
                            >
                              {log.status}
                            </span>
                          </td>
                          <td className="p-2.5 font-num">
                            <span className="text-good font-semibold">{log.checkIn}</span>
                            {renderLoc(inLocObj)}
                          </td>
                          <td className="p-2.5 font-num">
                            <span className="text-ink font-semibold">{log.checkOut}</span>
                            {renderLoc(outLocObj)}
                          </td>
                          <td className="p-2.5 font-num font-bold text-ink text-right whitespace-nowrap">
                            {log.totalHours}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Drawer Footer */}
        <div className="p-4 border-t border-line bg-surface2/30 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-surface2 hover:bg-surface2/80 text-ink border border-line text-xs font-semibold transition cursor-pointer"
          >
            Close Drawer
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
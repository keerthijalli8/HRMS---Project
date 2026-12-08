import React, { useState, useMemo } from 'react';
import { Icon } from '../Icon.jsx';
import { DepartmentSummaryStrip } from './DepartmentSummaryStrip.jsx';
import { DepartmentCard } from './DepartmentCard.jsx';
import { getDepartmentsSummary, getKolkataDateKey } from '../../services/attendanceService.js';
import { formatDisplayDate } from '../../services/attendanceLog.js';
import { formatNumber } from '../../utils/format.js';

export const TeamDepartmentsPage = ({
  selectedDate,
  onDateChange,
  onSelectDepartment,
  currentUser,
  onTriggerToast
}) => {
  const todayKey = useMemo(() => getKolkataDateKey(), []);

  const [viewMode, setViewMode] = useState("grid"); // "grid" | "list"

  // Fetch summary data for selected date
  const summaryData = useMemo(() => {
    return getDepartmentsSummary(selectedDate, currentUser);
  }, [selectedDate, currentUser]);

  const { overall = {}, departments = [] } = summaryData;

  // Date steppers
  const handlePrevDay = () => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    const prev = new Date(y, m - 1, d - 1, 12, 0, 0);
    onDateChange(getKolkataDateKey(prev));
  };

  const handleNextDay = () => {
    if (selectedDate >= todayKey) return;
    const [y, m, d] = selectedDate.split("-").map(Number);
    const next = new Date(y, m - 1, d + 1, 12, 0, 0);
    onDateChange(getKolkataDateKey(next));
  };

  const handleToday = () => {
    onDateChange(todayKey);
  };

  // Export summary CSV
  const handleExportSummary = () => {
    const headers = [
      "Department",
      "Head of Department",
      "Total Employees",
      "Present",
      "Absent",
      "On Leave",
      "WFH",
      "Late Arrivals",
      "Attendance Rate (%)",
      "Status"
    ];
    
    const rows = departments.map(d => [
      `"${d.name}"`,
      `"${d.head?.name || 'Unassigned'}"`,
      d.totalEmployees,
      d.present,
      d.absent,
      d.onLeave,
      d.wfh,
      d.late,
      `${d.attendanceRate}%`,
      `"${d.status}"`
    ]);

    const csv = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.setAttribute("download", `departments-attendance-summary-${selectedDate}.csv`);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a); setTimeout(() => URL.revokeObjectURL(url), 1000);
    onTriggerToast?.(`Exported summary for ${departments.length} departments.`);
  };

  return (
    <div className="flex flex-col gap-3 w-full min-w-0">
      {/* ================= 1. TOP BAR ================= */}
      <div className="glass-card !p-3 border border-line rounded-xl" style={{ display: "flex", flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px", width: "100%" }}>
        {/* Left: Date Picker with Prev/Next Day Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-surface2/60 border border-line rounded-lg p-0.5">
            <button
              type="button"
              onClick={handlePrevDay}
              aria-label="Previous Day"
              className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface transition cursor-pointer"
            >
              <Icon name="chevron-left" className="w-4 h-4 text-inherit" />
            </button>
            <div className="px-3 h-8 text-xs font-semibold text-ink flex items-center gap-1.5 whitespace-nowrap justify-center">
              <Icon name="calendar" className="w-3.5 h-3.5 text-accent" />
              <span>{formatDisplayDate(selectedDate)}</span>
            </div>
            <button
              type="button"
              onClick={handleNextDay}
              disabled={selectedDate >= todayKey}
              aria-label="Next Day"
              className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <Icon name="chevron-right" className="w-4 h-4 text-inherit" />
            </button>
          </div>

          {selectedDate !== todayKey && (
            <button
              type="button"
              onClick={handleToday}
              className="px-2.5 py-1 text-xs font-semibold rounded-xl bg-accent/15 text-accent border border-accent/25 hover:bg-accent/25 transition cursor-pointer"
            >
              Today
            </button>
          )}

          <input
            type="date"
            max={todayKey}
            value={selectedDate}
            onChange={(e) => e.target.value && onDateChange(e.target.value)}
            className="h-9 px-2.5 bg-surface2/40 border border-line rounded-lg text-xs text-ink focus:outline-none focus:border-accent cursor-pointer"
            aria-label="Select specific date"
          />
        </div>

        {/* Right: View Mode and Export */}
        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Toggle */}
          <div className="inline-flex items-center gap-1 p-0.5 bg-surface2/50 border border-line rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-label="Grid view"
              className={`h-8 w-8 inline-flex items-center justify-center rounded-md transition cursor-pointer ${
                viewMode === "grid" ? "bg-accent text-on-accent shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              <Icon name="grid" className="w-3.5 h-3.5 text-inherit" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-label="List view"
              className={`h-8 w-8 inline-flex items-center justify-center rounded-md transition cursor-pointer ${
                viewMode === "list" ? "bg-accent text-on-accent shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              <Icon name="list" className="w-3.5 h-3.5 text-inherit" />
            </button>
          </div>

          {/* Export Button */}
          <button
            type="button"
            onClick={handleExportSummary}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-surface2/60 border border-line hover:border-accent text-xs font-semibold text-ink hover:text-accent transition cursor-pointer whitespace-nowrap"
          >
            <Icon name="download" className="w-3.5 h-3.5 text-inherit" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* ================= 2. OVERALL SUMMARY STRIP ================= */}
      <DepartmentSummaryStrip overall={overall} />

      {/* Department Attendance Heading */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h3 className="font-display font-semibold text-sm text-ink">
          Department Attendance
        </h3>
        <span className="text-xs font-medium text-muted">
          {departments.length} Departments
        </span>
      </div>

      {/* Department Grid / List */}
      {departments.length === 0 ? (
        <div className="glass-card !p-8 border border-line rounded-xl flex flex-col items-center justify-center text-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-surface2 border border-line flex items-center justify-center">
            <Icon name="users" className="w-5 h-5 text-muted" />
          </div>
          <div>
            <h4 className="font-display font-semibold text-sm text-ink">
              No departments available
            </h4>
            <p className="text-xs text-muted mt-1">
              No department attendance records are available for the selected date.
            </p>
          </div>
        </div>
) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 items-stretch w-full min-w-0">
          {departments.map(dept => (
            <DepartmentCard
              key={dept.id}
              department={dept}
              onClick={() => onSelectDepartment(dept.id)}
            />
          ))}
        </div>
      ) : (
        /* List View */
        <div className="glass-card !p-3 border border-line rounded-xl min-w-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface2/40 text-muted uppercase tracking-wider text-[10px] border-b border-line">
                <tr>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Head of Dept</th>
                  <th className="py-2.5 px-3 text-center">Total</th>
                  <th className="py-2.5 px-3 text-center">Present</th>
                  <th className="py-2.5 px-3 text-center">Absent</th>
                  <th className="py-2.5 px-3 text-center">On Leave</th>
                  <th className="py-2.5 px-3 text-center">WFH</th>
                  <th className="py-2.5 px-3 text-center">Rate</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/40">
                {departments.map(dept => (
                  <tr
                    key={dept.id}
                    onClick={() => onSelectDepartment(dept.id)}
                    className="hover:bg-accent/5 cursor-pointer transition-colors group"
                  >
                    <td className="py-3 px-3 font-display font-bold text-ink flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-accent/15 flex items-center justify-center text-accent">
                        <Icon name={dept.icon} className="w-3.5 h-3.5 text-accent" />
                      </div>
                      <span className="group-hover:text-accent transition-colors">{dept.name}</span>
                    </td>
                    <td className="py-3 px-3 text-muted">{dept.head?.name || "Unassigned"}</td>
                    <td className="py-3 px-3 text-center font-num font-bold text-ink">{formatNumber(dept.totalEmployees)}</td>
                    <td className="py-3 px-3 text-center font-num font-semibold text-emerald-400">{formatNumber(dept.present)}</td>
                    <td className="py-3 px-3 text-center font-num font-semibold text-rose-400">{formatNumber(dept.absent)}</td>
                    <td className="py-3 px-3 text-center font-num font-semibold text-amber-300">{formatNumber(dept.onLeave)}</td>
                    <td className="py-3 px-3 text-center font-num font-semibold text-cyan-400">{formatNumber(dept.wfh)}</td>
                    <td className="py-3 px-3 text-center font-num font-extrabold text-ink">{dept.attendanceRate}%</td>
                    <td className="py-3 px-3 text-center">
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        dept.status === "Good"
                          ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                          : dept.status === "Average"
                          ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                          : "bg-rose-500/15 border-rose-500/30 text-rose-400"
                      }`}>
                        {dept.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span className="inline-flex items-center gap-1 text-accent font-semibold text-xs group-hover:translate-x-1 transition-transform">
                        <span>View</span>
                        <Icon name="arrow-right" className="w-3.5 h-3.5 text-accent" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

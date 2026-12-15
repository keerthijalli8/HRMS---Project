import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Users,
  CheckCircle2,
  UserX,
  CalendarOff,
  Clock,
  Percent,
  Download,
  RefreshCw,
  Search,
  History,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Info,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { subscribeLiveSync } from '../../../../services/liveSync.js';
import {
  fetchItAdminOperationalData,
  buildItAttendanceWorkspace,
  resolveItDateRange,
  getItIstDateKey,
} from '../../services/itAdminDataService.js';
import {
  ItPageHeader,
  ItStatCard,
  ItSectionCard,
  ItStatusBadge,
  ItEmptyState,
  ItErrorState,
  ItLoadingSkeleton,
  ItConfirmModal,
} from '../shared/ItUi';

function csvCell(val) {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

export function AttendancePage() {
  const { currentUser, showToast } = useStore();

  const [preset, setPreset] = useState('today');
  const [customStart, setCustomStart] = useState(() => getItIstDateKey(new Date()));
  const [customEnd, setCustomEnd] = useState(() => getItIstDateKey(new Date()));
  const [viewMode, setViewMode] = useState('records'); // 'records' | 'monthly'
  const [deptFilter, setDeptFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState('workDate');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [rawData, setRawData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [historyEmp, setHistoryEmp] = useState(null);

  const loadAttendance = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError('');
    try {
      const next = await fetchItAdminOperationalData();
      setRawData(next);
      if (next.attendance?.status === 'error') {
        setError(next.attendance.error);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load attendance records.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAttendance();
    const unsub = subscribeLiveSync(
      ['attendance', 'employees', 'leaves', 'holidays'],
      () => loadAttendance({ silent: true }),
      { pollIntervalMs: 0, triggerOnFocus: false, debounceMs: 500 }
    );
    return unsub;
  }, [loadAttendance]);

  const range = useMemo(
    () => resolveItDateRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const workspace = useMemo(
    () =>
      buildItAttendanceWorkspace({
        employees: rawData?.employees?.data || [],
        attendance: rawData?.attendance?.data || [],
        leaves: rawData?.leaves?.data || [],
        holidays: rawData?.holidays?.data || [],
        range,
        currentUser,
      }),
    [rawData, range, currentUser]
  );

  const deptOptions = useMemo(() => {
    const set = new Set();
    (rawData?.departments?.data || []).forEach((d) => d?.name && set.add(d.name));
    workspace.records.forEach((r) => r?.department && set.add(r.department));
    return ['All', ...Array.from(set).sort()];
  }, [rawData, workspace.records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = workspace.records.filter((r) => {
      if (deptFilter !== 'All' && r.department !== deptFilter) return false;
      if (statusFilter !== 'All' && String(r.status).toLowerCase() !== statusFilter.toLowerCase()) return false;
      if (q) {
        const hay = `${r.employeeId} ${r.employeeName} ${r.department} ${r.designation} ${r.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const va = String(a[sortField] ?? '').toLowerCase();
      const vb = String(b[sortField] ?? '').toLowerCase();
      const cmp = va.localeCompare(vb);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [workspace.records, deptFilter, statusFilter, searchQuery, sortField, sortDir]);

  const filteredMonthlySummary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workspace.monthlySummary.filter((row) => {
      if (deptFilter !== 'All' && row.department !== deptFilter) return false;
      if (q && !`${row.employeeId} ${row.employeeName} ${row.department}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [workspace.monthlySummary, deptFilter, searchQuery]);

  const activeRows = viewMode === 'records' ? filteredRecords : filteredMonthlySummary;
  const totalPages = Math.max(1, Math.ceil(activeRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return activeRows.slice(start, start + pageSize);
  }, [activeRows, safePage, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [preset, deptFilter, statusFilter, searchQuery, viewMode, pageSize]);

  const toggleSort = (field) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const employeeHistoryLogs = useMemo(() => {
    if (!historyEmp) return [];
    return workspace.allHistoryLogs
      .filter((l) => l.employeeId === historyEmp.employeeId)
      .sort((a, b) => String(b.workDate).localeCompare(String(a.workDate)));
  }, [historyEmp, workspace.allHistoryLogs]);

  const handleExportCsv = () => {
    if (!activeRows.length) {
      showToast('No attendance records match the current filter.');
      return;
    }
    let headers;
    let csvLines;
    if (viewMode === 'records') {
      headers = ['Date', 'Employee ID', 'Employee Name', 'Department', 'Designation', 'Check-in', 'Check-out', 'Working Hours', 'Status'];
      csvLines = filteredRecords.map((r) =>
        [
          csvCell(r.workDate),
          csvCell(r.employeeId),
          csvCell(r.employeeName),
          csvCell(r.department),
          csvCell(r.designation),
          csvCell(r.checkIn),
          csvCell(r.checkOut),
          csvCell(r.workingHours),
          csvCell(r.status),
        ].join(',')
      );
    } else {
      headers = ['Employee ID', 'Employee Name', 'Department', 'Designation', 'Present Days', 'Late Days', 'Absent Days', 'Total Hours'];
      csvLines = filteredMonthlySummary.map((r) =>
        [
          csvCell(r.employeeId),
          csvCell(r.employeeName),
          csvCell(r.department),
          csvCell(r.designation),
          csvCell(r.presentDays),
          csvCell(r.lateDays),
          csvCell(r.absentDays),
          csvCell(r.totalHoursFormatted),
        ].join(',')
      );
    }

    const csv = [headers.map(csvCell).join(','), ...csvLines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `it_attendance_${viewMode}_${range.startDate}_to_${range.endDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exported ${activeRows.length} attendance rows to CSV.`);
  };

  const s = workspace.summary;
  const summaryCards = [
    {
      title: 'Total Employees',
      value: s.totalEmployees,
      subtitle: s.hasOrgScope ? 'Active organization headcount' : 'Accessible employee scope',
      icon: Users,
      tone: 'blue',
      onClick: () => setStatusFilter('All'),
    },
    {
      title: 'Present Today',
      value: s.presentToday,
      subtitle: `Checked in (${range.todayKey})`,
      icon: CheckCircle2,
      tone: 'emerald',
      onClick: () => {
        setPreset('today');
        setViewMode('records');
        setStatusFilter('Present');
      },
    },
    {
      title: 'Absent Today',
      value: s.absentToday,
      subtitle: s.isHolidayOrWeekend ? 'Holiday / Weekend' : 'No punch-in & not on leave',
      icon: UserX,
      tone: s.absentToday > 0 ? 'rose' : 'slate',
      onClick: () => {
        setPreset('today');
        setViewMode('records');
        setStatusFilter('Absent');
      },
    },
    {
      title: 'On Leave',
      value: s.onLeave,
      subtitle: 'Approved leave today',
      icon: CalendarOff,
      tone: 'amber',
      onClick: () => {
        setPreset('today');
        setViewMode('records');
        setStatusFilter('On Leave');
      },
    },
    {
      title: 'Late Arrivals',
      value: s.lateArrivals,
      subtitle: 'Check-in after 09:45 IST',
      icon: Clock,
      tone: s.lateArrivals > 0 ? 'amber' : 'slate',
      onClick: () => {
        setPreset('today');
        setViewMode('records');
        setStatusFilter('Late');
      },
    },
    {
      title: 'Attendance Percentage',
      value: `${s.attendancePercentage}%`,
      subtitle: 'Present / Eligible staff',
      icon: Percent,
      tone: 'indigo',
      onClick: () => setViewMode('monthly'),
    },
  ];

  return (
    <div className="flex flex-col gap-5 w-full min-w-0">
      <ItPageHeader
        eyebrow="Workforce Timekeeping"
        title="Attendance Management"
        subtitle={`Daily attendance logs, late arrival tracking, and period summaries (${range.startDate} to ${range.endDate})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadAttendance({ silent: true })}
              className="h-9 px-3 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        }
      />

      {!s.hasOrgScope && (
        <div className="flex items-start gap-2.5 rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-900">
          <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <div>
            <strong>Role Scope Notice:</strong> Under current FastAPI RBAC, <code className="font-mono">IT_ADMIN</code> queries <code className="font-mono">/api/v1/attendance</code> for your own employee record (<code className="font-mono">{currentUser?.employeeId || 'IT-1001'}</code>). Organization-wide records display automatically for roles with leadership attendance scope.
          </div>
        </div>
      )}

      {error && <ItErrorState message={error} onRetry={loadAttendance} />}

      {/* 6 Attendance Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        {summaryCards.map((c) => (
          <ItStatCard
            key={c.title}
            title={c.title}
            value={c.value}
            subtitle={c.subtitle}
            icon={c.icon}
            tone={c.tone}
            loading={loading}
            onClick={c.onClick}
          />
        ))}
      </div>

      {/* Filters & View Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex flex-wrap items-center gap-2.5">
        <div className="inline-flex rounded-lg bg-slate-100 border border-slate-200 p-0.5">
          {[
            { id: 'records', label: 'Daily / Range Logs' },
            { id: 'monthly', label: 'Period Summary' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewMode(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                viewMode === tab.id ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Attendance timeframe"
          value={preset}
          onChange={(e) => setPreset(e.target.value)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 cursor-pointer"
        >
          <option value="today">Today&apos;s Attendance</option>
          <option value="weekly">Weekly Attendance (7d)</option>
          <option value="monthly">Monthly Attendance</option>
          <option value="custom">Custom Date Range</option>
        </select>

        {preset === 'custom' && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              aria-label="Attendance from date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              aria-label="Attendance to date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
            />
          </div>
        )}

        <div className="relative flex-1 min-w-[190px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search employee name or ID..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
          />
        </div>

        <select
          aria-label="Department filter"
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 cursor-pointer"
        >
          {deptOptions.map((d) => (
            <option key={d} value={d}>
              {d === 'All' ? 'All Departments' : d}
            </option>
          ))}
        </select>

        {viewMode === 'records' && (
          <select
            aria-label="Status filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 cursor-pointer"
          >
            <option value="All">All Statuses</option>
            <option value="Present">Present</option>
            <option value="Late">Late</option>
            <option value="Half-Day">Half-Day</option>
            <option value="Absent">Absent</option>
            <option value="On Leave">On Leave</option>
          </select>
        )}
      </div>

      {/* Attendance Table */}
      <ItSectionCard
        title={viewMode === 'records' ? 'Attendance Register' : 'Employee Attendance Summary'}
        subtitle={
          viewMode === 'records'
            ? 'Live check-in/out timings, calculated working hours, and status'
            : `Aggregated attendance days and hours from ${range.startDate} to ${range.endDate}`
        }
        count={activeRows.length}
      >
        {loading ? (
          <ItLoadingSkeleton rows={5} heightClass="h-10" />
        ) : paginatedRows.length === 0 ? (
          <ItEmptyState
            icon={Clock}
            title="No attendance records found"
            description="No punch-in/out records or matching employees were found for the selected filter."
          />
        ) : viewMode === 'records' ? (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                  <th className="py-2.5 px-3">
                    <button type="button" onClick={() => toggleSort('employeeId')} className="inline-flex items-center gap-1 cursor-pointer">
                      <span>Employee ID</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button type="button" onClick={() => toggleSort('employeeName')} className="inline-flex items-center gap-1 cursor-pointer">
                      <span>Employee Name</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Designation</th>
                  <th className="py-2.5 px-3">
                    <button type="button" onClick={() => toggleSort('workDate')} className="inline-flex items-center gap-1 cursor-pointer">
                      <span>Date</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">Check-in</th>
                  <th className="py-2.5 px-3">Check-out</th>
                  <th className="py-2.5 px-3">Working Hours</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50 transition">
                    <td className="py-2.5 px-3 font-mono font-semibold text-blue-700 whitespace-nowrap">{row.employeeId}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">{row.employeeName}</td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{row.department}</td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{row.designation}</td>
                    <td className="py-2.5 px-3 text-slate-700 tabular-nums whitespace-nowrap">{row.workDate}</td>
                    <td className="py-2.5 px-3 text-slate-800 tabular-nums whitespace-nowrap">{row.checkIn}</td>
                    <td className="py-2.5 px-3 text-slate-800 tabular-nums whitespace-nowrap">{row.checkOut}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 tabular-nums whitespace-nowrap">{row.workingHours}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap"><ItStatusBadge status={row.status} /></td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setHistoryEmp(row)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5 text-blue-600" />
                        <span>History</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                  <th className="py-2.5 px-3">Employee ID</th>
                  <th className="py-2.5 px-3">Employee Name</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Designation</th>
                  <th className="py-2.5 px-3">Present Days</th>
                  <th className="py-2.5 px-3">Late Days</th>
                  <th className="py-2.5 px-3">Absent Days</th>
                  <th className="py-2.5 px-3">Total Working Hours</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedRows.map((row) => (
                  <tr key={row.employeeId} className="hover:bg-slate-50 transition">
                    <td className="py-2.5 px-3 font-mono font-semibold text-blue-700">{row.employeeId}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{row.employeeName}</td>
                    <td className="py-2.5 px-3 text-slate-700">{row.department}</td>
                    <td className="py-2.5 px-3 text-slate-600">{row.designation}</td>
                    <td className="py-2.5 px-3 font-bold text-emerald-700 tabular-nums">{row.presentDays}</td>
                    <td className="py-2.5 px-3 font-bold text-amber-700 tabular-nums">{row.lateDays}</td>
                    <td className="py-2.5 px-3 font-bold text-rose-700 tabular-nums">{row.absentDays}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 tabular-nums">{row.totalHoursFormatted}</td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => setHistoryEmp(row)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5 text-blue-600" />
                        <span>History</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeRows.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div>
              Showing <strong className="text-slate-900 tabular-nums">{(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, activeRows.length)}</strong> of <strong className="text-slate-900 tabular-nums">{activeRows.length}</strong>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700"
              >
                <option value={10}>10 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="tabular-nums font-medium">Page {safePage} / {totalPages}</span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </ItSectionCard>

      {/* Employee Attendance History Modal */}
      <ItConfirmModal
        isOpen={Boolean(historyEmp)}
        title={historyEmp ? `Attendance History — ${historyEmp.employeeName} (${historyEmp.employeeId})` : 'Attendance History'}
        hideConfirm
        onClose={() => setHistoryEmp(null)}
      >
        {employeeHistoryLogs.length === 0 ? (
          <ItEmptyState
            icon={History}
            title="No punch history recorded"
            description="No check-in/out logs exist in PostgreSQL for this employee yet."
          />
        ) : (
          <div className="space-y-2 text-xs">
            {employeeHistoryLogs.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div>
                  <div className="font-semibold text-slate-900 tabular-nums">{item.workDate}</div>
                  <div className="text-[11px] text-slate-500">
                    In: {item.checkIn} · Out: {item.checkOut} · Hours: {item.workingHours}
                  </div>
                </div>
                <ItStatusBadge status={item.status} />
              </div>
            ))}
          </div>
        )}
      </ItConfirmModal>
    </div>
  );
}

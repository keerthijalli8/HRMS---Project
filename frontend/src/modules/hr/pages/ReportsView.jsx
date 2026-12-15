import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Users,
  Clock,
  CalendarDays,
  Briefcase,
  Building2,
  TrendingUp,
  Download,
  Printer,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  fetchHrDashboardData,
  computeHrKpis,
  buildHrAnalytics,
  resolveDateRange,
  getIstDateKey,
  isEmployeeActiveRecord,
} from '../services/hrDashboardService.js';
import {
  HrPageHeader,
  HrStatCard,
  HrChartCard,
  HrSectionCard,
  HrStatusBadge,
  HrEmptyState,
  HrErrorState,
  HrLoadingSkeleton,
} from '../components/enterprise/HrUi.jsx';

const REPORT_TYPES = [
  { id: 'employee', label: 'Employee Reports', icon: Users, desc: 'Headcount, status, tenure & workforce profile ledger' },
  { id: 'attendance', label: 'Attendance Reports', icon: Clock, desc: 'Daily punch logs, work modes, late arrivals & status' },
  { id: 'leave', label: 'Leave Reports', icon: CalendarDays, desc: 'Leave utilization, approvals, types & balances impact' },
  { id: 'recruitment', label: 'Recruitment Reports', icon: Briefcase, desc: 'Open requisitions, applicant funnel & stage metrics' },
  { id: 'department', label: 'Department Reports', icon: Building2, desc: 'Department headcount, managers, active roles & status' },
  { id: 'growth', label: 'Employee Growth Reports', icon: TrendingUp, desc: 'Monthly joiners, exits, onboarding & turnover trend' },
];

const COLORS = ['#2563eb', '#059669', '#d97706', '#dc2626', '#0f172a', '#0284c7'];

function csvCell(val) {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

export const ReportsView = ({ onTriggerToast }) => {
  const [category, setCategory] = useState('employee');
  const [preset, setPreset] = useState('30d');
  const [startDate, setStartDate] = useState(() => resolveDateRange('30d').startDate);
  const [endDate, setEndDate] = useState(() => getIstDateKey(new Date()));
  const [deptFilter, setDeptFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [raw, setRaw] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const next = await fetchHrDashboardData();
      setRaw(next);
    } catch (err) {
      setError(err?.message || 'Unable to load HR report datasets.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const range = useMemo(
    () => resolveDateRange(preset, startDate, endDate),
    [preset, startDate, endDate]
  );

  const deptOptions = useMemo(() => {
    const set = new Set();
    (raw?.departments?.data || []).forEach((d) => d?.name && set.add(d.name));
    (raw?.employees?.data || []).forEach((e) => e?.department && set.add(e.department));
    return ['All', ...Array.from(set).sort()];
  }, [raw]);

  const reportPayload = useMemo(() => {
    if (!raw) {
      return { kpis: [], chartTitle: '', chartType: 'bar', chartData: [], columns: [], rows: [] };
    }

    const q = searchQuery.trim().toLowerCase();
    const empsAll = raw.employees?.data || [];
    const emps = empsAll.filter((e) => {
      if (deptFilter !== 'All' && e.department !== deptFilter) return false;
      if (q && !`${e.id} ${e.name} ${e.department} ${e.designation}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const empById = new Map(empsAll.map((e) => [e.id, e]));

    const depts = (raw.departments?.data || []).filter((d) =>
      deptFilter === 'All' ? true : d.name === deptFilter
    );
    const leaves = (raw.leaves?.data || []).filter((l) => {
      const sd = getIstDateKey(l.startDate || l.createdAt);
      if (sd && (sd < range.startDate || sd > range.endDate)) return false;
      const dName = l.department || empById.get(l.employeeId)?.department || '';
      if (deptFilter !== 'All' && dName !== deptFilter) return false;
      if (q && !`${l.employeeId} ${l.employeeName} ${l.leaveType} ${dName}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const attendance = (raw.attendance?.data || []).filter((a) => {
      const wd = getIstDateKey(a.workDate || a.date);
      if (wd && (wd < range.startDate || wd > range.endDate)) return false;
      const emp = empById.get(a.employeeId);
      const dName = emp?.department || '';
      if (deptFilter !== 'All' && dName !== deptFilter) return false;
      if (q && !`${a.employeeId} ${emp?.name || ''} ${dName} ${a.status}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const jobs = (raw.jobs?.data || []).filter((j) => {
      const dName = j.department || j.dept || '';
      if (deptFilter !== 'All' && dName !== deptFilter) return false;
      if (q && !`${j.id} ${j.title} ${dName} ${j.location}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const applicants = (raw.applicants?.data || []).filter((a) => {
      if (q && !`${a.id} ${a.name || a.fullName} ${a.role} ${a.stage}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const offboarding = raw.offboarding?.data || [];

    const computedKpis = computeHrKpis({
      employees: emps,
      attendance,
      leaves,
      jobs,
      applicants,
      offboarding,
      holidays: raw.holidays?.data || [],
      range,
    });

    const analytics = buildHrAnalytics({
      employees: emps,
      departments: depts,
      attendance,
      leaves,
      jobs,
      applicants,
      offboarding,
      range,
    });

    if (category === 'employee') {
      return {
        kpis: [
          { title: 'Employees Matched', value: emps.length },
          { title: 'Active Staff', value: computedKpis.activeEmployees },
          { title: 'Inactive / Exited', value: computedKpis.inactiveEmployees },
          { title: 'New Joiners (Range)', value: computedKpis.newJoiners },
        ],
        chartTitle: 'Headcount by Department',
        chartType: 'bar',
        chartData: analytics.departmentDistribution,
        xKey: 'name',
        barKey: 'count',
        barLabel: 'Employees',
        columns: ['ID', 'Name', 'Department', 'Designation', 'Type', 'Joining Date', 'Status'],
        rows: emps.map((e) => ({
          id: e.id,
          name: e.name,
          department: e.department,
          designation: e.designation,
          type: e.employmentType,
          joiningDate: e.joiningDate || '—',
          status: isEmployeeActiveRecord(e) ? e.status || 'Active' : 'Inactive',
        })),
      };
    }

    if (category === 'attendance') {
      const presentCount = attendance.filter((a) => String(a.status || '').toLowerCase() !== 'absent').length;
      const absentCount = attendance.filter((a) => String(a.status || '').toLowerCase() === 'absent').length;
      const lateCount = attendance.filter((a) => String(a.status || '').toLowerCase() === 'late').length;
      return {
        kpis: [
          { title: 'Total Logs in Range', value: attendance.length },
          { title: 'Present / Late Logs', value: presentCount },
          { title: 'Late Arrivals', value: lateCount },
          { title: 'Absent Marks', value: absentCount },
        ],
        chartTitle: 'Daily Attendance Trend',
        chartType: 'area',
        chartData: analytics.attendanceTrend,
        xKey: 'label',
        columns: ['Work Date', 'Employee ID', 'Employee', 'Department', 'Check In', 'Check Out', 'Mode', 'Status'],
        rows: attendance.map((a) => {
          const emp = empById.get(a.employeeId);
          return {
            workDate: a.workDate || a.date || '—',
            employeeId: a.employeeId,
            employee: emp?.name || a.employeeId,
            department: emp?.department || '—',
            checkIn: a.checkIn || '—',
            checkOut: a.checkOut || '—',
            mode: a.workMode || 'office',
            status: a.status || 'Present',
          };
        }),
      };
    }

    if (category === 'leave') {
      const approved = leaves.filter((l) => String(l.status).toLowerCase() === 'approved').length;
      const pending = leaves.filter((l) => String(l.status).toLowerCase() === 'pending').length;
      const rejected = leaves.filter((l) => String(l.status).toLowerCase() === 'rejected').length;
      const totalDays = leaves.reduce((s, l) => s + Number(l.days || 1), 0);
      return {
        kpis: [
          { title: 'Total Leave Requests', value: leaves.length },
          { title: 'Approved', value: approved },
          { title: 'Pending', value: pending },
          { title: 'Rejected / Total Days', value: `${rejected} (${totalDays}d)` },
        ],
        chartTitle: 'Leave Distribution by Status',
        chartType: 'pie',
        chartData: analytics.leaveByStatus,
        columns: ['ID', 'Employee', 'Department', 'Type', 'From', 'To', 'Days', 'Status'],
        rows: leaves.map((l) => ({
          id: l.id,
          employee: `${l.employeeName || l.employeeId} (${l.employeeId})`,
          department: l.department || empById.get(l.employeeId)?.department || '—',
          type: l.leaveType,
          from: l.startDate,
          to: l.endDate || l.startDate,
          days: l.days || 1,
          status: l.status,
        })),
      };
    }

    if (category === 'recruitment') {
      return {
        kpis: [
          { title: 'Open Job Postings', value: computedKpis.openJobPositions },
          { title: 'Total Vacancies', value: computedKpis.totalJobOpenings },
          { title: 'Total Applicants', value: applicants.length },
          { title: 'Active Pipeline', value: computedKpis.candidatesInPipeline },
        ],
        chartTitle: 'Recruitment Funnel Stages',
        chartType: 'bar',
        chartData: analytics.recruitmentFunnel,
        xKey: 'stage',
        barKey: 'count',
        barLabel: 'Count',
        columns: ['Record Type', 'ID', 'Title / Candidate', 'Department / Role', 'Location / Stage', 'Status'],
        rows: [
          ...jobs.map((j) => ({
            recordType: 'Job Posting',
            id: j.id,
            title: j.title,
            deptOrRole: j.department || j.dept,
            locOrStage: `${j.location} (${j.openings || 1} openings)`,
            status: j.status,
          })),
          ...applicants.map((a) => ({
            recordType: 'Applicant',
            id: a.id,
            title: a.name || a.fullName,
            deptOrRole: a.role || a.jobId,
            locOrStage: a.stage || 'Applied',
            status: a.stage || 'Applied',
          })),
        ],
      };
    }

    if (category === 'department') {
      const deptRows = depts.map((d) => {
        const members = empsAll.filter((e) => e.department === d.name);
        const activeCount = members.filter(isEmployeeActiveRecord).length;
        return {
          id: d.id,
          name: d.name,
          code: d.code,
          head: d.head_name || 'Unassigned',
          totalMembers: members.length,
          activeMembers: activeCount,
          status: d.status || 'Active',
        };
      });
      return {
        kpis: [
          { title: 'Total Departments', value: depts.length },
          { title: 'Active Departments', value: depts.filter((d) => String(d.status).toLowerCase() === 'active').length },
          { title: 'Staff Mapped', value: emps.length },
          { title: 'Avg Dept Size', value: depts.length > 0 ? (emps.length / depts.length).toFixed(1) : '0' },
        ],
        chartTitle: 'Employees per Department',
        chartType: 'bar',
        chartData: analytics.departmentDistribution,
        xKey: 'name',
        barKey: 'count',
        barLabel: 'Employees',
        columns: ['Dept ID', 'Department', 'Code', 'Department Head', 'Total Staff', 'Active Staff', 'Status'],
        rows: deptRows,
      };
    }

    // Employee Growth Report
    return {
      kpis: [
        { title: 'Current Headcount', value: computedKpis.totalEmployees },
        { title: 'New Joiners (Range)', value: computedKpis.newJoiners },
        { title: 'Exits in Range', value: computedKpis.exitCount },
        { title: 'Attrition Rate', value: `${computedKpis.attritionRate}%` },
      ],
      chartTitle: 'Monthly Headcount, Joiners & Exits',
      chartType: 'growth',
      chartData: analytics.growthTrend,
      columns: ['Month', 'New Joiners', 'Exits', 'Net Change', 'End-of-Month Headcount'],
      rows: analytics.growthTrend.map((m) => ({
        month: m.month,
        joiners: m.joiners,
        exits: m.exits,
        netChange: m.joiners - m.exits,
        headcount: m.headcount,
      })),
    };
  }, [raw, category, range, deptFilter, searchQuery]);

  const handleExportCsv = () => {
    if (!reportPayload.rows.length) {
      onTriggerToast?.('No records in the current report to export.');
      return;
    }
    const keys = Object.keys(reportPayload.rows[0]);
    const headerRow = reportPayload.columns.map(csvCell).join(',');
    const dataRows = reportPayload.rows.map((r) => keys.map((k) => csvCell(r[k])).join(','));
    const csv = [headerRow, ...dataRows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hr_${category}_report_${range.startDate}_to_${range.endDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onTriggerToast?.(`Exported ${reportPayload.rows.length} rows to CSV.`);
  };

  return (
    <div id="printable-reports-view" className="w-full min-w-0 flex flex-col gap-4 text-left">
      <HrPageHeader
        eyebrow="Analytics & Compliance Exports"
        title="HR Reports & Analytics"
        subtitle={`Live PostgreSQL reporting from ${range.startDate} to ${range.endDate}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={loadData}
              className="h-9 px-3 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="h-9 px-3 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              <span>Print / PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-9 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        }
      />

      {/* Category Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 no-print">
        {REPORT_TYPES.map((rt) => {
          const RtIcon = rt.icon;
          const active = category === rt.id;
          return (
            <button
              key={rt.id}
              type="button"
              onClick={() => setCategory(rt.id)}
              className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-start gap-2.5 ${
                active
                  ? 'bg-teal-700 border-teal-700 text-white shadow-sm'
                  : 'bg-white border-slate-200 text-slate-800 hover:border-teal-300'
              }`}
            >
              <RtIcon className={`w-4 h-4 shrink-0 mt-0.5 ${active ? 'text-white' : 'text-teal-700'}`} />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{rt.label}</div>
                <div className={`text-[11px] truncate mt-0.5 ${active ? 'text-teal-100' : 'text-slate-500'}`}>
                  {rt.desc}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex flex-wrap items-center gap-2.5 no-print">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter report rows..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
          />
        </div>

        <select
          aria-label="Report Department Filter"
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800"
        >
          {deptOptions.map((d) => (
            <option key={d} value={d}>
              {d === 'All' ? 'All Departments' : d}
            </option>
          ))}
        </select>

        <select
          aria-label="Report Date Range"
          value={preset}
          onChange={(e) => setPreset(e.target.value)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800"
        >
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
          <option value="90d">Last 3 Months</option>
          <option value="180d">Last 6 Months</option>
          <option value="year">This Year</option>
          <option value="custom">Custom Range</option>
        </select>

        {preset === 'custom' && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
            />
          </div>
        )}
      </div>

      {error && <HrErrorState message={error} onRetry={loadData} />}

      {/* Report KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {reportPayload.kpis.map((k) => (
          <HrStatCard key={k.title} title={k.title} value={k.value} loading={loading} />
        ))}
      </div>

      {/* Report Chart */}
      <HrChartCard
        title={reportPayload.chartTitle}
        subtitle={`${range.startDate} to ${range.endDate}`}
        loading={loading}
        empty={!reportPayload.chartData?.length}
        emptyDescription="No chart metrics available for this filter selection."
      >
        <div className="h-[250px]">
          {reportPayload.chartType === 'pie' ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={reportPayload.chartData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={55} outerRadius={88}>
                  {reportPayload.chartData.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          ) : reportPayload.chartType === 'area' ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={reportPayload.chartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey={reportPayload.xKey} tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="present" name="Present" stroke="#2563eb" fill="#dbeafe" strokeWidth={2} />
                <Area type="monotone" dataKey="late" name="Late" stroke="#d97706" fill="#fef3c7" strokeWidth={2} />
                <Area type="monotone" dataKey="absent" name="Absent" stroke="#dc2626" fill="#fee2e2" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          ) : reportPayload.chartType === 'growth' ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={reportPayload.chartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="joiners" name="New Joiners" fill="#059669" radius={[4, 4, 0, 0]} />
                <Bar dataKey="exits" name="Exits" fill="#dc2626" radius={[4, 4, 0, 0]} />
                <Bar dataKey="headcount" name="Headcount" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={reportPayload.chartData} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey={reportPayload.xKey} tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey={reportPayload.barKey} name={reportPayload.barLabel} fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </HrChartCard>

      {/* Report Ledger Table */}
      <HrSectionCard title="Detailed Report Ledger" count={reportPayload.rows.length}>
        {loading ? (
          <HrLoadingSkeleton rows={5} heightClass="h-9" />
        ) : reportPayload.rows.length === 0 ? (
          <HrEmptyState title="No report records found" description="No database records match the selected date range and filters." />
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                  {reportPayload.columns.map((col) => (
                    <th key={col} className="py-2.5 px-3 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportPayload.rows.map((row, idx) => {
                  const entries = Object.entries(row);
                  return (
                    <tr key={row.id || idx} className="hover:bg-slate-50">
                      {entries.map(([key, val]) => (
                        <td key={key} className="py-2.5 px-3 text-slate-800 whitespace-nowrap">
                          {key === 'status' ? <HrStatusBadge status={val} /> : String(val ?? '—')}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </HrSectionCard>
    </div>
  );
};

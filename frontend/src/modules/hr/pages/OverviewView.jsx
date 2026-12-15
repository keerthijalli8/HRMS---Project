import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Users,
  UserCheck,
  UserPlus,
  CalendarOff,
  CheckCircle2,
  UserX,
  CalendarClock,
  Briefcase,
  GitBranch,
  Cake,
  Award,
  TrendingDown,
  RefreshCw,
} from 'lucide-react';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import {
  fetchHrDashboardData,
  resolveDateRange,
  computeHrKpis,
  buildHrAnalytics,
  buildOperationalLists,
  getIstDateKey,
} from '../services/hrDashboardService.js';
import {
  HrPageHeader,
  HrStatCard,
  HrErrorState,
} from '../components/enterprise/HrUi.jsx';
import { HrAnalyticsSection } from '../components/dashboard/HrAnalyticsSection.jsx';
import { HrOperationalPanels } from '../components/dashboard/HrOperationalPanels.jsx';

const EMPTY_SET = { status: 'ok', error: '', data: [] };

const INITIAL_DASHBOARD = {
  isBackend: false,
  fetchedAt: '',
  employees: EMPTY_SET,
  departments: EMPTY_SET,
  attendance: EMPTY_SET,
  leaves: EMPTY_SET,
  jobs: EMPTY_SET,
  applicants: EMPTY_SET,
  onboarding: EMPTY_SET,
  offboarding: EMPTY_SET,
  holidays: EMPTY_SET,
  auditLogs: EMPTY_SET,
  announcements: EMPTY_SET,
  payrollRuns: EMPTY_SET,
};

const DATE_PRESETS = [
  { key: '7d', label: 'Last 7 Days' },
  { key: '30d', label: 'Last 30 Days' },
  { key: '90d', label: 'Last 3 Months' },
  { key: '180d', label: 'Last 6 Months' },
  { key: 'year', label: 'This Year' },
  { key: 'custom', label: 'Custom Range' },
];

export const OverviewView = ({
  currentUser,
  setCurrentRoute,
  onTriggerToast,
}) => {
  const [datePreset, setDatePreset] = useState('30d');
  const [customStart, setCustomStart] = useState(() => {
    const r = resolveDateRange('30d');
    return r.startDate;
  });
  const [customEnd, setCustomEnd] = useState(() => getIstDateKey(new Date()));

  const [data, setData] = useState(INITIAL_DASHBOARD);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const range = useMemo(
    () => resolveDateRange(datePreset, customStart, customEnd),
    [datePreset, customStart, customEnd]
  );

  const rangeLabel = useMemo(() => {
    if (datePreset === 'custom') return `${range.startDate} to ${range.endDate}`;
    return DATE_PRESETS.find((p) => p.key === datePreset)?.label || 'Last 30 Days';
  }, [datePreset, range]);

  const loadDashboard = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);

      try {
        const next = await fetchHrDashboardData();
        setData(next);
      } catch (err) {
        onTriggerToast?.(err?.message || 'Unable to load HR dashboard metrics.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onTriggerToast]
  );

  useEffect(() => {
    loadDashboard();
    const unsub = subscribeLiveSync(
      [
        'employees',
        'departments',
        'attendance',
        'leaves',
        'recruitment',
        'onboarding',
        'offboarding',
        'holidays',
        'announcements',
        'audit',
        'payroll',
      ],
      () => loadDashboard({ silent: true }),
      { pollIntervalMs: 0, triggerOnFocus: false, debounceMs: 500 }
    );
    return unsub;
  }, [loadDashboard]);

  const kpis = useMemo(
    () =>
      computeHrKpis({
        employees: data.employees.data,
        attendance: data.attendance.data,
        leaves: data.leaves.data,
        jobs: data.jobs.data,
        applicants: data.applicants.data,
        offboarding: data.offboarding.data,
        holidays: data.holidays.data,
        range,
      }),
    [data, range]
  );

  const analytics = useMemo(
    () =>
      buildHrAnalytics({
        employees: data.employees.data,
        departments: data.departments.data,
        attendance: data.attendance.data,
        leaves: data.leaves.data,
        jobs: data.jobs.data,
        applicants: data.applicants.data,
        offboarding: data.offboarding.data,
        range,
      }),
    [data, range]
  );

  const ops = useMemo(
    () =>
      buildOperationalLists({
        employees: data.employees.data,
        leaves: data.leaves.data,
        jobs: data.jobs.data,
        applicants: data.applicants.data,
        holidays: data.holidays.data,
        auditLogs: data.auditLogs.data,
        announcements: data.announcements.data,
        onboarding: data.onboarding.data,
        offboarding: data.offboarding.data,
        kpis,
        todayKey: range.todayKey,
      }),
    [data, kpis, range.todayKey]
  );

  const failedEndpoints = useMemo(() => {
    const checks = [
      ['Employees', data.employees],
      ['Departments', data.departments],
      ['Attendance', data.attendance],
      ['Leaves', data.leaves],
      ['Recruitment Jobs', data.jobs],
      ['Applicants', data.applicants],
      ['Holidays', data.holidays],
    ];
    return checks.filter(([, ds]) => ds?.status === 'error');
  }, [data]);

  const navigate = (route) => {
    setCurrentRoute?.(route);
  };

  const kpiCards = [
    {
      key: 'total-employees',
      title: 'Total Employees',
      value: kpis.totalEmployees,
      subtitle: `${kpis.inactiveEmployees} inactive · all records`,
      icon: Users,
      tone: 'blue',
      error: data.employees.error,
      onClick: () => navigate('employee-management'),
    },
    {
      key: 'active-employees',
      title: 'Active Employees',
      value: kpis.activeEmployees,
      subtitle: kpis.totalEmployees > 0
        ? `${Math.round((kpis.activeEmployees / kpis.totalEmployees) * 100)}% of total headcount`
        : 'No active staff',
      icon: UserCheck,
      tone: 'emerald',
      error: data.employees.error,
      onClick: () => navigate('employee-management?status=Active'),
    },
    {
      key: 'new-joiners',
      title: 'New Joiners',
      value: kpis.newJoiners,
      subtitle: `Joined in ${rangeLabel}`,
      delta: kpis.newJoinersDelta,
      icon: UserPlus,
      tone: 'indigo',
      error: data.employees.error,
      onClick: () => navigate('employee-management'),
    },
    {
      key: 'employees-on-leave',
      title: 'Employees on Leave',
      value: kpis.employeesOnLeave,
      subtitle: `Approved leave (${kpis.refDate})`,
      icon: CalendarOff,
      tone: 'amber',
      error: data.leaves.error,
      onClick: () => navigate('leave'),
    },
    {
      key: 'present-today',
      title: 'Present Today',
      value: kpis.presentToday,
      subtitle: `${kpis.attendanceRate}% attendance of ${kpis.eligibleCount} eligible`,
      icon: CheckCircle2,
      tone: 'emerald',
      error: data.attendance.error,
      onClick: () => navigate('attendance'),
    },
    {
      key: 'absent-today',
      title: 'Absent Today',
      value: kpis.absentToday,
      subtitle: kpis.isHolidayRef
        ? 'Public Holiday (no absences)'
        : kpis.isWeekendRef
        ? 'Weekend (non-working day)'
        : `${kpis.eligibleCount} eligible today`,
      icon: UserX,
      tone: kpis.absentToday > 0 ? 'rose' : 'slate',
      error: data.attendance.error,
      onClick: () => navigate('attendance'),
    },
    {
      key: 'pending-leaves',
      title: 'Pending Leave Requests',
      value: kpis.pendingLeaveRequests,
      subtitle: kpis.pendingLeaveRequests > 0 ? 'Requires HR/Manager review' : 'Approval queue clear',
      icon: CalendarClock,
      tone: kpis.pendingLeaveRequests > 0 ? 'amber' : 'slate',
      error: data.leaves.error,
      onClick: () => navigate('leave'),
    },
    {
      key: 'open-positions',
      title: 'Open Job Positions',
      value: kpis.openJobPositions,
      subtitle: `${kpis.totalJobOpenings} total open vacancies`,
      icon: Briefcase,
      tone: 'blue',
      error: data.jobs.error,
      onClick: () => navigate('recruitment'),
    },
    {
      key: 'pipeline-candidates',
      title: 'Candidates in Pipeline',
      value: kpis.candidatesInPipeline,
      subtitle: `${kpis.totalApplicants} total applications`,
      icon: GitBranch,
      tone: 'indigo',
      error: data.applicants.error,
      onClick: () => navigate('recruitment'),
    },
    {
      key: 'upcoming-birthdays',
      title: 'Upcoming Birthdays',
      value: kpis.upcomingBirthdays,
      subtitle: kpis.upcomingBirthdays > 0 ? 'Within next 30 days' : 'Next 30 days · profile DOBs',
      icon: Cake,
      tone: 'rose',
      error: data.employees.error,
      onClick: () => navigate('employee-management'),
    },
    {
      key: 'upcoming-anniversaries',
      title: 'Upcoming Anniversaries',
      value: kpis.upcomingAnniversaries,
      subtitle: 'Work anniversaries (next 30d)',
      icon: Award,
      tone: 'blue',
      error: data.employees.error,
      onClick: () => navigate('employee-management'),
    },
    {
      key: 'attrition-rate',
      title: 'Employee Attrition Rate',
      value: `${kpis.attritionRate}%`,
      subtitle: `${kpis.exitCount} exit${kpis.exitCount === 1 ? '' : 's'} in ${rangeLabel}`,
      icon: TrendingDown,
      tone: kpis.attritionRate > 10 ? 'rose' : 'slate',
      error: data.offboarding.error,
      onClick: () => navigate('offboarding'),
    },
  ];

  const syncedTime = data.fetchedAt
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(data.fetchedAt))
    : null;

  return (
    <div className="w-full min-w-0 flex flex-col gap-4 text-left">
      {/* Executive Header + Date Filter Controls */}
      <HrPageHeader
        eyebrow="Workforce Command Center"
        title={`Welcome back, ${currentUser?.name || 'HR Lead'}`}
        subtitle={`Real-time PostgreSQL HR analytics across ${range.startDate} to ${range.endDate}${syncedTime ? ` · Synced ${syncedTime} IST` : ''}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Analytics Date Range"
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              {DATE_PRESETS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>

            {datePreset === 'custom' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="Custom start date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  aria-label="Custom end date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
                />
              </div>
            )}

            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadDashboard({ silent: true })}
              className="h-9 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          </div>
        }
      />

      {failedEndpoints.length > 0 && (
        <HrErrorState
          title="Some HR datasets could not be retrieved"
          message={failedEndpoints.map(([name, ds]) => `${name}: ${ds.error}`).join(' | ')}
          onRetry={() => loadDashboard()}
        />
      )}

      {/* 12 Real-Time Executive KPI Cards */}
      <section aria-label="Key HR Metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
        {kpiCards.map((card) => (
          <HrStatCard
            key={card.key}
            title={card.title}
            value={card.value}
            subtitle={card.subtitle}
            icon={card.icon}
            tone={card.tone}
            delta={card.delta}
            loading={loading}
            error={card.error}
            onClick={card.onClick}
          />
        ))}
      </section>

      {/* 6 Interactive Recharts Analytics Sections */}
      <HrAnalyticsSection
        analytics={analytics}
        data={data}
        loading={loading}
        rangeLabel={rangeLabel}
        onRetry={() => loadDashboard()}
      />

      {/* Operational Panels: Quick Actions, Pending Leaves, Recruitment Summary, Joiners, Events, Activities */}
      <HrOperationalPanels
        currentUser={currentUser}
        ops={ops}
        kpis={kpis}
        loading={loading}
        onNavigate={navigate}
        onRefresh={loadDashboard}
        onTriggerToast={onTriggerToast}
      />
    </div>
  );
};

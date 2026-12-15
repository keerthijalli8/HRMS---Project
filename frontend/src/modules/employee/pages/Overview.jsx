// src/pages/Overview.jsx
// Overview dashboard page with the exact 3-column Monsoon Glass grid areas:
// "hello hello hello" / "kpis kpis kpis" / "punch mytasks leavebal" / "ann ann hol".

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Clock, ArrowRight, CheckCircle2, AlertTriangle, CalendarDays, FileCheck2, CheckSquare, MapPin, ShieldAlert, Ban } from 'lucide-react';
import { useAuth } from '../../../auth/AuthContext.jsx';
import { useAttendanceStatus } from '../../../hooks/useAttendanceStatus.js';
import { useAttendance } from '../context/AttendanceContext.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Card } from '../components/Card.jsx';
import { KpiTile } from '../components/Kpi.jsx';
import { SecondaryButton } from '../components/Buttons.jsx';
import { StatusPill } from '../components/StatusPill.jsx';
import { Tag } from '../components/Tag.jsx';
import { Progress } from '../components/Progress.jsx';
import { SegBar } from '../components/SegBar.jsx';
import { PunchControl } from '../components/PunchControl.jsx';
import { Drawer } from '../components/Drawer.jsx';
import { LocationMap } from '../components/LocationMap.jsx';
import { apiClient, getStoredToken } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import { attendanceService } from '../services/attendanceService.js';
import { taskService } from '../services/taskService.js';
import { leaveService, LEAVE_SYNC_STORAGE_KEY } from '../services/leaveService.js';
import { getFinalStatus } from '../utils/leaveStatus.js';
import {
  INITIAL_TASKS,
  INITIAL_LEAVE_BALANCES,
  INITIAL_HOLIDAYS
} from '../data/employee.js';
import { formatTime12, formatDuration, formatDate, getGreeting } from '../utils/format.js';
import { formatCoordinates, formatDistance } from '../utils/geo.js';

function getTodayInIst() {
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const parts = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function Overview() {
  const { user } = useAuth();
  const { todayData, nowDate } = useAttendance();
  const { eligibility } = useAttendanceStatus();
  const { announcements, markAnnouncementRead } = useNotifications();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [heroMapOpen, setHeroMapOpen] = useState(false);
  const hasSession = Boolean(getStoredToken() && !getStoredToken().startsWith('hrms-test-only:'));

  const [tasksList, setTasksList] = useState(() => (hasSession ? [] : INITIAL_TASKS));
  const [leaveBalances, setLeaveBalances] = useState(() => (hasSession ? {
    casual: { available: 0, total: 12 },
    sick: { available: 0, total: 8 },
    earned: { available: 0, total: 15 },
    compoff: { available: 0, total: 2 },
  } : INITIAL_LEAVE_BALANCES));
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [meetingsList, setMeetingsList] = useState([]);
  const [holidaysList, setHolidaysList] = useState(() => (hasSession ? [] : INITIAL_HOLIDAYS));
  const [attendanceHistory, setAttendanceHistory] = useState([]);
  const prevLeaveStatusRef = useRef(new Map());
  const hasSeededLeavesRef = useRef(false);

  const refreshOverviewData = useCallback(
    async ({ notifyTransitions = false } = {}) => {
      const [tasksRes, leaveRes, histRes, holRes, meetingsRes] = await Promise.all([
        taskService.getTasks().catch(() => null),
        leaveService.getLeaveDashboardData({ delayMs: 0 }).catch(() => null),
        attendanceService.getHistory().catch(() => null),
        hasSession ? apiClient.get('/v1/holidays').catch(() => null) : Promise.resolve(null),
        hasSession ? apiClient.get('/v1/meetings').catch(() => null) : Promise.resolve(null),
      ]);
      if (Array.isArray(tasksRes)) setTasksList(tasksRes);
      if (leaveRes?.balances) setLeaveBalances(leaveRes.balances);
      if (Array.isArray(leaveRes?.requests)) {
        const nextStatuses = new Map();
        leaveRes.requests.forEach((req) => {
          const nextStatus = getFinalStatus(req);
          const prevStatus = prevLeaveStatusRef.current.get(String(req.id));
          if (
            hasSeededLeavesRef.current &&
            notifyTransitions &&
            (prevStatus === 'Pending' || prevStatus === 'Escalated') &&
            (nextStatus === 'Approved' || nextStatus === 'Rejected')
          ) {
            showToast(
              `Your ${req.leaveType || 'leave'} request (${req.fromDate || req.startDate} to ${req.toDate || req.endDate}) was ${nextStatus.toLowerCase()}.`,
              { variant: nextStatus === 'Approved' ? 'good' : 'bad' }
            );
          }
          nextStatuses.set(String(req.id), nextStatus);
        });
        prevLeaveStatusRef.current = nextStatuses;
        hasSeededLeavesRef.current = true;
        setLeaveRequests(leaveRes.requests);
      }
      if (Array.isArray(histRes)) setAttendanceHistory(histRes);
      if (Array.isArray(meetingsRes?.data)) setMeetingsList(meetingsRes.data);
      if (Array.isArray(holRes?.data)) {
        const todayIso = new Date().toISOString().slice(0, 10);
        const mappedHols = holRes.data.map((h) => {
          const dStr = h.holidayDate || h.date || '';
          const dt = dStr ? new Date(`${dStr}T12:00:00+05:30`) : new Date();
          const daysRem = dStr ? Math.max(0, Math.ceil((dt.getTime() - Date.now()) / 86400000)) : 0;
          return {
            id: h.id,
            name: h.title || h.name,
            festivalName: h.title || h.festivalName || h.name,
            date: dStr,
            day: dt.toLocaleDateString('en-US', { weekday: 'short' }),
            type: h.category || h.type || 'Public',
            daysRemaining: daysRem,
          };
        }).filter((h) => !h.date || h.date >= todayIso);
        setHolidaysList(mappedHols);
      }
    },
    [hasSession, showToast]
  );

  useEffect(() => {
    let active = true;
    const runRefresh = (notifyTransitions) => {
      if (!active) return;
      refreshOverviewData({ notifyTransitions });
    };

    runRefresh(false);

    const handleSync = () => runRefresh(true);
    const handleStorage = (e) => {
      if (
        !e.key ||
        e.key === LEAVE_SYNC_STORAGE_KEY ||
        e.key === 'hrms_leave_updated' ||
        e.key === 'hrms_emp_leave_requests_v2' ||
        e.key === 'hrms_emp_leave_balances_v2'
      ) {
        runRefresh(true);
      }
    };

    const unsubLive = subscribeLiveSync(
      ['tasks', 'leaves', 'attendance', 'holidays', 'meetings', 'notifications', 'announcements'],
      handleSync,
      { pollIntervalMs: 0, triggerOnFocus: false, debounceMs: 500 }
    );

    window.addEventListener('storage', handleStorage);
    window.addEventListener('hrms:leaves-updated', handleSync);
    window.addEventListener('hrms_leave_updated', handleSync);

    return () => {
      active = false;
      unsubLive();
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('hrms:leaves-updated', handleSync);
      window.removeEventListener('hrms_leave_updated', handleSync);
    };
  }, [refreshOverviewData, user?.employeeId]);

  const nowMonthKey = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}`;
  const monthLabel = nowDate.toLocaleDateString('en-US', { month: 'long' });
  const monthRecords = attendanceHistory.filter((h) => String(h.date || '').startsWith(nowMonthKey));
  const presentDaysCount = monthRecords.filter((h) => Boolean(h.checkIn)).length || (todayData?.checkIn ? 1 : 0);
  const lateDaysCount = monthRecords.filter((h) => h.evaluation?.flags?.includes('LATE') || h.evaluation?.isLate).length;
  const approvedLeavesDays = leaveRequests
    .filter((l) => getFinalStatus(l) === 'Approved' && String(l.fromDate || l.startDate || '').startsWith(nowMonthKey))
    .reduce((sum, l) => sum + Number(l.days || 1), 0);
  const pendingLeavesCount = leaveRequests.filter((l) => {
    const s = getFinalStatus(l);
    return s === 'Pending' || s === 'Escalated';
  }).length;
  const totalNetMin = monthRecords.reduce((sum, h) => sum + Number(h.evaluation?.netMinutes || 0), 0);
  const avgNetMin = monthRecords.length ? Math.round(totalNetMin / monthRecords.length) : 0;
  const avgWorkHoursDisplay = monthRecords.length ? formatDuration(avgNetMin) : '0h 00m';
  const totalAvailableLeave = Number(
    (leaveBalances.casual?.available || 0) +
    (leaveBalances.sick?.available || 0) +
    (leaveBalances.earned?.available || 0) +
    (leaveBalances.compoff?.available || 0)
  );
  const pendingTasksCount = tasksList.filter((t) => String(t.status || '').toLowerCase() !== 'done').length;

  // Top 4 tasks due soon
  const dueSoonTasks = tasksList.slice(0, 4);

  // Next 3 holidays
  const upcomingHolidays = holidaysList.slice(0, 3);
  const todayInIst = getTodayInIst();
  const upcomingMeetings = meetingsList
    .filter((meeting) => meeting.status !== 'Cancelled' && meeting.date >= todayInIst)
    .sort((first, second) => `${first.date} ${first.startTime}`.localeCompare(`${second.date} ${second.startTime}`))
    .slice(0, 3);

  // Month attendance breakdown segments
  const holidayOffCount = holidaysList.filter((h) => String(h.date || '').startsWith(nowMonthKey)).length;
  const monthSegments = [
    { label: 'Present', value: presentDaysCount, color: 'var(--good)' },
    { label: 'Leave', value: approvedLeavesDays, color: 'var(--accent2)' },
    { label: 'Absent', value: 0, color: 'var(--bad)' },
    { label: 'Holiday & Off', value: holidayOffCount, color: 'var(--muted)' }
  ];

  return (
    <>
    <div className="overview-grid">
      {/* 1. HERO WIDGET (data-w="hello") */}
      <section
        data-w="hello"
        className="glass-card p-4 relative overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-4 items-center">
          {/* Left Hero Details */}
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-accent font-mono">
                {formatDate(nowDate, { includeWeekday: true }).toUpperCase()}
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-accent" />
              <span className="text-[11.5px] text-muted font-mono tabular-nums">
                {formatTime12(nowDate)} IST
              </span>
            </div>

            <h2 className="font-display font-bold text-[clamp(18px,1.8vw,24px)] text-ink leading-snug tracking-tight">
              {getGreeting(nowDate)}, {user?.preferredName || user?.name?.split(/\s+/)[0] || 'Aarav'}!
            </h2>

            <p className="text-[12.5px] text-muted leading-relaxed">
              {pendingTasksCount} active {pendingTasksCount === 1 ? 'task' : 'tasks'}, {pendingLeavesCount} leave {pendingLeavesCount === 1 ? 'request' : 'requests'} pending review.
            </p>

            <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
              <Tag color="accent">{user?.department || 'Engineering'}</Tag>
              <Tag>{user?.shift || 'General 9:30 AM – 6:30 PM'}</Tag>
              {user?.managerName && <Tag>Reports to {user.managerName}</Tag>}
            </div>

            {eligibility && !eligibility.allowed && (
              <div
                role="alert"
                className={`mt-2 p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                  eligibility.code === 'TERMINATED'
                    ? 'bg-bad/10 border-bad/40 text-bad'
                    : 'bg-warn/10 border-warn/40 text-warn'
                }`}
              >
                {eligibility.code === 'TERMINATED' ? (
                  <Ban className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    {eligibility.code === 'TERMINATED'
                      ? 'Account Terminated — Attendance Blocked'
                      : 'Account Suspended — Check-In Disabled'}
                  </div>
                  <div className="text-ink/90 text-[11.5px]">{eligibility.message}</div>
                  {eligibility.until && (
                    <div className="text-[11px] font-mono">
                      Suspended until: <strong>{eligibility.until}</strong>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Hero Breakdown & Quick Actions */}
          <div className="p-3 sm:p-3.5 rounded-xl bg-surface2/40 border border-line flex flex-col gap-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-[11.5px] flex-wrap">
              <span className="font-semibold text-ink">{monthLabel} Attendance Progress</span>
              <span className="text-muted font-mono">{presentDaysCount} Recorded {presentDaysCount === 1 ? 'Day' : 'Days'}</span>
            </div>

            <SegBar segments={monthSegments} height={8} label="Monthly attendance breakdown" />

            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 md:flex md:items-center md:justify-between md:flex-wrap text-[10.5px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-good shrink-0" /> {presentDaysCount} Present
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-accent2 shrink-0" /> {approvedLeavesDays} Leave
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-bad shrink-0" /> 0 Absent
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-muted shrink-0" /> {holidayOffCount} Holidays
              </span>
            </div>

            <div className="flex flex-col min-[480px]:flex-row items-stretch min-[480px]:items-center gap-2 pt-0.5">
              <SecondaryButton
                onClick={() => navigate('/employee/attendance')}
                className="w-full min-[480px]:w-auto min-[480px]:flex-1 py-2 lg:py-1.5 px-3 text-[12px] min-h-[44px] lg:min-h-0 lg:h-8 font-medium"
              >
                {todayData?.checkOut ? 'Checked Out · View' : 'View Attendance'}
              </SecondaryButton>
              <SecondaryButton
                onClick={() => navigate('/employee/leave')}
                className="w-full min-[480px]:w-auto min-[480px]:flex-1 py-2 lg:py-1.5 px-3 text-[12px] min-h-[44px] lg:min-h-0 lg:h-8 font-medium"
              >
                Apply Leave
              </SecondaryButton>
            </div>

            {todayData?.checkInLocation && (
              <button
                type="button"
                onClick={() => setHeroMapOpen(true)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-surface2/60 border border-line/80 hover:border-accent/60 transition-colors flex flex-wrap items-center justify-between gap-1.5 text-[10.5px] font-mono"
                title="Click to inspect recorded Check-In & Check-Out GPS on the map"
              >
                <span className="flex items-center gap-1.5 text-ink">
                  <span className="w-1.5 h-1.5 rounded-full bg-good shrink-0" />
                  <span>
                    In ({formatTime12(todayData.checkIn)}):{' '}
                    {formatCoordinates(todayData.checkInLocation.latitude, todayData.checkInLocation.longitude)}
                  </span>
                </span>
                {todayData?.checkOutLocation ? (
                  <span className="flex items-center gap-1.5 text-ink">
                    <span className="w-1.5 h-1.5 rounded-full bg-accent2 shrink-0" />
                    <span>
                      Out ({formatTime12(todayData.checkOut)}):{' '}
                      {formatCoordinates(todayData.checkOutLocation.latitude, todayData.checkOutLocation.longitude)}
                    </span>
                  </span>
                ) : (
                  <span className="text-muted flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-accent" />
                    {formatDistance(todayData.checkInLocation.distanceMeters)}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 2. KPIS TILES (data-w="kpis") */}
      <div
        data-w="kpis"
        className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-[var(--gap)]"
      >
        <KpiTile
          label="Present Days"
          value={String(presentDaysCount)}
          delta={todayData?.checkIn ? 'Checked in today' : 'Not punched'}
          isPositive={true}
          subtext="this month"
          icon={CheckCircle2}
          to="/employee/attendance"
          onClick={() => navigate('/employee/attendance')}
        />
        <KpiTile
          label="Absent Days"
          value="0"
          delta="0.0%"
          isPositive={true}
          subtext="clean record"
          icon={Calendar}
          to="/employee/attendance"
          onClick={() => navigate('/employee/attendance')}
        />
        <KpiTile
          label="Leave Balance"
          value={String(totalAvailableLeave)}
          delta="Days total"
          subtext={`${leaveBalances.casual?.available ?? 0} CL, ${leaveBalances.sick?.available ?? 0} SL, ${leaveBalances.earned?.available ?? 0} EL`}
          icon={CalendarDays}
          to="/employee/leave"
          onClick={() => navigate('/employee/leave')}
        />
        <KpiTile
          label="Pending Tasks"
          value={String(pendingTasksCount)}
          delta={`${tasksList.length} total`}
          isPositive={pendingTasksCount === 0}
          subtext="live tracker"
          icon={CheckSquare}
          to="/employee/tasks"
          onClick={() => navigate('/employee/tasks')}
        />
        <KpiTile
          label="Late Marks"
          value={`${lateDaysCount} / 3`}
          delta={`${Math.max(0, 3 - lateDaysCount)} free left`}
          isPositive={lateDaysCount < 3}
          subtext="grace active"
          icon={AlertTriangle}
          to="/employee/attendance"
          onClick={() => navigate('/employee/attendance')}
        />
        <KpiTile
          label="Avg Work Hours"
          valueClassName="text-[clamp(15px,1.2vw,19px)]"
          value={avgWorkHoursDisplay}
          delta="8h target"
          isPositive={avgNetMin >= 480 || monthRecords.length === 0}
          subtext="month average"
          icon={Clock}
          to="/employee/attendance"
          onClick={() => navigate('/employee/attendance')}
        />
      </div>

      {/* 3. PUNCH WIDGET (data-w="punch") */}
      <Card
        data-w="punch"
        title="Today's Attendance"
        subtext="Live IST punch tracker"
        action={
          <button
            onClick={() => navigate('/employee/attendance')}
            className="text-[12px] text-accent hover:underline flex items-center gap-1"
          >
            Details <ArrowRight className="w-3 h-3" />
          </button>
        }
      >
        <PunchControl />
      </Card>

      {/* 4. MY TASKS WIDGET (data-w="mytasks") */}
      <Card
        data-w="mytasks"
        title="My Tasks"
        subtext="Due soon and in progress"
        action={
          <button
            onClick={() => navigate('/employee/tasks')}
            className="text-[12px] text-accent hover:underline flex items-center gap-1"
          >
            View all tasks <ArrowRight className="w-3 h-3" />
          </button>
        }
      >
        <div className="space-y-3">
          {dueSoonTasks.map((task) => (
            <div
              key={task.id}
              onClick={() => navigate('/employee/tasks')}
              className="p-3 rounded-tpl border border-line bg-surface2/40 hover:bg-surface2 transition-colors cursor-pointer space-y-2"
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="font-semibold text-[13px] text-ink leading-snug line-clamp-2 min-w-0 flex-1 break-words">
                  {task.title}
                </span>
                <div className="shrink-0">
                  <StatusPill status={task.status} label={task.status} />
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted">
                <span>{task.dueNote}</span>
                <span className="font-mono">{task.progress}%</span>
              </div>
              <Progress value={task.progress} max={100} height={5} />
            </div>
          ))}
        </div>
      </Card>

      {/* 5. LEAVE BALANCE WIDGET (data-w="leavebal") */}
      <Card
        data-w="leavebal"
        title="Leave Balances"
        subtext="Available quota FY 2026–27"
        action={
          <button
            onClick={() => navigate('/employee/leave')}
            className="text-[12px] text-accent hover:underline flex items-center gap-1"
          >
            Apply <ArrowRight className="w-3 h-3" />
          </button>
        }
      >
        <div className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between gap-2 text-[12px] mb-1">
              <span className="text-ink font-medium truncate min-w-0">Casual Leave (CL)</span>
              <span className="text-muted font-mono shrink-0 whitespace-nowrap">
                {leaveBalances.casual?.available ?? 0} of {leaveBalances.casual?.total ?? 12} left
              </span>
            </div>
            <Progress
              value={leaveBalances.casual?.available ?? 0}
              max={leaveBalances.casual?.total ?? 12}
              height={6}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 text-[12px] mb-1">
              <span className="text-ink font-medium truncate min-w-0">Sick Leave (SL)</span>
              <span className="text-muted font-mono shrink-0 whitespace-nowrap">
                {leaveBalances.sick?.available ?? 0} of {leaveBalances.sick?.total ?? 8} left
              </span>
            </div>
            <Progress
              value={leaveBalances.sick?.available ?? 0}
              max={leaveBalances.sick?.total ?? 8}
              height={6}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 text-[12px] mb-1">
              <span className="text-ink font-medium truncate min-w-0">Earned Leave (EL)</span>
              <span className="text-muted font-mono shrink-0 whitespace-nowrap">
                {leaveBalances.earned?.available ?? 0} of {leaveBalances.earned?.total ?? 15} left
              </span>
            </div>
            <Progress
              value={leaveBalances.earned?.available ?? 0}
              max={leaveBalances.earned?.total ?? 15}
              height={6}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 text-[12px] mb-1">
              <span className="text-ink font-medium truncate min-w-0">Comp-off (CO)</span>
              <span className="text-muted font-mono shrink-0 whitespace-nowrap">
                {leaveBalances.compoff?.available ?? 0} days
              </span>
            </div>
            <Progress
              value={leaveBalances.compoff?.available ?? 0}
              max={Math.max(2, leaveBalances.compoff?.total ?? 2)}
              height={6}
            />
          </div>

          <div className="pt-2 border-t border-line/40 flex flex-wrap justify-between items-center gap-2 text-[11px] text-muted">
            <span>Next accrual: 1 Dec 2026 (+1.5 EL)</span>
            <button
              onClick={() => navigate('/employee/leave')}
              className="text-accent hover:underline font-semibold whitespace-nowrap"
            >
              Manage Leave
            </button>
          </div>
        </div>
      </Card>

      {/* 6. ANNOUNCEMENTS WIDGET (data-w="ann") */}
      <Card
        data-w="ann"
        title="Company Announcements"
        subtext="Official notices from HR"
        action={
          <button
            onClick={() => navigate('/employee/notifications')}
            className="text-[12px] text-accent hover:underline flex items-center gap-1"
          >
            All <ArrowRight className="w-3 h-3" />
          </button>
        }
      >
        <div className="space-y-3">
          {announcements.slice(0, 3).map((ann) => (
            <div
              key={ann.id}
              className={`p-3 rounded-tpl border transition-all ${
                ann.isRead
                  ? 'bg-surface2/30 border-line/40 text-muted'
                  : 'bg-surface2/60 border-line text-ink'
              }`}
            >
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
                  {ann.isImportant && <Tag color="warn">Important</Tag>}
                  <span className="font-semibold text-[13px] leading-snug break-words">
                    {ann.title}
                  </span>
                </div>
                <span className="text-[11px] text-muted shrink-0 font-mono">
                  {ann.date}
                </span>
              </div>
              <p className="text-[12px] text-muted mt-1 leading-relaxed">
                {ann.content}
              </p>
              <div className="flex items-center justify-between mt-2 pt-2 border-t border-line/30">
                <span className="text-[11px] text-muted uppercase tracking-wider font-mono">
                  {ann.category}
                </span>
                {!ann.isRead && (
                  <button
                    onClick={() => {
                      markAnnouncementRead(ann.id);
                      showToast('Marked announcement as read');
                    }}
                    className="text-[11px] text-accent hover:underline font-medium"
                  >
                    Mark as read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* 7. HOLIDAYS WIDGET (data-w="hol") */}
      <Card
        data-w="hol"
        title="Upcoming Holidays"
        subtext="Next official breaks"
        action={
          <button
            onClick={() => navigate('/employee/holidays')}
            className="text-[12px] text-accent hover:underline flex items-center gap-1"
          >
            Calendar <ArrowRight className="w-3 h-3" />
          </button>
        }
      >
        <div className="space-y-3">
          {upcomingHolidays.map((hol) => (
            <div
              key={hol.id}
              className="p-3 rounded-tpl border border-line bg-surface2/40 flex items-center justify-between gap-3"
            >
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-[13px] text-ink flex items-center gap-1.5 min-w-0">
                    <span className="shrink-0">🎉</span>
                    <span className="break-words">{hol.festivalName || hol.name}</span>
                  </span>
                  <Tag color={hol.type === 'Company' ? 'accent2' : hol.type === 'Optional' ? 'warn' : 'accent'}>
                    {hol.type}
                  </Tag>
                </div>
                <div className="text-[11px] text-muted">
                  {hol.day}, {hol.date} {hol.festival && hol.festival !== (hol.festivalName || hol.name) ? `· ${hol.festival}` : ''}
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="font-display font-bold text-accent text-base tabular-nums">
                  {hol.daysRemaining}
                </span>
                <span className="text-[10.5px] text-muted block leading-none">days left</span>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card
        data-w="meetings"
        title="Upcoming Meetings"
        subtext="Meetings scheduled for your team"
        action={
          <button
            onClick={() => navigate('/employee/calendar')}
            className="text-[12px] text-accent hover:underline flex items-center gap-1"
          >
            View calendar <ArrowRight className="w-3 h-3" />
          </button>
        }
      >
        <div className="space-y-3">
          {upcomingMeetings.length ? upcomingMeetings.map((meeting) => (
            <div key={meeting.id} className="p-3 rounded-tpl border border-line bg-surface2/40 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-[13px] text-ink">{meeting.title}</span>
                <StatusPill status={meeting.status || 'Upcoming'} label={meeting.status || 'Upcoming'} />
              </div>
              <div className="text-[11px] text-muted">
                {meeting.type || 'Meeting'} · {formatDate(meeting.date)} · {meeting.startTime}–{meeting.endTime} IST
              </div>
              {(meeting.location || meeting.link) && (
                <div className="text-[11px] text-muted break-words">
                  {meeting.link || meeting.location}
                </div>
              )}
              {meeting.agenda && (
                <p className="text-[11px] text-muted leading-relaxed">{meeting.agenda}</p>
              )}
              <div className="text-[10.5px] text-muted">
                Scheduled by {meeting.organizerName || 'Manager'} · {meeting.recurrence || 'None'}
              </div>
            </div>
          )) : (
            <p className="py-4 text-center text-[12px] text-muted">No upcoming meetings scheduled.</p>
          )}
        </div>
      </Card>
    </div>
    <Drawer
      isOpen={heroMapOpen}
      onClose={() => setHeroMapOpen(false)}
      title="Today's Recorded Check-In & Check-Out GPS"
      maxWidth="max-w-[540px]"
    >
      <LocationMap
        checkInLocation={todayData?.checkInLocation}
        checkOutLocation={todayData?.checkOutLocation}
        checkInTime={todayData?.checkIn}
        checkOutTime={todayData?.checkOut}
        workMode={todayData?.workMode}
        height={300}
      />
    </Drawer>
    </>
  );
}

export default Overview;


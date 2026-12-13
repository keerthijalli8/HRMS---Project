import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { Phone, Mail, ShieldAlert, Check } from 'lucide-react';
import { apiClient, getStoredToken, hasBackendSession } from '../../api/index.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ModuleAccessGuard } from '../../auth/ModuleAccessGuard.jsx';
import './styles/base.css';

import Rail from './components/Rail';
import Header from './components/Header';
import Drawer from './components/Drawer';
import Toast from './components/Toast';
import Avatar from './components/Avatar';
import StatusPill from './components/StatusPill';
import Tag from './components/Tag';
import Progress from './components/Progress';

// Modals & Drawers
import Schedule1on1Modal from './components/Schedule1on1Modal';
import UanModal from './components/UanModal';
import OkrCheckinModal from './components/OkrCheckinModal';
import NotificationsModal from './components/NotificationsModal';
import ErrorBoundary from './components/ErrorBoundary';
import ExportModal from './components/ExportModal';
import PtSlabsModal from './components/PtSlabsModal';
import KeyboardShortcutsDrawer from './components/KeyboardShortcutsDrawer';

// Context
import { NotificationProvider, useNotifications } from './store/NotificationContext';
import { ManagerProfileProvider, useManagerProfile } from './context/ManagerProfileContext';
import { AttendanceProvider } from './context/AttendanceContext.jsx';

// Utilities
import { exportAttendanceCSV } from './utils/exportUtils';
import {
  LEAVE_SYNC_STORAGE_KEY,
  notifyLeaveUpdated,
  syncLocalLeaveDecision,
} from '../employee/services/leaveService.js';
import { subscribeLiveSync } from '../../services/liveSync.js';

// Pages
import Overview from './pages/Overview';
import Attendance from './pages/Attendance';
import LeaveRequests from './pages/LeaveRequests';
import Team from './pages/Team';
import Reports from './pages/Reports';
import Projects from './pages/Projects';
import Performance from './pages/Performance';
import Shifts from './pages/Shifts';
import Tasks from './pages/Tasks';
import Meetings from './pages/Meetings';
import Announcements from './pages/Announcements';
import Notifications from './pages/Notifications';
import Profile from './pages/Profile';
import Settings from './pages/Settings';
import MyTasks from './pages/MyTasks';
import MyPayslips from './pages/MyPayslips';
import MyLeaveAttendance from './pages/MyLeaveAttendance';
import CompanyHolidayCalendar from '../../components/CompanyHolidayCalendar.jsx';

// Sample data
import {
  managerProfile,
  initialKpis,
  initialEmployees,
  initialPendingRequests,
  initialApprovedRequests,
  initialRejectedRequests,
  initialOkrs,
  initialPayrollCycle,
  calendarDaysNov2026,
  initialTeamLife,
  attendanceTrendData,
  reportAnalyticsData,
} from './data/manager';

const ROUTE_TO_META = {
  '/manager/dashboard': { id: 'overview', title: 'Overview' },
  '/manager/notifications': { id: 'notifications', title: 'Notifications' },
  '/manager/attendance': { id: 'attendance', title: 'Team attendance' },
  '/manager/leave': { id: 'leave', title: 'Leave requests' },
  '/manager/holidays': { id: 'holidays', title: 'Company Calendar' },
  '/manager/team': { id: 'team', title: 'Teams' },
  '/manager/shifts': { id: 'shifts', title: 'Shifts & Rota' },
  '/manager/projects': { id: 'projects', title: 'Projects & Initiatives' },
  '/manager/performance': { id: 'performance', title: 'Performance' },
  '/manager/tasks': { id: 'tasks', title: 'Tasks & Workload' },
  '/manager/meetings': { id: 'meetings', title: 'Meetings & Calendar' },
  '/manager/announcements': { id: 'announcements', title: 'Announcements' },
  '/manager/reports': { id: 'reports', title: 'Reports and analytics' },
  '/manager/profile': { id: 'profile', title: 'My profile' },
  '/manager/settings': { id: 'settings', title: 'Settings' },
  '/manager/mytasks': { id: 'mytasks', title: 'My Tasks (Personal)' },
  '/manager/payslips': { id: 'mypayslips', title: 'My Payslips & Compensation' },
  '/manager/myleave': { id: 'myleave', title: 'My Leave & Attendance' },
};

const PAGE_ID_TO_ROUTE = Object.fromEntries(
  Object.entries(ROUTE_TO_META).map(([route, meta]) => [meta.id, route])
);

const isLeaveRequestItem = (r) =>
  r?.badgeType === 'leave' || String(r?.type || '').toLowerCase().includes('leave');

function resolveManagerTarget(pageIdOrRoute) {
  if (!pageIdOrRoute) return '/manager/dashboard';
  const [rawPath, rawQuery] = String(pageIdOrRoute).split('?');
  const clean = rawPath.replace(/\/$/, '');
  const query = rawQuery ? `?${rawQuery}` : '';

  if (clean.startsWith('/manager')) {
    return `${clean === '/manager' ? '/manager/dashboard' : clean}${query}`;
  }
  if (clean === '/dashboard' || clean === '/') {
    return `/manager/dashboard${query}`;
  }
  if (clean.startsWith('/dashboard/')) {
    const suffix = clean.slice('/dashboard'.length);
    return `/manager${suffix}${query}`;
  }
  if (PAGE_ID_TO_ROUTE[clean]) {
    return `${PAGE_ID_TO_ROUTE[clean]}${query}`;
  }
  return `/manager/dashboard${query}`;
}

function ManagerAppContent() {
  const { logout } = useAuth();
  const { user, settings } = useManagerProfile();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    notifications,
    unreadCount,
    isDrawerOpen,
    setIsDrawerOpen,
    markAsRead,
    markAsUnread,
    markAllAsRead,
    dismissNotification,
    approveNotification,
    rejectNotification,
    addNotification,
  } = useNotifications();

  const normalizedPath = location.pathname.replace(/\/$/, '') || '/manager/dashboard';
  const pageTitle = ROUTE_TO_META[normalizedPath]?.title || 'Manager Desk';

  const [searchQuery, setSearchQuery] = useState('');
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const hamburgerRef = useRef(null);
  const wasMobileNavOpenRef = useRef(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (mobileNavOpen) {
      wasMobileNavOpenRef.current = true;
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setMobileNavOpen(false);
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
        document.body.style.overflow = '';
      };
    }
    if (wasMobileNavOpenRef.current) {
      wasMobileNavOpenRef.current = false;
      hamburgerRef.current?.focus();
    }
    return undefined;
  }, [mobileNavOpen]);

  // Live state for dashboard
  const backend = hasBackendSession();
  const [employees, setEmployees] = useState(() => (backend ? [] : initialEmployees));
  const [pendingRequests, setPendingRequests] = useState(() => (backend ? [] : initialPendingRequests));
  const [approvedRequests, setApprovedRequests] = useState(() => (backend ? [] : initialApprovedRequests));
  const [rejectedRequests, setRejectedRequests] = useState(() => (backend ? [] : initialRejectedRequests));
  const [tasksOverdueCount, setTasksOverdueCount] = useState(0);
  const [, setPayrollCycle] = useState(() => (backend ? {} : initialPayrollCycle));
  const [, setOkrs] = useState(() => (backend ? [] : initialOkrs));

  const kpis = useMemo(() => {
    if (!backend) return initialKpis;
    const total = employees.length;
    const inOfficeCount = employees.filter((e) => e.status === 'in-office').length;
    const remoteCount = employees.filter((e) => e.status === 'remote').length;
    const presentCount = inOfficeCount + remoteCount;
    const notPunchedCount = employees.filter((e) => e.status === 'not-punched').length;
    const onLeaveCount = employees.filter((e) => e.status === 'on-leave').length;
    const hrCount = employees.filter((e) => e.orgRole === 'HR').length;
    const tlCount = employees.filter((e) => e.orgRole === 'Team Lead').length;
    const staffCount = Math.max(0, total - hrCount - tlCount);
    const workedMembers = employees.filter((e) => Number(e.hoursDecimal) > 0);
    const avgHoursNum =
      workedMembers.length > 0
        ? workedMembers.reduce((sum, e) => sum + Number(e.hoursDecimal || 0), 0) / workedMembers.length
        : 0;
    const avgHoursFormatted = `${Math.floor(avgHoursNum)}h ${String(Math.round((avgHoursNum % 1) * 60)).padStart(2, '0')}m`;

    return {
      totalEmployees: {
        value: total,
        delta: `${hrCount} HR · ${tlCount} Team Lead · ${staffCount} Staff`,
      },
      presentToday: {
        value: presentCount,
        delta: `${inOfficeCount} in office · ${remoteCount} remote`,
      },
      notPunched: {
        value: notPunchedCount,
        delta: notPunchedCount > 0 ? 'Requires punch follow-up' : 'All punched in',
      },
      onLeave: {
        value: onLeaveCount,
        delta: `${onLeaveCount} on approved leave`,
      },
      pendingApprovals: {
        value: pendingRequests.length,
        delta: `${pendingRequests.length} items remaining`,
      },
      avgHours: {
        value: avgHoursFormatted,
        delta: workedMembers.length > 0 ? `${workedMembers.length} logged today` : 'No logs today',
      },
    };
  }, [backend, employees, pendingRequests]);

  const liveAttendanceTrend = useMemo(() => {
    if (!backend) return attendanceTrendData;
    const total = employees.length;
    const active = employees.filter((e) => e.status === 'in-office' || e.status === 'remote').length;
    const rate = total > 0 ? Math.round((active / total) * 1000) / 10 : 0;
    const todayLabel = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    return [{ day: todayLabel, rate }];
  }, [backend, employees]);

  const liveTeamLife = useMemo(() => {
    if (!backend) return initialTeamLife;
    return {
      birthdays: [],
      anniversaries: [],
      probationsDue: [],
      openHiring: [],
      trainingProgress: {
        title: 'Team Compliance',
        percentage: 0,
        completed: 0,
        total: employees.length,
      },
      attritionRisks: [],
    };
  }, [backend, employees.length]);

  const liveReportData = useMemo(() => {
    if (!backend) return reportAnalyticsData;
    const allLeaves = [...pendingRequests, ...approvedRequests, ...rejectedRequests].filter(
      (r) => r.badgeType === 'leave'
    );
    const totalLeaves = allLeaves.length || 1;
    const countType = (rx) => allLeaves.filter((l) => rx.test(String(l.type || ''))).length;
    const casualPct = Math.round((countType(/casual/i) / totalLeaves) * 100);
    const sickPct = Math.round((countType(/sick/i) / totalLeaves) * 100);
    const earnedPct = Math.round((countType(/earned|annual|privilege/i) / totalLeaves) * 100);
    const otherPct = Math.max(0, 100 - casualPct - sickPct - earnedPct);

    return {
      attendanceTrend: liveAttendanceTrend.map((d) => ({ month: d.day, rate: d.rate })),
      lateArrivalsByDay: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((day) => ({
        label: day,
        day,
        value: 0,
        count: 0,
      })),
      leaveTypeSplit: allLeaves.length
        ? [
            { type: 'Casual Leave', pct: casualPct, color: '#6ee7d0' },
            { type: 'Sick Leave', pct: sickPct, color: '#9b8cff' },
            { type: 'Earned Leave', pct: earnedPct, color: '#fcd34d' },
            { type: 'Other', pct: otherPct, color: '#93c5fd' },
          ]
        : [],
      taskThroughput: [],
      ratingDistribution: [],
      scheduledReports: [],
    };
  }, [backend, pendingRequests, approvedRequests, rejectedRequests, liveAttendanceTrend]);

  // Drawers & Modals State
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [scheduled1on1Target, setScheduled1on1Target] = useState(null);
  const [uanModalTarget, setUanModalTarget] = useState(null);
  const [okrCheckinTarget, setOkrCheckinTarget] = useState(null);
  const [isPtSlabsOpen, setIsPtSlabsOpen] = useState(false);

  // Toast with Undo state
  const [toast, setToast] = useState(null);
  const inFlightReviewsRef = useRef(new Set());

  const syncManagerData = useCallback(() => {
    const token = getStoredToken();
    if (!token || token.startsWith('hrms-test-only:')) return Promise.resolve();
    const todayKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    return Promise.all([
      apiClient.get('/v1/employees').catch(() => null),
      apiClient.get('/v1/leaves').catch(() => null),
      apiClient.get('/v1/attendance/regularizations').catch(() => null),
      apiClient.get(`/v1/attendance?fromDate=${todayKey}&toDate=${todayKey}`).catch(() => null),
      apiClient.get('/v1/tasks').catch(() => null),
    ])
      .then(([empRes, leaveRes, regRes, attRes, taskRes]) => {
        const dbEmployees = Array.isArray(empRes?.data) ? empRes.data : [];
        const dbLeaves = Array.isArray(leaveRes?.data) ? leaveRes.data : [];
        const dbAtt = Array.isArray(attRes?.data) ? attRes.data : [];
        const dbTasks = Array.isArray(taskRes?.data) ? taskRes.data : [];
        const overdue = dbTasks.filter((t) => {
          const st = String(t.status || '').toLowerCase();
          if (st === 'done' || st === 'completed') return false;
          const due = t.dueDate || t.due_date;
          return Boolean(due && String(due).slice(0, 10) < todayKey);
        }).length;
        setTasksOverdueCount(overdue);
        const attByEmp = new Map(dbAtt.map((a) => [a.employeeId, a]));
        const approvedLeaveToday = new Set(
          dbLeaves
            .filter((l) => l.status === 'Approved' && l.startDate <= todayKey && l.endDate >= todayKey)
            .map((l) => l.employeeId)
        );

        const empNameMap = new Map(dbEmployees.map((e) => [e.id, e.name]));

        setEmployees(
          dbEmployees.map((e) => {
            const att = attByEmp.get(e.id);
            const modeRaw = String(att?.workMode || e.work_mode || 'office').toLowerCase();
            const isRemote = modeRaw === 'wfh' || modeRaw === 'remote';
            let derivedStatus = 'not-punched';
            if (!e.is_active) derivedStatus = 'inactive';
            else if (approvedLeaveToday.has(e.id)) derivedStatus = 'on-leave';
            else if (att?.checkIn) derivedStatus = isRemote ? 'remote' : 'in-office';

            const flags = [];
            if (att?.notes) flags.push(att.notes);

            const workMins = Number(att?.workMinutes || 0);
            const hoursDecimal = workMins > 0 ? Math.round((workMins / 60) * 100) / 100 : 0;
            const hoursWorked =
              workMins > 0
                ? `${Math.floor(workMins / 60)}h ${String(workMins % 60).padStart(2, '0')}m`
                : '0h 00m';

            return {
              id: e.id,
              name: e.name,
              role: e.designation || e.role || 'Employee',
              orgRole:
                e.role === 'HR' || e.role === 'HR_ADMIN'
                  ? 'HR'
                  : e.role === 'TEAM_LEAD'
                  ? 'Team Lead'
                  : e.role === 'MANAGER'
                  ? 'Manager'
                  : 'Employee',
              department: e.department || 'General',
              email: e.work_email || e.email || '',
              phone: e.phone || e.profile?.mobile || '—',
              joinDate: e.joining_date || '—',
              tenure: e.profile?.tenure || '—',
              reporting: e.profile?.reporting || 'Direct',
              state: e.profile?.state || '',
              location: att?.location?.address || e.location || '',
              punchIn: att?.checkIn || null,
              punchOut: att?.checkOut || null,
              hoursDecimal,
              hoursWorked,
              goalsProgress: Number(e.profile?.goalsProgress ?? 0),
              performanceRating: Number(e.profile?.performanceRating ?? 0),
              last1on1: e.profile?.last1on1 || '—',
              workMode: isRemote ? 'WFH' : 'Office',
              status: derivedStatus,
              flags,
              avatar: (e.name || 'EM').split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase(),
            };
          })
        );
        const regs = Array.isArray(regRes?.data) ? regRes.data : [];
        const empMap = new Map(dbEmployees.map((e) => [e.id, e]));
        const combined = [
          ...dbLeaves.map((l) => {
            const empRecord = empMap.get(l.employeeId);
            const rawStatus = String(l.status || 'Pending').trim();
            const normalizedStatus = /^approved$/i.test(rawStatus)
              ? 'Approved'
              : /^rejected$/i.test(rawStatus)
              ? 'Rejected'
              : /^withdrawn|cancelled$/i.test(rawStatus)
              ? 'Withdrawn'
              : 'Pending';
            return {
              id: l.id,
              badgeType: 'leave',
              type: l.leaveType || 'Leave',
              name: l.employeeName || empRecord?.name || l.employeeId,
              employeeId: l.employeeId,
              role: empRecord?.designation || l.department || 'Staff',
              subDetails: `${l.leaveType || 'Leave'} · ${l.department || empRecord?.department || 'General'}`,
              days: `${l.days ?? 1}d`,
              dates: `${l.startDate} – ${l.endDate}`,
              reason: l.reason || '',
              status: normalizedStatus,
            };
          }),
          ...regs.map((r) => ({
            id: r.id,
            badgeType: 'regular',
            type: r.issueType || 'Regularisation',
            name: empNameMap.get(r.employeeId) || r.employeeId,
            employeeId: r.employeeId,
            dates: `${r.workDate} (${r.correctedCheckIn || '--'} – ${r.correctedCheckOut || '--'})`,
            reason: r.reason,
            status: r.status || 'Pending',
          })),
        ].filter((c) => !inFlightReviewsRef.current.has(String(c.id)));
        setPendingRequests(combined.filter((c) => c.status === 'Pending'));
        setApprovedRequests(combined.filter((c) => c.status === 'Approved'));
        setRejectedRequests(combined.filter((c) => c.status === 'Rejected'));
      })
      .catch(() => {});
  }, []);

  // Hydrate manager team directory, today's attendance, leaves & regularizations from PostgreSQL
  useEffect(() => {
    let active = true;
    const safeSync = () => {
      if (!active) return;
      syncManagerData();
    };

    safeSync();

    const unsubLive = subscribeLiveSync(
      ['employees', 'departments', 'leaves', 'attendance', 'shifts', 'notifications', 'state'],
      safeSync
    );
    const handleStorage = (e) => {
      if (
        !e.key ||
        e.key === LEAVE_SYNC_STORAGE_KEY ||
        e.key === 'hrms_leave_updated' ||
        e.key === 'hrms_emp_leave_requests_v2'
      ) {
        safeSync();
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('hrms:leaves-updated', safeSync);
    window.addEventListener('hrms_leave_updated', safeSync);

    return () => {
      active = false;
      unsubLive();
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('hrms:leaves-updated', safeSync);
      window.removeEventListener('hrms_leave_updated', safeSync);
    };
  }, [syncManagerData]);

  const handleNavigate = (pageIdOrRoute) => {
    const target = resolveManagerTarget(pageIdOrRoute);
    navigate(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const triggerToast = (message, undoAction = null) => {
    setToast({ message, undoAction });
  };

  const handleApproveRequest = async (req) => {
    const token = getStoredToken();
    const reviewerName = user?.name || 'Manager';
    const isLeaveReq = String(req.id).toUpperCase().startsWith('LV_') || req.badgeType === 'leave';
    let backendLeaveConfirmed = false;
    if (token && !token.startsWith('hrms-test-only:') && isLeaveReq) {
      try {
        await apiClient.patch(`/v1/leaves/${encodeURIComponent(req.id)}/review`, {
          status: 'Approved',
          comment: 'Approved by Manager',
        });
        backendLeaveConfirmed = true;
        notifyLeaveUpdated({ id: req.id, status: 'Approved' });
      } catch (error) {
        setToast({ message: error?.message || 'Unable to approve leave request.' });
        return;
      }
    }

    const prevPending = [...pendingRequests];
    const prevEmployees = [...employees];

    setPendingRequests((prev) => prev.filter((r) => r.id !== req.id));
    setApprovedRequests((prev) => [
      { ...req, approvedOn: new Date().toISOString().slice(0, 10) },
      ...prev,
    ]);

    if (token && !token.startsWith('hrms-test-only:')) {
      if (String(req.id).toUpperCase().startsWith('LV_')) {
        if (!backendLeaveConfirmed) {
          syncLocalLeaveDecision(req.id, 'Approved', 'Approved by Manager', reviewerName);
        }
      } else if (String(req.id).toUpperCase().startsWith('REG_')) {
        apiClient.patch(`/v1/attendance/regularizations/${encodeURIComponent(req.id)}`, {
          status: 'Approved',
          comment: 'Approved by Manager',
        }).catch(() => {});
      } else if (isLeaveReq) {
        syncLocalLeaveDecision(req.id, 'Approved', 'Approved by Manager', reviewerName);
      }
    } else if (isLeaveReq) {
      syncLocalLeaveDecision(req.id, 'Approved', 'Approved by Manager', reviewerName);
    }

    if (req.badgeType === 'regular') {
      setEmployees((prev) =>
        prev.map((emp) =>
          emp.name === req.name
            ? {
                ...emp,
                status: 'in-office',
                punchOut: req.dates?.includes('Punch-out') ? '18:30' : emp.punchOut,
                flags: emp.flags.filter((f) => !f.includes('pending')),
              }
            : emp
        )
      );
    }

    setToast({
      message: `Approved ${req.type?.toLowerCase() || 'request'} for ${req.name}`,
      undoAction: () => {
        setPendingRequests(prevPending);
        setEmployees(prevEmployees);
        setApprovedRequests((prev) => prev.filter((r) => r.id !== req.id));
        setToast(null);
      },
    });
  };

  const handleRejectRequest = async (req) => {
    const token = getStoredToken();
    const reviewerName = user?.name || 'Manager';
    const rejectRemark = req.customReason || req.reason || 'Rejected by Manager';
    const isLeaveReq = String(req.id).toUpperCase().startsWith('LV_') || req.badgeType === 'leave';
    let backendLeaveConfirmed = false;
    if (token && !token.startsWith('hrms-test-only:') && isLeaveReq) {
      try {
        await apiClient.patch(`/v1/leaves/${encodeURIComponent(req.id)}/review`, {
          status: 'Rejected',
          comment: rejectRemark,
        });
        backendLeaveConfirmed = true;
        notifyLeaveUpdated({ id: req.id, status: 'Rejected' });
      } catch (error) {
        setToast({ message: error?.message || 'Unable to reject leave request.' });
        return;
      }
    }

    const prevPending = [...pendingRequests];
    setPendingRequests((prev) => prev.filter((r) => r.id !== req.id));
    setRejectedRequests((prev) => [
      { ...req, rejectedOn: new Date().toISOString().slice(0, 10), reason: req.customReason || req.reason },
      ...prev,
    ]);

    if (token && !token.startsWith('hrms-test-only:')) {
      if (String(req.id).toUpperCase().startsWith('LV_')) {
        if (!backendLeaveConfirmed) {
          syncLocalLeaveDecision(req.id, 'Rejected', rejectRemark, reviewerName);
        }
      } else if (String(req.id).toUpperCase().startsWith('REG_')) {
        apiClient.patch(`/v1/attendance/regularizations/${encodeURIComponent(req.id)}`, {
          status: 'Rejected',
          comment: rejectRemark,
        }).catch(() => {});
      } else if (isLeaveReq) {
        syncLocalLeaveDecision(req.id, 'Rejected', rejectRemark, reviewerName);
      }
    } else if (isLeaveReq) {
      syncLocalLeaveDecision(req.id, 'Rejected', rejectRemark, reviewerName);
    }

    setToast({
      message: `Rejected ${req.type?.toLowerCase() || 'request'} for ${req.name}`,
      undoAction: () => {
        setPendingRequests(prevPending);
        setRejectedRequests((prev) => prev.filter((r) => r.id !== req.id));
        setToast(null);
      },
    });
  };

  const regularisationRequests = pendingRequests.filter((r) => r.badgeType === 'regular');
  const pendingLeaves = pendingRequests.filter((r) => r.badgeType === 'leave');

  const handlePingEmployee = (emp) => {
    setToast({
      message: `Punch-in reminder notification dispatched to ${emp.name} via Slack & SMS`,
      undoAction: null,
    });
  };

  const handleConfirmSchedule1on1 = (details) => {
    setEmployees((prev) =>
      prev.map((emp) =>
        emp.id === details.employeeId
          ? { ...emp, last1on1: `${details.date} (${details.time})` }
          : emp
      )
    );
    setToast({
      message: `Scheduled 1:1 with ${details.employeeName} on ${details.date} at ${details.time}`,
      undoAction: null,
    });
  };

  const handleSaveUan = (employeeId, uanNumber) => {
    setEmployees((prev) =>
      prev.map((emp) =>
        emp.id === employeeId
          ? {
              ...emp,
              uan: uanNumber,
              complianceIssues: emp.complianceIssues?.filter((c) => !c.includes('UAN')),
            }
          : emp
      )
    );
    setToast({
      message: `UAN verified & linked successfully: ${uanNumber}`,
      undoAction: null,
    });
  };

  const handleSaveOkrCheckin = (okrId, newProgress) => {
    setOkrs((prev) =>
      prev.map((okr) =>
        okr.id === okrId
          ? { ...okr, progress: newProgress, lastCheckin: 'Today' }
          : okr
      )
    );
    setToast({
      message: `OKR check-in saved! Progress updated to ${newProgress}%`,
      undoAction: null,
    });
  };

  const handleExportAttendanceCsv = () => {
    const todayLabel = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    exportAttendanceCSV(employees, todayLabel);
    setToast({
      message: 'Attendance register CSV exported successfully',
      undoAction: null,
    });
  };

  const displayedEmployees = employees.filter((emp) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      emp.name.toLowerCase().includes(q) ||
      emp.id.toLowerCase().includes(q) ||
      emp.role.toLowerCase().includes(q) ||
      emp.department.toLowerCase().includes(q)
    );
  });

  // Preserve unused state setter reference if later needed
  void setPayrollCycle;

  return (
    <div
      className="mod-manager flex flex-col md:flex-row min-h-[100dvh] text-ink antialiased selection:bg-accent selection:text-on-accent"
      data-density={settings?.preferences?.displayDensity === 'Compact' ? 'compact' : undefined}
    >
      {/* 1. Left Navigation Rail */}
      <Rail
        pendingCounts={{
          leavePending: pendingLeaves.length,
          unreadNotifs: unreadCount,
        }}
        mobileOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
      />

      {/* 2. Main Workspace Layout */}
      <div className="flex-1 min-w-0 flex flex-col px-3 sm:px-5 md:px-6 lg:px-8 py-2 md:py-2.5 gap-3">
        <Header
          pageTitle={pageTitle}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          pendingCount={unreadCount}
          onOpenExportModal={() => setIsExportModalOpen(true)}
          onToggleNotifications={() => setIsDrawerOpen(!isDrawerOpen)}
          isNotificationsOpen={isDrawerOpen}
          user={user}
          onNavigate={handleNavigate}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
          onSignOut={handleSignOut}
          employees={employees}
          onSelectEmployee={(emp) => setSelectedEmployee(emp)}
          pendingRequests={pendingRequests}
          navOpen={mobileNavOpen}
          onOpenNav={() => setMobileNavOpen(true)}
          hamburgerRef={hamburgerRef}
        />

        {/* Header Bell Drawer */}
        <NotificationsModal
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          notifications={notifications}
          unreadCount={unreadCount}
          onMarkRead={markAsRead}
          onMarkUnread={markAsUnread}
          onMarkAllAsRead={markAllAsRead}
          onDismiss={dismissNotification}
          onApprove={approveNotification}
          onReject={rejectNotification}
          onNavigate={handleNavigate}
        />

        {/* 3. Nested Page Routing View */}
        <main className="w-full min-w-0 flex-1">
          <ErrorBoundary key={location.pathname} resetKey={location.pathname}>
            <Routes>
              <Route index element={<Navigate to="/manager/dashboard" replace />} />
              <Route
                path="dashboard"
                element={
                  <Overview
                    kpis={kpis}
                    tasksOverdueCount={backend ? tasksOverdueCount : 4}
                    pendingRequests={pendingRequests}
                    approvedRequests={approvedRequests}
                    onApprove={handleApproveRequest}
                    onReject={handleRejectRequest}
                    onNavigate={handleNavigate}
                    onSelectEmployee={(emp) => setSelectedEmployee(emp)}
                    employees={employees}
                    attendanceTrend={liveAttendanceTrend}
                    onPingEmployee={handlePingEmployee}
                  />
                }
              />
              <Route
                path="notifications"
                element={<ModuleAccessGuard module="Notifications" fallbackPath="/manager/dashboard"><Notifications onNavigate={handleNavigate} /></ModuleAccessGuard>}
              />
              <Route
                path="attendance"
                element={
                  <ModuleAccessGuard module="Attendance" fallbackPath="/manager/dashboard">
                    <Attendance
                      employees={employees}
                      onSelectEmployee={(emp) => setSelectedEmployee(emp)}
                      regularisationRequests={regularisationRequests}
                      onApproveRegularisation={handleApproveRequest}
                      onRejectRegularisation={handleRejectRequest}
                      onExportCsv={handleExportAttendanceCsv}
                      onTriggerToast={triggerToast}
                      searchQuery={searchQuery}
                    />
                  </ModuleAccessGuard>
                }
              />
              <Route
                path="leave"
                element={
                  <ModuleAccessGuard module="Leaves" fallbackPath="/manager/dashboard">
                    <LeaveRequests
                      pendingLeaves={pendingLeaves}
                      approvedLeaves={approvedRequests.filter(isLeaveRequestItem)}
                      rejectedLeaves={rejectedRequests.filter(isLeaveRequestItem)}
                      onApproveLeave={handleApproveRequest}
                      onRejectLeave={handleRejectRequest}
                      calendarDays={backend ? undefined : calendarDaysNov2026}
                      onSelectEmployee={(emp) => setSelectedEmployee(emp)}
                      employees={employees}
                      onTriggerToast={triggerToast}
                    />
                  </ModuleAccessGuard>
                }
              />
              <Route
                path="team"
                element={
                  <ModuleAccessGuard module="Employees" fallbackPath="/manager/dashboard">
                    <Team
                      employees={displayedEmployees}
                      onSelectEmployee={(emp) => setSelectedEmployee(emp)}
                      teamLife={liveTeamLife}
                      searchQuery={searchQuery}
                      onSearchChange={setSearchQuery}
                      onTriggerToast={triggerToast}
                      pendingRequests={pendingRequests}
                      approvedRequests={approvedRequests}
                      onApprove={handleApproveRequest}
                      onReject={handleRejectRequest}
                      onNavigate={handleNavigate}
                    />
                  </ModuleAccessGuard>
                }
              />
              <Route
                path="shifts"
                element={<Shifts employees={employees} onTriggerToast={triggerToast} />}
              />
              <Route
                path="projects"
                element={<Projects employees={employees} onTriggerToast={triggerToast} />}
              />
              <Route
                path="performance"
                element={<ModuleAccessGuard module="Performance" fallbackPath="/manager/dashboard"><Performance employees={employees} onTriggerToast={triggerToast} /></ModuleAccessGuard>}
              />
              <Route
                path="tasks"
                element={<Tasks employees={employees} onTriggerToast={triggerToast} />}
              />
              <Route
                path="meetings"
                element={
                  <Meetings
                    employees={employees}
                    onTriggerToast={triggerToast}
                    onNavigate={handleNavigate}
                  />
                }
              />
              <Route
                path="announcements"
                element={<ModuleAccessGuard module="Announcements" fallbackPath="/manager/dashboard"><Announcements employees={employees} onTriggerToast={triggerToast} /></ModuleAccessGuard>}
              />
              <Route
                path="reports"
                element={
                  <ModuleAccessGuard module="Reports & Audits" fallbackPath="/manager/dashboard">
                    <Reports
                      reportData={liveReportData}
                      employees={employees}
                      onExportCsv={handleExportAttendanceCsv}
                      onExportPdf={() => window.print()}
                      onTriggerToast={triggerToast}
                    />
                  </ModuleAccessGuard>
                }
              />
              <Route
                path="profile"
                element={<Profile onTriggerToast={triggerToast} onNavigate={handleNavigate} />}
              />
              <Route path="mytasks" element={<MyTasks onTriggerToast={triggerToast} />} />
              <Route path="payslips" element={<ModuleAccessGuard module="Payroll" fallbackPath="/manager/dashboard"><MyPayslips onTriggerToast={triggerToast} /></ModuleAccessGuard>} />
              <Route path="myleave" element={<ModuleAccessGuard module="Leaves" fallbackPath="/manager/dashboard"><MyLeaveAttendance onTriggerToast={triggerToast} /></ModuleAccessGuard>} />
              <Route path="holidays" element={<CompanyHolidayCalendar />} />
              <Route
                path="settings"
                element={
                  <ModuleAccessGuard module="Settings" fallbackPath="/manager/dashboard">
                    <Settings
                      onTriggerToast={triggerToast}
                      onSendTestNotification={() => {
                        addNotification({
                          title: 'System Test Notification',
                          detail: 'Notification channels and bell drawer delivery verified.',
                          category: 'System',
                          time: 'Just now',
                          unread: true,
                        });
                      }}
                    />
                  </ModuleAccessGuard>
                }
              />
              <Route path="*" element={<Navigate to="/manager/dashboard" replace />} />
            </Routes>
          </ErrorBoundary>
        </main>
      </div>

      {/* Employee Profile Drawer */}
      <Drawer
        isOpen={!!selectedEmployee}
        onClose={() => setSelectedEmployee(null)}
        title={selectedEmployee?.name || 'Employee Profile'}
        subtitle={`${selectedEmployee?.id} · ${selectedEmployee?.role}`}
      >
        {selectedEmployee && (
          <div className="flex flex-col gap-4 text-[13px]">
            <div className="flex items-center gap-3 pb-3 border-b border-line">
              <Avatar name={selectedEmployee.name} size={48} />
              <div className="flex flex-col">
                <h3 className="font-display font-bold text-[16px] text-ink">
                  {selectedEmployee.name}
                </h3>
                <span className="text-[12px] text-muted">
                  {selectedEmployee.department} · {selectedEmployee.location}
                </span>
                <div className="flex items-center gap-2 mt-1">
                  <StatusPill status={selectedEmployee.status} />
                  <Tag>{selectedEmployee.reporting} Report</Tag>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted font-mono">
                Contact & Records
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px]">
                <div className="flex items-center gap-2 text-muted">
                  <Mail size={13} />
                  <span>{selectedEmployee.email}</span>
                </div>
                <div className="flex items-center gap-2 text-muted">
                  <Phone size={13} />
                  <span className="font-mono">{selectedEmployee.phone}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-surface2/40 border border-line">
              <div>
                <span className="text-[11px] text-muted uppercase font-mono">Join Date</span>
                <span className="font-bold text-ink mt-0.5 block">{selectedEmployee.joinDate}</span>
                <span className="text-[11px] text-muted font-mono">{selectedEmployee.tenure} tenure</span>
              </div>
              <div>
                <span className="text-[11px] text-muted uppercase font-mono">Last 1:1</span>
                <span className="font-bold text-ink mt-0.5 block">{selectedEmployee.last1on1}</span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 p-3 rounded-xl bg-surface2/40 border border-line">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-muted font-medium">
                  In: {selectedEmployee.punchIn} | Out: {selectedEmployee.punchOut}
                </span>
                <span className="font-mono font-bold text-ink">{selectedEmployee.hoursWorked}</span>
              </div>
              <Progress value={selectedEmployee.hoursDecimal} max={9} height={6} />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted font-mono">
                Leave Balances (Days)
              </span>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="p-2 rounded-lg bg-surface2 border border-line">
                  <span className="text-[10px] text-muted block">Casual</span>
                  <span className="font-mono font-bold text-ink">{selectedEmployee.leaveBalance?.casual || 0}</span>
                </div>
                <div className="p-2 rounded-lg bg-surface2 border border-line">
                  <span className="text-[10px] text-muted block">Sick</span>
                  <span className="font-mono font-bold text-ink">{selectedEmployee.leaveBalance?.sick || 0}</span>
                </div>
                <div className="p-2 rounded-lg bg-surface2 border border-line">
                  <span className="text-[10px] text-muted block">Earned</span>
                  <span className="font-mono font-bold text-ink">{selectedEmployee.leaveBalance?.earned || 0}</span>
                </div>
                <div className="p-2 rounded-lg bg-surface2 border border-line">
                  <span className="text-[10px] text-muted block">Comp-off</span>
                  <span className="font-mono font-bold text-ink">{selectedEmployee.leaveBalance?.compOff || 0}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-muted font-medium">Q3 Goals Progress</span>
                <span className="font-mono font-bold text-ink">{selectedEmployee.goalsProgress}%</span>
              </div>
              <Progress value={selectedEmployee.goalsProgress} max={100} height={7} />
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-line/40">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted font-mono">
                Manager Actions
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigate('/manager/performance?tab=goals');
                    setSelectedEmployee(null);
                  }}
                  className="py-2 px-2 rounded-xl bg-surface2 border border-line hover:border-accent text-ink text-[12px] font-semibold text-center transition-colors shadow-sm"
                >
                  Set goal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigate('/manager/performance?tab=feedback');
                    setSelectedEmployee(null);
                  }}
                  className="py-2 px-2 rounded-xl bg-surface2 border border-line hover:border-accent text-ink text-[12px] font-semibold text-center transition-colors shadow-sm"
                >
                  Give feedback
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleNavigate('/manager/shifts');
                    setSelectedEmployee(null);
                  }}
                  className="py-2 px-2 rounded-xl bg-surface2 border border-line hover:border-accent text-ink text-[12px] font-semibold text-center transition-colors shadow-sm"
                >
                  Assign shift
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setScheduled1on1Target(selectedEmployee);
                  setSelectedEmployee(null);
                }}
                className="w-full py-2 px-3 rounded-xl text-[12.5px] font-bold shadow-md hover:brightness-110 active:scale-95 transition-all text-center mt-1"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--on-accent)',
                }}
              >
                Schedule 1:1 check-in
              </button>
            </div>
          </div>
        )}
      </Drawer>

      {/* Manager Profile Drawer */}
      <Drawer
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        title="Manager Profile"
        subtitle="Role & Team Scope"
      >
        <div className="flex flex-col gap-5 text-[13px]">
          <div className="flex items-center gap-3 pb-3 border-b border-line">
            <Avatar name={user?.name || managerProfile?.name || 'Lokesh Kumar'} size={52} />
            <div className="flex flex-col">
              <h3 className="font-display font-bold text-[17px] text-ink">
                {user?.name || managerProfile?.name || 'Lokesh Kumar'}
              </h3>
              <span className="text-[12.5px] text-muted">
                {user?.designation || managerProfile?.title || 'Engineering Manager'} · {user?.department || managerProfile?.department || 'Platform Engineering'}
              </span>
              <span className="text-[11px] font-mono text-accent mt-0.5">
                Employee ID: {user?.employeeId || managerProfile?.id || 'EMP-MGR-01'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[12px]">
            <div className="p-3 rounded-xl bg-surface2/40 border border-line">
              <span className="text-[10.5px] text-muted uppercase font-mono">Team Headcount</span>
              <span className="font-display font-extrabold text-[20px] text-ink block mt-0.5">
                {employees.length} Engineers
              </span>
              <span className="text-[11px] text-muted font-mono">18 Direct · 6 Indirect</span>
            </div>
            <div className="p-3 rounded-xl bg-surface2/40 border border-line">
              <span className="text-[10.5px] text-muted uppercase font-mono">Location</span>
              <span className="font-display font-extrabold text-[15px] text-ink block mt-1">
                Bengaluru HQ
              </span>
              <span className="text-[11px] text-muted font-mono">South Tower, Floor 4</span>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-2 border-t border-line/40">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted font-mono">
              Role & Compliance Permissions
            </span>
            <div className="p-3 rounded-xl bg-surface2/20 border border-line flex flex-col gap-1.5 text-[12px] text-ink/90">
              <div className="flex items-center gap-2">
                <Check size={14} className="text-good" />
                <span>Full access to team attendance, leave, and shift roster</span>
              </div>
              <div className="flex items-center gap-2">
                <Check size={14} className="text-good" />
                <span>Performance evaluation and OKR goal management</span>
              </div>
              <div className="flex items-center gap-2">
                <Check size={14} className="text-good" />
                <span>Encrypted compliance documents view (view logged)</span>
              </div>
              <div className="flex items-center gap-2 text-muted">
                <ShieldAlert size={14} className="text-warn" />
                <span>Individual salary, bank details, and personal tax data restricted</span>
              </div>
            </div>
          </div>
        </div>
      </Drawer>

      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        employees={employees}
        onTriggerToast={triggerToast}
      />

      <Schedule1on1Modal
        isOpen={Boolean(scheduled1on1Target)}
        onClose={() => setScheduled1on1Target(null)}
        employee={scheduled1on1Target}
        onConfirm={handleConfirmSchedule1on1}
      />

      <UanModal
        isOpen={Boolean(uanModalTarget)}
        onClose={() => setUanModalTarget(null)}
        employee={uanModalTarget}
        onSave={handleSaveUan}
      />

      <OkrCheckinModal
        isOpen={Boolean(okrCheckinTarget)}
        onClose={() => setOkrCheckinTarget(null)}
        okr={okrCheckinTarget}
        onSave={handleSaveOkrCheckin}
      />

      <PtSlabsModal
        isOpen={isPtSlabsOpen}
        onClose={() => setIsPtSlabsOpen(false)}
      />

      <KeyboardShortcutsDrawer
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      <Toast
        toast={toast}
        onClose={() => setToast(null)}
      />
    </div>
  );
}

export function ManagerModuleRoutes() {
  const [toast, setToast] = useState(null);

  const handleToast = (msg, undo) => setToast({ message: msg, undoAction: undo });

  return (
    <ManagerProfileProvider>
      <NotificationProvider onTriggerToast={handleToast}>
        <AttendanceProvider onTriggerToast={handleToast}>
          <ManagerAppContent />
          <Toast toast={toast} onClose={() => setToast(null)} />
        </AttendanceProvider>
      </NotificationProvider>
    </ManagerProfileProvider>
  );
}

export default ManagerModuleRoutes;

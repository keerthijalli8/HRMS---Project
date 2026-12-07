import { useSyncedEmployeeAvatar } from '../../utils/employeeData.js';

import React, { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useTeamLead } from '../../context/TeamLeadContext.jsx';
import { useAttendance } from '../../context/AttendanceContext.jsx';
import { LocationModal } from '../common/LocationModal.jsx';
import { ModalPortal } from '../common/ModalPortal.jsx';
import { getEmployeeId } from '../../utils/employeeData.js';
import { getUserRole } from '../../utils/dataScope.js';
import { DashboardSwitcher } from '../../../../components/DashboardSwitcher.jsx';

import {
  Bell,
  User,
  ChevronDown,
  Play,
  Coffee,
  Search,
  X,
  MapPin,
  Megaphone,
  CheckSquare,
  BriefcaseBusiness,
  CalendarDays,
  Users,
  ArrowRight,
  ChevronRight,
  Clock,
  CheckCircle,
  LogIn,
  LogOut,
  Settings as SettingsIcon,
  Download,
  Command,
  Menu
} from 'lucide-react';

// ============================================================
// PAGE TITLES
// ============================================================

const PAGE_TITLES = {
  '/team-lead/dashboard': 'Team Lead Dashboard',
  '/team-lead/team': 'My Team',
  '/team-lead/my-attendance': 'My Attendance',
  '/team-lead/team-attendance': 'Team Attendance',
  '/team-lead/leave': 'Leave Approvals',
  '/team-lead/attendance-regularization': 'Attendance Regularization',
  '/team-lead/tasks': 'Task Management',
  '/team-lead/timesheet-approval': 'Timesheet Approval',
  '/team-lead/performance': 'Team Performance',
  '/team-lead/my-calendar': 'My Calendar',
  '/team-lead/team-calendar': 'Team Calendar',
  '/team-lead/team-reports': 'Team Reports',
  '/team-lead/projects': 'Projects',
  '/team-lead/approvals': 'Approvals',
  '/team-lead/my-payslip': 'My Payslips',
  '/team-lead/settings': 'Settings',
  '/team-lead/help': 'Help & Support'
};

const EMPLOYEE_PAGE_TITLES = {
  '/team-lead/employee/personal-information': 'Personal Information',
  '/team-lead/employee/contact-information': 'Contact Information',
  '/team-lead/employee/employment-details': 'Employment Details',
  '/team-lead/employee/attendance': 'Attendance',
  '/team-lead/employee/leave-management': 'Leave Management',
  '/team-lead/employee/salary-payroll': 'Payslip',
  '/team-lead/employee/documents': 'Documents',
  '/team-lead/employee/performance': 'Performance',
  '/team-lead/employee/settings': 'Settings'
};

// ============================================================
// REFERENCE TYPOGRAPHY
// ============================================================

const BODY_FONT = "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)";

const DISPLAY_FONT = "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)";

const DATA_FONT = "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)";

// ============================================================
// COMMON UI STYLES
// ============================================================

const ICON_BUTTON = `
  relative flex h-8 w-8 sm:h-9 sm:w-9 shrink-0
  items-center justify-center rounded-full
  border border-line bg-surface2 text-muted
  transition-colors
  hover:text-ink hover:border-accent/60
  focus-visible:outline-none
  focus-visible:ring-2 focus-visible:ring-[#6ee7d080]
`;

const ATTENDANCE_BUTTON = `
  inline-flex h-8 items-center
  justify-center gap-1.5 rounded-full
  px-2.5 sm:px-3 py-1 text-[11px] sm:text-[12px]
  font-body font-semibold
  whitespace-nowrap transition-all duration-200
  disabled:cursor-not-allowed disabled:opacity-60
`;

const SEARCH_SECTION_TITLE = `
  px-3 py-2 font-body text-[12px]
  font-medium uppercase tracking-wider text-muted
`;

const SEARCH_RESULT_CLASS = `
  flex w-full items-center gap-3
  rounded-xl px-3 py-3 text-left
  font-body hover:bg-white/[0.06] transition
`;

const PANEL_CARD = `
  rounded-xl border border-white/10
  bg-white/[0.03]
`;

const TIMER_CLASS = `
  attendance-timer
  mt-0.5 font-data text-timer
  font-bold tabular-nums
  leading-tight tracking-tight text-ink
`;

const TIMER_STYLE = {
  fontFamily: DATA_FONT,
  fontWeight: 700,
  fontVariantNumeric: 'tabular-nums'
};

// ============================================================
// ATTENDANCE HELPERS
// ============================================================

const formatAttendanceTime = value => {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).toUpperCase();
};

const getValidWorkingTime = value => {
  const text = String(value ?? '').trim();
  const match = text.match(/^(\d{1,3}):([0-5]\d):([0-5]\d)$/);

  if (!match) return null;

  return `${match[1].padStart(2, '0')}:${match[2]}:${match[3]}`;
};

const formatCompletedHours = value => {
  const validTime = getValidWorkingTime(value);

  if (!validTime) {
    return 'Hours unavailable';
  }

  const [hours, minutes] = validTime.split(':');

  return `${Number(hours)}h ${minutes}m`;
};

const formatCompactTimer = value => {
  const validTime = getValidWorkingTime(value);
  if (!validTime) return '0m 00s';
  const [hoursStr, minutesStr, secondsStr] = validTime.split(':');
  const h = Number(hoursStr);
  const m = Number(minutesStr);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m ${secondsStr}s`;
};

// ============================================================
// ATTENDANCE STATUS COMPONENT
// ============================================================

const AttendanceStatus = ({
  status,
  workingTime,
  breakTime,
  checkInTimestamp,
  checkOutTimestamp,
  onNavigateMine
}) => {
  const checkInTime = formatAttendanceTime(checkInTimestamp);
  const checkOutTime = formatAttendanceTime(checkOutTimestamp);

  const validWorkingTime = getValidWorkingTime(workingTime);
  const validBreakTime = getValidWorkingTime(breakTime);

  if (status === 'Not Checked In') {
    return null;
  }

  if (status === 'Checked In') {
    return (
      <button
        type="button"
        onClick={onNavigateMine}
        aria-live="polite"
        title={
          checkInTime
            ? `Checked in at ${checkInTime} — View My Attendance`
            : 'Click to view My Attendance details'
        }
        className="flex items-center gap-2 px-3 py-1.5 rounded-full text-[12px] font-mono tabular-nums font-semibold transition-all select-none cursor-pointer border bg-surface2/60 hover:bg-surface2 text-ink border-line whitespace-nowrap"
      >
        <span className="w-2 h-2 rounded-full bg-good shrink-0 animate-pulse" />
        <span className="tabular-nums font-mono font-bold text-ink">
          {formatCompactTimer(validWorkingTime)}
        </span>
      </button>
    );
  }

  if (status === 'On Break') {
    const breakShort = validBreakTime ? validBreakTime.slice(3) : '00:00';
    return (
      <button
        type="button"
        onClick={onNavigateMine}
        aria-live="polite"
        title="Click to view My Attendance details"
        className="flex items-center gap-2 px-3 py-1.5 rounded-full text-[12px] font-mono tabular-nums font-semibold transition-all select-none cursor-pointer border bg-warn/15 text-warn border-warn/40 hover:bg-warn/25 whitespace-nowrap"
      >
        <Coffee size={13} className="animate-pulse text-warn shrink-0" />
        <span>On break {breakShort}</span>
      </button>
    );
  }

  if (status === 'Checked Out') {
    return (
      <div
        className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-surface2/80 border border-line text-[11.5px] font-semibold text-muted select-none shrink-0 whitespace-nowrap"
        title="Shift completed for today. Only 1 check-in per day is permitted."
      >
        <span className="w-2 h-2 rounded-full bg-good shrink-0" />
        <span className="sm:hidden">Out {checkOutTime || ''}</span>
        <span className="hidden sm:inline">
          Checked out{checkOutTime ? ` (${checkOutTime})` : ''}
        </span>
      </div>
    );
  }

  return null;
};

// ============================================================
// LOADING SPINNER
// ============================================================

const LoadingSpinner = () => (
  <span
    aria-hidden="true"
    className="
      h-4 w-4 shrink-0 animate-spin
      rounded-full border-2 border-current
      border-t-transparent
    "
  />
);

// ============================================================
// HEADER COMPONENT
// ============================================================

// ============================================================
// PROFESSIONAL_PROFILE_MENU_V1
// ============================================================

const loadProfileComponent = name =>
  React.lazy(() =>
    import('../../pages/employee/EmployeeRecords.jsx')
      .then(module => ({
        default: module[name]
      }))
  );

const PROFILE_SECTIONS = [

  {
    id: 'personal',
    label: 'Personal Information',
    Component: loadProfileComponent(
      'EmployeePersonalInformation'
    )
  },

  {
    id: 'contact',
    label: 'Contact Information',
    Component: loadProfileComponent(
      'EmployeeContactInformation'
    )
  },

  {
    id: 'employment',
    label: 'Employment Details',
    Component: loadProfileComponent(
      'EmployeeEmploymentDetails'
    )
  },

  {
    id: 'documents',
    label: 'My Documents',
    Component: loadProfileComponent(
      'EmployeeDocuments'
    )
  }

];

const PROFILE_MENU_ITEM = `
  flex w-full items-center
  gap-2.5 rounded-xl px-3 py-2
  text-left text-[13px] font-medium
  text-muted transition-colors
  hover:bg-surface2 hover:text-ink
  focus-visible:outline-none focus-visible:bg-surface2 focus-visible:text-ink
  cursor-pointer
`;

const ProfileMenuItem = ({
  icon: Icon,
  label,
  onClick
}) => (

  <button
    type="button"
    role="menuitem"
    onClick={onClick}
    className={PROFILE_MENU_ITEM}
  >

    <Icon
      size={15}
      strokeWidth={1.8}
      className="shrink-0 text-muted/80"
    />

    <span className="min-w-0 flex-1 truncate">
      {label}
    </span>

  </button>

);

class ProfileSectionBoundary extends React.Component {

  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {

    if (this.state.failed) {

      return (
        <div
          role="alert"
          className="
            rounded-xl border border-bad/30
            bg-bad/10 p-5 text-sm text-bad
          "
        >

          Unable to load this profile section.

          <button
            type="button"
            onClick={() =>
              this.setState({ failed: false })
            }
            className="ml-3 font-semibold underline"
          >
            Retry
          </button>

        </div>
      );

    }

    return this.props.children;

  }

}

const MyProfileWorkspace = ({
  user,
  onBack
}) => {

  const [section, setSection] =
    useState('personal');

  const selected = PROFILE_SECTIONS.find(
    item => item.id === section
  ) || PROFILE_SECTIONS[0];

  const SectionComponent =
    selected.Component;

  const employeeId =
    getEmployeeId(user);

  return (

    <div className="min-w-0 space-y-5">

      <div className="
        border-b border-white/10
        pb-4 pr-10
      ">

        <button
          type="button"
          onClick={onBack}
          className="
            mb-3 inline-flex items-center
            gap-2 text-xs font-medium
            text-accent hover:underline
          "
        >

          <ChevronDown
            size={16}
            className="rotate-90"
          />

          Back to Profile Menu

        </button>

        <h2 className="
          font-display text-xl
          font-bold text-ink
        ">

          My Profile

        </h2>

        <p className="mt-1 text-sm text-muted">

          Manage your personal and employment information.

        </p>

      </div>

      <div
        aria-label="Profile sections"
        className="
          flex flex-wrap gap-2
          border-b border-white/10 pb-3
        "
      >

        {PROFILE_SECTIONS.map(item => (

          <button
            key={item.id}
            type="button"
            aria-pressed={section === item.id}
            onClick={() => setSection(item.id)}
            className={`
              rounded-xl border px-4 py-2.5
              text-xs font-semibold transition

              ${
                section === item.id

                  ? 'border-accent/30 bg-accent/10 text-accent'

                  : 'border-white/10 bg-white/[0.03] text-muted hover:text-ink'
              }
            `}
          >

            {item.label}

          </button>

        ))}

      </div>

      <div className="min-w-0">

        {employeeId ? (

          <ProfileSectionBoundary
            key={`${employeeId}-${section}`}
          >

            <React.Suspense
              fallback={

                <div className="
                  flex items-center justify-center
                  gap-3 rounded-xl border
                  border-white/10 p-10
                  text-sm text-muted
                ">

                  <LoadingSpinner />

                  Loading profile information...

                </div>

              }
            >

              <SectionComponent />

            </React.Suspense>

          </ProfileSectionBoundary>

        ) : (

          <p className="
            rounded-xl border border-white/10
            p-6 text-sm text-muted
          ">

            Employee profile information is unavailable.

          </p>

        )}

      </div>

    </div>

  );

};

export const Header = ({
  onSignOut,
  activeRole = 'team-lead',
  navOpen = false,
  onOpenNav,
  hamburgerRef
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const teamLeadContext = useTeamLead() || {};
  const attendance = useAttendance() || {};

  const currentUser = teamLeadContext.currentUser;

  const synchronizedAvatar =
    useSyncedEmployeeAvatar(currentUser);
  const teamMembers = teamLeadContext.teamMembers || [];
  const tasks = teamLeadContext.tasks || [];
  const approvals = teamLeadContext.approvals || [];
    // NOTIFICATION_UI_V2

  const [notificationSearch, setNotificationSearch] =
    useState('');

  const [notificationReadFilter, setNotificationReadFilter] =
    useState('all');

  const [notificationBulkBusy, setNotificationBulkBusy] =
    useState(false);

  const notificationBulkLock = useRef(false);

    // LIVE_NOTIFICATION_PREFERENCES_V1

  const notificationPreferenceKey =
    getInAppPreferenceKey(currentUser);

  const [, refreshNotificationPreferences] =
    useState(0);

  const inAppPreferences =
    readInAppPreferences(currentUser);

  useEffect(() => {

    if (!notificationPreferenceKey) {
      return;
    }

    const handlePreferenceChange = event => {

      const changedKey =
        event.type === 'storage'
          ? event.key
          : event.detail?.key;

      if (
        changedKey === null ||
        changedKey === notificationPreferenceKey
      ) {

        refreshNotificationPreferences(
          previous => previous + 1
        );

      }

    };

    window.addEventListener(
      'storage',
      handlePreferenceChange
    );

    window.addEventListener(
      'technomold:user-settings-updated',
      handlePreferenceChange
    );

    return () => {

      window.removeEventListener(
        'storage',
        handlePreferenceChange
      );

      window.removeEventListener(
        'technomold:user-settings-updated',
        handlePreferenceChange
      );

    };

  }, [notificationPreferenceKey]);

  const notifications =
    (teamLeadContext.notifications || [])
      .filter(item =>
        isInAppNotificationEnabled(
          item,
          inAppPreferences
        )
      );

  const markNotificationRead =
    teamLeadContext.markNotificationRead || (() => {});

  const triggerToast =
    teamLeadContext.triggerToast || (() => {});

  const isEmployee = activeRole === 'employee';
  const isTeamLead = activeRole === 'team-lead';

  const accountRole = getUserRole(currentUser);

  const managementPortalLabel =
    accountRole === 'manager'
      ? 'Manager'
      : accountRole === 'super-admin'
        ? 'Super Admin'
        : 'Team Lead';

  const portalLabel = isEmployee
    ? 'Employee'
    : managementPortalLabel;

  const settingsPath = isEmployee
    ? '/team-lead/employee/settings'
    : '/team-lead/settings';

  const attendanceEmployeeId =
    currentUser?.employeeId || currentUser?.id;

  const canUseAttendance =
    Boolean(attendanceEmployeeId) &&
    (isEmployee || isTeamLead);

  const employeeId = getEmployeeId(currentUser);

  const status = attendance.status || 'Not Checked In';

  const isCheckedIn = status === 'Checked In';
  const isOnBreak = status === 'On Break';
  const isCheckedOut = status === 'Checked Out';
  const isNotCheckedIn = status === 'Not Checked In';

  const liveWorkingFormatted = attendance.liveWorkingFormatted;
  const currentBreakFormatted = attendance.currentBreakFormatted;

  const locationLoading = Boolean(attendance.locationLoading);
  const locationError = attendance.locationError || '';

  const hasAttendanceLocation = Boolean(
    attendance.checkInLocation ||
    attendance.checkOutLocation
  );

  // ==========================================================
  // STATE
  // ==========================================================

  const [signOutBusy, setSignOutBusy] =
    useState(false);

  const signOutLock = useRef(false);

  const signOutAvailable =
    typeof onSignOut === 'function';

  const handleSignOut = async () => {

    if (
      !signOutAvailable ||
      signOutLock.current
    ) {
      return;
    }

    signOutLock.current = true;

    setSignOutBusy(true);

    try {

      const result = await onSignOut();

      if (
        result === false ||
        result?.success === false
      ) {

        throw new Error(
          result?.message ||
          'Unable to sign out.'
        );

      }

      closePopup();

    } catch (error) {

      triggerToast(
        error?.message ||
        'Unable to sign out.',
        'error'
      );

    } finally {

      signOutLock.current = false;

      setSignOutBusy(false);

    }

  };

  const [activePopup, setActivePopup] = useState(null);
  const [locationDetails, setLocationDetails] = useState(null);
  const [headerSearchQuery, setHeaderSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [notificationFilter, setNotificationFilter] = useState('all');
  const [selectedAnnouncement, setSelectedAnnouncement] = useState(null);
  const [pendingAttendanceAction, setPendingAttendanceAction] = useState(null);

  const searchContainerRef = useRef(null);
  const searchRef = useRef(null);
  const popupRef = useRef(null);
  const profileButtonRef = useRef(null);
  const notificationButtonRef = useRef(null);
  const previousLocationError = useRef('');
  const attendanceActionLock = useRef(false);

  const attendanceBusy =
    locationLoading || Boolean(pendingAttendanceAction);

  // ==========================================================
  // ATTENDANCE ACTION HANDLERS
  // ==========================================================

  const runAttendanceAction = async (
    action,
    actionName,
    requiresId = false
  ) => {
    if (
      !canUseAttendance ||
      attendanceActionLock.current ||
      locationLoading
    ) {
      return;
    }

    if (typeof action !== 'function') {
      triggerToast(
        'Attendance service is unavailable.',
        'error'
      );
      return;
    }

    attendanceActionLock.current = true;
    setPendingAttendanceAction(actionName);

    try {
      if (requiresId) {
        await action(attendanceEmployeeId);
      } else {
        await action();
      }
    } catch (error) {
      triggerToast(
        error?.message || 'Unable to update attendance.',
        'error'
      );
    } finally {
      attendanceActionLock.current = false;
      setPendingAttendanceAction(null);
    }
  };

  const contextCheckIn = () =>
    runAttendanceAction(
      attendance.handleCheckIn,
      'check-in',
      true
    );

  const contextCheckOut = () =>
    runAttendanceAction(
      attendance.handleCheckOut,
      'check-out',
      true
    );

  const contextToggleBreak = () =>
    runAttendanceAction(
      attendance.handleToggleBreak,
      'break'
    );

  // ==========================================================
  // LOCATION ERRORS
  // ==========================================================

  useEffect(() => {
    if (!locationError) {
      previousLocationError.current = '';
      return;
    }

    if (previousLocationError.current === locationError) {
      return;
    }

    previousLocationError.current = locationError;

    triggerToast(locationError, 'error');
  }, [locationError, triggerToast]);

  // ==========================================================
  // POPUP HANDLING
  // ==========================================================

  useEffect(() => {
    if (!activePopup) return undefined;

    const handlePointerDown = event => {
      if (
        popupRef.current?.contains(event.target) ||
        profileButtonRef.current?.contains(event.target) ||
        notificationButtonRef.current?.contains(event.target)
      ) {
        return;
      }

      setActivePopup(null);
      setSelectedAnnouncement(null);
    };

    const handleEscape = event => {
      if (event.key === 'Escape' && activePopup === 'profile') {
        setActivePopup(null);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [activePopup]);

  useEffect(() => {
    if (!isSearchOpen) return undefined;

    searchRef.current?.focus();

    const handleOutsideClick = event => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target)
      ) {
        setIsSearchOpen(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsideClick);

    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick);
    };
  }, [isSearchOpen]);

    useEffect(() => {

    const handleShortcut = event => {

      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'k' &&
        !activePopup
      ) {

        event.preventDefault();

        setIsSearchOpen(true);

        searchRef.current?.focus();

      }

      if (
        event.key === 'Escape' &&
        !activePopup
      ) {

        setIsSearchOpen(false);

      }

    };

    window.addEventListener(
      'keydown',
      handleShortcut
    );

    return () =>
      window.removeEventListener(
        'keydown',
        handleShortcut
      );

  }, [activePopup]);

  // RESET POPUPS WHEN SWITCHING PORTALS

  useEffect(() => {
    setActivePopup(null);
    setSelectedAnnouncement(null);
    setNotificationFilter('all');
    setHeaderSearchQuery('');
    setIsSearchOpen(false);
    setLocationDetails(null);
  }, [activeRole]);

  // ==========================================================
  // PAGE INFORMATION
  // ==========================================================

  const managementPageTitles = {
    ...PAGE_TITLES,

    '/team-lead/dashboard':
      `${managementPortalLabel} Dashboard`
  };

  const currentTitle = isEmployee
    ? EMPLOYEE_PAGE_TITLES[location.pathname] ||
      'Personal Information'
    : managementPageTitles[location.pathname] ||
      `${managementPortalLabel} Dashboard`;

  // ==========================================================
  // NOTIFICATIONS
  // ==========================================================

  const roleNotifications = isEmployee
    ? notifications.filter(item => {
        if (item.type === 'announcement') {
          return (
            !item.audience ||
            item.audience === 'company'
          );
        }

        return (
          item.type === 'leave' &&
          String(item.employeeId || '') === String(employeeId)
        );
      })
    : notifications;

  const unreadNotificationCount =
    roleNotifications.filter(item => !item.read).length;

    const notificationQuery =
    notificationSearch.trim().toLowerCase();

  const notificationTotal =
    roleNotifications.length;

  const notificationReadCount =
    notificationTotal - unreadNotificationCount;

  const visibleNotifications = roleNotifications

    .filter(item => {

      const type = String(item.type || '').toLowerCase();

      const categoryMatches =

        notificationFilter === 'all' ||

        notificationFilter === type ||

        (
          notificationFilter === 'work' &&
          ['work', 'leave'].includes(type)
        );

      const readMatches =

        notificationReadFilter === 'all' ||

        (
          notificationReadFilter === 'unread' &&
          !item.read
        ) ||

        (
          notificationReadFilter === 'read' &&
          item.read
        );

      const searchable = [

        item.title,
        item.body,
        item.author,
        item.department,
        item.type

      ].filter(Boolean)
        .join(' ')
        .toLowerCase();

      return (

        categoryMatches &&
        readMatches &&
        (
          !notificationQuery ||
          searchable.includes(notificationQuery)
        )

      );

    })

    .sort((first, second) => {

      const firstTime =
        Date.parse(first.postedAt || '') || 0;

      const secondTime =
        Date.parse(second.postedAt || '') || 0;

      return secondTime - firstTime;

    });

  const notificationFilters = [

    ['all', 'All Categories'],

    ['announcement', 'Announcements'],

    ...(roleNotifications.some(item =>
      item.type === 'task'
    ) ? [['task', 'Tasks']] : []),

    ...(roleNotifications.some(item =>
      item.type === 'leave'
    ) ? [['leave', 'Leave']] : []),

    ...(roleNotifications.some(item =>
      item.type === 'attendance'
    ) ? [['attendance', 'Attendance']] : []),

    ...(roleNotifications.some(item =>
      item.type === 'project'
    ) ? [['project', 'Projects']] : []),

    ...(roleNotifications.some(item =>
      item.type === 'performance'
    ) ? [['performance', 'Performance']] : []),

    ...(roleNotifications.some(item =>
      item.type === 'work'
    ) ? [['work', 'Work Updates']] : [])

  ];

  const handleMarkAllNotificationsRead = async () => {

    if (notificationBulkLock.current) {
      return;
    }

    const ids = roleNotifications

      .filter(item => !item.read && item.id != null)

      .map(item => item.id);

    if (!ids.length) {
      return;
    }

    notificationBulkLock.current = true;

    setNotificationBulkBusy(true);

    try {

      const action =
        teamLeadContext.markAllNotificationsRead;

      if (typeof action !== 'function') {
        throw new Error(
          'Bulk notification service is unavailable.'
        );
      }

      const result = await action(ids);

      if (!result || result.success !== true) {

        throw new Error(
          result?.message ||
          'Unable to mark notifications as read.'
        );

      }

      setSelectedAnnouncement(current =>
        current && ids.includes(current.id)
          ? { ...current, read: true }
          : current
      );

      triggerToast(
        'All portal notifications marked as read.',
        'success'
      );

    } catch (error) {

      triggerToast(
        error?.message ||
        'Unable to update notifications.',
        'error'
      );

    } finally {

      notificationBulkLock.current = false;

      setNotificationBulkBusy(false);

    }

  };

  // NOTIFICATION_COMPACT_V1

  const formatNotificationDate = value => {

    if (!value) {
      return 'Date unavailable';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return 'Date unavailable';
    }

    return date.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });

  };

  const notificationIcon = type =>
    type === 'announcement'
      ? Megaphone
      : type === 'task'
        ? CheckSquare
        : type === 'leave'
          ? CalendarDays
          : BriefcaseBusiness;

  const handleMarkNotificationRead = async notificationId => {
    try {
      const result = await markNotificationRead(
        notificationId
      );

      if (
        result === false ||
        result?.success === false
      ) {

        throw new Error(
          result?.message ||
          'Unable to mark notification as read.'
        );

      }

      setSelectedAnnouncement(current =>
        current?.id === notificationId
          ? { ...current, read: true }
          : current
      );
    } catch (error) {
      triggerToast(
        error?.message || 'Unable to update notification.',
        'error'
      );
    }
  };

  // ==========================================================
  // PROFILE DETAILS
  // ==========================================================

  const displayName =
    currentUser?.name ||
    currentUser?.fullName ||
    'User';

  const displayEmail =
    currentUser?.email ||
    'Email unavailable';

  const displayDesignation =
    currentUser?.designation ||
    currentUser?.role ||
    portalLabel;

  const initialLetter = displayName

    .trim()

    .split(/\s+/)

    .slice(0, 2)

    .map(word =>
      word.charAt(0).toUpperCase()
    )

    .join('') || 'U';


  // ==========================================================
  // GLOBAL SEARCH
  // ==========================================================

  const normalizedQuery = headerSearchQuery.trim().toLowerCase();

  const matchesQuery = value =>
    String(value ?? '').toLowerCase().includes(normalizedQuery);

  const matchedPages = normalizedQuery
    ? Object.entries(
        isEmployee
          ? EMPLOYEE_PAGE_TITLES
          : managementPageTitles
      )
        .filter(([path, title]) => path !== '/team-lead/attendance-regularization' && matchesQuery(title))
        .map(([path, title]) => ({ path, title }))
    : [];

  const matchedMembers =
    isTeamLead && normalizedQuery
      ? teamMembers.filter(member =>
          matchesQuery(member.name) ||
          matchesQuery(member.designation)
        )
      : [];

  const matchedTasks =
    isTeamLead && normalizedQuery
      ? tasks.filter(task => matchesQuery(task.title))
      : [];

  const matchedApprovals =
    isTeamLead && normalizedQuery
      ? approvals.filter(approval =>
          matchesQuery(approval.employeeName) ||
          matchesQuery(approval.requestType)
        )
      : [];

  const hasSearchResults =
    matchedPages.length > 0 ||
    matchedMembers.length > 0 ||
    matchedTasks.length > 0 ||
    matchedApprovals.length > 0;

  const handleSearchNavigate = path => {
    setIsSearchOpen(false);
    setHeaderSearchQuery('');
    navigate(path);
  };

  const closePopup = () => {
    setActivePopup(null);
    setSelectedAnnouncement(null);
  };

  // ==========================================================
  // ATTENDANCE LOCATION
  // ==========================================================

  const openAttendanceLocation = () => {
    if (!canUseAttendance) return;

    setLocationDetails({
      attendanceRecord: {
        checkInTime: attendance.checkInTimestamp,
        checkOutTime: attendance.checkOutTimestamp,
        checkInLocation: attendance.checkInLocation,
        checkOutLocation: attendance.checkOutLocation
      },
      userName: currentUser?.name,
      userRole: currentUser?.role
    });
  };

  // ==========================================================
  // MAIN HEADER UI
  // ==========================================================

  return (
    <>
      <LocationModal
        {...(locationDetails || {})}
        open={!!locationDetails}
        onClose={() => setLocationDetails(null)}
      />

      <header
        style={{ fontFamily: BODY_FONT }}
        className="
          relative z-30 min-h-[44px]
          flex flex-col gap-2 py-0.5 font-body
        "
      >
        <div className="flex items-center justify-between gap-1.5 sm:gap-2.5 min-w-0">
          {/* LEFT: HAMBURGER (<768px) + PAGE TITLE */}

          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <button
              ref={hamburgerRef}
              type="button"
              data-touch="compact"
              onClick={() => onOpenNav?.()}
              aria-label="Open navigation menu"
              aria-expanded={navOpen}
              aria-controls="tl-mobile-nav-drawer"
              className="md:hidden w-9 h-9 -ml-1 rounded-xl flex items-center justify-center text-ink hover:bg-surface2 border border-transparent hover:border-line transition-colors shrink-0"
            >
              <Menu size={20} strokeWidth={2} />
            </button>

            <h1
              className="
                font-display font-bold text-[clamp(15px,1.55vw,22px)]
                leading-tight tracking-tight min-w-0 flex-1
                truncate whitespace-nowrap text-ink
              "
              style={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 700
              }}
            >
              {currentTitle}
            </h1>
          </div>

          {/* RIGHT HEADER ACTIONS (Matching Employee Dashboard Header) */}

          <div className="
            flex min-w-0 flex-nowrap
            items-center justify-end gap-1 sm:gap-2 shrink-0
          ">
            <DashboardSwitcher className="hidden sm:block" />

            {/* ==================================================
                GLOBAL SEARCH (Overlay on <768px, Pill on md+)
            ================================================== */}

            <button
              type="button"
              data-touch="compact"
              onClick={() => {
                setMobileSearchOpen(true);
                setTimeout(() => searchRef.current?.focus(), 40);
              }}
              aria-label="Open search"
              className="md:hidden w-8 h-8 rounded-full border border-line bg-surface2 flex items-center justify-center text-muted hover:text-ink hover:border-accent/60 transition-colors shrink-0"
            >
              <Search size={14} />
            </button>

            <div
              ref={searchContainerRef}
              style={
                mobileSearchOpen
                  ? { backgroundColor: 'color-mix(in srgb, var(--bg) 96%, transparent)' }
                  : undefined
              }
              className={
                mobileSearchOpen
                  ? 'fixed inset-x-0 top-0 z-50 border-b border-line p-2.5 shadow-2xl flex items-center gap-2 backdrop-blur-xl md:hidden'
                  : 'hidden md:block relative w-40 lg:w-52 xl:w-56 shrink-0'
              }
            >
              <div className="relative flex items-center flex-1 min-w-0">
                <Search
                  size={14}
                  strokeWidth={1.8}
                  className="pointer-events-none absolute left-3 text-muted"
                />
                <input
                  ref={searchRef}
                  value={headerSearchQuery}
                  onChange={event =>
                    setHeaderSearchQuery(event.target.value)
                  }
                  onFocus={() => setIsSearchOpen(true)}
                  onKeyDown={event => {
                    if (event.key === 'Escape') {
                      setIsSearchOpen(false);
                      setMobileSearchOpen(false);
                    } else if (
                      event.key === 'Enter' &&
                      matchedPages.length > 0
                    ) {
                      setMobileSearchOpen(false);
                      handleSearchNavigate(matchedPages[0].path);
                    }
                  }}
                  placeholder={
                    isEmployee
                      ? 'Search modules...'
                      : 'Search modules...'
                  }
                  className={`
                    w-full rounded-full border border-line
                    bg-surface2/60 pl-8 pr-10 lg:pr-14
                    font-body text-[12px] font-normal text-ink
                    outline-none placeholder:text-muted/60
                    focus:border-accent transition-colors
                    ${mobileSearchOpen ? 'min-h-[44px] py-2' : 'py-1.5'}
                  `}
                />

                {headerSearchQuery ? (
                  <button
                    type="button"
                    onClick={() => setHeaderSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 text-muted hover:text-ink"
                  >
                    <X size={14} />
                  </button>
                ) : (
                  <kbd
                    aria-hidden="true"
                    className="hidden lg:inline-flex items-center px-1.5 py-0.5 rounded bg-surface2 border border-line/70 text-[10px] font-mono text-muted/80 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  >
                    Ctrl K
                  </kbd>
                )}

              {normalizedQuery && (
                <div className="
                  absolute right-0 top-[44px] z-50
                  w-72 sm:w-96 max-w-[85vw]
                  max-h-[420px] overflow-y-auto
                  rounded-xl border border-line
                  bg-card-bg p-3
                  shadow-2xl backdrop-blur-xl font-body
                ">
                  {!hasSearchResults ? (
                    <div className="py-8 text-center text-[14px] text-muted">
                      No results found for "{headerSearchQuery}"
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {matchedPages.length > 0 && (
                        <div>
                          <div className={SEARCH_SECTION_TITLE}>Pages</div>
                          {matchedPages.map(page => (
                            <button
                              key={page.path}
                              type="button"
                              onClick={() => handleSearchNavigate(page.path)}
                              className={`${SEARCH_RESULT_CLASS} justify-between text-[14px] font-medium text-ink`}
                            >
                              <span>{page.title}</span>
                              <ArrowRight size={16} className="text-accent" />
                            </button>
                          ))}
                        </div>
                      )}
                      {matchedMembers.length > 0 && (
                        <div>
                          <div className={SEARCH_SECTION_TITLE}>Team Members</div>
                          {matchedMembers.slice(0, 4).map(member => (
                            <button
                              key={member.id}
                              type="button"
                              onClick={() => handleSearchNavigate('/team-lead/team')}
                              className={SEARCH_RESULT_CLASS}
                            >
                              <Users size={18} className="shrink-0 text-accent" />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[14px] font-medium text-ink">{member.name}</div>
                                <div className="mt-0.5 truncate text-[12px] text-muted">{member.designation}</div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                      {matchedTasks.length > 0 && (
                        <div>
                          <div className={SEARCH_SECTION_TITLE}>Tasks</div>
                          {matchedTasks.slice(0, 3).map(task => (
                            <button
                              key={task.id}
                              type="button"
                              onClick={() => handleSearchNavigate('/team-lead/tasks')}
                              className={SEARCH_RESULT_CLASS}
                            >
                              <CheckSquare size={18} className="shrink-0 text-accent2" />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[14px] font-medium text-ink">{task.title}</div>
                                <div className="mt-0.5 truncate text-[12px] text-muted">{task.status}</div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                      {matchedApprovals.length > 0 && (
                        <div>
                          <div className={SEARCH_SECTION_TITLE}>Approvals</div>
                          {matchedApprovals.slice(0, 3).map(approval => (
                            <button
                              key={approval.id}
                              type="button"
                              onClick={() => handleSearchNavigate('/team-lead/approvals')}
                              className={`${SEARCH_RESULT_CLASS} justify-between`}
                            >
                              <div className="min-w-0">
                                <div className="truncate text-[14px] font-medium text-ink">{approval.employeeName}</div>
                                <div className="mt-0.5 truncate text-[12px] text-muted">{approval.requestType}</div>
                              </div>
                              <span className="text-[12px] font-medium capitalize text-warn">{approval.status}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {mobileSearchOpen && (
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(false);
                  setMobileSearchOpen(false);
                }}
                aria-label="Close search"
                className="w-11 h-11 rounded-full bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink shrink-0"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* PERSONAL ATTENDANCE - BOTH PORTALS */}

          {canUseAttendance && (
            <div className="
              flex flex-nowrap items-center
              gap-2 shrink-0
            ">
              <div className="hidden sm:flex">
                <AttendanceStatus
                  status={status}
                  workingTime={liveWorkingFormatted}
                  breakTime={currentBreakFormatted}
                  checkInTimestamp={attendance.checkInTimestamp}
                  checkOutTimestamp={attendance.checkOutTimestamp}
                  onNavigateMine={() => navigate('/team-lead/my-attendance')}
                />
              </div>

              {/* CHECK IN */}

              {isNotCheckedIn && (
                <button
                  type="button"
                  data-touch="compact"
                  disabled={attendanceBusy}
                  onClick={contextCheckIn}
                  aria-busy={attendanceBusy}
                  className="flex items-center gap-1 sm:gap-1.5 h-8 sm:h-auto px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full font-display font-bold text-[11px] sm:text-[12px] bg-accent text-on-accent shadow-sm hover:brightness-110 active:scale-95 transition-all select-none cursor-pointer shrink-0 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {attendanceBusy
                    ? <LoadingSpinner />
                    : <LogIn size={13} strokeWidth={2.4} />
                  }

                  <span>
                    {locationLoading
                      ? 'Getting Location'
                      : pendingAttendanceAction === 'check-in'
                        ? 'Checking In'
                        : 'Check in'}
                  </span>
                </button>
              )}

              {/* BREAK AND RESUME */}

              {(isCheckedIn || isOnBreak) && (
                <button
                  type="button"
                  data-touch="compact"
                  disabled={attendanceBusy}
                  onClick={contextToggleBreak}
                  aria-busy={pendingAttendanceAction === 'break'}
                  className={`${isOnBreak ? 'flex' : 'hidden sm:flex'} items-center gap-1 sm:gap-1.5 h-8 sm:h-auto px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full font-semibold text-[11px] sm:text-[12px] transition-all select-none cursor-pointer active:scale-95 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60 ${
                    isOnBreak
                      ? 'bg-warn text-black hover:brightness-110 border border-warn font-bold shadow-sm'
                      : 'bg-surface2/80 hover:bg-surface border border-line text-ink'
                  }`}
                >
                  {pendingAttendanceAction === 'break' ? (
                    <LoadingSpinner />
                  ) : isOnBreak ? (
                    <Play size={12} strokeWidth={2} className="shrink-0" />
                  ) : (
                    <Coffee size={12} className="text-muted shrink-0" />
                  )}

                  <span>{isOnBreak ? 'End break' : 'Break'}</span>
                </button>
              )}

              {/* CHECK OUT */}

              {(isCheckedIn || isOnBreak) && (
                <button
                  type="button"
                  data-touch="compact"
                  disabled={attendanceBusy}
                  onClick={contextCheckOut}
                  aria-busy={pendingAttendanceAction === 'check-out'}
                  className="flex items-center gap-1 sm:gap-1.5 h-8 sm:h-auto px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full font-semibold text-[11px] sm:text-[12px] bg-accent text-on-accent shadow-sm hover:brightness-110 active:scale-95 transition-all select-none cursor-pointer shrink-0 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {pendingAttendanceAction === 'check-out' && <LoadingSpinner />}
                  <span>
                    {pendingAttendanceAction === 'check-out'
                      ? locationLoading
                        ? 'Getting Location'
                        : 'Checking Out'
                      : 'Check out'}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* ==================================================
              NOTIFICATION ICON
          ================================================== */}

          <button
            ref={notificationButtonRef}
            type="button"
            data-touch="compact"
            onClick={() => {
              setSelectedAnnouncement(null);
              setNotificationFilter('all');
              setNotificationSearch('');
              setNotificationReadFilter('all');

              setActivePopup(current =>
                current === 'notif' ? null : 'notif'
              );
            }}
            aria-label="Notifications"
            aria-expanded={activePopup === 'notif'}
            title="Notifications"
            className={ICON_BUTTON}
          >
            <Bell size={16} strokeWidth={1.8} />

            <span className={`
              absolute -right-1 -top-1
              flex min-w-[18px] h-[18px] px-1
              items-center justify-center
              rounded-full font-data text-[9px]
              font-bold shadow-md tabular-nums
              ${unreadNotificationCount > 0
                ? 'bg-accent2 text-white'
                : 'bg-surface2 text-muted border border-line'}
            `}>
              {unreadNotificationCount > 99
                ? '99+'
                : unreadNotificationCount}
            </span>
          </button>

          {/* PROFILE AVATAR & ACCOUNT DROPDOWN */}

          <div className="relative shrink-0">
            <button
              ref={profileButtonRef}
              type="button"
              data-touch="compact"
              onClick={() =>
                setActivePopup(current =>
                  current === 'profile' ? null : 'profile'
                )
              }
              className="
                flex items-center justify-center shrink-0
                w-8 h-8 sm:w-9 sm:h-9 p-0 rounded-full
                hover:bg-surface2 transition-colors border border-transparent hover:border-line
                focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6ee7d080]
              "
              aria-label="Open profile panel"
              aria-haspopup="menu"
              aria-expanded={activePopup === 'profile'}
              title={displayName}
            >
              <span
                className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full font-display text-[12px] font-bold text-white"
                style={{
                  backgroundColor: '#548a28',
                  fontFamily: DISPLAY_FONT
                }}
              >
                {synchronizedAvatar ? (
                  <img
                    src={synchronizedAvatar}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>{initialLetter}</span>
                )}
              </span>
            </button>

            {activePopup === 'profile' && (
              <div
                ref={popupRef}
                role="menu"
                aria-label="Team Lead account menu"
                style={{
                  fontFamily: BODY_FONT,
                  borderRadius: 'var(--radius, 22px)',
                  boxShadow: 'var(--card-shadow)',
                  backdropFilter: 'var(--blur)',
                  WebkitBackdropFilter: 'var(--blur)'
                }}
                className="
                  absolute right-0 top-12 z-50
                  w-[252px] max-w-[calc(100vw-24px)]
                  p-2.5 bg-card-bg border border-line shadow-2xl
                  flex flex-col gap-1 text-ink
                  animate-in fade-in zoom-in-95 duration-150
                "
              >
                {/* Top User Pill Card */}
                <div className="flex items-center gap-3 px-3 py-2 rounded-full bg-surface2/50 border border-line/70 select-none">
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full font-display text-[13px] font-bold text-white shadow-sm select-none"
                    style={{ backgroundColor: '#548a28' }}
                  >
                    {synchronizedAvatar ? (
                      <img
                        src={synchronizedAvatar}
                        alt={displayName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span>{initialLetter}</span>
                    )}
                  </div>

                  <div className="flex flex-col min-w-0 leading-tight">
                    <span className="font-display font-bold text-[13.5px] text-ink truncate">
                      {displayName}
                    </span>
                    <span className="text-[11.5px] text-muted truncate mt-0.5 font-normal">
                      {displayDesignation}
                    </span>
                  </div>
                </div>

                {/* Menu Options */}
                <div className="flex flex-col gap-0.5 pt-1">
                  <ProfileMenuItem
                    icon={User}
                    label="My profile"
                    onClick={() => setActivePopup('my-profile')}
                  />

                  <ProfileMenuItem
                    icon={BriefcaseBusiness}
                    label="My payslips"
                    onClick={() => {
                      closePopup();
                      navigate('/team-lead/my-payslip');
                    }}
                  />

                  <ProfileMenuItem
                    icon={SettingsIcon}
                    label="Settings"
                    onClick={() => {
                      closePopup();
                      navigate('/team-lead/settings');
                    }}
                  />

                  <ProfileMenuItem
                    icon={Bell}
                    label="Notifications"
                    onClick={() => {
                      setSelectedAnnouncement(null);
                      setNotificationFilter('all');
                      setNotificationSearch('');
                      setNotificationReadFilter('all');
                      setActivePopup('notif');
                    }}
                  />

                  {isTeamLead && (
                    <ProfileMenuItem
                      icon={Download}
                      label="Export reports"
                      onClick={() => {
                        closePopup();
                        navigate('/team-lead/team-reports');
                      }}
                    />
                  )}

                  <ProfileMenuItem
                    icon={Command}
                    label="Keyboard shortcuts"
                    onClick={() => setActivePopup('shortcuts')}
                  />
                </div>

                {/* Dashed Divider */}
                <div className="my-1 border-t border-dashed border-line/60" />

                {/* Sign Out Pill */}
                <button
                  role="menuitem"
                  type="button"
                  disabled={!signOutAvailable || signOutBusy}
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-full border border-line/70 text-[13px] font-medium text-bad hover:bg-bad/10 hover:border-bad/60 transition-all text-center mt-0.5 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                >
                  {signOutBusy ? (
                    <LoadingSpinner />
                  ) : (
                    <LogOut size={15} strokeWidth={1.8} className="shrink-0" />
                  )}
                  <span>{signOutBusy ? 'Signing out...' : 'Sign out'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
        </div>
      </header>

      {/* ======================================================
          NOTIFICATION AND PROFILE MODALS
      ====================================================== */}

      {activePopup && activePopup !== 'profile' && (
        <ModalPortal
          onClose={closePopup}
          ariaLabel={
            activePopup === 'my-profile'
              ? 'My Profile'
              : activePopup === 'shortcuts'
                ? 'Keyboard Shortcuts'
                : selectedAnnouncement?.title || 'Notifications'
          }
          closeOnBackdrop
        >
          <div
            ref={popupRef}
            style={{ fontFamily: BODY_FONT }}
            className={
              activePopup === 'my-profile'

                ? `
                  relative my-auto w-full max-w-4xl
                  max-h-[92vh] overflow-y-auto
                  rounded-2xl border border-line
                  bg-card-bg p-5 sm:p-6
                  font-body text-ink shadow-2xl
                `

                : `
                  relative my-auto max-h-[94vh]
                  w-full max-w-lg overflow-y-auto
                  rounded-2xl border border-line
                  bg-card-bg p-4 sm:p-5
                  font-body text-ink shadow-2xl
                `
            }

          >
            {/* CLOSE BUTTON */}

            <button
              type="button"
              onClick={closePopup}
              aria-label="Close popup"
              className="
                absolute right-4 top-4
                rounded-lg p-2 text-muted
                transition hover:bg-white/[0.06]
                hover:text-ink
              "
            >
              <X size={21} strokeWidth={1.7} />
            </button>

            {/* ==================================================
                NOTIFICATIONS PANEL
            ================================================== */}

            {activePopup === 'notif' && (
              <div
                role="region"
                aria-label="Notifications"
                className="space-y-3"
              >
                {selectedAnnouncement ? (
                  <div className="space-y-4 pt-2">

                    {/* BACK TO NOTIFICATIONS */}

                    <button
                      type="button"
                      onClick={() => setSelectedAnnouncement(null)}
                      className="
                        inline-flex items-center gap-2
                        rounded-lg bg-white/5
                        px-3 py-2 font-body text-[13px]
                        font-medium text-muted
                        transition hover:bg-white/10
                      "
                    >
                      <ChevronDown
                        size={16}
                        className="rotate-90"
                      />
                      Back to notifications
                    </button>

                    {/* ANNOUNCEMENT DETAILS */}

                    <div className={`${PANEL_CARD} p-5`}>
                      <div className="flex flex-wrap items-center gap-2">

                        <span
                          className="
                            inline-flex items-center gap-1.5
                            rounded-lg px-2.5 py-1.5
                            text-[12px] font-medium text-accent
                          "
                          style={{
                            backgroundColor: 'rgba(110,231,208,0.10)'
                          }}
                        >
                          <Megaphone size={14} />
                          Announcement
                        </span>

                        <span className={`
                          rounded-lg px-2.5 py-1.5
                          text-[12px] font-medium
                          ${selectedAnnouncement.priority === 'High'
                            ? 'bg-rose-400/10 text-bad'
                            : 'bg-white/5 text-muted'}
                        `}>
                          {selectedAnnouncement.priority || 'Normal'} priority
                        </span>
                      </div>

                      <h3 className="
                        mt-4 font-display text-[21px]
                        font-bold leading-snug text-ink
                      ">
                        {selectedAnnouncement.title}
                      </h3>

                      <p className="
                        mt-3 whitespace-pre-wrap
                        font-body text-[14px] font-normal
                        leading-relaxed text-muted
                      ">
                        {selectedAnnouncement.body}
                      </p>

                      <div className="
                        mt-4 border-t border-white/10
                        pt-3 text-[12px] text-muted
                      ">
                        Posted by{' '}

                        <span className="font-medium text-ink">
                          {selectedAnnouncement.author}
                        </span>

                        {' · '}
                        {selectedAnnouncement.department}
                        {' · '}

                        <span className="font-data text-[11px]">
                          {formatNotificationDate(selectedAnnouncement.postedAt)}
                        </span>
                      </div>
                    </div>

                    {/* GUIDELINES */}

                    {selectedAnnouncement.guidelines?.length > 0 && (
                      <div className={`${PANEL_CARD} p-4`}>
                        <h4 className="font-body text-[15px] font-medium text-ink">
                          Guidelines
                        </h4>

                        <ul className="
                          mt-3 list-disc space-y-2
                          pl-5 font-body text-[14px] text-muted
                        ">
                          {selectedAnnouncement.guidelines.map(
                            (item, index) => (
                              <li key={`${index}-${item}`}>
                                {item}
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    )}

                    {/* ATTACHMENTS */}

                    {selectedAnnouncement.attachments?.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="font-body text-[15px] font-medium text-ink">
                          Attachments
                        </h4>

                        {selectedAnnouncement.attachments.map(
                          (attachment, index) => (
                            <a
                              key={`${index}-${attachment.name}`}
                              href={attachment.url}
                              onClick={event => {
                                if (
                                  !attachment.url ||
                                  attachment.url === '#'
                                ) {
                                  event.preventDefault();
                                }
                              }}
                              className="
                                block rounded-xl
                                border border-white/10
                                bg-white/[0.03]
                                px-4 py-3 font-body text-[14px]
                                text-accent hover:bg-white/[0.06]
                              "
                            >
                              {attachment.name}
                            </a>
                          )
                        )}
                      </div>
                    )}

                    {/* READ STATUS */}

                    {!selectedAnnouncement.read ? (
                      <button
                        type="button"
                        onClick={() =>
                          handleMarkNotificationRead(
                            selectedAnnouncement.id
                          )
                        }
                        className="
                          w-full rounded-xl bg-accent
                          py-3 font-body text-[14px] font-medium
                          text-on-accent transition
                          hover:brightness-105
                        "
                      >
                        Mark as Read
                      </button>
                    ) : (
                      <p className="text-center text-[13px] font-medium text-good">
                        Read
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    {/* NOTIFICATION HEADER */}

                    <div className="
                      flex items-center gap-3
                      border-b border-white/10
                      pb-3 pr-8
                    ">
                      <div
                        className="
                          flex h-11 w-11 shrink-0
                          items-center justify-center
                          rounded-xl text-accent
                        "
                        style={{
                          backgroundColor: 'rgba(110,231,208,0.12)'
                        }}
                      >
                        <Bell size={22} strokeWidth={1.7} />
                      </div>

                      <div>
                        <h3
                          className="
                            font-display text-[23px]
                            font-bold text-ink
                          "
                          style={{ fontFamily: DISPLAY_FONT }}
                        >
                          Notifications
                        </h3>

                        <p className="mt-1 font-body text-[13px] text-muted">
                          {isEmployee
                            ? 'Announcements and your personal updates'
                            : 'Announcements, tasks and work updates'}
                        </p>
                      </div>
                    </div>

                                        {/* NOTIFICATION SUMMARY */}

                    <div className="grid grid-cols-3 gap-2">

                      {[
                        ['Total', notificationTotal],
                        ['Unread', unreadNotificationCount],
                        ['Read', notificationReadCount]
                      ].map(([label, count]) => (

                        <div
                          key={label}
                          className={`${PANEL_CARD} px-3 py-2`}
                        >
                          <p className="text-[12px] text-muted">
                            {label}
                          </p>

                          <p className="mt-0.5 font-data text-[20px] font-bold text-accent">
                            {count}
                          </p>
                        </div>

                      ))}

                    </div>

                    {/* NOTIFICATION SEARCH */}

                    <div className="
                      flex items-center gap-3 rounded-xl
                      border border-white/10
                      bg-white/[0.03] px-3 py-2
                    ">

                      <input
                        type="search"
                        value={notificationSearch}
                        onChange={event =>
                          setNotificationSearch(event.target.value)
                        }
                        placeholder="Search notifications..."
                        aria-label="Search notifications"
                        className="
                          min-w-0 w-full bg-transparent
                          font-body text-[14px] text-ink
                          outline-none placeholder:text-muted
                        "
                      />

                      {notificationSearch && (

                        <button
                          type="button"
                          aria-label="Clear notification search"
                          onClick={() => setNotificationSearch('')}
                          className="text-muted hover:text-ink"
                        >
                          <X size={16} />
                        </button>

                      )}

                    </div>

                    {/* READ STATUS FILTERS */}

                    <div className="flex flex-wrap items-center gap-2">

                      {[
                        ['all', 'All'],
                        ['unread', 'Unread'],
                        ['read', 'Read']
                      ].map(([key, label]) => (

                        <button
                          key={key}
                          type="button"
                          aria-pressed={notificationReadFilter === key}
                          onClick={() =>
                            setNotificationReadFilter(key)
                          }
                          className={`
                            rounded-lg px-3 py-1.5 text-[13px] font-medium transition
                            ${notificationReadFilter === key
                              ? 'bg-accent text-on-accent'
                              : 'bg-white/5 text-muted hover:bg-white/10'}
                          `}
                        >
                          {label}

                          {key === 'unread'
                            ? ` (${unreadNotificationCount})`
                            : ''}

                        </button>

                      ))}

                    </div>

                    {/* BULK READ ACTION */}

                    <div className="flex flex-wrap items-center justify-between gap-2">

                      <span className="text-[12px] text-muted">
                        Showing {visibleNotifications.length} of {notificationTotal}
                      </span>

                      <button
                        type="button"
                        disabled={
                          notificationBulkBusy ||
                          unreadNotificationCount === 0
                        }
                        onClick={handleMarkAllNotificationsRead}
                        className="
                          rounded-lg bg-white/5 px-3 py-2
                          text-[12px] font-medium text-accent
                          transition hover:bg-white/10
                          disabled:cursor-not-allowed
                          disabled:opacity-40
                        "
                      >
                        {notificationBulkBusy
                          ? 'Updating...'
                          : 'Mark All as Read'}
                      </button>

                    </div>

                    {/* NOTIFICATION FILTERS */}

                    <div className="flex flex-wrap gap-2">
                      {notificationFilters.map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setNotificationFilter(key)}
                          aria-pressed={notificationFilter === key}
                          className={`
                            rounded-lg px-3 py-1.5
                            font-body text-[13px]
                            font-medium transition-all
                            ${notificationFilter === key
                              ? 'bg-accent text-on-accent'
                              : 'bg-white/5 text-muted hover:bg-white/10'}
                          `}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {/* NOTIFICATION LIST */}

                    <div className="
                      max-h-[50vh] min-h-[140px] space-y-2
                      overflow-y-auto pr-1
                    ">
                      {visibleNotifications.length === 0 && (
                        <p className="
                          rounded-xl bg-white/[0.03]
                          p-6 text-center font-body
                          text-[14px] text-muted
                        ">
                          {inAppPreferences.inAppEnabled === false
                            ? 'In-app notifications are disabled. Enable them in Notification Preferences.'
                            : 'No notifications match your current filters.'}
                        </p>
                      )}

                      {visibleNotifications.map(item => {
                        const Icon = notificationIcon(item.type);

                        return (
                          <div
                            key={item.id}
                            className={`
                              ${PANEL_CARD}
                              flex items-start gap-3 p-3 transition
                              hover:bg-white/[0.05]
                            `}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (!item.read) {
                                  handleMarkNotificationRead(item.id);
                                }
                                if (item.type === 'announcement') {
                                  setSelectedAnnouncement(item);
                                }
                              }}
                              className="
                                flex min-w-0 flex-1
                                items-start gap-3 text-left
                              "
                            >
                              <span className={`
                                mt-0.5 flex h-10 w-10
                                shrink-0 items-center
                                justify-center rounded-xl
                                bg-white/[0.04]
                                ${item.type === 'announcement'
                                  ? 'text-accent'
                                  : item.type === 'task'
                                    ? 'text-info'
                                    : 'text-muted'}
                              `}>
                                <Icon size={19} strokeWidth={1.7} />
                              </span>

                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-1.5">

                                  <span className="
                                    font-body text-[14px] font-medium
                                    leading-snug text-ink
                                  ">
                                    {item.title}
                                  </span>

                                  {item.type === 'announcement' && (
                                    <span className="
                                      rounded-md bg-white/5
                                      px-1.5 py-0.5
                                      text-[11px] font-medium text-accent
                                    ">
                                      Announcement
                                    </span>
                                  )}
                                </span>

                                <span className="
                                  mt-1 block line-clamp-2
                                  font-body text-[13px] font-normal
                                  leading-relaxed text-muted
                                ">
                                  {item.body}
                                </span>

                                <span className="mt-1.5 block text-[12px] text-muted">
                                  {item.author || item.department}
                                  {' · '}

                                  <span className="font-data text-[11px]">
                                    {formatNotificationDate(item.postedAt)}
                                  </span>
                                </span>
                              </span>

                              {!item.read && (
                                <span
                                  className="
                                    mt-1.5 h-2 w-2 shrink-0
                                    rounded-full bg-accent
                                  "
                                  title="Unread"
                                />
                              )}
                            </button>

                            {!item.read ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleMarkNotificationRead(item.id)
                                }
                                className="
                                  shrink-0 rounded-lg
                                  px-2 py-1.5 text-[12px]
                                  font-medium text-accent
                                  transition hover:bg-white/5
                                "
                                aria-label={`Mark ${item.title} as read`}
                              >
                                Mark read
                              </button>
                            ) : (
                              <span className="
                                shrink-0 pt-1.5
                                text-[12px] text-good
                              ">
                                Read
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                                        <button
                      type="button"
                      onClick={() => {

                        closePopup();

                        navigate(settingsPath);

                      }}
                      className="
                        flex w-full items-center
                        justify-center gap-2
                        rounded-xl border border-white/10
                        bg-white/[0.04] py-3
                        text-[13px] font-medium text-accent
                        transition hover:bg-white/[0.08]
                      "
                    >

                      <SettingsIcon size={17} />

                      Notification Preferences

                    </button>

                    {/* REVIEW APPROVALS */}

                    {isTeamLead && (
                      <button
                        type="button"
                        onClick={() => {
                          closePopup();
                          navigate('/team-lead/approvals');
                        }}
                        className="
                          flex w-full items-center justify-center
                          gap-2 rounded-xl bg-accent
                          py-3 font-body text-[14px]
                          font-medium text-on-accent
                          transition hover:brightness-105
                        "
                      >
                        Review Approvals
                        <ArrowRight size={16} />
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {/* MY PROFILE */}

            {activePopup === 'my-profile' && (

              <MyProfileWorkspace
                key={employeeId || 'profile'}
                user={currentUser}
                onBack={() =>
                  setActivePopup('profile')
                }
              />

            )}

            {/* KEYBOARD SHORTCUTS */}

            {activePopup === 'shortcuts' && (

              <div className="space-y-5">

                <div className="
                  border-b border-white/10
                  pb-4 pr-10
                ">

                  <h2 className="
                    font-display text-xl
                    font-bold text-ink
                  ">

                    Keyboard Shortcuts

                  </h2>

                  <p className="mt-1 text-xs text-muted">

                    Available dashboard shortcuts.

                  </p>

                </div>

                <div className="
                  rounded-xl border border-white/10
                  bg-white/[0.03] p-4
                  space-y-4
                ">

                  <div className="
                    flex items-center
                    justify-between gap-3
                  ">

                    <span className="text-sm text-ink">

                      Open global search

                    </span>

                    <kbd className="
                      rounded-lg border border-white/10
                      bg-surface2 px-3 py-2
                      text-xs font-semibold text-muted
                    ">

                      Ctrl / Cmd + K

                    </kbd>

                  </div>

                  <div className="
                    flex items-center
                    justify-between gap-3
                  ">

                    <span className="text-sm text-ink">

                      Close global search

                    </span>

                    <kbd className="
                      rounded-lg border border-white/10
                      bg-surface2 px-3 py-2
                      text-xs font-semibold text-muted
                    ">

                      Esc

                    </kbd>

                  </div>

                </div>

                <button
                  type="button"
                  onClick={() =>
                    setActivePopup('profile')
                  }
                  className="
                    w-full rounded-xl
                    border border-white/10
                    px-4 py-3 text-sm
                    font-semibold text-accent
                    hover:bg-white/[0.05]
                  "
                >

                  Back to Profile Menu

                </button>

              </div>

            )}
          </div>
        </ModalPortal>
      )}
    </>
  );
};

// IN_APP_NOTIFICATION_FILTER_V1

const getInAppPreferenceKey = user => {

  const id = String(
    user?.employeeId ||
    user?.userId ||
    user?.id ||
    ''
  ).trim().toLowerCase();

  return id
    ? `technomold_user_settings_v1:${encodeURIComponent(id)}`
    : null;

};

const readInAppPreferences = user => {

  const key = getInAppPreferenceKey(user);

  if (!key) return {};

  try {

    const value = window.localStorage.getItem(key);

    const data = value
      ? JSON.parse(value)
      : {};

    return data?.notifications &&
      typeof data.notifications === 'object' &&
      !Array.isArray(data.notifications)
        ? data.notifications
        : {};

  } catch {

    return {};

  }

};

const isInAppNotificationEnabled = (item, preferences) => {

  if (preferences.inAppEnabled === false) {
    return false;
  }

  const type = String(item?.type || '')
    .trim()
    .toLowerCase();

  const categoryKeys = {
    announcement: 'inAppAnnouncements',
    leave: 'inAppLeave',
    task: 'inAppTasks',
    attendance: 'inAppAttendance',
    project: 'inAppProjects',
    performance: 'inAppPerformance',
    work: 'inAppWork'
  };

  const preferenceKey = categoryKeys[type];

  return !preferenceKey ||
    preferences[preferenceKey] !== false;

};

export default Header;
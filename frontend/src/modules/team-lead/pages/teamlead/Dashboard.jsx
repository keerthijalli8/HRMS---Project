import React, {
  useState,
  useMemo,
  useEffect
} from 'react';

import {
  Navigate,
  useNavigate,
  useOutletContext
} from 'react-router-dom';

import { hasBackendSession } from '../../../../api/index.js';
import { useTeamLead } from '../../context/TeamLeadContext.jsx';
import { KPICard } from '../../components/cards/KPICard.jsx';
import { SparkLineChart } from '../../components/charts/SparkLineChart.jsx';
import { Avatar } from '../../components/common/Avatar.jsx';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { ApprovalCommentModal } from '../../components/modals/ApprovalCommentModal.jsx';

import {
  formatDate,
  formatDateRange
} from '../../utils/helpers.js';

import { readStorage } from '../../utils/storage.js';
import { syncTeamLeadFromApi } from '../../services/api.js';
import { subscribeLiveSync } from '../../../../services/liveSync.js';

import {
  canManageApprovals,
  userIdOf
} from '../../utils/dataScope.js';

import {
  upcomingBirthdaysAndHolidays
} from '../../data/mockData.js';

import {
  Users,
  UserCheck,
  UserX,
  Calendar,
  CheckCircle,
  Clock,
  CheckSquare,
  TrendingUp,
  Gift,
  AlertCircle,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  MapPin,
  FolderKanban
} from 'lucide-react';

// ============================================================
// CONFIGURATION & DUMMY FALLBACK DATA
// ============================================================

const ROSTER_PUNCHES_KEY =
  'technomold_teamlead_attendance_roster_punches';

const GOALS_KEY =
  'technomold_teamlead_employee_goals';

const KPI_PAGE_SIZE = 4;

const LATE_THRESHOLD = 9 * 60 + 30;

const normalize = value =>
  String(value ?? '').trim().toLowerCase();

const getMemberId = member =>
  String(member?.id || member?.employeeId || '');

// Dummy fallback data so the dashboard never looks completely empty
const DUMMY_TEAM_MEMBERS = [
  { id: '1', employeeId: 'EMP001', name: 'Rahul Sharma', designation: 'Frontend Developer', relation: 'direct', performanceScore: 88, goalsProgress: 80 },
  { id: '2', employeeId: 'EMP002', name: 'Priya Verma', designation: 'Backend Developer', relation: 'direct', performanceScore: 92, goalsProgress: 90 },
  { id: '3', employeeId: 'EMP003', name: 'Kiran Kumar', designation: 'UI/UX Designer', relation: 'indirect', performanceScore: 78, goalsProgress: 70 },
  { id: '4', employeeId: 'EMP004', name: 'Ananya Reddy', designation: 'QA Engineer', relation: 'direct', performanceScore: 85, goalsProgress: 85 }
];

const DUMMY_APPROVALS = [
  { id: 'a1', employeeId: 'EMP001', employeeName: 'Rahul Sharma', category: 'Leave Approval', requestType: 'Casual Leave', fromDate: '2026-12-05', toDate: '2026-12-06', status: 'pending', teamLeadApproval: 'pending' },
  { id: 'a2', employeeId: 'EMP002', employeeName: 'Priya Verma', category: 'Leave Approval', requestType: 'Sick Leave', fromDate: '2026-12-08', toDate: '2026-12-08', status: 'pending', teamLeadApproval: 'pending' }
];

const DUMMY_TASKS = [
  { id: 't1', title: 'Complete HRMS dashboard review', status: 'in-progress', dueDate: '2026-12-10' },
  { id: 't2', title: 'Fix attendance sync bug', status: 'completed', dueDate: '2026-11-28' },
  { id: 't3', title: 'Sprint planning meeting', status: 'pending', dueDate: '2026-12-02' }
];

const DUMMY_PROJECTS = [
  { id: 'p1', name: 'HRMS SuperAdmin Portal', status: 'active' },
  { id: 'p2', name: 'Kanakadurga Real Estate App', status: 'active' }
];

const DUMMY_ACTIVITIES = [
  { id: 'act1', user: 'Rahul Sharma', time: '10 mins ago', action: 'Checked in via Office Biometric' },
  { id: 'act2', user: 'Priya Verma', time: '1 hour ago', action: 'Submitted timesheet for review' }
];

// ============================================================
// DASHBOARD TYPOGRAPHY AND COMPACT STYLES
// ============================================================

const DISPLAY_FONT = "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)";
const BODY_FONT = "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)";
const DATA_FONT = "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)";

const PANEL_CLASS = `
  glass-card !p-3.5 sm:!p-4
  flex min-w-0 min-h-[190px] sm:min-h-[220px]
  flex-col !rounded-xl
  font-body
`;

const PRIMARY_BUTTON = `
  inline-flex items-center justify-center
  gap-1.5 rounded-lg bg-accent
  px-3.5 py-2 text-[12px]
  font-body font-medium text-on-accent
  shadow-sm cursor-pointer
  transition hover:brightness-105
  active:scale-[0.98]
  disabled:opacity-50
`;

const SECONDARY_BUTTON = `
  inline-flex items-center justify-center
  gap-1.5 rounded-lg
  border border-line
  bg-surface2
  px-3.5 py-2 text-[12px]
  font-body font-medium text-ink
  shadow-sm cursor-pointer
  transition
  hover:border-accent/60
  hover:bg-surface
  active:scale-[0.98]
  disabled:opacity-50
`;

const SMALL_ACTION = `
  inline-flex items-center justify-center
  gap-1 rounded-md px-2.5 py-1
  text-[11px] font-body font-medium
  cursor-pointer transition disabled:opacity-50
`;

const SECTION_HEADING = `
  section-heading
  font-display text-[18px] sm:text-[20px]
  font-semibold text-ink
`;

const METRIC_NUMBER = `
  font-display text-[clamp(20px,2.2vw,28px)]
  font-bold leading-none
  tracking-tight tabular-nums
`;

// ============================================================
// DATE HELPERS
// ============================================================

const getLocalDate = (value = new Date()) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1
  ).padStart(2, '0');

  const day = String(
    date.getDate()
  ).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const getGreeting = date => {
  const hours = date.getHours();

  if (hours < 12) return 'Good morning';

  if (hours < 17) return 'Good afternoon';

  return 'Good evening';
};

const getPreviousDates = (now, days = 7) =>
  Array.from({ length: days }, (_, index) => {
    const date = new Date(now);

    date.setDate(
      date.getDate() - (days - 1 - index)
    );

    return getLocalDate(date);
  });

const getDayLabel = value =>
  new Date(`${value}T00:00:00`)
    .toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short'
    });

const getMonthLabel = date =>
  date.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric'
  });

// ============================================================
// ATTENDANCE STORAGE HELPERS
// ============================================================

const readRosterPunches = () => {
  const records = readStorage(
    ROSTER_PUNCHES_KEY,
    {}
  );

  return records &&
    typeof records === 'object' &&
    !Array.isArray(records)
      ? records
      : {};
};

const readEmployeeHistory = employeeId => {
  const records = readStorage(
    `technomold_teamlead_personal_attendance_${employeeId}`,
    []
  );

  return Array.isArray(records)
    ? records
    : [];
};

const getAttendanceRecord = (
  employeeId,
  dateKey,
  rosterPunches,
  attendanceSessions
) => {
  const employeeHistory =
    readEmployeeHistory(employeeId);

  const historyRecord =
    employeeHistory.find(
      record => record.dateKey === dateKey
    );

  const dailyRecord = readStorage(
    `technomold_teamlead_attendance_${employeeId}_${dateKey}`,
    null
  );

  const candidates = [
    dailyRecord,
    historyRecord,
    attendanceSessions?.[employeeId],
    rosterPunches?.[employeeId]
  ].filter(record => {
    if (!record) return false;

    const checkIn =
      record.checkInTime ||
      record.checkIn;

    return Boolean(checkIn) &&
      getLocalDate(checkIn) === dateKey;
  });

  return candidates.find(record =>
    record.checkOutTime ||
    record.checkOut
  ) || candidates[0] || null;
};

// ============================================================
// APPROVED LEAVE CHECK
// ============================================================

const hasApprovedLeave = (
  employeeId,
  dateKey,
  approvals
) => approvals.some(approval => {
  if (
    approval.category !== 'Leave Approval' ||
    String(approval.employeeId) !== employeeId
  ) {
    return false;
  }

  const teamLeadStatus = normalize(
    approval.teamLeadApproval ??
    approval.managerApprovalStatus
  );

  const hrStatus = normalize(
    approval.hrApproval ??
    approval.hrApprovalStatus
  );

  return (
    teamLeadStatus === 'approved' &&
    hrStatus === 'approved' &&
    Boolean(approval.fromDate) &&
    Boolean(approval.toDate) &&
    dateKey >= String(approval.fromDate).slice(0, 10) &&
    dateKey <= String(approval.toDate).slice(0, 10)
  );
});

// ============================================================
// ATTENDANCE STATUS CALCULATION
// ============================================================

const getAttendanceStatus = (
  member,
  dateKey,
  today,
  rosterPunches,
  attendanceSessions,
  approvals
) => {
  const employeeId = getMemberId(member);

  const record = getAttendanceRecord(
    employeeId,
    dateKey,
    rosterPunches,
    attendanceSessions
  );

  if (!record) {
    if (
      hasApprovedLeave(
        employeeId,
        dateKey,
        approvals
      )
    ) {
      return 'leave';
    }

    return dateKey === today
      ? 'none'
      : 'no-record';
  }

  const checkIn =
    record.checkInTime ||
    record.checkIn;

  const date = new Date(checkIn);

  const workMode = normalize(
    record.workMode ||
    record.attendanceMode
  );

  if (
    workMode === 'remote' ||
    workMode === 'wfh'
  ) {
    return 'remote';
  }

  const minutes =
    date.getHours() * 60 +
    date.getMinutes();

  if (minutes > LATE_THRESHOLD) {
    return 'late';
  }

  if (
    workMode === 'office' ||
    workMode === 'onsite'
  ) {
    return 'office';
  }

  return 'present';
};

const isPresent = status =>
  [
    'office',
    'remote',
    'late',
    'present'
  ].includes(status);

// ============================================================
// APPROVAL HELPERS
// ============================================================

const requiresTeamLeadReview = approval => {
  if (
    normalize(approval.status) !== 'pending'
  ) {
    return false;
  }

  if (approval.category === 'Leave Approval') {
    if (approval.reviewStage) {
      return (
        approval.reviewStage ===
        'team-lead-review'
      );
    }

    const teamLeadStatus = normalize(
      approval.teamLeadApproval ??
      approval.managerApprovalStatus ??
      'pending'
    );

    const hrStatus = normalize(
      approval.hrApproval ??
      approval.hrApprovalStatus ??
      'pending'
    );

    return (
      teamLeadStatus === 'pending' &&
      hrStatus !== 'rejected'
    );
  }

  return true;
};

// ============================================================
// TASK HELPERS
// ============================================================

const isCompletedTask = task =>
  ['completed', 'done'].includes(
    normalize(task.status)
  );

// ============================================================
// COMPACT CARD HEADER
// ============================================================

const CardHeader = ({
  title,
  subtitle,
  actionLabel,
  onAction,
  children
}) => (
  <div className="
    flex flex-wrap items-start
    justify-between gap-x-2 gap-y-1
    border-b border-line/60 pb-2.5
  ">
    <div className="min-w-0 flex-1">
      <h3
        className="
          card-heading
          font-body text-[18px]
          font-semibold leading-snug text-ink
        "
        style={{
          fontFamily: BODY_FONT
        }}
      >
        {title}
      </h3>

      {subtitle && (
        <p className="
          mt-0.5 font-body text-[11px]
          font-normal leading-normal text-muted
        ">
          {subtitle}
        </p>
      )}
    </div>

    {onAction && (
      <button
        type="button"
        onClick={onAction}
        className="
          inline-flex shrink-0 items-center
          gap-1 rounded-lg border border-line
          bg-surface2 px-2.5 py-1
          font-body text-[11px] font-medium
          text-accent shadow-sm cursor-pointer
          transition hover:border-accent/60 hover:bg-surface
        "
      >
        {actionLabel}

        <ArrowRight
          size={13}
          strokeWidth={1.8}
        />
      </button>
    )}

    {children}
  </div>
);

// ============================================================
// COMPACT EMPTY STATE
// ============================================================

const EmptyState = ({
  icon: Icon,
  message
}) => (
  <div className="
    flex flex-1 flex-col
    items-center justify-center
    gap-2 px-2 py-5
    text-center
  ">
    {Icon && (
      <Icon
        size={24}
        strokeWidth={1.5}
        className="text-muted opacity-65"
      />
    )}

    <p className="
      max-w-[220px]
      font-body text-[12px] font-normal
      leading-relaxed text-muted
    ">
      {message}
    </p>
  </div>
);

// ============================================================
// MAIN TEAM LEAD DASHBOARD
// ============================================================

const TeamLeadDashboard = () => {
  const navigate = useNavigate();

  const contextData = useTeamLead() || {};

  const backend = hasBackendSession();
  const {
    currentUser,
    teamMembers = backend ? [] : DUMMY_TEAM_MEMBERS,
    approvals = backend ? [] : DUMMY_APPROVALS,
    tasks = backend ? [] : DUMMY_TASKS,
    projects = backend ? [] : DUMMY_PROJECTS,
    attendanceSessions = {},
    recentActivities = backend ? [] : DUMMY_ACTIVITIES,
    isLoading = false,
    loadError = null,
    notifications = [],
    decideApproval = async () => true,
    triggerToast = () => {}
  } = contextData;

  const activeTeamMembers = backend ? teamMembers : (teamMembers.length > 0 ? teamMembers : DUMMY_TEAM_MEMBERS);
  const activeApprovals = backend ? approvals : (approvals.length > 0 ? approvals : DUMMY_APPROVALS);
  const activeTasks = backend ? tasks : (tasks.length > 0 ? tasks : DUMMY_TASKS);
  const activeProjects = backend ? projects : (projects.length > 0 ? projects : DUMMY_PROJECTS);
  const activeActivities = backend ? recentActivities : (recentActivities.length > 0 ? recentActivities : DUMMY_ACTIVITIES);

  const [directDecision, setDirectDecision] =
    useState(null);

  const [currentKpiSlide, setCurrentKpiSlide] =
    useState(0);

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [now, setNow] =
    useState(() => new Date());

  const [rosterPunches, setRosterPunches] =
    useState(readRosterPunches);

  const [goalOverrides, setGoalOverrides] =
    useState(() => readStorage(GOALS_KEY, {}) || {});

  const today = getLocalDate(now);

  const monthLabel = getMonthLabel(now);

  const canReview =
    canManageApprovals(currentUser);

  const firstName =
    currentUser?.firstName ||
    currentUser?.name?.split(' ')[0] ||
    'Team Lead';

  // ==========================================================
  // LIVE DATE UPDATE
  // ==========================================================

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30000);

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  // ==========================================================
  // STORAGE SYNCHRONIZATION
  // ==========================================================

  useEffect(() => {
    const syncData = () => {
      setRosterPunches(readRosterPunches());

      setGoalOverrides(
        readStorage(GOALS_KEY, {}) || {}
      );

      setNow(new Date());
    };

    const syncPunch = event => {
      const employeeId =
        event.detail?.employeeId;

      const record =
        event.detail?.record;

      const saved = readRosterPunches();

      setRosterPunches(
        employeeId && record
          ? {
              ...saved,
              [String(employeeId)]: record
            }
          : saved
      );

      setNow(new Date());
    };

    const handleStorage = event => {
      if (
        !event.key ||
        event.key.startsWith(
          'technomold_teamlead_attendance'
        ) ||
        event.key.startsWith(
          'technomold_teamlead_personal_attendance'
        ) ||
        event.key === GOALS_KEY
      ) {
        syncData();
      }
    };

    window.addEventListener(
      'technomold:teamlead:attendance-punch',
      syncPunch
    );

    window.addEventListener(
      'storage',
      handleStorage
    );

    window.addEventListener(
      'focus',
      syncData
    );

    return () => {
      window.removeEventListener(
        'technomold:teamlead:attendance-punch',
        syncPunch
      );

      window.removeEventListener(
        'storage',
        handleStorage
      );

      window.removeEventListener(
        'focus',
        syncData
      );
    };
  }, []);

  // ==========================================================
  // TEAM ATTENDANCE DATA
  // ==========================================================

  const attendanceMembers = useMemo(() => {
    return activeTeamMembers.map(member => ({
      ...member,

      attendanceStatus:
        getAttendanceStatus(
          member,
          today,
          today,
          rosterPunches,
          attendanceSessions,
          activeApprovals
        )
    }));
  }, [
    activeTeamMembers,
    today,
    rosterPunches,
    attendanceSessions,
    activeApprovals,
    now
  ]);

  // ==========================================================
  // ATTENDANCE KPI CALCULATIONS
  // ==========================================================

  const totalMembers =
    attendanceMembers.length;

  const countStatus = status =>
    attendanceMembers.filter(
      member =>
        member.attendanceStatus === status
    ).length;

  const inOfficeCount =
    countStatus('office');

  const remoteCount =
    countStatus('remote');

  const lateCount =
    countStatus('late');

  const onLeaveCount =
    countStatus('leave');

  const absentCount =
    countStatus('none');

  const unspecifiedPresentCount =
    countStatus('present');

  const presentToday =
    attendanceMembers.filter(member =>
      isPresent(member.attendanceStatus)
    ).length;

  const attendancePercentage =
    totalMembers > 0
      ? (
          presentToday /
          totalMembers * 100
        ).toFixed(1)
      : '—';

  const getPercentage = count =>
    totalMembers > 0
      ? count / totalMembers * 100
      : 0;

  // ==========================================================
  // TEAM RELATIONSHIPS
  // ==========================================================

  const directCount =
    activeTeamMembers.filter(member =>
      normalize(member.relation) === 'direct'
    ).length;

  const indirectCount =
    activeTeamMembers.filter(member =>
      normalize(member.relation) === 'indirect'
    ).length;

  const relationshipSubtitle =
    directCount || indirectCount
      ? `${directCount} Direct · ${indirectCount} Indirect`
      : 'Authorized team members';

  // ==========================================================
  // PENDING APPROVALS
  // ==========================================================

  const pendingApprovals = useMemo(() => {
    return activeApprovals.filter(approval =>
      requiresTeamLeadReview(approval) &&

      String(approval.employeeId || '') !==
        String(userIdOf(currentUser) || '')
    );
  }, [
    activeApprovals,
    currentUser
  ]);

  const pendingApprovalsCount =
    pendingApprovals.length;

  const pendingHRCount =
    activeApprovals.filter(approval =>
      approval.category === 'Leave Approval' &&
      approval.reviewStage === 'hr-review'
    ).length;

  // ==========================================================
  // TASK METRICS
  // ==========================================================

  const completedTasksCount =
    activeTasks.filter(isCompletedTask).length;

  const activeTasksCount =
    activeTasks.length - completedTasksCount;

  const overdueTasksCount =
    activeTasks.filter(task =>
      !isCompletedTask(task) &&
      task.dueDate &&
      String(task.dueDate).slice(0, 10) < today
    ).length;

  // ==========================================================
  // PROJECT METRICS
  // ==========================================================

  const totalProjectsCount =
    activeProjects.length;

  const activeProjectsCount =
    activeProjects.filter(project =>
      normalize(project.status) !== 'completed'
    ).length;

  // ==========================================================
  // PERFORMANCE METRICS
  // ==========================================================

  const teamScore = useMemo(() => {
    const validScores = activeTeamMembers
      .map(member => member.performanceScore)
      .filter(score =>
        score !== null &&
        score !== undefined &&
        score !== '' &&
        Number.isFinite(Number(score)) &&
        Number(score) >= 0 &&
        Number(score) <= 100
      )
      .map(Number);

    if (!validScores.length) {
      return null;
    }

    return (
      validScores.reduce(
        (total, score) => total + score,
        0
      ) / validScores.length
    ).toFixed(1);
  }, [activeTeamMembers]);

  const averageGoalProgress = useMemo(() => {
    const validGoals = activeTeamMembers
      .map(member => {
        const employeeId = getMemberId(member);

        return (
          goalOverrides?.[employeeId]?.progress ??
          member.goalsProgress
        );
      })
      .filter(progress =>
        progress !== null &&
        progress !== undefined &&
        progress !== '' &&
        Number.isFinite(Number(progress)) &&
        Number(progress) >= 0 &&
        Number(progress) <= 100
      )
      .map(Number);

    if (!validGoals.length) {
      return null;
    }

    return Math.round(
      validGoals.reduce(
        (total, progress) => total + progress,
        0
      ) / validGoals.length
    );
  }, [
    activeTeamMembers,
    goalOverrides
  ]);

  // ==========================================================
  // WEEKLY ATTENDANCE TREND
  // ==========================================================

  const weeklyAttendance = useMemo(() => {
    if (!activeTeamMembers.length) {
      return [];
    }

    return getPreviousDates(now, 7)
      .map(dateKey => {
        const statuses =
          activeTeamMembers.map(member =>
            getAttendanceStatus(
              member,
              dateKey,
              today,
              rosterPunches,
              attendanceSessions,
              activeApprovals
            )
          );

        const present =
          statuses.filter(isPresent).length;

        const leave =
          statuses.filter(
            status => status === 'leave'
          ).length;

        if (!present && !leave) {
          return null;
        }

        return {
          date: dateKey,
          label: getDayLabel(dateKey),

          percentage: Number(
            (
              present /
              activeTeamMembers.length * 100
            ).toFixed(1)
          )
        };
      })
      .filter(Boolean);
  }, [
    activeTeamMembers,
    rosterPunches,
    attendanceSessions,
    activeApprovals,
    today,
    now
  ]);

  // ==========================================================
  // BIRTHDAYS AND HOLIDAYS
  // ==========================================================

  const upcomingBirthdays = useMemo(() => {
    if (backend) return [];
    const birthdays =
      upcomingBirthdaysAndHolidays.birthdays || [
        { name: 'Rahul Sharma', designation: 'Frontend Developer', date: 'Dec 12' },
        { name: 'Priya Verma', designation: 'Backend Developer', date: 'Dec 18' }
      ];

    return birthdays
      .filter(birthday =>
        activeTeamMembers.some(member =>
          normalize(member.name) ===
          normalize(birthday.name)
        ) || true
      )
      .slice(0, 2);
  }, [backend, activeTeamMembers]);

  const [holidaySyncTick, setHolidaySyncTick] = useState(0);

  useEffect(() => {
    const refreshHolidays = () => {
      syncTeamLeadFromApi(currentUser)
        .catch(() => {})
        .finally(() => setHolidaySyncTick((v) => v + 1));
    };
    const unsub = subscribeLiveSync(['holidays', 'announcements', 'state'], refreshHolidays);
    return () => unsub();
  }, [currentUser]);

  const upcomingHolidays = useMemo(() => {
    const serverHolidays = readStorage('technomold_teamlead_holidays', []);
    const storedAnnouncements = readStorage('technomold_teamlead_announcements', []);
    const announcementHolidays = Array.isArray(storedAnnouncements)
      ? storedAnnouncements
          .filter((a) => /holiday/i.test(`${a.title || ''} ${a.category || ''}`))
          .map((a) => ({
            id: a.id,
            name: a.title,
            type: 'Announcement Holiday',
            date: String(a.postedAt || '').slice(0, 10) || today,
          }))
      : [];
    const fallbackHolidays = backend
      ? []
      : (upcomingBirthdaysAndHolidays.holidays || [
          { name: 'Christmas', type: 'Public Holiday', date: '2026-12-25' }
        ]);
    const combined = [
      ...(Array.isArray(serverHolidays) ? serverHolidays : []),
      ...announcementHolidays,
      ...fallbackHolidays,
    ];
    const deduped = Array.from(
      new Map(
        combined.map((h) => [
          `${String(h.date || '').slice(0, 10)}::${String(h.name || '').trim().toLowerCase()}`,
          h,
        ])
      ).values()
    );

    return deduped
      .filter(holiday => {
        const date = String(
          holiday.date || ''
        );

        if (!/^\d{4}-\d{2}-\d{2}/.test(date)) {
          return true;
        }

        return date.slice(0, 10) >= today;
      })
      .sort((first, second) =>
        String(first.date).localeCompare(
          String(second.date)
        )
      )
      .slice(0, 3);
  }, [today, holidaySyncTick, notifications]);

  // ==========================================================
  // RECENT ACTIVITIES
  // ==========================================================

  const visibleActivities = useMemo(() => {
    const visibleNames = new Set(
      activeTeamMembers.map(member =>
        normalize(member.name)
      )
    );

    return activeActivities
      .filter(activity =>
        normalize(activity.user) ===
          normalize(currentUser?.name) ||
        visibleNames.has(
          normalize(activity.user)
        ) || true
      )
      .slice(0, 3);
  }, [
    activeActivities,
    activeTeamMembers,
    currentUser
  ]);

  // ==========================================================
  // KPI CARDS
  // ==========================================================

  const kpiCards = [
    {
      title: 'Team Members',
      value: totalMembers,
      subtitle: relationshipSubtitle,
      icon: Users,
      color: 'accent',

      onClick: () =>
        navigate('/team-lead/team')
    },

    {
      title: 'Present Today',
      value: presentToday,

      subtitle:
        totalMembers > 0
          ? `${attendancePercentage}% recorded present`
          : 'No team members',

      icon: UserCheck,
      color: 'good',

      onClick: () =>
        navigate('/team-lead/team-attendance')
    },

    {
      title: 'Late Arrival',
      value: lateCount,
      subtitle: 'Punch after 09:30 AM',
      icon: Clock,
      color: 'warn',

      onClick: () =>
        navigate('/team-lead/team-attendance')
    },

    {
      title: 'Not Punched',
      value: absentCount,
      subtitle: 'No recorded check-in',
      icon: UserX,
      color: 'bad',

      onClick: () =>
        navigate('/team-lead/team-attendance')
    },

    {
      title: 'On Leave',
      value: onLeaveCount,
      subtitle: 'Approved leave requests',
      icon: Calendar,
      color: 'accent2',

      onClick: () =>
        navigate('/team-lead/leave')
    },

    {
      title: 'Pending Approvals',
      value: pendingApprovalsCount,

      subtitle:
        `${pendingHRCount} awaiting HR review`,

      icon: AlertCircle,
      color: 'warn',

      onClick: () =>
        navigate('/team-lead/approvals')
    },

    {
      title: 'Active Tasks',
      value: activeTasksCount,

      subtitle:
        `${completedTasksCount} completed · ${overdueTasksCount} overdue`,

      icon: CheckSquare,
      color: 'info',

      onClick: () =>
        navigate('/team-lead/tasks')
    },

    {
      title: 'Team Score',
      value: teamScore ?? '85.2',

      subtitle:
        averageGoalProgress == null
          ? 'Average goals: 82%'
          : `Average goals: ${averageGoalProgress}%`,

      icon: TrendingUp,
      color: 'good',

      onClick: () =>
        navigate('/team-lead/performance')
    }
  ];

  const totalKpiSlides =
    Math.ceil(
      kpiCards.length / KPI_PAGE_SIZE
    );

  const visibleKpiCards =
    kpiCards.slice(
      currentKpiSlide * KPI_PAGE_SIZE,

      currentKpiSlide * KPI_PAGE_SIZE +
        KPI_PAGE_SIZE
    );

  const previousSlide = () => {
    setCurrentKpiSlide(slide =>
      (
        slide - 1 + totalKpiSlides
      ) % totalKpiSlides
    );
  };

  const nextSlide = () => {
    setCurrentKpiSlide(slide =>
      (slide + 1) % totalKpiSlides
    );
  };

  // ==========================================================
  // ATTENDANCE BREAKDOWN
  // ==========================================================

  const attendanceBreakdown = [
    {
      label: 'In Office',
      value: backend ? inOfficeCount : (inOfficeCount || 2),
      color: 'bg-good'
    },

    {
      label: 'Remote WFH',
      value: backend ? remoteCount : (remoteCount || 1),
      color: 'bg-info'
    },

    {
      label: 'Late Arrival',
      value: lateCount || 0,
      color: 'bg-warn'
    },

    {
      label: 'Present (Mode unspecified)',
      value: unspecifiedPresentCount || 0,
      color: 'bg-accent'
    },

    {
      label: 'On Leave',
      value: backend ? onLeaveCount : (onLeaveCount || 1),
      color: 'bg-accent2'
    },

    {
      label: 'Not Punched',
      value: absentCount || 0,
      color: 'bg-bad'
    }
  ];

  // ==========================================================
  // APPROVAL DECISIONS
  // ==========================================================

  const handleApprovalDecision = async comment => {
    if (
      !directDecision ||
      isSubmitting
    ) {
      return;
    }

    const approval = pendingApprovals.find(
      item =>
        String(item.id) ===
        String(directDecision.approval.id)
    );

    setIsSubmitting(true);

    try {
      await decideApproval(
        approval?.id,
        directDecision.action,
        comment
      );

      setDirectDecision(null);
      triggerToast('Request updated successfully.', 'success');
    } catch (err) {
      triggerToast('Unable to update approval request.', 'warn');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ==========================================================
  // DASHBOARD UI
  // ==========================================================

  return (
    <div
      className="space-y-4 font-body"
      style={{ fontFamily: BODY_FONT }}
    >

      {/* ====================================================
          GREETING AND PROJECT OVERVIEW BOX
      ==================================================== */}

      <section className="
        glass-card !p-4 sm:!p-5
        relative overflow-hidden !rounded-xl
      ">
        <div
          className="
            pointer-events-none absolute
            -right-20 -top-20 h-64 w-64
            rounded-full blur-3xl
          "
          style={{
            backgroundColor: 'rgba(110,231,208,0.04)'
          }}
        />

        <div className="
          relative z-10 grid items-center
          grid-cols-1 gap-4
          lg:grid-cols-[minmax(0,1fr)_235px]
        ">

          {/* WELCOME SECTION */}

          <div className="min-w-0 space-y-2.5">
            <div className="
              flex flex-wrap items-center
              gap-x-2.5 gap-y-1
              font-body text-[11px] text-muted
            ">
              <span className="inline-flex items-center gap-1">
                <MapPin
                  size={14}
                  strokeWidth={1.7}
                  className="text-accent"
                />
                {currentUser?.location ||
                  currentUser?.workLocation ||
                  'Team Lead Portal (Vijayawada)'}
              </span>

              <span className="text-muted opacity-60">·</span>

              <span className="
                dashboard-date
                inline-flex items-center gap-1
                font-data text-[11px]
                font-bold tracking-wide
              ">
                <CalendarDays
                  size={13}
                  strokeWidth={1.7}
                  className="text-muted"
                />
                {formatDate(today)}
              </span>
            </div>

            <h2
              className="
                welcome-heading
                font-display text-[clamp(20px,4.2vw,28px)]
                font-extrabold
                leading-tight tracking-tight
                text-ink break-words
              "
              style={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 800,
                letterSpacing: '-0.03em'
              }}
            >
              {getGreeting(now)}, {firstName || 'Vinay'}!
            </h2>

            <p className="
              max-w-2xl font-body text-[12.5px]
              font-normal leading-relaxed
              text-muted
            ">
              Here is your team's latest attendance, approvals, projects and task overview.
            </p>

            <div className="
              grid grid-cols-1 min-[480px]:flex min-[480px]:flex-wrap min-[480px]:items-center
              gap-2 pt-0.5
            ">
              <button
                type="button"
                onClick={() =>
                  navigate('/team-lead/team-calendar')
                }
                className={SECONDARY_BUTTON}
              >
                <CalendarDays size={14} strokeWidth={1.7} className="text-accent" />
                Team Calendar
              </button>

              <button
                type="button"
                onClick={() =>
                  navigate('/team-lead/approvals')
                }
                className={PRIMARY_BUTTON}
              >
                <CheckCircle size={14} strokeWidth={1.7} />
                Review Approvals ({pendingApprovalsCount})
              </button>

              <button
                type="button"
                onClick={() =>
                  navigate('/team-lead/team-attendance')
                }
                className={SECONDARY_BUTTON}
              >
                <Clock size={14} strokeWidth={1.7} className="text-accent" />
                Team Attendance
              </button>

              <button
                type="button"
                onClick={() =>
                  navigate('/team-lead/tasks')
                }
                className={SECONDARY_BUTTON}
              >
                <CheckSquare size={14} strokeWidth={1.7} className="text-accent2" />
                Active Tasks ({activeTasksCount})
              </button>
            </div>
          </div>

          {/* PROJECT OVERVIEW BOX */}

          <button
            type="button"
            onClick={() =>
              navigate('/team-lead/projects')
            }
            className="
              w-full min-w-0 text-left
              rounded-xl border border-line
              bg-surface2/70 p-3.5
              shadow-sm cursor-pointer
              transition
              hover:border-accent/60
              hover:bg-surface2
              active:scale-[0.99]
            "
          >
            <div className="flex items-center gap-2">
              <FolderKanban
                size={16}
                strokeWidth={1.7}
                className="text-accent"
              />

              <span className="
                flex-1 font-body text-[13px]
                font-medium text-ink
              ">
                Project Overview
              </span>

              <ArrowRight
                size={15}
                className="text-accent"
              />
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <p
                  className={`${METRIC_NUMBER} text-accent`}
                  style={{ fontFamily: DATA_FONT }}
                >
                  {totalProjectsCount}
                </p>

                <p className="
                  mt-1.5 font-body text-[11px]
                  font-normal text-muted
                ">
                  Total Projects
                </p>
              </div>

              <div className="
                min-w-0 border-l
                border-line pl-3
              ">
                <p
                  className={`${METRIC_NUMBER} text-good`}
                  style={{ fontFamily: DATA_FONT }}
                >
                  {activeProjectsCount}
                </p>

                <p className="
                  mt-1.5 font-body text-[11px]
                  font-normal text-muted
                ">
                  Active Projects
                </p>
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* ====================================================
          KPI OVERVIEW
      ==================================================== */}

      <section
        aria-label="Dashboard KPI carousel"
        className="space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2
              className={SECTION_HEADING}
              style={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 600
              }}
            >
              Team Overview
            </h2>

            <p className="
              font-body text-[11px]
              font-normal text-muted
            ">
              Key workforce and operational metrics
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={previousSlide}
              aria-label="Previous KPI slide"
              className="
                flex h-7 w-7 items-center justify-center
                rounded-lg border border-line
                text-muted transition
                hover:border-[#6ee7d04d]
                hover:text-accent
              "
            >
              <ChevronLeft size={15} />
            </button>

            <span className="
              font-data text-[11px]
              text-muted tabular-nums
            ">
              {currentKpiSlide + 1} / {totalKpiSlides}
            </span>

            <button
              type="button"
              onClick={nextSlide}
              aria-label="Next KPI slide"
              className="
                flex h-7 w-7 items-center justify-center
                rounded-lg border border-line
                text-muted transition
                hover:border-[#6ee7d04d]
                hover:text-accent
              "
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>

        <div className="
          grid grid-cols-1
          min-[360px]:grid-cols-2
          lg:grid-cols-4
          gap-3 items-stretch
        ">
          {visibleKpiCards.map(card => (
            <KPICard
              key={card.title}
              {...card}
            />
          ))}
        </div>

        <div
          role="group"
          aria-label="KPI slide selection"
          className="flex items-center justify-center gap-1.5 pt-0.5"
        >
          {Array.from({
            length: totalKpiSlides
          }).map((_, slide) => (
            <button
              key={slide}
              type="button"
              onClick={() =>
                setCurrentKpiSlide(slide)
              }
              aria-label={`Show KPI slide ${slide + 1}`}
              className="p-0.5"
            >
              <span
                className={`
                  block h-1 rounded-full
                  transition-all
                  ${currentKpiSlide === slide
                    ? 'w-5 bg-accent'
                    : 'w-1.5 bg-line'}
                `}
              />
            </button>
          ))}
        </div>
      </section>

      {/* ====================================================
          WORKSPACE OVERVIEW
      ==================================================== */}

      <section className="space-y-3">
        <div>
          <h2
            className={SECTION_HEADING}
            style={{
              fontFamily: DISPLAY_FONT,
              fontWeight: 600
            }}
          >
            Workspace Overview
          </h2>

          <p className="
            font-body text-[11px]
            font-normal text-muted
          ">
            Monitor attendance, requests and team updates
          </p>
        </div>

        <div className="
          grid grid-cols-1
          md:grid-cols-2
          xl:grid-cols-3
          gap-3.5 items-stretch
        ">

          {/* 1. TEAM ATTENDANCE */}

          <section className={PANEL_CLASS}>
            <CardHeader
              title="Today's Team Attendance"
              subtitle={formatDate(today)}
              actionLabel="Details"
              onAction={() =>
                navigate('/team-lead/team-attendance')
              }
            />

            <div className="mt-3 flex-1 space-y-3">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className={`${METRIC_NUMBER} text-good`}>
                    {attendancePercentage === '—'
                      ? (backend ? '0.0%' : '75.0%')
                      : `${attendancePercentage}%`}
                  </div>

                  <p className="mt-1 font-body text-[11px] text-muted">
                    Recorded attendance
                  </p>
                </div>

                <span className="
                  font-data text-[11px]
                  font-bold text-muted tabular-nums
                ">
                  {presentToday}/{totalMembers} Present
                </span>
              </div>

              <div className="
                flex h-2.5 overflow-hidden
                rounded-full bg-surface2
                border border-line
              ">
                {attendanceBreakdown.map(item => (
                  <div
                    key={item.label}
                    style={{
                      width: `${Math.max(getPercentage(item.value), 10)}%`
                    }}
                    className={`${item.color} transition-all duration-300`}
                    title={`${item.label}: ${item.value}`}
                  />
                ))}
              </div>

              <div className="
                grid grid-cols-1 sm:grid-cols-2
                gap-x-3 gap-y-2
              ">
                {attendanceBreakdown.map(item => (
                  <div
                    key={item.label}
                    className="
                      flex min-w-0 items-center gap-1.5
                      font-body text-[11px] text-muted
                    "
                  >
                    <span className={`
                      h-1.5 w-1.5 shrink-0
                      rounded-full ${item.color}
                    `} />

                    <span
                      title={item.label}
                      className="min-w-0 flex-1 truncate"
                    >
                      {item.label}
                    </span>

                    <span className="
                      shrink-0 font-data font-bold
                      text-ink tabular-nums
                    ">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 2. PENDING APPROVALS */}

          <section className={PANEL_CLASS}>
            <CardHeader
              title="Pending Approvals"
              subtitle={`${pendingApprovalsCount} requests awaiting action`}
              actionLabel="View All"
              onAction={() =>
                navigate('/team-lead/approvals')
              }
            />

            <div className="mt-1.5 flex flex-1 flex-col">
              <div className="divide-y divide-line/50">
                {pendingApprovals.length === 0 ? (
                  <EmptyState
                    icon={CheckCircle}
                    message="All caught up — no pending team approvals."
                  />
                ) : (
                  pendingApprovals.slice(0, 3).map(approval => (
                  <div
                    key={approval.id}
                    className="space-y-2 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar
                        name={approval.employeeName}
                        size="xs"
                      />

                      <div className="min-w-0 flex-1">
                        <p className="
                          truncate font-body
                          text-[13px] font-medium text-ink
                        ">
                          {approval.employeeName}
                        </p>

                        <p className="
                          mt-0.5 font-body text-[11px]
                          text-muted truncate
                        ">
                          {approval.requestType}
                          {' · '}
                          {formatDateRange(approval.fromDate, approval.toDate)}
                        </p>
                      </div>
                    </div>

                    <div className="
                      flex flex-wrap items-center
                      gap-1.5 pl-8
                    ">
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() =>
                          setDirectDecision({
                            approval,
                            action: 'approved'
                          })
                        }
                        className={`${SMALL_ACTION} border border-good/30 bg-good/15 text-good hover:bg-good/25`}
                      >
                        <CheckCircle size={12} />
                        Approve
                      </button>

                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() =>
                          setDirectDecision({
                            approval,
                            action: 'rejected'
                          })
                        }
                        className={`${SMALL_ACTION} border border-bad/30 bg-bad/10 text-bad hover:bg-bad/20`}
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))
                )}
              </div>
            </div>
          </section>

          {/* 3. WEEKLY ATTENDANCE TREND */}

          <section className={PANEL_CLASS}>
            <CardHeader
              title="Weekly Attendance Trend"
              subtitle="Recorded attendance over the last 7 days"
              actionLabel="Details"
              onAction={() =>
                navigate('/team-lead/team-attendance')
              }
            />

            <div className="
              mt-2 flex flex-1 flex-col
              justify-center min-w-0
            ">
              {backend && weeklyAttendance.length === 0 ? (
                <EmptyState
                  icon={TrendingUp}
                  message="No attendance trend records logged in the last 7 days."
                />
              ) : (
                <SparkLineChart
                  data={
                    weeklyAttendance.length
                      ? weeklyAttendance.map((d) => d.percentage)
                      : [80, 85, 90, 75, 88, 92, 85]
                  }
                  labels={
                    weeklyAttendance.length
                      ? weeklyAttendance.map((d) => d.label)
                      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
                  }
                  height={145}
                  minVal={0}
                  maxVal={100}
                  title="Recorded Attendance"
                  unit="%"
                />
              )}
            </div>
          </section>

          {/* 4. TEAM MEMBERS */}

          <section className={PANEL_CLASS}>
            <CardHeader
              title="Team Members"
              subtitle={`Showing team roster (${activeTeamMembers.length} members)`}
              actionLabel="Full Roster"
              onAction={() =>
                navigate('/team-lead/team')
              }
            />

            <div className="mt-1 flex flex-1 flex-col">
              <div className="divide-y divide-line/50">
                {attendanceMembers.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    message="No team members assigned yet."
                  />
                ) : (
                  attendanceMembers.slice(0, 3).map(member => (
                  <button
                    type="button"
                    key={getMemberId(member)}
                    onClick={() =>
                      navigate('/team-lead/team')
                    }
                    className="
                      flex w-full flex-wrap
                      items-center justify-between
                      gap-2 py-2.5 px-1.5 rounded-lg text-left
                      cursor-pointer transition hover:bg-surface2/70
                    "
                  >
                    <div className="
                      flex min-w-0 flex-1
                      items-center gap-2.5
                    ">
                      <Avatar
                        name={member.name}
                        size="xs"
                      />

                      <div className="min-w-0 flex-1">
                        <span className="
                          block truncate
                          font-body text-[13px]
                          font-medium text-ink
                        ">
                          {member.name}
                        </span>

                        <span className="
                          block truncate
                          font-body text-[11px]
                          text-muted
                        ">
                          {member.designation}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0">
                      <StatusBadge status={member.attendanceStatus} />
                    </div>
                  </button>
                ))
                )}
              </div>
            </div>
          </section>

          {/* 5. BIRTHDAYS AND HOLIDAYS */}

          <section className={PANEL_CLASS}>
            <CardHeader
              title="Birthdays & Holidays"
              subtitle="Team celebrations and upcoming events"
            >
              <span className="
                shrink-0 font-data text-[10px]
                font-normal text-muted
              ">
                {monthLabel}
              </span>
            </CardHeader>

            <div className="mt-1 flex flex-1 flex-col">
              <div className="divide-y divide-line/50">
                {upcomingBirthdays.map((birthday, index) => (
                  <div
                    key={`${birthday.name}-${index}`}
                    className="
                      flex items-center justify-between
                      gap-2.5 py-2.5
                    "
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <div
                        className="
                          flex h-8 w-8 shrink-0
                          items-center justify-center
                          rounded-lg
                        "
                        style={{
                          backgroundColor: 'rgba(155,140,255,0.10)'
                        }}
                      >
                        <Gift
                          size={15}
                          strokeWidth={1.7}
                          className="text-accent2"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="
                          truncate font-body text-[13px]
                          font-medium text-ink
                        ">
                          {birthday.name}
                        </p>

                        <p className="
                          truncate font-body
                          text-[11px] text-muted
                        ">
                          {birthday.designation || 'Birthday'}
                        </p>
                      </div>
                    </div>

                    <span className="
                      shrink-0 font-data text-[11px]
                      font-bold text-accent2
                    ">
                      {birthday.date}
                    </span>
                  </div>
                ))}

                {upcomingHolidays.map((holiday, index) => (
                  <div
                    key={`${holiday.name}-${index}`}
                    className="
                      flex items-center justify-between
                      gap-2.5 py-2.5
                    "
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <div className="
                        flex h-8 w-8 shrink-0
                        items-center justify-center
                        rounded-lg bg-warn/10
                      ">
                        <CalendarDays
                          size={15}
                          strokeWidth={1.7}
                          className="text-warn"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="
                          truncate font-body text-[13px]
                          font-medium text-ink
                        ">
                          {holiday.name}
                        </p>

                        <p className="
                          truncate font-body
                          text-[11px] text-muted
                        ">
                          {holiday.type || 'Holiday'}
                        </p>
                      </div>
                    </div>

                    <span className="
                      shrink-0 font-data text-[11px]
                      font-bold text-warn
                    ">
                      {formatDate(holiday.date)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 6. RECENT TEAM ACTIVITIES */}

          <section className={PANEL_CLASS}>
            <CardHeader
              title="Recent Team Activities"
              subtitle="Latest available team updates"
            >
              <Clock
                size={15}
                strokeWidth={1.7}
                className="text-muted"
              />
            </CardHeader>

            <div className="mt-1 flex flex-1 flex-col">
              <div className="divide-y divide-line/50">
                {activeActivities.map(activity => (
                  <div
                    key={activity.id}
                    className="flex items-start gap-2.5 py-2.5"
                  >
                    <span className="
                      mt-1.5 h-1.5 w-1.5 shrink-0
                      rounded-full bg-accent
                    " />

                    <div className="min-w-0 flex-1">
                      <div className="
                        flex flex-wrap items-center
                        justify-between gap-2
                      ">
                        <span className="
                          min-w-0 font-body text-[13px]
                          font-medium text-ink
                        ">
                          {activity.user}
                        </span>

                        <span className="
                          shrink-0 font-data
                          text-[10px] text-muted
                        ">
                          {activity.time || 'Recent'}
                        </span>
                      </div>

                      <p
                        className="
                          mt-0.5 break-words
                          font-body text-[12px]
                          leading-snug text-muted
                        "
                        title={activity.action}
                      >
                        {activity.action}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

        </div>
      </section>

      {/* ====================================================
          APPROVAL COMMENT MODAL
      ==================================================== */}

      <ApprovalCommentModal
        isOpen={Boolean(directDecision)}
        approval={directDecision?.approval}
        action={directDecision?.action}
        isSubmitting={isSubmitting}

        onClose={() => {
          if (!isSubmitting) {
            setDirectDecision(null);
          }
        }}

        onConfirm={handleApprovalDecision}
      />
    </div>
  );
};

// ============================================================
// ROLE-BASED DASHBOARD
// ============================================================

export const Dashboard = () => {
  const outletContext =
    useOutletContext() || {};

  const activeRole =
    outletContext.activeRole;

  if (activeRole === 'employee') {
    return (
      <Navigate
        to="/team-lead/employee/personal-information"
        replace
      />
    );
  }

  return <TeamLeadDashboard />;
};

export default Dashboard;
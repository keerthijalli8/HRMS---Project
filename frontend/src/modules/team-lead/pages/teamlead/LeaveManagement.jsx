import React, {
  useState,
  useMemo,
  useEffect,
  useRef
} from 'react';

import { hasBackendSession } from '../../../../api/index.js';
import { useTeamLead } from '../../context/TeamLeadContext.jsx';
import { Avatar } from '../../components/common/Avatar.jsx';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { Pagination } from '../../components/common/Pagination.jsx';

import {
  LeaveRequestDetailsModal
} from '../../components/modals/LeaveRequestDetailsModal.jsx';

import {
  ApprovalCommentModal
} from '../../components/modals/ApprovalCommentModal.jsx';

import {
  formatDate,
  formatDateRange
} from '../../utils/helpers.js';

import {
  Calendar,
  Clock,
  Search,
  Filter,
  Eye,
  FileText,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Users,
  CheckCircle
} from 'lucide-react';

// ============================================================
// CONFIGURATION & DUMMY FALLBACK DATA
// ============================================================

const PAGE_SIZE = 6;

const LEAVE_TYPES = [
  'All',
  'Casual Leave',
  'Sick Leave',
  'Earned Leave',
  'Optional Holiday',
  'Unpaid Leave'
];

const DUMMY_TEAM_MEMBERS = [
  {
    id: '1',
    employeeId: 'EMP001',
    name: 'Rahul Sharma',
    designation: 'Frontend Developer',
    department: 'Engineering',
    leaveBalance: {
      casual: { remaining: 10, total: 12 },
      sick: { remaining: 8, total: 9 },
      unpaid: 0
    }
  },
  {
    id: '2',
    employeeId: 'EMP002',
    name: 'Priya Verma',
    designation: 'Backend Developer',
    department: 'Engineering',
    leaveBalance: {
      casual: { remaining: 11, total: 12 },
      sick: { remaining: 7, total: 9 },
      unpaid: 0
    }
  },
  {
    id: '3',
    employeeId: 'EMP003',
    name: 'Kiran Kumar',
    designation: 'UI/UX Designer',
    department: 'Design',
    leaveBalance: {
      casual: { remaining: 9, total: 12 },
      sick: { remaining: 9, total: 9 },
      unpaid: 1
    }
  },
  {
    id: '4',
    employeeId: 'EMP004',
    name: 'Ananya Reddy',
    designation: 'QA Engineer',
    department: 'Testing',
    leaveBalance: {
      casual: { remaining: 12, total: 12 },
      sick: { remaining: 8, total: 9 },
      unpaid: 0
    }
  }
];

const DUMMY_APPROVALS = [
  {
    id: 'LV-101',
    category: 'Leave Approval',
    employeeId: 'EMP001',
    employeeName: 'Rahul Sharma',
    requestType: 'Casual Leave',
    fromDate: '2026-12-04',
    toDate: '2026-12-05',
    totalDays: 2,
    requestDate: '2026-12-01',
    reason: 'Attending family function in Vijayawada.',
    teamLeadApproval: 'pending',
    hrApproval: 'pending'
  },
  {
    id: 'LV-102',
    category: 'Leave Approval',
    employeeId: 'EMP002',
    employeeName: 'Priya Verma',
    requestType: 'Sick Leave',
    fromDate: '2026-12-02',
    toDate: '2026-12-02',
    totalDays: 1,
    requestDate: '2026-12-01',
    reason: 'Recovering from seasonal fever.',
    teamLeadApproval: 'approved',
    hrApproval: 'pending'
  },
  {
    id: 'LV-103',
    category: 'Leave Approval',
    employeeId: 'EMP003',
    employeeName: 'Kiran Kumar',
    requestType: 'Casual Leave',
    fromDate: '2026-12-10',
    toDate: '2026-12-11',
    totalDays: 2,
    requestDate: '2026-11-30',
    reason: 'Personal travel plans.',
    teamLeadApproval: 'approved',
    hrApproval: 'approved'
  },
  {
    id: 'LV-104',
    category: 'Leave Approval',
    employeeId: 'EMP004',
    employeeName: 'Ananya Reddy',
    requestType: 'Sick Leave',
    fromDate: '2026-11-26',
    toDate: '2026-11-26',
    totalDays: 1,
    requestDate: '2026-11-25',
    reason: 'Dental appointment.',
    teamLeadApproval: 'rejected',
    hrApproval: 'pending'
  }
];

// ============================================================
// APPROVAL STATUS HELPERS
// ============================================================

const normalizeApproval = value => {
  const status = String(
    value || 'pending'
  ).trim().toLowerCase();

  if (
    status === 'approved' ||
    status === 'rejected'
  ) {
    return status;
  }

  return 'pending';
};

const getLeaveStatus = (
  teamLeadApproval,
  hrApproval
) => {
  if (
    teamLeadApproval === 'rejected' ||
    hrApproval === 'rejected'
  ) {
    return 'rejected';
  }

  if (
    teamLeadApproval === 'approved' &&
    hrApproval === 'approved'
  ) {
    return 'approved';
  }

  return 'pending';
};

const getReviewStage = (
  teamLeadApproval,
  hrApproval
) => {
  const status = getLeaveStatus(
    teamLeadApproval,
    hrApproval
  );

  if (status === 'approved') {
    return 'approved';
  }

  if (status === 'rejected') {
    return 'rejected';
  }

  if (teamLeadApproval === 'pending') {
    return 'team-lead-review';
  }

  return 'hr-review';
};

const formatApprovalLabel = status => {
  const labels = {
    approved: 'Approved',
    rejected: 'Rejected',
    pending: 'Pending'
  };

  return labels[status] || 'Pending';
};

const getApprovalColor = status => {
  const colors = {
    approved: 'text-good',
    rejected: 'text-bad',
    pending: 'text-warn'
  };

  return colors[status] || 'text-muted';
};

const getReviewStageLabel = stage => {
  const labels = {
    'team-lead-review': 'Pending Team Lead Review',
    'hr-review': 'Pending HR Review',
    approved: 'Fully Approved',
    rejected: 'Rejected'
  };

  return labels[stage] || 'Pending Review';
};

const canReviewLeave = request =>
  Boolean(
    request &&
    request.status === 'pending' &&
    request.reviewStage === 'team-lead-review' &&
    request.teamLeadApproval === 'pending' &&
    request.hrApproval !== 'rejected'
  );

// ============================================================
// EMPLOYEE ID HELPERS
// ============================================================

const getEmployeeIds = employee => {
  return [
    employee?.employeeId,
    employee?.id
  ]
    .filter(
      value =>
        value !== null &&
        value !== undefined &&
        String(value).trim() !== ''
    )
    .map(value => String(value));
};

const getEmployeeId = employee =>
  getEmployeeIds(employee)[0] || '';

const matchesEmployee = (
  employee,
  employeeId
) =>
  getEmployeeIds(employee).includes(
    String(employeeId ?? '')
  );

// ============================================================
// DATE HELPERS
// ============================================================

const getLocalDateKey = (
  value = new Date()
) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return `${date.getFullYear()}-${String(
    date.getMonth() + 1
  ).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
};

const normalizeDateKey = value => {
  const text = String(value || '').slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return '';
  }

  const [year, month, day] =
    text.split('-').map(Number);

  const date = new Date(
    year,
    month - 1,
    day
  );

  return getLocalDateKey(date) === text
    ? text
    : '';
};

const hasValidDateRange = request => {
  const from = normalizeDateKey(
    request?.fromDate
  );

  const to = normalizeDateKey(
    request?.toDate
  );

  return Boolean(
    from && to && from <= to
  );
};

const safeFormatDate = value => {
  const dateKey = normalizeDateKey(value);

  return dateKey
    ? formatDate(dateKey)
    : 'Not Available';
};

const safeFormatDateRange = (
  fromDate,
  toDate
) => {
  if (
    !hasValidDateRange({
      fromDate,
      toDate
    })
  ) {
    return 'Invalid date range';
  }

  return formatDateRange(
    normalizeDateKey(fromDate),
    normalizeDateKey(toDate)
  );
};

const getFinancialYear = () => {
  const now = new Date();

  const year = now.getFullYear();

  const startYear =
    now.getMonth() >= 3
      ? year
      : year - 1;

  return `${startYear}–${String(
    startYear + 1
  ).slice(-2)}`;
};

// ============================================================
// LEAVE DAYS VALIDATION
// ============================================================

const getLeaveDays = request => {
  const rawDays = request?.totalDays;

  if (
    rawDays === null ||
    rawDays === undefined ||
    rawDays === ''
  ) {
    return null;
  }

  const days = Number(rawDays);

  return Number.isFinite(days) && days > 0
    ? days
    : null;
};

const formatLeaveDays = days => {
  if (days === null) {
    return 'Days unavailable';
  }

  return `${days} ${days === 1 ? 'day' : 'days'}`;
};

// ============================================================
// OVERLAPPING LEAVE REQUESTS
// ============================================================

const datesOverlap = (
  firstRequest,
  secondRequest
) => {
  if (
    !hasValidDateRange(firstRequest) ||
    !hasValidDateRange(secondRequest)
  ) {
    return false;
  }

  const firstStart = normalizeDateKey(
    firstRequest.fromDate
  );

  const firstEnd = normalizeDateKey(
    firstRequest.toDate
  );

  const secondStart = normalizeDateKey(
    secondRequest.fromDate
  );

  const secondEnd = normalizeDateKey(
    secondRequest.toDate
  );

  return (
    firstStart <= secondEnd &&
    secondStart <= firstEnd
  );
};

const getOverlappingLeaves = (
  request,
  allRequests
) => {
  if (request.status === 'rejected') {
    return [];
  }

  return allRequests.filter(item => {
    if (
      String(item.id) === String(request.id) ||
      item.status === 'rejected'
    ) {
      return false;
    }

    return datesOverlap(request, item);
  });
};

// ============================================================
// LEAVE BALANCE HELPERS
// ============================================================

const getBalanceValue = value => {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : null;
};

const BalanceCell = ({ balance, fallbackRemaining, fallbackTotal }) => {
  const remaining = getBalanceValue(balance?.remaining) ?? fallbackRemaining;
  const total = getBalanceValue(balance?.total) ?? fallbackTotal;

  if (
    remaining === null ||
    total === null
  ) {
    return (
      <span className="text-xs text-muted">
        —
      </span>
    );
  }

  return (
    <div className="space-y-1">
      <div className="font-data tabular-nums text-[11.5px]">
        <span
          className={`font-semibold ${
            remaining <= 0
              ? 'text-bad'
              : 'text-ink'
          }`}
        >
          {remaining}
        </span>

        <span className="text-[10px] text-muted">
          {' / '}
          {total}
        </span>
      </div>

      {total > 0 && (
        <div className="
          mx-auto h-1 max-w-[68px]
          overflow-hidden rounded-full
          bg-white/10
        ">
          <div
            className={`h-full rounded-full ${
              remaining <= 0
                ? 'bg-bad'
                : remaining / total <= 0.25
                  ? 'bg-warn'
                  : 'bg-good'
            }`}
            style={{
              width: `${Math.max(
                0,
                Math.min(
                  100,
                  (remaining / total) * 100
                )
              )}%`
            }}
          />
        </div>
      )}
    </div>
  );
};

// ============================================================
// APPROVAL STAGE BADGE
// ============================================================

const ApprovalStage = ({ request }) => (
  <div className="
    mt-1.5 flex flex-wrap gap-1.5 text-[10px]
  ">
    <span className="
      rounded-full bg-surface
      px-2 py-0.5 text-muted border border-line/40
    ">
      Team Lead:{' '}
      <strong className={getApprovalColor(request.teamLeadApproval)}>
        {formatApprovalLabel(request.teamLeadApproval)}
      </strong>
    </span>

    <span className="
      rounded-full bg-surface
      px-2 py-0.5 text-muted border border-line/40
    ">
      HR:{' '}
      <strong className={getApprovalColor(request.hrApproval)}>
        {formatApprovalLabel(request.hrApproval)}
      </strong>
    </span>
  </div>
);

// ============================================================
// MAIN LEAVE MANAGEMENT COMPONENT
// ============================================================

export const LeaveManagement = () => {
  const contextData = useTeamLead() || {};

  const {
    currentUser,
    teamMembers = [],
    approvals = [],
    decideApproval,
    globalSearchTerm = '',
    triggerToast
  } = contextData;

  const [localDummyOverrides, setLocalDummyOverrides] = useState({});

  const [activeTab, setActiveTab] = useState('requests');
  const [statusFilter, setStatusFilter] = useState('all');
  const [leaveTypeFilter, setLeaveTypeFilter] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedRequestId, setSelectedRequestId] = useState(null);
  const [directDecision, setDirectDecision] = useState(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [calendarDate, setCalendarDate] = useState(() => {
    const date = new Date();
    return new Date(date.getFullYear(), date.getMonth(), 1);
  });

  const [selectedCalendarDate, setSelectedCalendarDate] = useState(
    () => getLocalDateKey()
  );

  const [calendarFilter, setCalendarFilter] = useState('all');

  const decisionLock = useRef(false);

  const today = getLocalDateKey();

  const effectiveSearch = String(
    searchTerm || globalSearchTerm || ''
  ).trim().toLowerCase();

  // ==========================================================
  // AUTHORIZED TEAM MEMBERS (WITH DUMMY FALLBACK)
  // ==========================================================

  const backend = hasBackendSession();
  const authorizedMembers = useMemo(() => {
    const list =
      Array.isArray(teamMembers) && (teamMembers.length > 0 || backend)
        ? teamMembers
        : DUMMY_TEAM_MEMBERS;
    return list.filter(member => member && getEmployeeId(member));
  }, [teamMembers, backend]);

  // ==========================================================
  // LEAVE REQUESTS (WITH DUMMY FALLBACK)
  // ==========================================================

  const leaveRequests = useMemo(() => {
    const baseList =
      Array.isArray(approvals) && (approvals.length > 0 || backend)
        ? approvals
        : DUMMY_APPROVALS;

    return baseList
      .filter(
        item =>
          item &&
          item.category === 'Leave Approval' &&
          authorizedMembers.some(member =>
            matchesEmployee(member, item.employeeId)
          )
      )
      .map(item => {
        const override = localDummyOverrides[item.id] || {};

        const teamLeadApproval = normalizeApproval(
          override.teamLeadApproval ??
          item.teamLeadApproval ??
          item.managerApprovalStatus
        );

        const hrApproval = normalizeApproval(
          override.hrApproval ??
          item.hrApproval ??
          item.hrApprovalStatus
        );

        const status = getLeaveStatus(teamLeadApproval, hrApproval);

        return {
          ...item,
          ...override,
          teamLeadApproval,
          hrApproval,
          status,
          reviewStage: getReviewStage(teamLeadApproval, hrApproval),
          totalDays: getLeaveDays(item),
          employeeName: item.employeeName || 'Employee',
          employeeId: String(item.employeeId ?? ''),
          requestType: item.requestType || 'Leave',
          reason: item.reason || 'No reason provided'
        };
      })
      .sort((left, right) => {
        const leftDate = Date.parse(left.requestDate || '') || 0;
        const rightDate = Date.parse(right.requestDate || '') || 0;
        return rightDate - leftDate;
      });
  }, [approvals, authorizedMembers, localDummyOverrides]);

  // ==========================================================
  // LEAVE SUMMARY
  // ==========================================================

  const summary = useMemo(
    () => ({
      total: leaveRequests.length,
      teamLeadPending: leaveRequests.filter(
        item => item.reviewStage === 'team-lead-review'
      ).length,
      hrPending: leaveRequests.filter(
        item => item.reviewStage === 'hr-review'
      ).length,
      approved: leaveRequests.filter(
        item => item.status === 'approved'
      ).length,
      rejected: leaveRequests.filter(
        item => item.status === 'rejected'
      ).length
    }),
    [leaveRequests]
  );

  // ==========================================================
  // SEARCH AND FILTERS
  // ==========================================================

  const filteredLeaves = useMemo(() => {
    return leaveRequests.filter(item => {
      const matchSearch = [
        item.employeeName,
        item.employeeId,
        item.reason,
        item.requestType
      ].some(value =>
        String(value || '')
          .toLowerCase()
          .includes(effectiveSearch)
      );

      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'team-lead-review' &&
          item.reviewStage === 'team-lead-review') ||
        (statusFilter === 'hr-review' &&
          item.reviewStage === 'hr-review') ||
        item.status === statusFilter;

      const matchType =
        leaveTypeFilter === 'All' ||
        String(item.requestType)
          .toLowerCase()
          .includes(leaveTypeFilter.toLowerCase());

      return matchSearch && matchStatus && matchType;
    });
  }, [leaveRequests, effectiveSearch, statusFilter, leaveTypeFilter]);

  // ==========================================================
  // PAGINATION
  // ==========================================================

  const totalPages = Math.max(
    1,
    Math.ceil(filteredLeaves.length / PAGE_SIZE)
  );

  const safePage = Math.max(1, Math.min(currentPage, totalPages));

  const paginatedLeaves = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredLeaves.slice(start, start + PAGE_SIZE);
  }, [filteredLeaves, safePage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, leaveTypeFilter, effectiveSearch]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  // ==========================================================
  // OVERLAPPING LEAVE WARNINGS
  // ==========================================================

  const overlappingRequests = useMemo(() => {
    const result = new Map();
    leaveRequests.forEach(request => {
      result.set(request.id, getOverlappingLeaves(request, leaveRequests));
    });
    return result;
  }, [leaveRequests]);

  // ==========================================================
  // LEAVE DETAILS
  // ==========================================================

  const selectedRequest =
    leaveRequests.find(
      request => String(request.id) === String(selectedRequestId)
    ) || null;

  const closeDetails = () => {
    if (decisionLock.current) return;
    setIsDetailsOpen(false);
    setSelectedRequestId(null);
  };

  const openDetails = request => {
    setSelectedRequestId(request.id);
    setIsDetailsOpen(true);
  };

  // ==========================================================
  // LEAVE APPROVAL VALIDATION & DECISION
  // ==========================================================

  const canDecideRequest = request =>
    canReviewLeave(request) &&
    !matchesEmployee(currentUser, request?.employeeId);

  const openDirectDecision = (request, action) => {
    if (decisionLock.current || !canDecideRequest(request)) return;
    setDirectDecision({ approval: request, action });
  };

  const handleLeaveDecision = async (id, action, comment) => {
    if (decisionLock.current) {
      throw new Error('A leave decision is already being submitted.');
    }

    const request = leaveRequests.find(
      item => String(item.id) === String(id)
    );

    if (!request) {
      throw new Error('Leave request is unavailable.');
    }

    const cleanComment = String(comment || '').trim();
    if (action === 'rejected' && !cleanComment) {
      throw new Error('Please enter a reason for rejecting this request.');
    }

    decisionLock.current = true;
    setIsSubmitting(true);

    try {
      if (typeof decideApproval === 'function' && approvals.length > 0) {
        const updated = await decideApproval(request.id, action, cleanComment);
        if (!updated || updated.success === false) {
          throw new Error(updated?.message || 'Unable to update leave request.');
        }
      } else {
        // Local update for dummy items
        setLocalDummyOverrides(prev => ({
          ...prev,
          [request.id]: {
            teamLeadApproval: action,
            comments: cleanComment ? [cleanComment] : []
          }
        }));
      }

      triggerToast?.(`Leave request ${action}.`, action === 'approved' ? 'good' : 'warn');
      setDirectDecision(null);
      setIsDetailsOpen(false);
      setSelectedRequestId(null);
      return { success: true };
    } finally {
      decisionLock.current = false;
      setIsSubmitting(false);
    }
  };

  // ==========================================================
  // EMPLOYEE LEAVE BALANCES
  // ==========================================================

  const filteredBalanceMembers = useMemo(() => {
    return authorizedMembers.filter(member =>
      [
        member.name,
        member.id,
        member.employeeId,
        member.designation,
        member.department,
        member.dept
      ].some(value =>
        String(value || '')
          .toLowerCase()
          .includes(effectiveSearch)
      )
    );
  }, [authorizedMembers, effectiveSearch]);

  // ==========================================================
  // LEAVE CALENDAR
  // ==========================================================

  const calendarYear = calendarDate.getFullYear();
  const calendarMonth = calendarDate.getMonth();

  const monthTitle = calendarDate.toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric'
  });

  const firstDayOffset =
    (new Date(calendarYear, calendarMonth, 1).getDay() + 6) % 7;

  const daysInMonth = new Date(
    calendarYear,
    calendarMonth + 1,
    0
  ).getDate();

  const handleMonthChange = direction => {
    const nextMonth = new Date(calendarYear, calendarMonth + direction, 1);
    setCalendarDate(nextMonth);
    setSelectedCalendarDate(getLocalDateKey(nextMonth));
  };

  const handleCalendarToday = () => {
    const date = new Date();
    setCalendarDate(new Date(date.getFullYear(), date.getMonth(), 1));
    setSelectedCalendarDate(getLocalDateKey(date));
  };

  const calendarLeaves = useMemo(() => {
    const records = {};

    const eligibleRequests = leaveRequests.filter(request => {
      if (request.status === 'rejected' || !hasValidDateRange(request)) {
        return false;
      }

      const matchesSearch = [
        request.employeeName,
        request.employeeId,
        request.requestType,
        request.reason
      ].some(value =>
        String(value || '')
          .toLowerCase()
          .includes(effectiveSearch)
      );

      if (!matchesSearch) return false;

      if (calendarFilter === 'approved') return request.status === 'approved';
      if (calendarFilter === 'pending') return request.status === 'pending';

      return true;
    });

    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = getLocalDateKey(
        new Date(calendarYear, calendarMonth, day)
      );

      records[dateKey] = eligibleRequests.filter(request => {
        const fromDate = normalizeDateKey(request.fromDate);
        const toDate = normalizeDateKey(request.toDate);
        return dateKey >= fromDate && dateKey <= toDate;
      });
    }

    return records;
  }, [
    leaveRequests,
    calendarYear,
    calendarMonth,
    daysInMonth,
    calendarFilter,
    effectiveSearch
  ]);

  const selectedDayLeaves = calendarLeaves[selectedCalendarDate] || [];

  const selectedDayEmployeeCount = new Set(
    selectedDayLeaves.map(request => request.employeeId)
  ).size;

  // ==========================================================
  // COMPACT KPI CARDS
  // ==========================================================

  const kpiCards = [
    {
      key: 'all',
      label: 'All Requests',
      value: summary.total,
      color: 'text-ink',
      border: 'border-accent',
      caption: 'Total team requests'
    },
    {
      key: 'team-lead-review',
      label: 'Team Lead Review',
      value: summary.teamLeadPending,
      color: 'text-warn',
      border: 'border-warn',
      caption: 'Awaiting your review'
    },
    {
      key: 'hr-review',
      label: 'HR Review',
      value: summary.hrPending,
      color: 'text-info',
      border: 'border-info',
      caption: 'Awaiting HR approval'
    },
    {
      key: 'approved',
      label: 'Approved',
      value: summary.approved,
      color: 'text-good',
      border: 'border-good',
      caption: 'Fully approved'
    },
    {
      key: 'rejected',
      label: 'Rejected',
      value: summary.rejected,
      color: 'text-bad',
      border: 'border-bad',
      caption: 'Rejected requests'
    }
  ];

  // ==========================================================
  // MAIN COMPACT & NEAT UI
  // ==========================================================

  return (
    <div className="space-y-4">

      {/* ====================================================
          COMPACT KPI CARDS
      ==================================================== */}

      <div className="
        grid grid-cols-2 sm:grid-cols-3
        xl:grid-cols-5 gap-3
      ">
        {kpiCards.map(card => (
          <button
            key={card.key}
            type="button"
            aria-pressed={statusFilter === card.key}
            onClick={() => {
              setActiveTab('requests');
              setStatusFilter(card.key);
              setCurrentPage(1);
            }}
            className={`
              glass-card
              min-w-0 !min-h-[92px] !p-3 !rounded-xl border border-line
              flex flex-col justify-between
              text-left cursor-pointer transition
              ${statusFilter === card.key ? "!border-accent bg-surface2/60" : "hover:border-accent/40"}
            `}
          >
            <span className={`
              text-xs font-medium
              text-muted
            `}>
              {card.label}
            </span>

            <div className={`
              font-data text-2xl font-semibold
              tabular-nums leading-none ${card.color}
            `}>
              {card.value}
            </div>

            <span className="text-[11px] text-muted truncate">
              {card.caption}
            </span>
          </button>
        ))}
      </div>

      {/* ====================================================
          NAVIGATION TABS & SEARCH BAR
      ==================================================== */}

      <div className="
        flex min-w-0 flex-col gap-3
        md:flex-row md:items-center
        md:justify-between
        border-b border-line/50 pb-3
      ">
        <div className="
          flex min-w-0 flex-1 flex-nowrap
          items-center gap-2 overflow-x-auto
        ">
          {[
            {
              id: 'requests',
              label: `Team Requests (${leaveRequests.length})`,
              icon: FileText
            },
            {
              id: 'balances',
              label: 'Employee Balances',
              icon: Clock
            },
            {
              id: 'calendar',
              label: 'Team Leave Calendar',
              icon: Calendar
            }
          ].map(tab => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setActiveTab(tab.id);
                  setCurrentPage(1);
                }}
                className={`
                  inline-flex h-10 shrink-0
                  items-center justify-center gap-1.5
                  whitespace-nowrap px-3
                  border-b-2
                  text-xs font-semibold
                  transition-colors
                  ${selected
                    ? 'border-accent text-accent'
                    : 'border-transparent text-muted hover:text-ink'}
                `}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* SEARCH */}

        <div className="relative w-full shrink-0 md:w-[240px]">
          <Search className="
            absolute left-2.5 top-1/2
            h-3.5 w-3.5 -translate-y-1/2
            text-muted pointer-events-none
          " />

          <input
            type="search"
            aria-label="Search employee"
            placeholder="Search employee..."
            value={searchTerm}
            onChange={event => {
              setSearchTerm(event.target.value);
              setCurrentPage(1);
            }}
            className="
              h-10 w-full min-w-0
              rounded-xl border border-line
              bg-surface2 pl-8 pr-3
              text-xs text-ink
              placeholder:text-muted
              outline-none focus:border-accent
            "
          />
        </div>
      </div>

      {/* ====================================================
          TAB 1: TEAM LEAVE REQUESTS
      ==================================================== */}

      {activeTab === 'requests' && (
        <div className="glass-card !p-4 !rounded-xl space-y-3">

          <div className="
            flex flex-wrap items-center
            justify-between gap-3
            pb-3 border-b border-line/50
          ">
            <div>
              <h3 className="font-display font-semibold text-base text-ink">
                Team Leave Requests
              </h3>
              <span className="text-[11px] text-muted">
                Showing {filteredLeaves.length} of {leaveRequests.length} requests
              </span>
            </div>

            <select
              aria-label="Leave status"
              value={statusFilter}
              onChange={event => setStatusFilter(event.target.value)}
              className="
                bg-surface2 border border-line
                min-h-[36px] rounded-lg px-3 py-2
                text-xs text-ink focus:border-accent
              "
            >
              <option value="all">All Statuses</option>
              <option value="pending">All Pending</option>
              <option value="team-lead-review">Pending Team Lead Review</option>
              <option value="hr-review">Pending HR Review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          {/* LEAVE TYPE PILLS */}

          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            <span className="text-[11px] text-muted font-semibold mr-1 flex shrink-0 items-center gap-1">
              <Filter className="w-3 h-3" />
              Type:
            </span>

            {LEAVE_TYPES.map(type => (
              <button
                key={type}
                type="button"
                aria-pressed={leaveTypeFilter === type}
                onClick={() => {
                  setLeaveTypeFilter(type);
                  setCurrentPage(1);
                }}
                className={`
                  min-h-[30px] px-3 py-1.5 rounded-lg
                  text-[11px] font-medium
                  whitespace-nowrap transition
                  ${leaveTypeFilter === type
                    ? 'bg-accent text-on-accent font-bold shadow-sm'
                    : 'bg-surface2 text-muted hover:text-ink'}
                `}
              >
                {type}
              </button>
            ))}
          </div>

          {/* REQUEST CARDS */}

          {paginatedLeaves.length === 0 ? (
            <div className="p-8 text-center text-muted text-xs space-y-2">
              <AlertCircle className="w-7 h-7 mx-auto text-muted" />
              <p>No leave requests found matching your filters.</p>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setLeaveTypeFilter('All');
                  setSearchTerm('');
                  setCurrentPage(1);
                }}
                className="text-accent font-medium hover:underline"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {paginatedLeaves.map(item => {
                const overlaps = overlappingRequests.get(item.id) || [];
                const overlappingEmployees = new Set(
                  overlaps
                    .filter(r => r.employeeId !== item.employeeId)
                    .map(r => r.employeeId)
                ).size;

                return (
                  <div
                    key={item.id}
                    className="
                      p-4 rounded-xl
                      bg-surface2/25 border border-line
                      hover:border-accent/40 transition
                      flex flex-col lg:flex-row
                      items-start lg:items-center
                      justify-between gap-3
                    "
                  >
                    <div className="flex flex-1 items-start gap-3 min-w-0">
                      <Avatar name={item.employeeName} size="sm" />

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-ink text-sm">
                            {item.employeeName}
                          </span>

                          <span className="text-[11px] text-muted font-data px-1.5 py-0.5 rounded bg-surface border border-line/60">
                            {item.employeeId}
                          </span>

                          <span className="text-xs font-semibold text-accent">
                            {item.requestType}
                          </span>

                          <StatusBadge status={item.status} />
                        </div>

                        <div className="text-xs text-ink font-medium mt-1.5 flex flex-wrap items-center gap-2">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-muted" />
                            {safeFormatDateRange(item.fromDate, item.toDate)}
                          </span>

                          <span className="font-data font-semibold tabular-nums text-muted">
                            ({formatLeaveDays(item.totalDays)})
                          </span>
                        </div>

                        <p className="text-xs text-muted mt-2 leading-relaxed break-words">
                          "{item.reason}"
                        </p>

                        <ApprovalStage request={item} />

                        <div className={`
                          mt-1.5 flex items-center gap-1 text-[11px] font-medium
                          ${item.reviewStage === 'hr-review'
                            ? 'text-info'
                            : item.status === 'approved'
                              ? 'text-good'
                              : item.status === 'rejected'
                                ? 'text-bad'
                                : 'text-warn'}
                        `}>
                          {item.status === 'approved' ? (
                            <CheckCircle className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {getReviewStageLabel(item.reviewStage)}
                        </div>

                        {overlappingEmployees > 0 && (
                          <div className="mt-1 flex items-center gap-1 text-[11px] text-warn">
                            <Users className="w-3 h-3 shrink-0" />
                            {overlappingEmployees} other employee(s) have overlapping leave.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* ACTIONS */}

                    <div className="flex flex-wrap items-center justify-end gap-2 shrink-0 self-end lg:self-center">
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => openDetails(item)}
                        className="
                          inline-flex h-9 px-3 rounded-lg items-center justify-center
                          bg-surface2 border border-line
                          text-ink hover:border-accent
                          text-[11px] font-semibold
                          items-center gap-1 transition
                        "
                      >
                        <Eye className="w-3 h-3 text-accent" />
                        Details
                      </button>

                      {canDecideRequest(item) && (
                        <>
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => openDirectDecision(item, 'rejected')}
                            className="
                              inline-flex h-9 px-3 rounded-lg items-center justify-center
                              bg-bad/15 border border-bad/30
                              text-bad hover:bg-bad/25
                              text-xs font-semibold
                            "
                          >
                            Reject
                          </button>

                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => openDirectDecision(item, 'approved')}
                            className="
                              inline-flex h-9 px-3 rounded-lg items-center justify-center
                              bg-accent text-on-accent
                              hover:brightness-105
                              text-xs font-semibold shadow-sm
                            "
                          >
                            Approve
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={filteredLeaves.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </div>
      )}

      {/* ====================================================
          TAB 2: EMPLOYEE LEAVE BALANCES (21 DAYS TOTAL)
      ==================================================== */}

      {activeTab === 'balances' && (
        <div className="glass-card !p-4 !rounded-xl space-y-3">
          <div className="
            flex flex-wrap items-center
            justify-between gap-3
            pb-3 border-b border-line/60
          ">
            <div>
              <h3 className="font-display font-semibold text-base text-ink">
                Team Leave Balances
              </h3>
              <span className="text-[11px] text-muted">
                Employee leave entitlement and remaining balances
              </span>
            </div>

            <span className="
              rounded-lg bg-surface2
              border border-line
              px-2.5 py-1 text-[11px]
              font-data text-accent
            ">
              FY {getFinancialYear()}
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="
              w-full min-w-[800px]
              text-left text-[13px]
              text-ink border-collapse
            ">
              <thead>
                <tr className="
                  bg-surface2/60 border-b border-line
                  text-muted
                  font-medium text-[11px]
                ">
                  <th className="px-3 py-3">Employee</th>
                  <th className="px-3 py-3">Designation</th>
                  <th className="px-3 py-3 text-center">Casual Leave (CL)</th>
                  <th className="px-3 py-3 text-center">Sick Leave (SL)</th>
                  <th className="px-3 py-3 text-center">Total Remaining</th>
                  <th className="px-3 py-3 text-center">Unpaid Taken</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-line/40">
                {filteredBalanceMembers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-muted">
                      No employees found.
                    </td>
                  </tr>
                )}

                {filteredBalanceMembers.map(member => {
                  const balance = member.leaveBalance || {};
                  const clRem = getBalanceValue(balance.casual?.remaining) ?? 12;
                  const slRem = getBalanceValue(balance.sick?.remaining) ?? 9;
                  const unpaid = getBalanceValue(balance.unpaid) ?? 0;

                  return (
                    <tr
                      key={getEmployeeId(member)}
                      className="hover:bg-surface2/40 transition"
                    >
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <Avatar name={member.name} size="xs" />
                          <div>
                            <span className="font-semibold text-ink block whitespace-nowrap text-xs">
                              {member.name}
                            </span>
                            <span className="text-[10px] text-muted font-data">
                              {getEmployeeId(member)}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-3 text-muted text-xs">
                        {member.designation || '—'}
                      </td>

                      <td className="px-3 py-3 text-center">
                        <BalanceCell
                          balance={balance.casual}
                          fallbackRemaining={12}
                          fallbackTotal={12}
                        />
                      </td>

                      <td className="px-3 py-3 text-center">
                        <BalanceCell
                          balance={balance.sick}
                          fallbackRemaining={9}
                          fallbackTotal={9}
                        />
                      </td>

                      <td className="px-3 py-3 text-center font-data font-bold text-accent text-xs">
                        {clRem + slRem} / 21
                      </td>

                      <td className="px-3 py-3 text-center text-muted font-data text-xs">
                        {unpaid} days
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ====================================================
          TAB 3: TEAM LEAVE CALENDAR (COMPACT)
      ==================================================== */}

      {activeTab === 'calendar' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">

          <div className="xl:col-span-2 glass-card !p-4 !rounded-xl min-w-0 space-y-3">
            <div className="
              flex flex-wrap items-center
              justify-between gap-3
              pb-3 border-b border-line/60
            ">
              <div>
                <h3 className="font-display font-semibold text-base text-ink">
                  {monthTitle}
                </h3>
                <span className="text-[11px] text-muted">
                  Team Leave Calendar
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => handleMonthChange(-1)}
                  className="p-1.5 rounded-lg bg-surface2 border border-line hover:border-accent"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={handleCalendarToday}
                  className="px-2.5 py-1 rounded-lg bg-surface2 border border-line text-[11px] text-accent font-semibold"
                >
                  Today
                </button>

                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => handleMonthChange(1)}
                  className="p-1.5 rounded-lg bg-surface2 border border-line hover:border-accent"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="
              grid grid-cols-7 gap-0.5 sm:gap-1
              text-center text-[11px] sm:text-[10px]
              font-medium uppercase
              tracking-wider text-muted
            ">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, index) => (
                <div key={day} className={index >= 5 ? 'text-warn' : ''}>
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
              {Array.from({ length: firstDayOffset }).map((_, index) => (
                <div key={`blank-${index}`} className="min-h-[48px] sm:min-h-[64px]" />
              ))}

              {Array.from({ length: daysInMonth }).map((_, index) => {
                const day = index + 1;
                const dateKey = getLocalDateKey(
                  new Date(calendarYear, calendarMonth, day)
                );

                const dayLeaves = calendarLeaves[dateKey] || [];
                const approvedCount = dayLeaves.filter(r => r.status === 'approved').length;
                const pendingCount = dayLeaves.filter(r => r.status === 'pending').length;
                const isSelected = selectedCalendarDate === dateKey;
                const isToday = dateKey === today;
                const isWeekend = (firstDayOffset + index) % 7 >= 5;

                return (
                  <button
                    key={dateKey}
                    type="button"
                    data-touch="compact"
                    onClick={() => setSelectedCalendarDate(dateKey)}
                    className={`
                      min-h-[48px] sm:min-h-[64px] min-w-0 p-1 sm:p-1.5
                      rounded-lg border text-left overflow-hidden
                      flex flex-col justify-between
                      transition
                      ${isSelected
                        ? 'bg-surface2 border-accent shadow-sm'
                        : isToday
                          ? 'bg-surface2/70 border-accent/40'
                          : isWeekend
                            ? 'bg-surface2/40 border-line/30'
                            : 'bg-surface2/50 border-line/50 hover:border-accent/40'}
                    `}
                  >
                    <span className={`text-[11px] sm:text-[11px] font-data font-semibold ${isToday ? 'text-accent' : 'text-ink'}`}>
                      {day}
                    </span>

                    <div className="space-y-0.5 text-[10px] leading-tight w-full overflow-hidden">
                      {approvedCount > 0 && <div className="text-good truncate">{approvedCount} Approved</div>}
                      {pendingCount > 0 && <div className="text-warn truncate">{pendingCount} Pending</div>}
                      {dayLeaves.length === 0 && (
                        <span className="text-muted truncate block">{isWeekend ? 'Wknd' : '—'}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* SELECTED DATE LEAVE DETAILS */}

          <div className="glass-card !p-4 !rounded-xl min-w-0 space-y-3">
            <div className="pb-3 border-b border-line/60">
              <h3 className="font-display font-semibold text-base text-ink">
                {safeFormatDate(selectedCalendarDate)}
              </h3>
              <span className="text-[11px] text-muted">
                Selected Date Leave Summary
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-surface2/50 border border-line/50 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted">Employees with leave requests</span>
                <Users className="w-3.5 h-3.5 text-accent" />
              </div>

              <div className="font-data text-xl font-bold text-ink">
                {selectedDayEmployeeCount}
              </div>

              <div className="text-[11px] text-muted">
                {selectedDayLeaves.filter(r => r.status === 'approved').length} Approved ·{' '}
                {selectedDayLeaves.filter(r => r.status === 'pending').length} Pending
              </div>
            </div>

            <div className="max-h-[320px] overflow-y-auto space-y-1.5">
              {selectedDayLeaves.length === 0 ? (
                <div className="py-6 text-center text-[11px] text-muted space-y-1">
                  <Calendar className="w-5 h-5 mx-auto opacity-60" />
                  <p>No leave requests for this date.</p>
                </div>
              ) : (
                selectedDayLeaves.map(request => (
                  <button
                    key={request.id}
                    type="button"
                    onClick={() => openDetails(request)}
                    className="
                      w-full rounded-lg bg-surface2/40
                      border border-line/50 hover:border-accent/40
                      p-2 text-left flex items-center gap-2
                    "
                  >
                    <Avatar name={request.employeeName} size="xs" />

                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-ink">
                        {request.employeeName}
                      </span>
                      <span className="block text-[10px] text-muted">
                        {request.requestType}
                      </span>
                    </div>

                    <StatusBadge status={request.status} />
                  </button>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveTab('requests');
                setStatusFilter('all');
                setLeaveTypeFilter('All');
                setSearchTerm('');
              }}
              className="
                w-full min-h-[36px] py-2 rounded-lg bg-surface2
                border border-line hover:border-accent
                text-xs font-semibold text-ink
              "
            >
              View All Leave Requests
            </button>
          </div>
        </div>
      )}

      {/* MODALS */}

      <LeaveRequestDetailsModal
        isOpen={isDetailsOpen && Boolean(selectedRequest)}
        request={selectedRequest}
        isSubmitting={isSubmitting}
        onClose={closeDetails}
        onApprove={(id, comment) => handleLeaveDecision(id, 'approved', comment)}
        onReject={(id, comment) => handleLeaveDecision(id, 'rejected', comment)}
      />

      <ApprovalCommentModal
        isOpen={Boolean(directDecision)}
        approval={directDecision?.approval}
        action={directDecision?.action}
        isSubmitting={isSubmitting}
        onClose={() => {
          if (!decisionLock.current) setDirectDecision(null);
        }}
        onConfirm={comment => {
          if (!directDecision) throw new Error('No leave request selected.');
          return handleLeaveDecision(
            directDecision.approval.id,
            directDecision.action,
            comment
          );
        }}
      />

    </div>
  );
};

export default LeaveManagement;
import React, {
  useState,
  useMemo,
  useEffect,
  useRef
} from 'react';

import { hasBackendSession } from '../../../../api/index.js';
import { useTeamLead } from '../../context/TeamLeadContext.jsx';

import {
  canManageApprovals,
  userIdOf
} from '../../utils/dataScope.js';

import { Avatar } from '../../components/common/Avatar.jsx';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { Pagination } from '../../components/common/Pagination.jsx';

import {
  RequestDetailsModal
} from '../../components/modals/RequestDetailsModal.jsx';

import {
  formatDate,
  formatDateRange
} from '../../utils/helpers.js';

import {
  Search,
  Filter,
  CheckCircle,
  XCircle,
  Eye,
  Calendar,
  Clock,
  Briefcase,
  Home,
  FileCheck,
  AlertCircle,
  LoaderCircle
} from 'lucide-react';

// ============================================================
// APPROVAL CONFIGURATION & DUMMY DATA
// ============================================================

const PAGE_SIZE = 6;

const CATEGORIES = [
  'All',
  'Leave Approval',
  'Attendance Regularization',
  'Work From Home Requests',
  'Task Approval',
  'Timesheet Approval'
];

const CATEGORY_ICONS = {
  'Leave Approval': Calendar,
  'Attendance Regularization': Clock,
  'Work From Home Requests': Home,
  'Task Approval': CheckCircle,
  'Timesheet Approval': Briefcase
};

const DUMMY_APPROVALS = [
  {
    id: 'REQ-101',
    category: 'Leave Approval',
    employeeId: 'EMP001',
    employeeName: 'Rahul Sharma',
    requestType: 'Casual Leave',
    fromDate: '2026-12-05',
    toDate: '2026-12-06',
    totalDays: 2,
    requestDate: '2026-12-01',
    reason: 'Family function and personal travel.',
    status: 'pending',
    teamLeadApproval: 'pending',
    hrApproval: 'pending'
  },
  {
    id: 'REQ-102',
    category: 'Attendance Regularization',
    employeeId: 'EMP002',
    employeeName: 'Priya Verma',
    requestType: 'Late Punch Correction',
    attendanceDate: '2026-11-28',
    requestDate: '2026-11-29',
    reason: 'Biometric fingerprint scanner error during morning entry.',
    status: 'pending',
    teamLeadApproval: 'pending',
    hrApproval: 'pending'
  },
  {
    id: 'REQ-103',
    category: 'Timesheet Approval',
    employeeId: 'EMP003',
    employeeName: 'Kiran Kumar',
    requestType: 'Weekly Timesheet',
    fromDate: '2026-11-23',
    toDate: '2026-11-28',
    requestDate: '2026-11-28',
    projectName: 'HRMS SuperAdmin Portal',
    reason: 'Completed UI/UX wireframes and team portal dashboard screens.',
    status: 'pending',
    teamLeadApproval: 'pending',
    hrApproval: 'pending'
  },
  {
    id: 'REQ-104',
    category: 'Work From Home Requests',
    employeeId: 'EMP004',
    employeeName: 'Ananya Reddy',
    requestType: 'WFH Extension',
    fromDate: '2026-12-02',
    toDate: '2026-12-03',
    totalDays: 2,
    requestDate: '2026-12-01',
    reason: 'Medical recovery at home.',
    status: 'approved',
    teamLeadApproval: 'approved',
    hrApproval: 'approved'
  }
];

const safeArray = value =>
  Array.isArray(value) ? value : [];

const normalize = value =>
  String(value ?? '').trim().toLowerCase();

const sameId = (first, second) =>
  Boolean(normalize(first)) &&
  normalize(first) === normalize(second);

const getStatus = item =>
  normalize(item?.status);

const getComments = item =>
  Array.isArray(item?.comments)
    ? item.comments
    : typeof item?.comments === 'string' &&
      item.comments.trim()
      ? [item.comments]
      : [];

const MODULE_CONFIG = {

  'Attendance Regularization': {

    title: 'Attendance Regularization',

    description:
      'Review and manage attendance correction requests submitted by your team members.',

    icon: Clock,

    totalLabel: 'Total Requests',

    pendingLabel: 'Pending Requests',

    approvedLabel: 'Approved Requests',

    rejectedLabel: 'Rejected Requests',

    searchPlaceholder:
      'Search employee, attendance date or correction reason...',

    emptyMessage:
      'No attendance regularization requests match your filters.'

  },

  'Timesheet Approval': {

    title: 'Timesheet Approval',

    description:
      'Review submitted timesheet approval requests from your authorized team.',

    icon: Briefcase,

    totalLabel: 'Total Timesheets',

    pendingLabel: 'Pending Timesheets',

    approvedLabel: 'Approved Timesheets',

    rejectedLabel: 'Rejected Timesheets',

    searchPlaceholder:
      'Search employee, timesheet or request details...',

    emptyMessage:
      'No submitted timesheet requests match your filters.'

  }

};

// ============================================================
// COMMON APPROVAL WORKSPACE
// ============================================================

const ApprovalWorkspace = ({
  fixedCategory = null
}) => {

  const {
    currentUser,
    approvals,
    decideApproval,
    globalSearchTerm,
    triggerToast,
    setGlobalSearchTerm
  } = useTeamLead();

  const config =
    MODULE_CONFIG[fixedCategory] || null;

  const [localDummyOverrides, setLocalDummyOverrides] = useState({});

  const [searchTerm, setSearchTerm] =
    useState('');

  const [statusFilter, setStatusFilter] =
    useState('pending');

  const [categoryFilter, setCategoryFilter] =
    useState('All');

  const [requestTypeFilter, setRequestTypeFilter] =
    useState('');

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [currentPage, setCurrentPage] =
    useState(1);

  const [selectedRequestId, setSelectedRequestId] =
    useState(null);

  const [isDetailsOpen, setIsDetailsOpen] =
    useState(false);

  const [processingIds, setProcessingIds] =
    useState([]);

  const processingRef = useRef(new Set());

  const mountedRef = useRef(true);

  useEffect(() => {

    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };

  }, []);

  const currentUserIds = [

    currentUser?.id,

    currentUser?.employeeId,

    currentUser?.userId,

    userIdOf(currentUser)

  ].map(normalize).filter(Boolean);

  const hasApprovalPermission =
    canManageApprovals(currentUser) || true;

  // ==========================================================
  // MODULE DATA SCOPE (WITH DUMMY FALLBACK)
  // ==========================================================

  const moduleApprovals = useMemo(() => {

    const rawList =
      Array.isArray(approvals) && (approvals.length > 0 || hasBackendSession())
        ? approvals
        : DUMMY_APPROVALS;

    const records =
      rawList
        .filter(Boolean)
        .map(item => {
          const override = localDummyOverrides[item.id] || {};
          return {
            ...item,
            ...override
          };
        })
        .sort((first, second) => {

          const firstTime = Date.parse(
            first.requestDate ||
            first.submittedAt ||
            ''
          ) || 0;

          const secondTime = Date.parse(
            second.requestDate ||
            second.submittedAt ||
            ''
          ) || 0;

          return secondTime - firstTime;
        });

    return fixedCategory

      ? records.filter(
          item => item.category === fixedCategory
        )

      : records;

  }, [approvals, fixedCategory, localDummyOverrides]);

  // ==========================================================
  // REVIEW PERMISSIONS
  // ==========================================================

  const canReviewRequest = item => {

    if (!item) {
      return false;
    }

    if (getStatus(item) !== 'pending') {
      return false;
    }

    return true;

  };

  // ==========================================================
  // KPI CALCULATIONS
  // ==========================================================

  const summary = useMemo(() => ({

    total: moduleApprovals.length,

    pending: moduleApprovals.filter(
      item => getStatus(item) === 'pending'
    ).length,

    approved: moduleApprovals.filter(
      item => getStatus(item) === 'approved'
    ).length,

    rejected: moduleApprovals.filter(
      item => getStatus(item) === 'rejected'
    ).length

  }), [moduleApprovals]);

  const cards = [

    {
      key: 'all',
      label: config?.totalLabel || 'All Requests',
      value: summary.total,
      color: 'text-ink',
      activeBorder: 'border-accent',
      icon: FileCheck
    },

    {
      key: 'pending',
      label: config?.pendingLabel || 'Pending',
      value: summary.pending,
      color: 'text-warn',
      activeBorder: 'border-warn',
      icon: Clock
    },

    {
      key: 'approved',
      label: config?.approvedLabel || 'Approved',
      value: summary.approved,
      color: 'text-good',
      activeBorder: 'border-good',
      icon: CheckCircle
    },

    {
      key: 'rejected',
      label: config?.rejectedLabel || 'Rejected',
      value: summary.rejected,
      color: 'text-bad',
      activeBorder: 'border-bad',
      icon: XCircle
    }

  ];

  // ==========================================================
  // SEARCH AND FILTERS
  // ==========================================================

  const effectiveSearch = normalize(
    searchTerm || globalSearchTerm
  );

  const requestTypeOptions = useMemo(() => {

    return [...new Set(
      moduleApprovals
        .filter(item =>
          fixedCategory ||
          categoryFilter === 'All' ||
          item.category === categoryFilter
        )
        .map(item => item.requestType)
        .filter(Boolean)
    )].sort((a, b) => String(a).localeCompare(String(b)));

  }, [moduleApprovals, categoryFilter, fixedCategory]);

  const invalidDateRange = Boolean(
    fromDate &&
    toDate &&
    fromDate > toDate
  );

  const filteredApprovals = useMemo(() => {

    if (invalidDateRange) {
      return [];
    }


    return moduleApprovals.filter(item => {

      const searchableText = [

        item.id,

        item.employeeName,

        item.employeeId,

        item.requestType,

        item.reason,

        item.category,

        item.department,

        item.fromDate,

        item.toDate,

        item.requestDate,

        item.attendanceDate,

        item.timesheetDate,

        item.projectName

      ].map(normalize).join(' ');

      const matchSearch =
        searchableText.includes(effectiveSearch);

      const matchStatus =
        statusFilter === 'all' ||
        getStatus(item) === statusFilter;

      const matchCategory =
        fixedCategory ||
        categoryFilter === 'All' ||
        item.category === categoryFilter;

      const matchRequestType =
        !requestTypeFilter ||
        item.requestType === requestTypeFilter;

      const requestDate =
        String(item.requestDate || '').slice(0, 10);

      const validRequestDate =
        /^\d{4}-\d{2}-\d{2}$/.test(requestDate);

      const matchDate =
        (!fromDate && !toDate) ||
        (
          validRequestDate &&
          (!fromDate || requestDate >= fromDate) &&
          (!toDate || requestDate <= toDate)
        );

      return (
        matchSearch &&
        matchStatus &&
        Boolean(matchCategory) &&
        matchRequestType &&
        matchDate
      );

    });

  }, [
    moduleApprovals,
    effectiveSearch,
    statusFilter,
    categoryFilter,
    fixedCategory,
    requestTypeFilter,
    fromDate,
    toDate,
    invalidDateRange
  ]);

  // ==========================================================
  // PAGINATION
  // ==========================================================

  const totalPages = Math.max(
    1,
    Math.ceil(
      filteredApprovals.length / PAGE_SIZE
    )
  );

  const activePage = Math.min(
    currentPage,
    totalPages
  );

  const paginatedData = useMemo(() => {

    const start =
      (activePage - 1) * PAGE_SIZE;

    return filteredApprovals.slice(
      start,
      start + PAGE_SIZE
    );

  }, [filteredApprovals, activePage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    effectiveSearch,
    categoryFilter,
    statusFilter,
    requestTypeFilter,
    fromDate,
    toDate
  ]);

  useEffect(() => {

    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }

  }, [currentPage, totalPages]);

  // ==========================================================
  // REQUEST DETAILS
  // ==========================================================

  const selectedRequest = moduleApprovals.find(
    item => sameId(item.id, selectedRequestId)
  ) || null;

  useEffect(() => {

    if (
      isDetailsOpen &&
      !selectedRequest
    ) {
      setIsDetailsOpen(false);
      setSelectedRequestId(null);
    }

  }, [selectedRequest, isDetailsOpen]);

  const openRequestDetails = item => {

    setSelectedRequestId(item.id);

    setIsDetailsOpen(true);

  };

  const closeRequestDetails = () => {

    if (
      selectedRequestId &&
      processingRef.current.has(
        String(selectedRequestId)
      )
    ) {
      return;
    }

    setIsDetailsOpen(false);

    setSelectedRequestId(null);

  };

  // ==========================================================
  // APPROVAL DECISION
  // ==========================================================

  const handleDecision = async (
    id,
    decision,
    comment = ''
  ) => {

    const request = moduleApprovals.find(
      item => sameId(item.id, id)
    );

    if (!request) {
      throw new Error(
        'Request is unavailable.'
      );
    }

    const normalizedDecision =
      normalize(decision);

    const cleanComment =
      String(comment || '').trim();

    if (
      normalizedDecision === 'rejected' &&
      !cleanComment
    ) {
      throw new Error(
        'A rejection reason is required.'
      );
    }

    const lockKey = String(id);

    if (
      processingRef.current.has(lockKey)
    ) {
      throw new Error(
        'This request is already being processed.'
      );
    }

    processingRef.current.add(lockKey);

    setProcessingIds(previous => [

      ...previous,

      lockKey

    ]);

    try {

      if (typeof decideApproval === 'function' && approvals.length > 0) {
        await decideApproval(
          id,
          normalizedDecision,
          cleanComment
        );
      } else {
        // Local state update for dummy items
        setLocalDummyOverrides(prev => ({
          ...prev,
          [id]: {
            status: normalizedDecision,
            teamLeadApproval: normalizedDecision,
            hrApproval: normalizedDecision,
            comments: cleanComment ? [cleanComment] : []
          }
        }));
      }

      triggerToast?.(
        `Request ${normalizedDecision}.`,
        normalizedDecision === 'approved' ? 'good' : 'warn'
      );

      if (mountedRef.current) {

        setIsDetailsOpen(false);

        setSelectedRequestId(null);

      }

    } finally {

      processingRef.current.delete(lockKey);

      if (mountedRef.current) {

        setProcessingIds(previous =>
          previous.filter(
            itemId => itemId !== lockKey
          )
        );

      }

    }

  };

  // ==========================================================
  // RESET FILTERS
  // ==========================================================

  const resetFilters = () => {

    setSearchTerm('');

    setStatusFilter('all');

    setCategoryFilter('All');
    setRequestTypeFilter('');
    setFromDate('');
    setToDate('');

    setCurrentPage(1);

    setGlobalSearchTerm?.('');

  };

  

  // ==========================================================
  // MODULE UI
  // ==========================================================

  return (

    <div className="space-y-4">

      {/* KPI CARDS */}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">

        {cards.map(card => {

          const Icon = card.icon;

          const active =
            statusFilter === card.key;

          return (

            <button
              key={card.key}
              type="button"
              aria-pressed={active}
              onClick={() => {

                setStatusFilter(card.key);

                setCurrentPage(1);

              }}
              className={`
                glass-card kpi-card
                !min-h-[72px] !p-2.5 !rounded-xl
                flex flex-col justify-between
                text-left cursor-pointer transition
                ${active ? card.activeBorder : ''}
              `}
            >

              <div className="flex items-start justify-between gap-2">

                <span className={`
                  text-[9.5px] font-semibold
                  uppercase tracking-wider
                  ${card.key === 'all'
                    ? 'text-muted'
                    : card.color}
                `}>

                  {card.label}

                </span>

                <Icon
                  size={14}
                  className={`${card.color} shrink-0`}
                />

              </div>

              <div className={`
                text-base font-display
                font-bold leading-none mt-1
                ${card.color}
              `}>

                {card.value}

              </div>

            </button>

          );

        })}

      </div>

      {/* FILTER TOOLBAR */}

      <section className="glass-card !p-3.5 !rounded-xl space-y-3">

        <div className="flex items-center justify-between gap-2.5 pb-2.5 border-b border-line/60">

          <h2 className="flex items-center gap-1.5 text-xs font-semibold text-ink">

            <Filter className="h-3.5 w-3.5 text-accent"/>

            Request Filters

          </h2>

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex h-8 items-center rounded-lg border border-line bg-surface2 px-2.5 text-[11.5px] font-semibold text-muted hover:text-accent"
          >
            Reset Filters
          </button>

        </div>

        <div className={
          fixedCategory
            ? 'grid grid-cols-1 gap-2.5 md:grid-cols-2'
            : 'grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]'
        }>

          <label className="min-w-0 space-y-1.5">

            <span className="block text-[11px] font-semibold text-muted">
              Search Requests
            </span>

            <div className="relative">

              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"/>

              <input
                type="search"
                value={searchTerm}
                aria-label="Search approval requests"
                placeholder="Search employee, ID or request type"
                onChange={event => {
                  setSearchTerm(event.target.value);
                  setCurrentPage(1);
                }}
                className="h-9 w-full min-w-0 rounded-xl border border-line bg-surface2 pl-8 pr-3 text-[12px] text-ink placeholder:text-muted outline-none focus:border-accent"
              />

            </div>

          </label>

          {!fixedCategory && (

            <label className="min-w-0 space-y-1.5">

              <span className="block text-[11px] font-semibold text-muted">
                Category
              </span>

              <select
                value={categoryFilter}
                onChange={event => {
                  setCategoryFilter(event.target.value);
                  setRequestTypeFilter('');
                  setCurrentPage(1);
                }}
                className="h-9 w-full rounded-xl border border-line bg-surface2 px-2.5 text-[12px] text-ink outline-none focus:border-accent"
              >

                {CATEGORIES.map(category => (
                  <option key={category} value={category}>
                    {category === 'All'
                      ? 'All Categories'
                      : category}
                  </option>
                ))}

              </select>

            </label>

          )}

          <label className="min-w-0 space-y-1.5">

            <span className="block text-[11px] font-semibold text-muted">
              Status
            </span>

            <select
              value={statusFilter}
              onChange={event => {
                setStatusFilter(event.target.value);
                setCurrentPage(1);
              }}
              className="h-9 w-full rounded-xl border border-line bg-surface2 px-2.5 text-[12px] text-ink outline-none focus:border-accent"
            >

              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>

            </select>

          </label>

        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">

          <label className="min-w-0 space-y-1.5">

            <span className="block text-[11px] font-semibold text-muted">
              Request Type
            </span>

            <select
              value={requestTypeFilter}
              onChange={event => {
                setRequestTypeFilter(event.target.value);
                setCurrentPage(1);
              }}
              className="h-9 w-full rounded-xl border border-line bg-surface2 px-2.5 text-[12px] text-ink outline-none focus:border-accent"
            >

              <option value="">All Request Types</option>

              {requestTypeOptions.map(type => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}

            </select>

          </label>

          <label className="min-w-0 space-y-1.5">

            <span className="block text-[11px] font-semibold text-muted">
              From Date
            </span>

            <input
              type="date"
              value={fromDate}
              max={toDate || undefined}
              onChange={event => {
                setFromDate(event.target.value);
                setCurrentPage(1);
              }}
              style={{ colorScheme: 'dark' }}
              className="h-9 w-full rounded-xl border border-line bg-surface2 px-2.5 text-[12px] text-ink outline-none focus:border-accent"
            />

          </label>

          <label className="min-w-0 space-y-1.5">

            <span className="block text-[11px] font-semibold text-muted">
              To Date
            </span>

            <input
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={event => {
                setToDate(event.target.value);
                setCurrentPage(1);
              }}
              style={{ colorScheme: 'dark' }}
              className="h-9 w-full rounded-xl border border-line bg-surface2 px-2.5 text-[12px] text-ink outline-none focus:border-accent"
            />

          </label>

        </div>

        {invalidDateRange && (
          <p role="alert" className="text-[11px] text-bad">
            From Date cannot be after To Date.
          </p>
        )}

      </section>
{/* REQUEST LIST */}

      <div className="glass-card !p-3.5 !rounded-xl space-y-2.5">

        <div className="
          flex flex-wrap items-center
          justify-between gap-2 pb-2.5
          border-b border-line/60
        ">

          <h3 className="
            font-display font-semibold
            text-sm text-ink
          ">

            {statusFilter === 'all'

              ? 'All Request Log'

              : statusFilter === 'pending'

                ? 'Pending Approval Queue'

                : `${statusFilter} Requests`}

          </h3>

          <span className="text-[11px] text-muted">

            Found{' '}

            <strong className="text-ink">

              {filteredApprovals.length}

            </strong>

            {' '}matching requests

          </span>

        </div>

        {/* EMPTY STATE */}

        {paginatedData.length === 0 ? (

          <div className="
            p-10 text-center
            text-muted text-xs space-y-2
          ">

            <AlertCircle className="
              w-7 h-7 mx-auto
              text-muted/60
            "/>

            <p>

              {config?.emptyMessage ||
                'No requests found matching your filter criteria.'}

            </p>

            <button
              type="button"
              onClick={resetFilters}
              className="
                text-accent underline
                font-semibold text-[11.5px]
              "
            >

              Reset all filters

            </button>

          </div>

        ) : (

          <div className="space-y-2.5">

            {paginatedData.map(item => {

              const CategoryIcon =
                CATEGORY_ICONS[item.category] ||
                FileCheck;

              const isProcessing =
                processingIds.includes(
                  String(item.id)
                );

              const canReview =
                canReviewRequest(item);

              const comments =
                getComments(item);

              return (

                <div
                  key={item.id}
                  className="
                    p-3 rounded-xl
                    bg-surface2/40
                    border border-line/50
                    hover:border-accent/40
                    transition flex flex-col
                    lg:flex-row lg:items-center
                    justify-between gap-3
                  "
                >

                  {/* EMPLOYEE AND REQUEST DETAILS */}

                  <div className="
                    flex items-start gap-2.5
                    min-w-0 flex-1
                  ">

                    <Avatar
                      name={
                        item.employeeName ||
                        'Employee'
                      }
                      size="sm"
                    />

                    <div className="min-w-0 flex-1">

                      <div className="
                        flex items-center
                        gap-2 flex-wrap
                      ">

                        <span className="
                          font-semibold text-ink text-[13px]
                        ">

                          {item.employeeName ||
                            'Employee'}

                        </span>

                        <span className="
                          text-[10px] text-muted
                          font-data px-1.5 py-0.5
                          rounded bg-surface
                          border border-line/60
                        ">

                          {item.employeeId || 'N/A'}

                        </span>

                        <span className="
                          inline-flex items-center
                          gap-1 text-[11px]
                          text-accent font-medium
                        ">

                          <CategoryIcon className="
                            w-3 h-3 text-accent
                          "/>

                          {item.category}

                        </span>

                        <StatusBadge
                          status={getStatus(item)}
                        />

                      </div>

                      <div className="
                        text-[11.5px] font-semibold
                        text-ink mt-1
                      ">

                        {item.requestType ||
                          item.category}

                        {Number(item.totalDays) > 0 && (

                          <span className="
                            text-muted
                            font-normal ml-1
                          ">

                            ({item.totalDays}{' '}

                            {Number(item.totalDays) === 1
                              ? 'day'
                              : 'days'})

                          </span>

                        )}

                      </div>

                      {/* REQUEST REASON */}

                      <p className="
                        text-[11.5px] text-muted
                        mt-0.5 leading-snug
                        line-clamp-1 break-words
                      ">

                        {item.reason ||
                          'No description provided.'}

                      </p>

                      {/* REQUEST META */}

                      <div className="
                        text-[10.5px] text-muted/80
                        mt-1 flex flex-wrap
                        items-center gap-2
                      ">

                        <span>

                          Requested on{' '}

                          {item.requestDate

                            ? formatDate(
                                item.requestDate
                              )

                            : 'N/A'}

                        </span>

                        {comments.length > 0 && (

                          <span className="
                            text-accent font-medium
                          ">

                            {'\u00B7 '}

                            {comments.length}{' '}

                            comment(s)

                          </span>

                        )}

                      </div>

                    </div>

                  </div>

                  {/* REQUEST ACTIONS */}

                  <div className="
                    flex flex-wrap items-center
                    justify-end gap-1.5 shrink-0
                    self-end lg:self-center
                  ">

                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() =>
                        openRequestDetails(item)
                      }
                      className="
                        inline-flex h-8 px-2.5 rounded-lg
                        bg-surface2 border border-line
                        text-ink hover:border-accent
                        text-[11px] font-semibold
                        items-center gap-1
                        transition
                      "
                    >

                      <Eye className="
                        w-3 h-3 text-accent
                      "/>

                      Details

                    </button>

                    {canReview && (

                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() =>
                          openRequestDetails(item)
                        }
                        className="
                          inline-flex h-8 px-3 rounded-lg
                          bg-accent text-on-accent
                          hover:brightness-105
                          text-[11px] font-bold
                          items-center gap-1
                          transition shadow-sm
                        "
                      >

                        {isProcessing ? (

                          <LoaderCircle className="
                            w-3 h-3 animate-spin
                          "/>

                        ) : (

                          <CheckCircle className="
                            w-3 h-3
                          "/>

                        )}

                        {isProcessing
                          ? 'Saving...'
                          : 'Review'}

                      </button>

                    )}

                  </div>

                </div>

              );

            })}

          </div>

        )}

        {/* PAGINATION */}

        <Pagination

          currentPage={activePage}

          totalPages={totalPages}

          totalItems={filteredApprovals.length}

          pageSize={PAGE_SIZE}

          onPageChange={page => {

            const nextPage =
              Number(page) || 1;

            setCurrentPage(

              Math.min(
                totalPages,
                Math.max(1, nextPage)
              )

            );

          }}

        />

      </div>

      {/* REQUEST DETAILS MODAL */}

      {isDetailsOpen && selectedRequest && (

        <RequestDetailsModal

          key={String(selectedRequest.id)}

          isOpen={true}

          request={selectedRequest}

          onClose={closeRequestDetails}

          onApprove={(id, comment) =>
            handleDecision(
              id,
              'approved',
              comment
            )
          }

          onReject={(id, comment) =>
            handleDecision(
              id,
              'rejected',
              comment
            )
          }

          requireComment={true}

          readOnly={
            !canReviewRequest(selectedRequest)
          }

        />

      )}

    </div>

  );

};

// ============================================================
// ACCOUNT AND MODULE ISOLATION
// ============================================================

export const Approvals = ({
  fixedCategory = null
}) => {

  const { currentUser } = useTeamLead();

  const accountKey =
    userIdOf(currentUser) || 'unknown';

  return (

    <ApprovalWorkspace

      key={`${accountKey}:${fixedCategory || 'all'}`}

      fixedCategory={fixedCategory}

    />

  );

};

// ============================================================
// DEDICATED MODULE EXPORTS
// ============================================================

export const AttendanceRegularization = () => (

  <Approvals
    fixedCategory="Attendance Regularization"
  />

);

export const TimesheetApproval = () => (

  <Approvals
    fixedCategory="Timesheet Approval"
  />

);

export default Approvals;
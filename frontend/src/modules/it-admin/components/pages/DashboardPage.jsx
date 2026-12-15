import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Laptop,
  Headphones,
  Users,
  RefreshCw,
  ShieldAlert,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { subscribeLiveSync } from '../../../../services/liveSync.js';
import {
  fetchItAdminOperationalData,
  computeItDashboardKpis,
  normalizeAssetStatus,
} from '../../services/itAdminDataService.js';
import { ItErrorState, ItStatusBadge } from '../shared/ItUi';
import { Card } from '../shared/Card';
import { Button } from '../shared/Button';
import { StatusPill } from '../shared/StatusPill';
import { Avatar } from '../shared/Avatar';
import { EmptyState } from '../shared/EmptyState';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { MetricStrip } from '../shared/MetricStrip';
import { LineChart, BarChart, DonutChart } from '../shared/SVGChart';

import {
  IconUsers,
  IconLaptop,
  IconShare,
  IconHeadphones,
  IconPackage,
  IconShield,
  IconChart,
  IconArrowRight,
  IconClock,
  IconCheck
} from '../shared/Icons';

// ============================================================
// CONFIGURATION
// ============================================================

const TIME_ZONE = 'Asia/Kolkata';
const DAY_MS = 86400000;

const CHART_COLORS = [
  '#0f766e',
  '#2563eb',
  '#0284c7',
  '#10b981',
  '#f59e0b',
  '#e11d48',
  '#64748b'
];

const PRIORITY_ORDER = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3
};

const normalize = value =>
  String(value ?? '').trim().toLowerCase();

const number = value => {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
};

const percentage = (value, total) =>
  total > 0 ? Math.round((value / total) * 100) : 0;

function parseDate(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  let text = String(value).trim();

  text = text.replace(/\bIST\b/gi, 'GMT+0530');

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    text += 'T00:00:00+05:30';
  } else if (/^\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}$/.test(text)) {
    text += ' 00:00:00 GMT+0530';
  }

  const parsed = Date.parse(text);

  return Number.isFinite(parsed) ? parsed : null;
}

function firstValidDate(...values) {
  for (const value of values) {
    const parsed = parseDate(value);

    if (parsed !== null) return parsed;
  }

  return null;
}

function dateKey(value = Date.now()) {
  const timestamp = parseDate(value);

  if (timestamp === null) return '';

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(timestamp));

  const get = type =>
    parts.find(part => part.type === type)?.value;

  return `${get('year')}-${get('month')}-${get('day')}`;
}

function addDays(key, days) {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function shortDate(key) {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short'
  });
}

function daysUntil(value, today) {
  const key = dateKey(value);

  if (!key) return null;

  return Math.round(
    (
      Date.parse(`${key}T00:00:00Z`) -
      Date.parse(`${today}T00:00:00Z`)
    ) / DAY_MS
  );
}

function isResolved(ticket) {
  return ['resolved', 'closed'].includes(
    normalize(ticket.status)
  );
}

function isPendingTicket(ticket) {
  return !isResolved(ticket);
}

function isBreached(ticket) {
  if (normalize(ticket.status) === 'breached sla') {
    return true;
  }

  const elapsed = Number(ticket.slaElapsedHours);
  const target = Number(ticket.slaHours);

  return (
    ticket.slaElapsedHours !== null &&
    ticket.slaElapsedHours !== undefined &&
    ticket.slaElapsedHours !== '' &&
    Number.isFinite(elapsed) &&
    Number.isFinite(target) &&
    target > 0 &&
    elapsed > target
  );
}

function ticketCreatedAt(ticket) {
  return firstValidDate(
    ticket.createdAtISO,
    ticket.createdAt,
    ticket.createdDate
  );
}

function ticketResolvedAt(ticket) {
  if (!isResolved(ticket)) return null;

  const explicitDate = firstValidDate(
    ticket.resolvedAtISO,
    ticket.resolvedAt,
    ticket.resolvedDate,
    ticket.closedAt
  );

  if (explicitDate !== null) return explicitDate;

  const created = ticketCreatedAt(ticket);
  const elapsed = Number(ticket.slaElapsedHours);

  if (
    created !== null &&
    ticket.slaElapsedHours !== null &&
    ticket.slaElapsedHours !== undefined &&
    ticket.slaElapsedHours !== '' &&
    Number.isFinite(elapsed) &&
    elapsed >= 0
  ) {
    return created + elapsed * 3600000;
  }

  return null;
}

function eventTimestamp(event) {
  return firstValidDate(
    event.createdAt,
    event.timestamp,
    event.time
  );
}

function requestTimestamp(request) {
  return firstValidDate(
    request.requestedDate,
    request.createdAt,
    request.time
  );
}

function isOpenAlert(event) {
  return normalize(event.category) === 'alerts' &&
    !event.acknowledged;
}

function groupCounts(records, getter) {
  const groups = new Map();

  records.forEach(record => {
    const label = getter(record) || 'Unspecified';

    groups.set(label, (groups.get(label) || 0) + 1);
  });

  return [...groups.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label, value], index) => ({
      label,
      value,
      color: CHART_COLORS[index % CHART_COLORS.length]
    }));
}

// ============================================================
// REUSABLE DASHBOARD COMPONENTS
// ============================================================

function SectionHeading({ title, description, action }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
      <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
        <h2 className="font-display font-semibold text-[15px] text-ink">
          {title}
        </h2>
        {description && (
          <span className="text-[12px] text-muted">
            {description}
          </span>
        )}
      </div>
      {action}
    </div>
  );
}

function ViewAllButton({ onClick, children = 'View all' }) {
  return (
    <Button variant="ghost" size="sm" onClick={onClick} className="!h-7 !px-2 text-[12px] text-accent hover:text-accent">
      {children}
      <IconArrowRight className="w-3.5 h-3.5" />
    </Button>
  );
}

// ============================================================
// MAIN DASHBOARD
// ============================================================

export function DashboardPage() {
  const {
    currentUser,
    users = [],
    assets = [],
    tickets = [],
    software = [],
    events = [],
    pendingRequests = [],
    activeSessions = [],
    approveAccessRequest,
    rejectAccessRequest,
    markLicenceRenewed,
    acknowledgeAlert,
    navigate,
    setActiveDrawer,
    setDrawerPayload,
    hasPermission
  } = useStore();

  const [liveData, setLiveData] = useState(null);
  const [kpiLoading, setKpiLoading] = useState(true);
  const [kpiRefreshing, setKpiRefreshing] = useState(false);
  const [syncError, setSyncError] = useState('');

  const liveDataRef = useRef(null);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const abortControllerRef = useRef(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    liveDataRef.current = liveData;
  }, [liveData]);

  const loadOperationalKpis = useCallback(async ({ silent = false, manual = false } = {}) => {
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    const seq = ++requestSeqRef.current;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const hasExistingData = liveDataRef.current !== null;
    if (!hasExistingData && !silent) {
      setKpiLoading(true);
    } else if (hasExistingData || manual) {
      setKpiRefreshing(true);
    }

    if (manual) {
      setSyncError('');
    }

    try {
      const next = await fetchItAdminOperationalData({ signal: controller.signal });
      if (!mountedRef.current || controller.signal.aborted || seq !== requestSeqRef.current) {
        return;
      }

      const erroredSets = [
        ['IT Assets', next.assets],
        ['Support Tickets', next.tickets],
        ['Employees', next.employees],
        ['Attendance', next.attendance],
        ['Leaves', next.leaves],
      ].filter(([, ds]) => ds?.status === 'error');

      if (manual && erroredSets.length > 0) {
        setSyncError(
          erroredSets.map(([name, ds]) => `${name}: ${ds.error}`).join(' | ')
        );
      } else if (erroredSets.length === 0) {
        setSyncError('');
      }

      setLiveData((prev) => {
        if (!prev) return next;

        const preserveIfFailed = (key) => {
          const prevDs = prev[key];
          const nextDs = next[key];
          if (
            nextDs?.status === 'error' &&
            prevDs?.status === 'ok' &&
            Array.isArray(prevDs.data) &&
            prevDs.data.length > 0
          ) {
            return prevDs;
          }
          return nextDs;
        };

        const merged = {
          ...next,
          assets: preserveIfFailed('assets'),
          software: preserveIfFailed('software'),
          tickets: preserveIfFailed('tickets'),
          employees: preserveIfFailed('employees'),
          departments: preserveIfFailed('departments'),
          attendance: preserveIfFailed('attendance'),
          leaves: preserveIfFailed('leaves'),
          holidays: preserveIfFailed('holidays'),
          auditLogs: preserveIfFailed('auditLogs'),
          leaveBalances: next.leaveBalances ?? prev.leaveBalances,
          permissions: next.permissions ?? prev.permissions,
        };

        try {
          const fingerprint = (d) =>
            JSON.stringify({
              isBackend: d.isBackend,
              assets: d.assets,
              tickets: d.tickets,
              employees: d.employees,
              attendance: d.attendance,
              leaves: d.leaves,
              holidays: d.holidays,
            });
          if (fingerprint(prev) === fingerprint(merged)) {
            return prev;
          }
        } catch {
          // Proceed with merged snapshot
        }

        return merged;
      });
    } catch (err) {
      if (!mountedRef.current || controller.signal.aborted || err?.name === 'AbortError') {
        return;
      }
      if (manual || !liveDataRef.current) {
        setSyncError(err?.message || 'Unable to synchronize IT Administration KPIs.');
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (seq === requestSeqRef.current) {
        inFlightRef.current = false;
        if (mountedRef.current) {
          setKpiLoading(false);
          setKpiRefreshing(false);
        }
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    loadOperationalKpis({ silent: false, manual: false });
    const unsub = subscribeLiveSync(
      ['it_assets', 'tickets', 'employees', 'attendance', 'leaves', 'holidays', 'audit'],
      () => loadOperationalKpis({ silent: true, manual: false }),
      { pollIntervalMs: 0, triggerOnFocus: false, debounceMs: 500 }
    );
    return () => {
      mountedRef.current = false;
      inFlightRef.current = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      unsub();
    };
  }, [loadOperationalKpis]);

  const canRead = module => hasPermission(module, 'read');
  const canWrite = module => hasPermission(module, 'write');
  const canUpdate = module => hasPermission(module, 'update');

  const canReadUsers = canRead('User Profiles');
  const canReadAssets = canRead('Assets');
  const canReadTickets = canRead('Helpdesk');
  const canReadSoftware = canRead('Software');
  const canReadSecurity = canRead('Security');
  const canReadReports = canRead('Reports');

  const [trendPeriod, setTrendPeriod] = useState(7);
  const [today, setToday] = useState(() => dateKey());
  const [confirmation, setConfirmation] = useState(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = dateKey();
      setToday((prev) => (prev === next ? prev : next));
    }, 60000);

    return () => window.clearInterval(timer);
  }, []);

  // ==========================================================
  // USER ACCOUNT METRICS
  // ==========================================================

  const activeUsers = users.filter(
    user => normalize(user.status) === 'active'
  ).length;

  const provisioningUsers = users.filter(
    user => normalize(user.status) === 'provisioning'
  ).length;

  // ==========================================================
  // ASSET METRICS
  // ==========================================================

  const assignedAssets = assets.filter(
    asset => normalizeAssetStatus(asset.status) === 'assigned'
  ).length;

  const availableAssets = assets.filter(
    asset => normalizeAssetStatus(asset.status) === 'available'
  ).length;

  const overdueAssets = assets.filter(
    asset => normalizeAssetStatus(asset.status) === 'overdue'
  ).length;

  const upcomingWarranties = assets.filter(asset => {
    const days = daysUntil(asset.warrantyEnd, today);

    return (
      normalize(asset.status) !== 'retired' &&
      days !== null &&
      days >= 0 &&
      days <= 30
    );
  });

  // ==========================================================
  // HELPDESK METRICS
  // ==========================================================

  const unresolvedTickets = tickets.filter(isPendingTicket);
  const resolvedTickets = tickets.filter(isResolved);
  const breachedTickets = unresolvedTickets.filter(isBreached);

  const criticalTickets = unresolvedTickets.filter(
    ticket => normalize(ticket.priority) === 'critical'
  );

  const ticketResolutionRate = tickets.length
    ? `${percentage(resolvedTickets.length, tickets.length)}%`
    : '—';

  // ==========================================================
  // ACCESS MANAGEMENT METRICS
  // ==========================================================

  const pendingAccessRequests = pendingRequests
    .filter(request => normalize(request.status) === 'pending')
    .sort((a, b) =>
      (requestTimestamp(b) ?? 0) -
      (requestTimestamp(a) ?? 0)
    );

  const approvedAccessRequests = pendingRequests.filter(
    request => normalize(request.status) === 'approved'
  ).length;

  // ==========================================================
  // SOFTWARE METRICS
  // ==========================================================

  const totalLicenceSeats = software.reduce(
    (total, licence) => total + number(licence.totalSeats),
    0
  );

  const usedLicenceSeats = software.reduce(
    (total, licence) => total + number(licence.seatsUsed),
    0
  );

  const renewalRecords = software
    .map(licence => ({
      ...licence,
      remainingDays: daysUntil(
        licence.expiryDate || licence.renewalDate,
        today
      )
    }))
    .filter(licence =>
      licence.remainingDays !== null &&
      licence.remainingDays <= 30
    )
    .sort((a, b) => a.remainingDays - b.remainingDays);

  const expiredLicences = renewalRecords.filter(
    licence => licence.remainingDays < 0
  );

  const expiringLicences = renewalRecords.filter(
    licence => licence.remainingDays >= 0
  );

  // ==========================================================
  // SECURITY METRICS
  // ==========================================================

  const activeAlerts = events.filter(isOpenAlert);

  const criticalAlerts = activeAlerts.filter(
    event => normalize(event.severity) === 'critical'
  );

  const failedLogins = events.filter(event =>
    normalize(event.result) === 'failed login' ||
    normalize(event.category) === 'failed'
  );

  const successfulLogins = events.filter(event =>
    normalize(event.category) === 'logins' &&
    normalize(event.result) === 'success'
  );

  const mfaChallenges = events.filter(
    event => normalize(event.result) === 'mfa challenge'
  );

  const blockedEvents = events.filter(
    event => normalize(event.result) === 'blocked / suspicious'
  );

  const adminActivities = events.filter(
    event => normalize(event.category) === 'admin actions'
  );

  const reviewedAlerts = events.filter(
    event =>
      normalize(event.category) === 'alerts' &&
      event.acknowledged
  ).length;

  // ==========================================================
  // RECENT RECORDS
  // ==========================================================

  const recentActivities = useMemo(() => (
    [...events]
      .sort((a, b) =>
        (eventTimestamp(b) ?? 0) -
        (eventTimestamp(a) ?? 0)
      )
      .slice(0, 5)
  ), [events]);

  const priorityTickets = useMemo(() => (
    tickets
      .filter(isPendingTicket)
      .sort((a, b) => {
        const priority =
          (PRIORITY_ORDER[normalize(a.priority)] ?? 99) -
          (PRIORITY_ORDER[normalize(b.priority)] ?? 99);

        return priority ||
          (ticketCreatedAt(b) ?? 0) -
          (ticketCreatedAt(a) ?? 0);
      })
      .slice(0, 5)
  ), [tickets]);

  // ==========================================================
  // DYNAMIC ANALYTICS
  // ==========================================================

  const assetDistributionData = useMemo(
    () => groupCounts(
      assets,
      asset => asset.type || asset.category
    ),
    [assets]
  );

  const userActivityData = useMemo(
    () => groupCounts(
      users.filter(user => normalize(user.status) === 'active'),
      user => user.department
    ),
    [users]
  );

  const securityEventsData = [
    {
      label: 'Login OK',
      value: successfulLogins.length,
      color: 'var(--good)'
    },
    {
      label: 'Failed',
      value: failedLogins.length,
      color: 'var(--bad)'
    },
    {
      label: 'MFA',
      value: mfaChallenges.length,
      color: 'var(--accent)'
    },
    {
      label: 'Blocked',
      value: blockedEvents.length,
      color: 'var(--warn)'
    }
  ];

  const trendData = useMemo(() => {
    const days = Array.from(
      { length: trendPeriod },
      (_, index) => {
        const key = addDays(
          today,
          index - trendPeriod + 1
        );

        return {
          date: key,
          label: shortDate(key),
          opened: 0,
          resolved: 0
        };
      }
    );

    const dailyRecords = new Map(
      days.map(day => [day.date, day])
    );

    tickets.forEach(ticket => {
      const created = ticketCreatedAt(ticket);
      const resolved = ticketResolvedAt(ticket);

      const createdKey = created === null
        ? ''
        : dateKey(created);

      const resolvedKey = resolved === null
        ? ''
        : dateKey(resolved);

      if (dailyRecords.has(createdKey)) {
        dailyRecords.get(createdKey).opened += 1;
      }

      if (dailyRecords.has(resolvedKey)) {
        dailyRecords.get(resolvedKey).resolved += 1;
      }
    });

    return days;
  }, [tickets, today, trendPeriod]);

  const hasTrendData = trendData.some(
    day => day.opened > 0 || day.resolved > 0
  );

  // ==========================================================
  // QUICK ACTIONS
  // ==========================================================

  const openDrawer = drawerId => {
    setDrawerPayload?.(null);
    setActiveDrawer(drawerId);
  };

  const quickActions = [
    {
      id: 'new_user',
      icon: IconUsers,
      label: 'Provision User',
      description: 'Create an employee account',
      allowed: canWrite('User Profiles')
    },
    {
      id: 'register_device',
      icon: IconLaptop,
      label: 'Register Asset',
      description: 'Add hardware to inventory',
      allowed: canWrite('Assets')
    },
    {
      id: 'assign_asset',
      icon: IconShare,
      label: 'Assign Asset',
      description: 'Allocate equipment to an employee',
      allowed:
        canReadAssets &&
        canReadUsers &&
        canUpdate('Assets')
    },
    {
      id: 'new_ticket',
      icon: IconHeadphones,
      label: 'Create Ticket',
      description: 'Register an IT support request',
      allowed:
        canWrite('Helpdesk') &&
        canReadUsers
    },
    {
      id: 'add_licence',
      icon: IconPackage,
      label: 'Add Licence',
      description: 'Register a software subscription',
      allowed: canWrite('Software')
    },
    {
      id: 'audit_report',
      icon: IconChart,
      label: 'Generate Audit Report',
      description: 'Export recorded security activity',
      allowed: canReadReports && canReadSecurity
    }
  ].filter(action => action.allowed);

  // ==========================================================
  // APPROVAL AND RENEWAL CONFIRMATIONS
  // ==========================================================

  const confirmAction = () => {
    if (!confirmation) return;

    const { type, id } = confirmation;

    let result = false;

    if (type === 'approve' && canUpdate('Security')) {
      result = approveAccessRequest(id);
    }

    if (type === 'reject' && canUpdate('Security')) {
      result = rejectAccessRequest(id);
    }

    if (type === 'renew' && canUpdate('Software')) {
      result = markLicenceRenewed(id);
    }

    if (type === 'acknowledge' && canUpdate('Security')) {
      result = acknowledgeAlert(id);
    }

    if (result !== false) {
      setConfirmation(null);
    }
  };

  // ==========================================================
  // 12 ENTERPRISE IT ADMINISTRATION KPI CARDS (POSTGRESQL BACKED)
  // ==========================================================

  const dbKpis = useMemo(
    () =>
      computeItDashboardKpis({
        assets: liveData?.isBackend ? liveData.assets.data : assets,
        tickets: liveData?.isBackend ? liveData.tickets.data : tickets,
        pendingAccessRequests: pendingRequests,
        employees: liveData?.isBackend ? liveData.employees.data : users,
        attendance: liveData?.attendance?.data || [],
        leaves: liveData?.leaves?.data || [],
        holidays: liveData?.holidays?.data || [],
        currentUser,
        todayKey: today,
      }),
    [liveData, assets, tickets, pendingRequests, users, currentUser, today]
  );

  const failedLiveSets = useMemo(() => {
    if (!liveData) return [];
    const pairs = [
      ['IT Assets', liveData.assets],
      ['Support Tickets', liveData.tickets],
      ['Employees', liveData.employees],
      ['Attendance', liveData.attendance],
      ['Leaves', liveData.leaves],
    ];
    return pairs.filter(([, ds]) => ds?.status === 'error');
  }, [liveData]);

  const TONE_VALUE_COLOR = {
    teal: 'text-[#0f766e]',
    emerald: 'text-[#0f766e]',
    blue: 'text-[#0f766e]',
    indigo: 'text-slate-900',
    amber: 'text-amber-600',
    rose: 'text-rose-600',
    slate: 'text-slate-900',
  };

  const TONE_ICON_CHIP = {
    teal: 'bg-teal-50 text-[#0f766e] border-teal-100',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    blue: 'bg-sky-50 text-sky-700 border-sky-100',
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
    rose: 'bg-rose-50 text-rose-600 border-rose-100',
    slate: 'bg-slate-100 text-slate-600 border-slate-200',
  };

  const primaryKpiCards = [
    {
      id: 'total-it-employees',
      title: 'Total IT Employees',
      value: dbKpis.totalItEmployees,
      subtitle: `${dbKpis.totalOrgEmployees} total active org staff`,
      statusLabel: 'Active',
      icon: Users,
      tone: 'teal',
      loading: kpiLoading,
      error: liveData?.employees?.error,
      onClick: () => navigate('accounts'),
    },
    {
      id: 'total-assets',
      title: 'Total IT Assets',
      value: dbKpis.totalAssets,
      subtitle: `${dbKpis.assignedAssets} assigned · ${dbKpis.availableAssets} available`,
      statusLabel: 'Inventory',
      icon: Laptop,
      tone: 'slate',
      loading: kpiLoading,
      error: liveData?.assets?.error,
      onClick: () => navigate('inventory'),
    },
    {
      id: 'active-tickets',
      title: 'Active IT Support Tickets',
      value: dbKpis.activeSupportTickets,
      subtitle: `${breachedTickets.length} SLA breaches · ${criticalTickets.length} critical`,
      statusLabel: dbKpis.activeSupportTickets > 0 ? 'Open' : 'Clear',
      icon: Headphones,
      tone: dbKpis.activeSupportTickets > 0 ? 'teal' : 'emerald',
      loading: kpiLoading,
      error: liveData?.tickets?.error,
      onClick: () => navigate('desk?status=active'),
    },
    {
      id: 'security-alerts',
      title: 'Security Alerts',
      value: activeAlerts.length,
      subtitle: `${criticalAlerts.length} Critical`,
      statusLabel: activeAlerts.length > 0 ? 'Alert' : 'Clear',
      icon: ShieldAlert,
      tone: activeAlerts.length > 0 ? 'rose' : 'emerald',
      loading: false,
      error: '',
      onClick: () => navigate('events'),
    },
  ];

  const compactKpiCards = [
    {
      id: 'assigned-assets',
      title: 'Assigned Assets',
      value: dbKpis.assignedAssets,
      subtitle: dbKpis.totalAssets > 0 ? `${percentage(dbKpis.assignedAssets, dbKpis.totalAssets)}% allocation rate` : 'No assets assigned',
      statusLabel: 'Assigned',
      tone: 'slate',
      loading: kpiLoading,
      error: liveData?.assets?.error,
      onClick: () => navigate('inventory?status=assigned'),
    },
    {
      id: 'available-assets',
      title: 'Available Assets',
      value: dbKpis.availableAssets,
      subtitle: 'Ready in stock for provisioning',
      statusLabel: dbKpis.availableAssets > 0 ? 'Available' : 'Empty Stock',
      tone: dbKpis.availableAssets > 0 ? 'teal' : 'slate',
      loading: kpiLoading,
      error: liveData?.assets?.error,
      onClick: () => navigate('inventory?status=in+stock'),
    },
    {
      id: 'maintenance-assets',
      title: 'Assets Under Maintenance',
      value: dbKpis.maintenanceAssets,
      subtitle: dbKpis.maintenanceAssets > 0 ? 'In repair / servicing queue' : 'Fleet healthy',
      statusLabel: dbKpis.maintenanceAssets > 0 ? 'Maintenance' : 'Healthy',
      tone: dbKpis.maintenanceAssets > 0 ? 'amber' : 'slate',
      loading: kpiLoading,
      error: liveData?.assets?.error,
      onClick: () => navigate('inventory?status=in+repair'),
    },
    {
      id: 'pending-requests',
      title: 'Pending IT Requests',
      value: dbKpis.pendingItRequests,
      subtitle: `${dbKpis.pendingAccessCount} access · open support queue`,
      statusLabel: dbKpis.pendingItRequests > 0 ? 'Pending' : 'Up to date',
      tone: dbKpis.pendingItRequests > 0 ? 'amber' : 'slate',
      loading: kpiLoading,
      error: liveData?.tickets?.error,
      onClick: () => navigate('access'),
    },
    {
      id: 'resolved-tickets',
      title: 'Resolved Support Tickets',
      value: dbKpis.resolvedSupportTickets,
      subtitle: dbKpis.ticketResolutionRate !== null ? `${dbKpis.ticketResolutionRate}% resolution rate` : 'No tickets logged yet',
      delta: dbKpis.ticketTrendDelta,
      tone: 'teal',
      loading: kpiLoading,
      error: liveData?.tickets?.error,
      onClick: () => navigate('desk?status=resolved'),
    },
    {
      id: 'present-today',
      title: 'Present Today',
      value: dbKpis.presentToday,
      subtitle: dbKpis.hasOrgAttendanceScope
        ? `Checked in (${dbKpis.scopedEmployeeCount} org staff)`
        : 'Accessible scope (own attendance)',
      statusLabel: dbKpis.presentToday > 0 ? 'Present' : 'Not Punched',
      tone: dbKpis.presentToday > 0 ? 'teal' : 'slate',
      loading: kpiLoading,
      error: liveData?.attendance?.error,
      onClick: () => navigate('attendance'),
    },
    {
      id: 'absent-today',
      title: 'Absent Today',
      value: dbKpis.absentToday,
      subtitle: dbKpis.isHolidayToday
        ? 'Public Holiday'
        : dbKpis.isWeekendToday
        ? 'Weekend'
        : dbKpis.hasOrgAttendanceScope
        ? 'No punch-in & not on leave'
        : 'Accessible scope (own status)',
      statusLabel: dbKpis.absentToday > 0 ? 'Absent' : 'Zero Absences',
      tone: dbKpis.absentToday > 0 ? 'rose' : 'slate',
      loading: kpiLoading,
      error: liveData?.attendance?.error,
      onClick: () => navigate('attendance'),
    },
    {
      id: 'employees-on-leave',
      title: 'Employees on Leave',
      value: dbKpis.employeesOnLeave,
      subtitle: `Approved leave covering ${today}`,
      statusLabel: dbKpis.employeesOnLeave > 0 ? 'On Leave' : 'None Today',
      tone: dbKpis.employeesOnLeave > 0 ? 'amber' : 'slate',
      loading: kpiLoading,
      error: liveData?.leaves?.error,
      onClick: () => navigate('leaves?tab=current'),
    },
    {
      id: 'pending-leave-requests',
      title: 'Pending Leave Requests',
      value: dbKpis.pendingLeaveRequests,
      subtitle: dbKpis.hasOrgAttendanceScope ? 'Awaiting leave review' : 'Pending own leave requests',
      statusLabel: dbKpis.pendingLeaveRequests > 0 ? 'Pending' : 'Queue Clear',
      tone: dbKpis.pendingLeaveRequests > 0 ? 'amber' : 'slate',
      loading: kpiLoading,
      error: liveData?.leaves?.error,
      onClick: () => navigate('leaves?tab=pending'),
    },
    {
      id: 'software-licences',
      title: 'Software Licences',
      value: software.length,
      subtitle: `${usedLicenceSeats} / ${totalLicenceSeats} Seats Used`,
      tone: 'slate',
      loading: false,
      error: '',
      onClick: () => navigate('licences'),
    },
    {
      id: 'renewals-due',
      title: 'Renewals Due (30d)',
      value: renewalRecords.length,
      subtitle: `${expiredLicences.length} Expired`,
      tone: renewalRecords.length > 0 ? 'amber' : 'teal',
      loading: false,
      error: '',
      onClick: () => navigate('licences'),
    },
    {
      id: 'admin-activities',
      title: 'Admin Activities',
      value: adminActivities.length,
      subtitle: `${events.length} Total Events`,
      tone: 'slate',
      loading: false,
      error: '',
      onClick: () => navigate('events'),
    },
  ];

  const attentionItems = [
    canReadSecurity && activeAlerts.length > 0 && {
      id: 'att-alerts',
      icon: IconShield,
      tone: 'bad',
      title: `${activeAlerts.length} Unacknowledged Security Alerts`,
      detail: `${criticalAlerts.length} critical alerts pending review`,
      actionLabel: 'Review Alerts',
      page: 'events',
    },
    canReadAssets && overdueAssets > 0 && {
      id: 'att-overdue',
      icon: IconLaptop,
      tone: 'warn',
      title: `${overdueAssets} Overdue Asset Returns`,
      detail: 'Assigned equipment return pending',
      actionLabel: 'Manage Returns',
      page: 'allocate',
    },
    canReadTickets && breachedTickets.length > 0 && {
      id: 'att-sla',
      icon: IconHeadphones,
      tone: 'bad',
      title: `${breachedTickets.length} Helpdesk SLA Breaches`,
      detail: 'Unresolved tickets past SLA target',
      actionLabel: 'Open Queue',
      page: 'desk',
    },
    canReadSoftware && expiredLicences.length > 0 && {
      id: 'att-licences',
      icon: IconPackage,
      tone: 'warn',
      title: `${expiredLicences.length} Expired Software Licences`,
      detail: 'Contract renewal review required',
      actionLabel: 'Review Licences',
      page: 'licences',
    },
  ].filter(Boolean);

  // ==========================================================
  // DASHBOARD INTERFACE
  // ==========================================================

  return (
    <div className="flex flex-col gap-6 w-full min-w-0 max-w-full">

      {/* SECTION 1: IT OPERATIONS OVERVIEW + QUICK ACTIONS */}

      <section
        aria-label="IT operations overview"
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4 pt-0.5">
          <div className="min-w-0">
            <h2 className="font-display font-semibold text-[18px] text-slate-900 tracking-tight">
              IT Operations Overview
            </h2>
            <p className="text-[12.5px] text-slate-500 mt-0.5 max-w-xl leading-relaxed">
              Real-time PostgreSQL metrics across IT assets, support tickets, workforce attendance, and leaves.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 xl:max-w-[700px] xl:justify-end">
            {quickActions.map((action, idx) => {
              const Icon = action.icon;
              return (
                <Button
                  key={action.id}
                  variant={idx === 0 ? 'primary' : 'secondary'}
                  size="sm"
                  icon={Icon}
                  title={action.description}
                  onClick={() => openDrawer(action.id)}
                  className={
                    idx === 0
                      ? '!h-9 !px-3.5 !text-[12.5px] !font-medium !rounded-lg !bg-[#0f766e] hover:!bg-[#0d645d] !text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : '!h-9 !px-3 !text-[12.5px] !font-medium !rounded-lg !bg-white hover:!bg-slate-50 !text-slate-700 !border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
                  }
                >
                  {action.label}
                </Button>
              );
            })}

            <button
              type="button"
              disabled={kpiRefreshing || kpiLoading}
              aria-busy={kpiRefreshing}
              onClick={() => loadOperationalKpis({ silent: true, manual: true })}
              className="h-9 min-w-[122px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors shrink-0 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-slate-500 shrink-0 ${kpiRefreshing ? 'animate-spin' : ''}`} />
              <span>{kpiRefreshing ? 'Syncing…' : 'Refresh KPIs'}</span>
            </button>
          </div>
        </div>

        {(syncError || failedLiveSets.length > 0) && (
          <ItErrorState
            title="Some IT Administration feeds failed to load"
            message={
              syncError ||
              failedLiveSets.map(([name, ds]) => `${name}: ${ds.error}`).join(' | ')
            }
            onRetry={() => loadOperationalKpis({ silent: true, manual: true })}
          />
        )}

        {/* FIRST ROW: FOUR PROMINENT ENTERPRISE KPI CARDS */}
        <div className="border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden bg-slate-200 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-px">
          {primaryKpiCards.map((card) => {
            const IconComp = card.icon;
            const valueColor = TONE_VALUE_COLOR[card.tone] || TONE_VALUE_COLOR.slate;
            const iconChip = TONE_ICON_CHIP[card.tone] || TONE_ICON_CHIP.slate;
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.onClick}
                className="group w-full min-h-[116px] text-left bg-white hover:bg-slate-50/80 px-5 py-4 flex flex-col justify-between gap-2.5 transition-colors cursor-pointer min-w-0 focus-visible:outline-2 focus-visible:outline-[#0f766e]"
              >
                <div className="flex items-start justify-between gap-2.5 w-full">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 leading-snug">
                    {card.title}
                  </span>
                  {IconComp && (
                    <span className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${iconChip}`}>
                      <IconComp className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>

                {card.loading ? (
                  <div className="space-y-2 py-0.5">
                    <div className="h-[26px] w-16 rounded bg-slate-100 animate-pulse" />
                    <div className="h-4 w-32 rounded bg-slate-100 animate-pulse" />
                  </div>
                ) : card.error && !card.value ? (
                  <div className="text-xs text-rose-600 font-medium py-1">Error loading KPI</div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 min-h-[26px]">
                      <span className={`font-display text-[26px] font-bold tabular-nums leading-none tracking-tight ${valueColor}`}>
                        {card.value}
                      </span>
                      {card.statusLabel && <ItStatusBadge status={card.statusLabel} />}
                    </div>
                    {card.subtitle && (
                      <div className="text-[12px] text-slate-500 leading-snug min-h-[16px]">
                        {card.subtitle}
                      </div>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </div>

        {/* SECOND ROW: COMPACT HORIZONTAL METRIC LAYOUT FOR REMAINING 12 KPIS */}
        <div className="border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden bg-slate-200 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-px">
          {compactKpiCards.map((card) => {
            const valueColor = TONE_VALUE_COLOR[card.tone] || TONE_VALUE_COLOR.slate;
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.onClick}
                className="w-full h-full min-h-[96px] text-left bg-white hover:bg-slate-50/90 px-4 py-3 flex flex-col justify-between gap-1.5 transition-colors cursor-pointer min-w-0 focus-visible:outline-2 focus-visible:outline-[#0f766e]"
              >
                <span className="text-[11.5px] font-semibold text-slate-600 leading-snug">
                  {card.title}
                </span>

                {card.loading ? (
                  <div className="space-y-1.5 py-0.5">
                    <div className="h-5 w-12 rounded bg-slate-100 animate-pulse" />
                    <div className="h-3.5 w-24 rounded bg-slate-100 animate-pulse" />
                  </div>
                ) : card.error && !card.value ? (
                  <div className="text-[11px] text-rose-600 font-medium">Error loading KPI</div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                      <span className={`font-display text-[20px] font-bold tabular-nums leading-tight ${valueColor}`}>
                        {card.value}
                      </span>

                      {typeof card.delta === 'number' && !Number.isNaN(card.delta) ? (
                        <span
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10.5px] font-semibold tabular-nums border ${
                            card.delta > 0
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : card.delta < 0
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {card.delta > 0 ? <ArrowUpRight className="w-3 h-3" /> : card.delta < 0 ? <ArrowDownRight className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
                          {card.delta > 0 ? `+${card.delta}%` : `${card.delta}%`}
                        </span>
                      ) : card.statusLabel ? (
                        <ItStatusBadge status={card.statusLabel} />
                      ) : null}
                    </div>

                    {card.subtitle && (
                      <div className="text-[11px] text-slate-500 leading-snug">
                        {card.subtitle}
                      </div>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: REQUIRES ATTENTION */}

      {attentionItems.length > 0 && (
        <section aria-label="Requires attention" className="flex flex-col gap-2">
          <SectionHeading
            title="Requires Attention"
            description="Operational items pending review or follow-up"
          />

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {attentionItems.map(item => {
              const Icon = item.icon;
              const isBad = item.tone === 'bad';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.page)}
                  className={`flex items-start justify-between gap-3 px-3.5 py-3 rounded-[var(--radius)] border border-l-[3px] bg-surface hover:bg-surface2/60 transition-colors text-left cursor-pointer ${
                    isBad
                      ? 'border-line border-l-bad'
                      : 'border-line border-l-warn'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${isBad ? 'text-bad' : 'text-warn'}`} />
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="text-[13px] font-semibold text-ink leading-snug">
                        {item.title}
                      </span>
                      <span className="text-[11.5px] text-muted truncate">
                        {item.detail}
                      </span>
                    </div>
                  </div>
                  <IconArrowRight className="w-3.5 h-3.5 text-muted shrink-0 mt-1" />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 3: ANALYTICS */}

      {(canReadAssets || canReadTickets ||
        canReadUsers || canReadSecurity) && (
        <section className="flex flex-col gap-3">

          <SectionHeading
            title="Analytics & Workload Distribution"
            description="Calculated from live and recorded operational records"
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

            {canReadAssets && (
              <Card
                title="Asset Distribution"
                subText="Hardware inventory by asset category"
                className="dashboard-analytics-card"
                action={
                  <ViewAllButton
                    onClick={() => navigate('inventory')}
                  />
                }
              >
                {assetDistributionData.length ? (
                  <DonutChart
                    data={assetDistributionData}
                    size={146}
                    ariaLabel="Hardware asset category distribution"
                  />
                ) : (
                  <EmptyState
                    icon={IconLaptop}
                    message="No asset records available."
                  />
                )}
              </Card>
            )}

            {canReadTickets && (
              <Card
                title="Helpdesk Ticket Trends"
                subText={`Created vs resolved over the last ${trendPeriod} days`}
                className="dashboard-analytics-card"
                action={
                  <div className="flex items-center gap-2">
                    <select
                      value={trendPeriod}
                      onChange={event =>
                        setTrendPeriod(Number(event.target.value))
                      }
                      aria-label="Ticket trend period"
                      className="it-select !h-7 !text-[11.5px]"
                    >
                      <option value={7}>Last 7 Days</option>
                      <option value={14}>Last 14 Days</option>
                      <option value={30}>Last 30 Days</option>
                    </select>
                    <ViewAllButton onClick={() => navigate('desk')}>
                      Helpdesk
                    </ViewAllButton>
                  </div>
                }
              >
                {hasTrendData ? (
                  <LineChart
                    data={trendData}
                    xKey="label"
                    yKey1="opened"
                    yKey2="resolved"
                    y1Label="Created Tickets"
                    y2Label="Resolved Tickets"
                    height={175}
                  />
                ) : (
                  <EmptyState
                    icon={IconChart}
                    message="No recorded ticket creation or resolution dates in this period."
                  />
                )}

                <p className="text-[11px] text-muted">
                  Resolution dates use recorded timestamps or elapsed SLA hours when timestamps are unavailable.
                </p>
              </Card>
            )}

            {canReadSecurity && (
              <Card
                title="Security Events Breakdown"
                subText="Recorded authentication results"
                className="dashboard-analytics-card"
                action={
                  <ViewAllButton
                    onClick={() => navigate('events')}
                  />
                }
              >
                {events.length ? (
                  <BarChart
                    data={securityEventsData}
                    height={175}
                    ariaLabel="Login and security event results"
                  />
                ) : (
                  <EmptyState
                    icon={IconShield}
                    message="No security activity recorded."
                  />
                )}
              </Card>
            )}

            {canReadUsers && (
              <Card
                title="Active Users by Department"
                subText="Active employee accounts across departments"
                className="dashboard-analytics-card"
                action={
                  <ViewAllButton
                    onClick={() => navigate('accounts')}
                  />
                }
              >
                {userActivityData.length ? (
                  <div className="overflow-x-auto">
                    <div style={{
                      minWidth: Math.max(
                        340,
                        userActivityData.length * 85
                      )
                    }}>
                      <BarChart
                        data={userActivityData}
                        height={175}
                        ariaLabel="Active user accounts by department"
                      />
                    </div>
                  </div>
                ) : (
                  <EmptyState
                    icon={IconUsers}
                    message="No active employee accounts available."
                  />
                )}
              </Card>
            )}

          </div>
        </section>
      )}

      {/* SECTION 4: OPERATIONS AND RECENT ACTIVITY */}

      <section className="flex flex-col gap-3">

        <SectionHeading title="Operations & Recent Activity" />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

          {/* PRIORITY SUPPORT TICKETS */}

          {canReadTickets && (
            <Card
              className="lg:col-span-2"
              noPadding
              title="Priority Support Tickets"
              subText={`${criticalTickets.length} unresolved critical tickets`}
              action={
                <ViewAllButton
                  onClick={() => navigate('desk')}
                />
              }
            >
              {priorityTickets.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr>
                        <th className="px-4 py-2.5">Ticket</th>
                        <th className="px-4 py-2.5">Subject</th>
                        <th className="px-4 py-2.5">Technician</th>
                        <th className="px-4 py-2.5">Priority</th>
                        <th className="px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {priorityTickets.map(ticket => (
                        <tr
                          key={ticket.id}
                          onClick={() => navigate('desk', { ticketId: ticket.id })}
                          className="cursor-pointer"
                        >
                          <td className="px-4 py-2.5 font-data font-semibold text-accent whitespace-nowrap">
                            {ticket.id}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-ink max-w-[360px] truncate">
                            {ticket.title}
                          </td>
                          <td className="px-4 py-2.5 text-muted whitespace-nowrap">
                            {ticket.assignedTo || 'Unassigned'}
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <StatusPill status={ticket.priority} />
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <StatusPill status={ticket.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-4">
                  <EmptyState
                    icon={IconCheck}
                    message="No unresolved support tickets."
                  />
                </div>
              )}
            </Card>
          )}

          {/* RECENT ADMINISTRATIVE AND SECURITY ACTIVITY */}

          {canReadSecurity && (
            <Card
              noPadding
              title="Recent Activities"
              subText="Latest recorded IT and security events"
              action={
                <ViewAllButton
                  onClick={() => navigate('events')}
                />
              }
            >
              {recentActivities.length ? (
                <div className="flex flex-col divide-y divide-line">

                  {recentActivities.map(event => (
                    <button
                      key={event.id}
                      type="button"
                      onClick={() => navigate('events')}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface2 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={event.userName || 'System'}
                          size={28}
                        />

                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="text-[13px] font-medium text-ink truncate">
                            {event.event}
                          </span>

                          <span className="text-[11px] text-muted truncate">
                            {event.userName || 'System'} · {event.category || 'Activity'} · {event.time || event.createdAt || '—'}
                          </span>
                        </div>
                      </div>

                      <StatusPill status={event.result || 'Unknown'} />
                    </button>
                  ))}

                </div>
              ) : (
                <div className="p-4">
                  <EmptyState
                    icon={IconClock}
                    message="No recent activities recorded."
                  />
                </div>
              )}
            </Card>
          )}

          {/* SOFTWARE RENEWAL QUEUE */}

          {canReadSoftware && (
            <Card
              noPadding
              title={`Software Licence Renewals (${renewalRecords.length})`}
              subText="Expired licences and renewals due within 30 days"
              action={
                <ViewAllButton
                  onClick={() => navigate('licences')}
                />
              }
            >
              {renewalRecords.length ? (
                <div className="flex flex-col divide-y divide-line">

                  {renewalRecords.slice(0, 5).map(licence => (
                    <div
                      key={licence.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-surface2/50 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => navigate('licences')}
                        className="flex items-center gap-2.5 min-w-0 text-left hover:text-accent cursor-pointer"
                      >
                        <div className="w-8 h-8 shrink-0 rounded-[var(--radius-sm)] bg-surface2 border border-line flex items-center justify-center text-accent">
                          <IconPackage className="w-4 h-4" />
                        </div>

                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="font-semibold text-[13px] text-ink truncate">
                            {licence.name}
                          </span>

                          <span className="text-[11.5px] text-muted">
                            {licence.expiryDate || licence.renewalDate} · {licence.seatsUsed}/{licence.totalSeats} seats ·{' '}
                            <span
                              className={`font-medium ${
                                licence.remainingDays < 0 ? 'text-bad' : 'text-warn'
                              }`}
                            >
                              {licence.remainingDays < 0
                                ? `Expired ${Math.abs(licence.remainingDays)}d ago`
                                : licence.remainingDays === 0
                                  ? 'Expires today'
                                  : `Due in ${licence.remainingDays}d`}
                            </span>
                          </span>
                        </div>
                      </button>

                      {canUpdate('Software') && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setConfirmation({
                            type: 'renew',
                            id: licence.id,
                            title: 'Renew Software Licence',
                            message: `Record a one-year renewal for ${licence.name}? This updates the local licence record and does not purchase a subscription.`,
                            label: 'Confirm Renewal'
                          })}
                        >
                          Renew
                        </Button>
                      )}
                    </div>
                  ))}

                </div>
              ) : (
                <div className="p-4">
                  <EmptyState
                    icon={IconCheck}
                    message="No expired licences or renewals due within 30 days."
                  />
                </div>
              )}
            </Card>
          )}

        </div>
      </section>

      {/* SECTION 5: SECURITY & AUTHENTICATION OVERVIEW */}

      {canReadSecurity && (
        <section className="flex flex-col gap-2.5">
          <SectionHeading
            title="Security & Authentication Overview"
            description="Recorded authentication and alert review metrics"
            action={
              <ViewAllButton onClick={() => navigate('events')}>
                Security Logs
              </ViewAllButton>
            }
          />

          <MetricStrip
            items={[
              {
                id: 'sec-success',
                label: 'Successful Logins',
                value: successfulLogins.length,
                detail: 'Recorded authentications',
                tone: 'good',
                onClick: () => navigate('events'),
              },
              {
                id: 'sec-failed',
                label: 'Failed Login Attempts',
                value: failedLogins.length,
                detail: `${blockedEvents.length} Blocked / Suspicious`,
                tone: failedLogins.length ? 'bad' : 'default',
                onClick: () => navigate('events'),
              },
              {
                id: 'sec-mfa',
                label: 'MFA Challenges',
                value: mfaChallenges.length,
                detail: 'Authentication challenges',
                tone: 'accent',
                onClick: () => navigate('events'),
              },
              {
                id: 'sec-ack',
                label: 'Acknowledged Alerts',
                value: reviewedAlerts,
                detail: `${activeAlerts.length} Pending Review`,
                tone: activeAlerts.length ? 'warn' : 'good',
                onClick: () => navigate('events'),
              },
            ]}
          />
        </section>
      )}

      {/* CONFIRMATION DIALOG */}

      <ConfirmDialog
        isOpen={Boolean(confirmation)}
        title={confirmation?.title || 'Confirm Action'}
        message={confirmation?.message || ''}
        confirmLabel={confirmation?.label || 'Confirm'}
        onConfirm={confirmAction}
        onCancel={() => setConfirmation(null)}
      />

    </div>
  );
}
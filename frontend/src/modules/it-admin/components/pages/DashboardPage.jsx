import React, { useState, useEffect, useMemo } from 'react';
import { useStore } from '../../context/StoreContext';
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
  'var(--accent)',
  'var(--accent2)',
  'var(--info)',
  'var(--good)',
  'var(--warn)',
  'var(--bad)',
  'var(--muted)'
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
      setToday(dateKey());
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
    asset => normalize(asset.status) === 'assigned'
  ).length;

  const availableAssets = assets.filter(
    asset => normalize(asset.status) === 'in stock'
  ).length;

  const overdueAssets = assets.filter(
    asset => normalize(asset.status) === 'overdue return'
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
  // OVERVIEW KPI CONFIGURATION (DIRECT PAGE REDIRECTS)
  // ==========================================================

  const primaryKPIs = [
    {
      id: 'users',
      permission: 'User Profiles',
      label: 'Total User Accounts',
      value: users.length,
      detail: `${activeUsers} Active · ${provisioningUsers} Provisioning`,
      tone: 'accent',
      icon: IconUsers,
      onClick: () => navigate('accounts'),
    },
    {
      id: 'assets',
      permission: 'Assets',
      label: 'Total IT Assets',
      value: assets.length,
      detail: `${assignedAssets} Assigned · ${availableAssets} Available`,
      tone: 'default',
      icon: IconLaptop,
      onClick: () => navigate('inventory'),
    },
    {
      id: 'tickets',
      permission: 'Helpdesk',
      label: 'Open Support Tickets',
      value: unresolvedTickets.length,
      detail: `${breachedTickets.length} Recorded SLA Breaches`,
      tone: breachedTickets.length ? 'bad' : 'good',
      icon: IconHeadphones,
      onClick: () => navigate('desk'),
    },
    {
      id: 'alerts',
      permission: 'Security',
      label: 'Security Alerts',
      value: activeAlerts.length,
      detail: `${criticalAlerts.length} Critical · Pending Review`,
      tone: activeAlerts.length ? 'bad' : 'good',
      icon: IconShield,
      onClick: () => navigate('events'),
    },
  ].filter(item => canRead(item.permission));

  const secondaryMetrics = [
    {
      id: 'available',
      permission: 'Assets',
      label: 'Available / Assigned',
      value: `${availableAssets} / ${assignedAssets}`,
      detail: `${overdueAssets} Overdue Returns`,
      tone: overdueAssets ? 'warn' : 'default',
      page: 'allocate',
    },
    {
      id: 'requests',
      permission: 'Security',
      label: 'Pending Access Requests',
      value: pendingAccessRequests.length,
      detail: `${approvedAccessRequests} Approved`,
      tone: pendingAccessRequests.length ? 'warn' : 'default',
      page: 'access',
    },
    {
      id: 'licences',
      permission: 'Software',
      label: 'Software Licences',
      value: software.length,
      detail: `${usedLicenceSeats} / ${totalLicenceSeats} Seats Used`,
      tone: 'default',
      page: 'licences',
    },
    {
      id: 'renewals',
      permission: 'Software',
      label: 'Renewals Due',
      value: renewalRecords.length,
      detail: `${expiredLicences.length} Expired · ${expiringLicences.length} Upcoming`,
      tone: renewalRecords.length ? 'warn' : 'good',
      page: 'licences',
    },
    {
      id: 'resolved',
      permission: 'Helpdesk',
      label: 'Resolved Tickets',
      value: resolvedTickets.length,
      detail: `${ticketResolutionRate} Resolution Rate`,
      tone: 'good',
      page: 'desk',
    },
    {
      id: 'sessions',
      permission: 'Security',
      label: 'Active Sessions',
      value: activeSessions.length,
      detail: `${failedLogins.length} Failed Logins`,
      tone: failedLogins.length ? 'warn' : 'default',
      page: 'events',
    },
    {
      id: 'warranties',
      permission: 'Assets',
      label: 'Warranty Expiry (30d)',
      value: upcomingWarranties.length,
      detail: 'Due within 30 days',
      tone: upcomingWarranties.length ? 'warn' : 'default',
      page: 'inventory',
    },
    {
      id: 'activity',
      permission: 'Security',
      label: 'Admin Activities',
      value: adminActivities.length,
      detail: `${events.length} Total Events`,
      tone: 'default',
      page: 'events',
    },
  ].filter(item => canRead(item.permission));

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
        className="flex flex-col gap-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-line">
          <div>
            <h2 className="font-display font-semibold text-[16px] text-ink">
              IT Operations Overview
            </h2>
            <p className="text-[12.5px] text-muted mt-0.5">
              Live operational telemetry across identity, hardware fleet, support desk and security.
            </p>
          </div>

          {quickActions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" aria-label="Quick Actions">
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
                  >
                    {action.label}
                  </Button>
                );
              })}
            </div>
          )}
        </div>

        {primaryKPIs.length || secondaryMetrics.length ? (
          <div className="flex flex-col gap-2.5">
            {primaryKPIs.length > 0 && (
              <MetricStrip
                items={primaryKPIs}
                columnsClass={
                  primaryKPIs.length <= 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : primaryKPIs.length === 3
                      ? 'grid-cols-1 sm:grid-cols-3'
                      : 'grid-cols-2 lg:grid-cols-4'
                }
              />
            )}

            {secondaryMetrics.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 bg-surface border border-line rounded-[var(--radius)] divide-y sm:divide-y-0 sm:divide-x divide-line overflow-hidden">
                {secondaryMetrics.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.page)}
                    className="flex flex-col justify-between gap-0.5 px-3 py-2.5 text-left hover:bg-surface2/70 transition-colors cursor-pointer min-w-0"
                  >
                    <span className="text-[10.5px] font-medium text-muted truncate" title={item.label}>
                      {item.label}
                    </span>
                    <span
                      className={`font-display font-bold text-[15px] tabular-nums truncate ${
                        item.tone === 'bad'
                          ? 'text-bad'
                          : item.tone === 'warn'
                            ? 'text-warn'
                            : item.tone === 'good'
                              ? 'text-good'
                              : 'text-ink'
                      }`}
                    >
                      {item.value}
                    </span>
                    <span className="text-[10.5px] text-muted truncate" title={item.detail}>
                      {item.detail}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <Card>
            <EmptyState
              icon={IconShield}
              message="Your role does not have access to the operational data sources."
            />
          </Card>
        )}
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
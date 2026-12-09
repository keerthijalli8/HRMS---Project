import React from 'react';

const COLOR_MAP = {
  // Accounts
  active: 'var(--good)',
  provisioning: 'var(--info)',
  suspended: 'var(--warn)',
  deactivated: 'var(--bad)',

  // Assets
  'in stock': 'var(--good)',
  assigned: 'var(--info)',
  'in repair': 'var(--warn)',
  retired: 'var(--bad)',
  'overdue return': 'var(--warn)',

  // Tickets
  open: 'var(--info)',
  'in progress': 'var(--accent2)',
  'on hold': 'var(--warn)',
  resolved: 'var(--good)',
  closed: 'var(--good)',
  'breached sla': 'var(--bad)',

  // Priorities
  critical: 'var(--bad)',
  high: 'var(--warn)',
  medium: 'var(--info)',
  low: 'var(--muted)',

  // Alerts & Events
  success: 'var(--good)',
  'failed login': 'var(--warn)',
  'blocked / suspicious': 'var(--bad)',
  'mfa challenge': 'var(--info)',

  // Access requests & general
  approved: 'var(--good)',
  pending: 'var(--warn)',
  'pending renewal': 'var(--warn)',
  rejected: 'var(--bad)',
  expired: 'var(--bad)',
  'expiring soon': 'var(--warn)',
  renewed: 'var(--good)',
  'date not set': 'var(--muted)',
};

export function StatusPill({ status, label, className = '' }) {
  const normKey = String(status || '').trim().toLowerCase();
  const color = COLOR_MAP[normKey] || 'var(--muted)';
  const displayLabel = label || status || '—';

  return (
    <span
      style={{
        color,
        backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)`,
        borderColor: `color-mix(in srgb, ${color} 28%, transparent)`,
      }}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[var(--radius-sm)] border text-[11.5px] font-medium leading-snug shrink-0 capitalize whitespace-nowrap ${className}`}
    >
      <span
        style={{ backgroundColor: color }}
        className="w-1.5 h-1.5 rounded-full shrink-0"
        aria-hidden="true"
      />
      <span>{displayLabel}</span>
    </span>
  );
}

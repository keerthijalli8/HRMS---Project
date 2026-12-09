import React from 'react';
import { Button } from './Button';

export function EmptyState({
  icon: Icon,
  message = 'No records found',
  actionLabel,
  onAction,
  className = '',
}) {
  return (
    <div
      className={`flex flex-col items-start gap-2.5 py-6 px-4 rounded-[var(--radius)] border border-dashed border-line bg-surface2/30 ${className}`}
    >
      {Icon && (
        <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-surface border border-line flex items-center justify-center text-muted">
          <Icon className="w-4 h-4 stroke-[1.8]" />
        </div>
      )}
      <p className="text-[12.5px] text-muted max-w-md leading-relaxed">
        {message}
      </p>
      {actionLabel && onAction && (
        <Button variant="secondary" size="sm" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

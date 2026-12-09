import React from 'react';

export function PageHeader({ description, actions, children, className = '' }) {
  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line ${className}`}
    >
      <div className="min-w-0 flex-1">
        {description && (
          <p className="text-[13px] text-muted leading-snug">{description}</p>
        )}
        {children}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

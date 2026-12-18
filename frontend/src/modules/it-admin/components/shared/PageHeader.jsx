import React from 'react';

export function PageHeader({ description, actions, children, className = '' }) {
  const hasContent = Boolean(description || children);

  if (!hasContent && !actions) return null;

  return (
    <div
      className={`flex flex-wrap items-center justify-end gap-2 ${className}`}
    >
      {hasContent && (
        <div className="min-w-0 flex-1">
          {description && (
            <p className="text-[13px] text-muted leading-snug">{description}</p>
          )}
          {children}
        </div>
      )}
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

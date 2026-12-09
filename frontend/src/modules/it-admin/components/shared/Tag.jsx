import React from 'react';

export function Tag({ children, className = '' }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-[4px] bg-surface2 border border-line text-[11px] font-medium tracking-wide text-muted capitalize shrink-0 whitespace-nowrap ${className}`}
    >
      {children}
    </span>
  );
}

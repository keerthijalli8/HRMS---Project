import React from 'react';

export default function Card({
  title,
  subtitle,
  children,
  headerAction,
  action,
  className = '',
  dataW,
  style = {},
}) {
  const resolvedHeaderAction = headerAction ?? action;

  return (
    <div
      data-w={dataW}
      className={`glass-card ${className}`}
      style={style}
    >
      {(title || subtitle || resolvedHeaderAction) && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line/80">
          <div className="flex flex-col gap-0.5 min-w-0">
            {title && (
              <h2 className="text-[16px] font-display font-semibold text-ink tracking-tight flex items-center gap-2 leading-snug">
                {title}
              </h2>
            )}
            {subtitle && (
              <span className="text-[12px] text-muted font-body leading-normal">
                {subtitle}
              </span>
            )}
          </div>
          {resolvedHeaderAction && (
            <div className="flex items-center gap-2 shrink-0">
              {resolvedHeaderAction}
            </div>
          )}
        </div>
      )}
      <div className="flex flex-col gap-3 min-w-0 flex-1">
        {children}
      </div>
    </div>
  );
}


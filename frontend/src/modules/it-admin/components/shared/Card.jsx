import React from 'react';

export function Card({
  title,
  subText,
  action,
  children,
  className = '',
  id,
  'data-w': dataW,
  style = {},
  onClick,
  ariaLabel,
  noPadding = false,
}) {
  return (
    <section
      id={id}
      data-w={dataW}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? ariaLabel : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 'var(--radius-lg)',
        boxShadow: 'var(--card-shadow)',
        padding: noPadding ? 0 : 'var(--pad)',
        gap: noPadding ? 0 : '14px',
        ...style,
      }}
      className={`flex flex-col min-w-0 max-w-full ${className} ${
        onClick
          ? 'cursor-pointer transition-colors hover:border-[var(--line-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent'
          : ''
      }`}
    >
      {(title || subText || action) && (
        <header
          className={`flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            noPadding ? 'px-4 py-3 border-b border-line' : 'pb-3 border-b border-line'
          }`}
        >
          <div className="flex flex-col min-w-0 gap-0.5">
            {title && (
              <h2 className="font-display font-semibold text-[15px] text-ink leading-snug truncate">
                {title}
              </h2>
            )}
            {subText && (
              <p className="dashboard-section-subtitle text-muted leading-snug">
                {subText}
              </p>
            )}
          </div>
          {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function KpiTile({
  label,
  value,
  delta,
  subtext,
  deltaType = 'good',
  onClick,
  ariaLabel,
  compact = false,
  wrapDetails = false,
}) {
  const deltaColor =
    deltaType === 'good'
      ? 'text-good'
      : deltaType === 'bad'
        ? 'text-bad'
        : deltaType === 'warn'
          ? 'text-warn'
          : 'text-muted';

  const content = (
    <div
      className={`flex flex-col justify-between overflow-hidden min-w-0 rounded-[var(--radius)] border border-line bg-surface px-3.5 py-3 ${
        compact ? 'gap-1' : 'gap-1.5'
      } ${onClick ? 'cursor-pointer hover:border-[var(--line-strong)] hover:bg-surface2 transition-colors' : ''}`}
    >
      <span
        className="text-[11px] uppercase tracking-[0.05em] font-semibold text-muted truncate"
        title={label}
      >
        {label}
      </span>
      <div
        className="font-display font-bold text-[22px] text-ink leading-tight tabular-nums truncate"
        title={String(value)}
      >
        {value}
      </div>
      {(delta || subtext) && (
        <div
          className={`text-[11.5px] flex min-w-0 flex-col items-start text-muted leading-snug ${
            compact ? 'gap-0' : 'gap-0.5'
          }`}
        >
          {delta && (
            <span
              className={`overflow-hidden font-medium ${
                wrapDetails
                  ? 'w-full min-w-0 whitespace-normal break-words'
                  : 'w-full truncate'
              } ${deltaColor}`}
              title={delta}
            >
              {delta}
            </span>
          )}
          {subtext && (
            <span
              className={`w-full overflow-hidden text-muted ${
                wrapDetails ? 'min-w-0 whitespace-normal break-words' : 'truncate'
              }`}
              title={subtext}
            >
              {subtext}
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel || label}
        className="text-left w-full focus-visible:outline-accent"
      >
        {content}
      </button>
    );
  }

  return content;
}

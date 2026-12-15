import React from 'react';

export default function Kpi({
  label,
  value,
  delta,
  deltaType = 'neutral', // 'good', 'warn', 'bad', 'neutral'
  change,
  sublabel,
  trend,
  className = '',
  active = false,
  onClick,
}) {
  const displayDelta = delta || change;
  let effectiveType = deltaType;
  if (trend === 'up') effectiveType = 'good';
  else if (trend === 'down') effectiveType = 'bad';
  else if (trend === 'warn') effectiveType = 'warn';

  let deltaColor = 'text-muted';
  if (effectiveType === 'good') deltaColor = 'text-good';
  if (effectiveType === 'warn') deltaColor = 'text-warn';
  if (effectiveType === 'bad') deltaColor = 'text-bad';

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-pressed={onClick ? active : undefined}
      onKeyDown={onClick ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick(e);
        }
      } : undefined}
      className={`glass-card kpi-card justify-between transition-[border-color,background-color] duration-200 ${
        active ? 'border-accent ring-1 ring-accent/30' : ''
      } ${
        onClick ? 'cursor-pointer hover:border-accent focus-visible:outline-2 focus-visible:outline-accent' : ''
      } ${className}`}
      style={{
        padding: '10px 14px',
        gap: '4px',
      }}
    >
      <div className="text-[13px] font-medium text-muted truncate">
        {label}
      </div>

      <div
        className="font-display font-bold text-ink tabular-nums leading-none tracking-tight"
        style={{ fontSize: 'clamp(22px, 2.3vw, 31px)' }}
      >
        {value}
      </div>

      {(displayDelta || sublabel) && (
        <div className="flex items-center justify-between gap-1 text-[11px] font-body leading-tight truncate">
          {displayDelta && (
            <span className={`truncate font-medium ${deltaColor}`}>
              {displayDelta}
            </span>
          )}
          {sublabel && (
            <span className="text-muted/70 text-[10px] truncate ml-auto">
              {sublabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

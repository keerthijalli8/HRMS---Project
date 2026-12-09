import React from 'react';

export function ProgressBar({
  value = 0,
  max = 100,
  label,
  showPercentage = false,
  warnThreshold = 85,
  dangerThreshold = 100,
  className = '',
}) {
  const percentage = Math.min(100, Math.max(0, Math.round((value / (max || 1)) * 100)));

  let fillColor = 'var(--accent)';
  if (percentage >= dangerThreshold) {
    fillColor = 'var(--bad)';
  } else if (percentage >= warnThreshold) {
    fillColor = 'var(--warn)';
  }

  return (
    <div className={`flex flex-col gap-1 w-full ${className}`}>
      {(label || showPercentage) && (
        <div className="flex justify-between items-center text-[11.5px] text-muted">
          {label && <span>{label}</span>}
          {showPercentage && <span className="tabular-nums font-medium text-ink">{percentage}%</span>}
        </div>
      )}
      <div
        className="w-full h-1.5 rounded-full overflow-hidden bg-surface2 border border-line"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
      >
        <div
          style={{
            width: `${percentage}%`,
            backgroundColor: fillColor,
          }}
          className="h-full rounded-full transition-all duration-300"
        />
      </div>
    </div>
  );
}

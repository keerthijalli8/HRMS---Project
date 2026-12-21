import React from 'react';

const TONE_VALUE_CLASS = {
  default: 'text-ink',
  accent: 'text-accent',
  good: 'text-good',
  warn: 'text-warn',
  bad: 'text-bad',
  info: 'text-info',
  muted: 'text-muted',
};

/**
 * Clean enterprise metric summary bar: a single bordered surface divided into
 * compact metric cells with hairline separators instead of separate large boxes.
 */
export function MetricStrip({ items = [], columnsClass = '', className = '', action = null, cards = false }) {
  if (!items.length) return null;

  const cols =
    columnsClass ||
    (items.length === 2
      ? 'grid-cols-2'
      : items.length === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : items.length === 4
          ? 'grid-cols-2 lg:grid-cols-4'
          : items.length === 5
            ? 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-5'
            : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-6');

  const strip = (
    <div className={`grid ${cols} min-w-0 flex-1 ${cards ? 'gap-3' : 'bg-surface border border-line rounded-[var(--radius-lg)] overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-line'} ${className}`}>
      {items.map((item, idx) => {
        const Icon = item.icon;
        const toneClass = TONE_VALUE_CLASS[item.tone] || item.color || 'text-ink';
        const isInteractive = typeof item.onClick === 'function';
        const isSelected = Boolean(item.selected);

        const inner = (
          <>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] uppercase tracking-[0.05em] font-semibold text-muted truncate">
                {item.label}
              </span>
              {Icon && (
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSelected ? 'text-accent' : toneClass === 'text-ink' ? 'text-muted' : toneClass
                  }`}
                />
              )}
            </div>
            <div className={`font-display font-bold text-[20px] leading-tight tabular-nums truncate ${toneClass}`}>
              {item.value}
            </div>
            {(item.detail || item.delta || item.subtext) && (
              <span className="text-[11px] text-muted truncate">
                {item.detail || item.delta || item.subtext}
              </span>
            )}
          </>
        );

        if (isInteractive) {
          return (
            <button
              key={item.id || item.label || idx}
              id={item.id}
              type="button"
              aria-pressed={isSelected}
              aria-label={item.ariaLabel || `${item.label}: ${item.value}`}
              title={item.title}
              onClick={item.onClick}
              className={`relative flex flex-col justify-between gap-1 px-4 py-3 text-left transition-colors cursor-pointer min-w-0 ${cards ? 'rounded-[var(--radius-lg)] border border-line bg-surface hover:border-[var(--line-strong)]' : ''} ${
                isSelected
                  ? 'bg-[var(--accent-soft)]'
                  : 'hover:bg-surface2/70'
              }`}
            >
              {isSelected && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent" aria-hidden="true" />
              )}
              {inner}
            </button>
          );
        }

        return (
          <div
            key={item.id || item.label || idx}
            className={`flex flex-col justify-between gap-1 px-4 py-3 min-w-0 ${cards ? 'rounded-[var(--radius-lg)] border border-line bg-surface' : ''}`}
          >
            {inner}
          </div>
        );
      })}
    </div>
  );

  return action ? (
    <div className="flex flex-wrap items-center gap-2 min-w-0">
      {strip}
      <div className="flex shrink-0 items-center gap-2">{action}</div>
    </div>
  ) : strip;
}

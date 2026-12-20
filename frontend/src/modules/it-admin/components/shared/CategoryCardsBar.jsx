import React from 'react';

const STATUS_BADGE_MAP = {
  emerald: 'text-good bg-good/10 border-good/25',
  good: 'text-good bg-good/10 border-good/25',
  sky: 'text-info bg-info/10 border-info/25',
  info: 'text-info bg-info/10 border-info/25',
  amber: 'text-warn bg-warn/10 border-warn/25',
  warn: 'text-warn bg-warn/10 border-warn/25',
  purple: 'text-accent2 bg-accent2/10 border-accent2/25',
  red: 'text-bad bg-bad/10 border-bad/25',
  bad: 'text-bad bg-bad/10 border-bad/25',
};

/**
 * CategoryCardsBar:
 * Compact horizontal enterprise category selector strip.
 * Preserves all interactive props, aria attributes, and data-category-id hooks.
 */
export function CategoryCardsBar({
  categories = [],
  activeCategory,
  onSelectCategory,
  columnsClass = '',
  action = null,
}) {
  if (!categories || categories.length === 0) return null;

  const defaultCols =
    categories.length === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : categories.length === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : categories.length === 4
          ? 'grid-cols-2 lg:grid-cols-4'
          : categories.length === 6
            ? 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-6'
            : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5';

  const cards = (
    <div role="tablist" aria-label="Category Overview Widgets" className={`grid gap-2 min-w-0 flex-1 ${columnsClass || defaultCols}`}>
      {categories.map((cat) => {
        const Icon = cat.icon;
        const isActive = activeCategory === cat.id;
        const titleText = cat.title || cat.label;
        const statusText = cat.status || cat.badge;
        const subtextContent = cat.subtext || cat.subText;
        const badgeStyle =
          STATUS_BADGE_MAP[cat.statusColor || cat.badgeColor] ||
          'bg-surface2 border-line text-muted';

        return (
          <div
            key={cat.id}
            data-category-id={cat.id}
            role="button"
            tabIndex={0}
            aria-label={`${titleText} repository`}
            aria-pressed={isActive}
            onClick={() => onSelectCategory && onSelectCategory(cat.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectCategory && onSelectCategory(cat.id);
              }
            }}
            className={`group relative flex flex-col justify-between gap-2 rounded-[var(--radius)] border px-3.5 py-2.5 text-left transition-colors cursor-pointer select-none overflow-hidden ${
              isActive
                ? 'bg-[var(--accent-soft)] border-accent text-ink'
                : 'bg-surface border-line hover:border-[var(--line-strong)] hover:bg-surface2/60'
            }`}
          >
            {isActive && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent" aria-hidden="true" />
            )}

            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                {Icon && (
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                      isActive ? 'text-accent' : 'text-muted group-hover:text-ink'
                    }`}
                  />
                )}
                <span className="text-[12px] font-semibold text-ink truncate">
                  {titleText}
                </span>
              </div>

              {statusText && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 whitespace-nowrap ${badgeStyle}`}
                >
                  {statusText}
                </span>
              )}
            </div>

            <div className="flex items-baseline justify-between gap-2 min-w-0">
              <div className="flex items-baseline gap-1.5 min-w-0">
                <span className="font-display font-bold text-[19px] text-ink leading-tight tabular-nums">
                  {cat.metric ?? cat.count ?? '0'}
                </span>
                {cat.metricLabel && (
                  <span className="text-[11px] text-muted truncate">
                    {cat.metricLabel}
                  </span>
                )}
              </div>
            </div>

            {subtextContent && (
              <span className="text-[11px] text-muted truncate">
                {subtextContent}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );

  return action ? (
    <div className="flex flex-wrap items-center gap-2 min-w-0">
      {cards}
      <div className="flex shrink-0 items-center gap-2">{action}</div>
    </div>
  ) : cards;
}

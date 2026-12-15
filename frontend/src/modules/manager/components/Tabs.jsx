import React from 'react';

export default function Tabs({
  tabs = [], // [{ id: 'all', label: 'All', count: 7 }]
  activeId,
  onChange,
  className = '',
  size = 'md', // 'sm', 'md'
}) {
  const padClass = size === 'sm' ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12.5px]';

  return (
    <div
      className={`inline-flex items-center gap-1 p-1 rounded-xl bg-surface2/70 border border-line overflow-x-auto scrollbar-none max-w-full ${className}`}
      role="tablist"
    >
      {tabs.map((tab) => {
        const isActive = activeId === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-pressed={isActive}
            onClick={() => onChange(tab.id)}
            className={`rounded-lg font-medium transition-all duration-150 shrink-0 whitespace-nowrap flex items-center gap-1.5 border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${padClass} ${
              isActive
                ? 'mgr-tab-active bg-accent/15 border-accent/40 text-accent font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
                : 'border-transparent text-muted hover:text-ink hover:bg-surface/80'
            }`}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums leading-none ${
                  isActive
                    ? 'mgr-tab-badge-active bg-accent/20 text-accent'
                    : 'bg-surface border border-line/80 text-muted'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}


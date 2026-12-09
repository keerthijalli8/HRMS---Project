import React from 'react';

export function Tabs({ tabs = [], activeTab, onChange, className = '' }) {
  return (
    <div
      role="tablist"
      className={`inline-flex flex-wrap items-center gap-1 p-1 bg-surface2 rounded-[var(--radius)] border border-line ${className}`}
    >
      {tabs.map((tab) => {
        const isSelected = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-pressed={isSelected}
            onClick={() => onChange(tab.id)}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-[12px] font-medium transition-colors cursor-pointer select-none focus-visible:outline-accent ${
              isSelected
                ? 'bg-accent text-on-accent font-semibold'
                : 'text-muted hover:text-ink hover:bg-surface'
            }`}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={`ml-1.5 px-1.5 py-0.2 rounded text-[10.5px] tabular-nums ${
                  isSelected
                    ? 'bg-black/15 text-on-accent'
                    : 'bg-surface text-muted border border-line'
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

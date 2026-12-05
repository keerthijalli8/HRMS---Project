import React from 'react';
import { Icon } from '../Icon.jsx';
import { REPORT_CATEGORIES } from '../../data/reportsData.js';

export const ReportCategorySelector = ({ activeCategory, onSelectCategory }) => {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2 w-full">
      {REPORT_CATEGORIES.map(cat => (
        <button
          key={cat.id}
          type="button"
          onClick={() => onSelectCategory(cat.id)}
          aria-pressed={activeCategory === cat.id}
          className={
            "hr-admin-category rounded-lg border p-2 text-xs font-semibold text-ink " +
            (activeCategory === cat.id
              ? "border-accent bg-accent/10"
              : "border-line bg-surface2")
          }
        >
          <Icon
            name={cat.icon}
            className="w-4 h-4 shrink-0 text-accent"
          />

          <span>{cat.label}</span>
        </button>
      ))}
    </div>
  );
};

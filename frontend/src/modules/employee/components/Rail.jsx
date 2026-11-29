// src/components/Rail.jsx
// Left rail navigation (sticky 100vh, grouped nav, count badges, pinned user card).

import React from 'react';
import { NavLink } from 'react-router-dom';
import { useNotifications } from '../context/NotificationContext.jsx';
import { BrandLogo } from '../../../components/BrandLogo.jsx';
import { NAV_GROUPS } from '../config/navigation.js';

export function Rail({ className = '' }) {
  const { unreadCount } = useNotifications();

  const getBadgeValue = (key) => {
    if (key === 'notifs') return unreadCount > 0 ? unreadCount : null;
    if (key === 'tasks') return 5; // 5 pending tasks
    return null;
  };

  return (
    <aside
      className={`w-full md:w-[var(--rail)] md:sticky md:top-0 md:h-screen flex flex-col justify-between py-4 select-none shrink-0 border-b md:border-b-0 md:border-r border-line/30 overflow-y-auto ${className}`}
    >
      {/* Top Brand Section */}
      <div className="px-4 py-2.5">
        <BrandLogo className="block w-[var(--brand-logo-w,198px)] h-[var(--brand-logo-h,44px)] max-w-full object-contain select-none" />
      </div>

      {/* Nav List Grouped */}
      <nav
        aria-label="Main Navigation"
        className="flex-1 overflow-x-auto md:overflow-x-visible md:overflow-y-auto space-y-4 px-2 py-1 flex md:block gap-2 scrollbar-none"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1 shrink-0">
            <div className="px-3 text-[11px] uppercase font-bold tracking-wider text-muted/70 mb-1 hidden md:block">
              {group.label}
            </div>

            <div className="flex md:flex-col gap-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const badge = getBadgeValue(item.badgeKey);

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/employee/dashboard'}
                    className={({ isActive }) =>
                      `flex items-center justify-between px-[14px] py-[11px] rounded-tpl text-[13px] font-medium transition-all duration-150 whitespace-nowrap ${
                        isActive
                          ? 'bg-surface2 text-ink border border-line shadow-sm'
                          : 'text-muted hover:text-ink hover:bg-surface2/60 border border-transparent'
                      }`
                    }
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                      <span>{item.label}</span>
                    </div>

                    {badge !== null && (
                      <span className="ml-2 px-2 py-0.5 rounded-full bg-accent2 text-white font-bold text-[10px] leading-none shrink-0 shadow-sm">
                        {badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
}

export default Rail;


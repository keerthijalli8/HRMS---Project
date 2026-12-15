// src/components/Rail.jsx
// Left rail navigation: sticky fixed desktop sidebar, collapsed 72px icon tablet rail, mobile off-canvas drawer.

import React, { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { X } from 'lucide-react';
import { useNotifications } from '../context/NotificationContext.jsx';
import { usePermissions } from '../../../auth/AuthContext.jsx';
import { BrandLogo } from '../../../components/BrandLogo.jsx';
import { DashboardSwitcher } from '../../../components/DashboardSwitcher.jsx';
import { NAV_GROUPS } from '../config/navigation.js';

const EMP_ITEM_PERMISSION_MAP = {
  '/employee/dashboard': 'Dashboard',
  '/employee/notifications': 'Notifications',
  '/employee/attendance': 'Attendance',
  '/employee/leave': 'Leaves',
  '/employee/finance/payroll': 'Payroll',
  '/employee/performance': 'Performance',
  '/employee/settings': 'Settings',
};

export function Rail({ className = '', isOpen = false, onClose }) {
  const { unreadCount } = useNotifications();
  const { canAccessModule } = usePermissions();
  const closeBtnRef = useRef(null);

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      const mod = EMP_ITEM_PERMISSION_MAP[item.to];
      return !mod || canAccessModule(mod);
    }),
  })).filter((group) => group.items.length > 0);

  useEffect(() => {
    if (isOpen) {
      closeBtnRef.current?.focus();
    }
  }, [isOpen]);

  const getBadgeValue = (key) => {
    if (key === 'notifs') return unreadCount > 0 ? unreadCount : null;
    if (key === 'tasks') return 5; // 5 pending tasks
    return null;
  };

  return (
    <>
      {/* Desktop (>=1024px) & Tablet (768-1023px) Persistent Sidebar */}
      <aside
        aria-label="Sidebar Navigation"
        className={`emp-sidebar hidden md:flex md:w-[var(--rail)] md:sticky md:top-0 md:h-[100dvh] flex-col justify-between py-4 select-none shrink-0 border-r border-line/30 overflow-y-auto overscroll-contain ${className}`}
      >
        {/* Top Brand Section */}
        <div className="px-2 lg:px-4 py-2.5 flex items-center justify-center lg:justify-start">
          <BrandLogo className="hidden lg:block w-[var(--brand-logo-w,198px)] h-[var(--brand-logo-h,44px)] max-w-full object-contain select-none" />
          <div
            className="flex lg:hidden w-10 h-10 rounded-xl bg-accent/15 border border-accent/40 items-center justify-center font-display font-bold text-accent text-sm"
            title="Technomold HRMS"
          >
            TM
          </div>
        </div>

        {/* Nav List Grouped */}
        <nav
          aria-label="Main Navigation"
          className="flex-1 overflow-y-auto space-y-3 lg:space-y-4 px-2 py-1"
        >
          {visibleGroups.map((group, groupIdx) => (
            <div key={group.label} className="space-y-1">
              {groupIdx > 0 && (
                <div className="hidden md:block lg:hidden border-t border-line/30 mx-2 my-1.5" />
              )}
              <div className="px-3 text-[11px] uppercase font-bold tracking-wider text-muted/70 mb-1 hidden lg:block">
                {group.label}
              </div>

              <div className="flex flex-col gap-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const badge = getBadgeValue(item.badgeKey);

                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/employee/dashboard'}
                      title={badge !== null ? `${item.label} (${badge})` : item.label}
                      aria-label={badge !== null ? `${item.label} (${badge})` : item.label}
                      className={({ isActive }) =>
                        `emp-nav-link relative flex items-center md:justify-center lg:justify-between md:px-2 md:min-h-[44px] lg:min-h-0 lg:px-[14px] py-[11px] rounded-tpl text-[14px] font-medium transition-all duration-150 whitespace-nowrap ${
                          isActive
                            ? 'is-active bg-surface2 text-ink border border-line shadow-sm'
                            : 'text-muted hover:text-ink hover:bg-surface2/60 border border-transparent'
                        }`
                      }
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                        <span className="md:hidden lg:inline">{item.label}</span>
                      </div>

                      {badge !== null && (
                        <span className="md:absolute md:top-1 md:right-1 md:px-1 md:min-w-[16px] md:h-4 md:flex md:items-center md:justify-center md:text-[9px] lg:static lg:ml-2 lg:px-2 lg:py-0.5 lg:h-auto lg:text-[10px] rounded-full bg-accent2 text-white font-bold leading-none shrink-0 shadow-sm">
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

      {/* Mobile (<768px) Off-Canvas Drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="presentation">
          {/* Dark Backdrop */}
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => onClose?.()}
            aria-hidden="true"
          />

          <aside
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
            style={{ backgroundColor: 'var(--drawer-bg, var(--card-bg, #071b26))' }}
            className="emp-sidebar relative z-10 w-[80%] max-w-[320px] h-[100dvh] flex flex-col justify-between py-4 select-none border-r border-line shadow-2xl overflow-y-auto overscroll-contain text-ink"
          >
            {/* Brand & Close Button */}
            <div className="px-4 pb-3 border-b border-line/40 flex items-center justify-between gap-2 shrink-0">
              <BrandLogo className="block w-[165px] h-[38px] max-w-full object-contain select-none" />
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => onClose?.()}
                aria-label="Close navigation menu"
                className="w-11 h-11 rounded-xl bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink hover:border-accent/60 transition-colors shrink-0"
              >
                <X className="w-5 h-5" strokeWidth={2} />
              </button>
            </div>

            {/* Scrollable Nav Sections */}
            <nav
              aria-label="Mobile Navigation Links"
              className="flex-1 overflow-y-auto overscroll-contain space-y-4 px-3 py-3"
            >
              {visibleGroups.map((group) => (
                <div key={group.label} className="space-y-1">
                  <div className="px-3 text-[11px] uppercase font-bold tracking-wider text-muted/70 mb-1">
                    {group.label}
                  </div>

                  <div className="flex flex-col gap-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const badge = getBadgeValue(item.badgeKey);

                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.to === '/employee/dashboard'}
                          onClick={() => onClose?.()}
                          className={({ isActive }) =>
                            `emp-nav-link flex items-center justify-between min-h-[44px] px-[14px] py-2.5 rounded-tpl text-[14px] font-medium transition-all duration-150 ${
                              isActive
                                ? 'is-active bg-surface2 text-ink border border-line shadow-sm'
                                : 'text-muted hover:text-ink hover:bg-surface2/60 border border-transparent'
                            }`
                          }
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                            <span className="truncate">{item.label}</span>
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

            {/* Role switcher inside drawer on very small mobile viewports */}
            <div className="sm:hidden px-3 pt-3 border-t border-line/40 shrink-0">
              <DashboardSwitcher />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

export default Rail;


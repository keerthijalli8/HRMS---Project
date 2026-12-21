
import React, { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { Calendar, CalendarDays, CalendarCheck2, X } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { resolveItAdminPath } from '../../routes';
import { DashboardSwitcher } from '../../../../components/DashboardSwitcher.jsx';

import {
  IconDashboard,
  IconUsers,
  IconKey,
  IconLaptop,
  IconShare,
  IconHeadphones,
  IconPackage,
  IconShield,
  IconChart,
  IconFileText,
  IconSettings,
} from '../shared/Icons';

// ============================================================
// IT ADMINISTRATION NAVIGATION
// ============================================================

export const NAV_STRUCTURE = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: IconDashboard,
  },
  {
    id: 'accounts',
    label: 'User Accounts',
    icon: IconUsers,
  },
  {
    id: 'access',
    label: 'Access Management',
    icon: IconKey,
  },
  {
    id: 'inventory',
    label: 'Asset Management',
    icon: IconLaptop,
  },
  {
    id: 'allocate',
    label: 'Asset Allocation',
    icon: IconShare,
  },
  {
    id: 'desk',
    label: 'Helpdesk',
    icon: IconHeadphones,
    badgeKey: 'openTicketCount',
    badgeColor:
      'bg-accent2 text-white border-accent2 shadow-sm',
  },
  {
    id: 'licences',
    label: 'Software Management',
    icon: IconPackage,
  },
  {
    id: 'events',
    label: 'Security & Activity',
    icon: IconShield,
    badgeKey: 'unacknowledgedAlertCount',
    badgeColor:
      'bg-accent2 text-white border-accent2 shadow-sm',
  },
  {
    id: 'reports',
    label: 'IT Reports',
    icon: IconChart,
  },
  {
    id: 'help',
    label: 'Help & Support',
    icon: IconFileText,
  },
  {
    id: 'attendance',
    label: 'Attendance',
    icon: CalendarCheck2,
  },
  {
    id: 'leaves',
    label: 'Leave Management',
    icon: CalendarDays,
  },
  {
    id: 'calendar',
    label: 'Company Calendar',
    icon: Calendar,
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: IconSettings,
  },
];

export const NAV_ITEMS = NAV_STRUCTURE.map(item => ({
  id: item.id,
  label: item.label,
  icon: item.icon,
}));

// ============================================================
// SIDEBAR COMPONENT
// ============================================================

export function LeftRail({
  mobileOpen = false,
  onClose,
}) {
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (mobileOpen) {
      closeBtnRef.current?.focus();
    }
  }, [mobileOpen]);
  const {
    appLogo,
    uploadLogo,
    resetLogo,
    hasPermission,
    isAuthenticated,
    setActiveDrawer,
    setDrawerPayload,
    setSelectedTicketId,
    openTicketCount = 0,
    unacknowledgedAlertCount = 0,
  } = useStore();

  const fileInputRef = useRef(null);

  // ==========================================================
  // BRAND PERMISSIONS
  // ==========================================================

  const canUpdateBrand = hasPermission(
    'System Settings',
    'update'
  );

  // ==========================================================
  // DYNAMIC BADGES
  // ==========================================================

  const badgeCounts = {
    openTicketCount,
    unacknowledgedAlertCount,
  };

  // ==========================================================
  // ROLE-BASED NAVIGATION
  // ==========================================================

  const permissionForPage = {
    accounts: ['User Profiles'],
    access: ['Security'],
    inventory: ['Assets'],
    allocate: ['Assets'],
    desk: ['Helpdesk'],
    licences: ['Software'],
    events: ['Security'],
    reports: ['Reports'],
    settings: ['System Settings'],
  };

  const visibleNavItems = NAV_STRUCTURE.filter(item => {
    if (['dashboard', 'attendance', 'leaves', 'calendar'].includes(item.id)) {
      return true;
    }

    if (item.id === 'help') {
      return isAuthenticated;
    }

    return (permissionForPage[item.id] || []).some(
      module => hasPermission(module, 'read')
    );
  });

  // ==========================================================
  // SIDEBAR RENDER
  // ==========================================================

  const renderSidebarInner = (isMobileDrawer = false) => {
    const isIconCompact = !isMobileDrawer;
    return (
      <div className="flex flex-col gap-3 min-w-0 max-w-full w-full flex-1 overflow-hidden">

        {/* COMPANY LOGO */}

        <div className="px-2 pt-2 pb-2.5 border-b border-slate-200 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            disabled={!canUpdateBrand}
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
            onChange={event => {
              const file = event.target.files?.[0];

              if (file) {
                uploadLogo(file);
                event.target.value = '';
              }
            }}
          />

          <div className="flex items-center justify-between gap-2">
            <div
              role={canUpdateBrand ? 'button' : undefined}
              tabIndex={canUpdateBrand ? 0 : undefined}
              onClick={
                canUpdateBrand
                  ? () => fileInputRef.current?.click()
                  : undefined
              }
              onKeyDown={event => {
                if (!canUpdateBrand) return;

                if (
                  event.key === 'Enter' ||
                  event.key === ' '
                ) {
                  event.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`brand-logo-header flex w-full items-center justify-center ${
                canUpdateBrand ? 'cursor-pointer' : ''
              } group relative py-0.5 min-h-[46px]`}
              title={
                canUpdateBrand
                  ? 'Click to upload custom logo (PNG, JPG, SVG, WebP)'
                  : undefined
              }
              aria-label={
                canUpdateBrand
                  ? 'Upload custom company logo'
                  : undefined
              }
            >
              <div className="flex items-center min-w-0 w-full flex-1 justify-center gap-2">
                <img
                  src={
                    appLogo && appLogo !== '/technomold-logo-transparent.png' && !appLogo.includes('dark')
                      ? appLogo
                      : '/technomold-logo-light.png'
                  }
                  alt="Technomold IT Solutions Pvt Ltd"
                  className={`select-none object-contain transition-all block ${
                    isMobileDrawer
                      ? 'w-[172px] h-[38px] max-w-full'
                      : 'hidden lg:block w-[178px] h-[38px] max-w-full'
                  }`}
                />
                {!isMobileDrawer && (
                  <div
                    className="flex lg:hidden w-9 h-9 rounded-lg bg-[#f0fdfa] border border-[#ccfbf1] items-center justify-center font-display font-bold text-[#0f766e] text-xs"
                    title="Technomold IT Admin"
                  >
                    IT
                  </div>
                )}
              </div>

              {canUpdateBrand && (
                <button
                  type="button"
                  onClick={event => {
                    event.stopPropagation();
                    fileInputRef.current?.click();
                  }}
                  aria-label="Upload brand logo"
                  className="hidden lg:inline-block absolute right-0 bottom-0 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 focus-visible:opacity-100 transition-opacity text-[9px] font-semibold text-accent bg-surface border border-line rounded px-1.5 py-0.5 uppercase select-none cursor-pointer"
                >
                  Upload
                </button>
              )}
            </div>

            {isMobileDrawer && (
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => onClose?.()}
                aria-label="Close navigation menu"
                className="w-9 h-9 rounded-[var(--radius-sm)] bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {!isMobileDrawer && canUpdateBrand &&
            appLogo &&
            appLogo !== '/technomold-logo-transparent.png' && (
              <div className="hidden lg:flex pt-1.5 items-center justify-between text-[10.5px]">
                <span className="text-muted">Custom logo</span>
                <button
                  type="button"
                  onClick={event => {
                    event.stopPropagation();
                    resetLogo();
                  }}
                  className="text-accent hover:underline font-medium cursor-pointer"
                >
                  Reset
                </button>
              </div>
            )}
        </div>

        {/* SECTION LABEL */}
        <div className={isIconCompact ? 'hidden lg:block px-2.5 pt-0.5' : 'px-2.5 pt-0.5'}>
          <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
            IT Administration
          </span>
        </div>

        {/* MAIN NAVIGATION */}

        <nav
          aria-label={isMobileDrawer ? 'Mobile main menu' : 'Main menu'}
          className="flex flex-col gap-0.5 overflow-y-auto overscroll-contain pb-2 w-full max-w-full min-w-0 flex-1 scrollbar-none"
        >
          {visibleNavItems.map(item => {
            const Icon = item.icon;
            const targetPath = resolveItAdminPath(item.id);

            const badgeValue = item.badgeKey
              ? Number(badgeCounts[item.badgeKey] ?? 0)
              : 0;

            const showBadge =
              Number.isFinite(badgeValue) && badgeValue > 0;

            const badgeLabel =
              item.id === 'desk'
                ? 'Open tickets'
                : 'Unacknowledged security alerts';

            return (
              <React.Fragment key={item.id}>
                {item.id === 'help' && (
                  <div
                    aria-hidden="true"
                    className="border-t border-slate-200 my-2 mx-1"
                  />
                )}

                <NavLink
                  to={targetPath}
                  end={item.id === 'dashboard'}
                  onClick={() => {
                    setActiveDrawer(null);
                    setDrawerPayload(null);
                    setSelectedTicketId(null);
                    onClose?.();
                  }}
                  aria-label={
                    showBadge
                      ? `${item.label}, ${badgeValue} ${badgeLabel}`
                      : item.label
                  }
                  title={`${item.label}${showBadge ? ` (${badgeValue})` : ''}`}
                  className={({ isActive }) =>
                    `relative group w-full flex items-center px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors text-left select-none cursor-pointer min-h-[38px] no-underline border ${
                      isIconCompact
                        ? 'md:justify-center md:px-2 lg:justify-between lg:px-2.5'
                        : 'justify-between'
                    } ${
                      isActive
                        ? 'bg-[#f0fdfa] text-[#0f766e] border-[#ccfbf1] font-semibold'
                        : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100/80 border-transparent'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <div
                        className={`flex items-center gap-2.5 min-w-0 flex-1 ${
                          isIconCompact
                            ? 'md:justify-center md:flex-none lg:justify-start lg:flex-1'
                            : ''
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            isActive ? 'text-[#0f766e]' : 'text-slate-500 group-hover:text-slate-800'
                          }`}
                        />

                        <span
                          className={
                            isIconCompact
                              ? 'md:hidden lg:inline truncate leading-tight'
                              : 'truncate leading-tight'
                          }
                        >
                          {item.label}
                        </span>
                      </div>

                      {showBadge && (
                        <span
                          title={`${badgeValue} ${badgeLabel}`}
                          className={`rounded-md font-semibold tabular-nums shrink-0 ${
                            isIconCompact
                              ? 'md:absolute md:top-1 md:right-1 md:px-1 md:min-w-[15px] md:h-4 md:flex md:items-center md:justify-center md:text-[9px] lg:static lg:ml-1.5 lg:px-1.5 lg:py-0.5 lg:h-auto lg:text-[10.5px]'
                              : 'ml-1.5 px-1.5 py-0.5 text-[10.5px]'
                          } ${
                            isActive
                              ? 'bg-[#ccfbf1]/70 text-[#0f766e] border border-[#99f6e4]'
                              : item.id === 'events'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {badgeValue}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              </React.Fragment>
            );
          })}
        </nav>

        {isMobileDrawer && (
          <div className="sm:hidden pt-3 border-t border-slate-200 shrink-0">
            <DashboardSwitcher />
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <aside
        aria-label="IT Administration Navigation Sidebar"
        style={{
          backgroundColor: 'var(--sidebar-bg, #ffffff)',
          borderColor: 'var(--border-color, #e2e8f0)',
          padding: '8px 10px 16px',
        }}
        className="hidden md:flex shrink-0 flex-col md:w-[64px] lg:w-[var(--rail,248px)] sticky top-0 z-40 h-[100dvh] max-h-[100dvh] min-w-0 max-w-full overflow-hidden scrollbar-none lg:min-w-[248px] border-r border-slate-200 bg-white text-slate-700"
      >
        {renderSidebarInner(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="presentation">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => onClose?.()}
            aria-hidden="true"
          />

          <aside
            id="it-mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile IT Administration Navigation"
            style={{
              backgroundColor: 'var(--sidebar-bg, #ffffff)',
              borderColor: 'var(--border-color, #e2e8f0)',
              padding: '10px 12px 16px',
            }}
            className="relative z-10 w-[82%] max-w-[300px] h-[100dvh] flex flex-col border-r border-slate-200 bg-white shadow-2xl overflow-hidden text-slate-700 select-none"
          >
            {renderSidebarInner(true)}
          </aside>
        </div>
      )}
    </>
  );
}

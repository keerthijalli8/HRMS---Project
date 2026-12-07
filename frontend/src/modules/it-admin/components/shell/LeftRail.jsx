
import React, { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { X } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { resolveItAdminPath } from '../../routes';
import { BrandLogo } from '../../../../components/BrandLogo.jsx';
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
    if (item.id === 'dashboard') {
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
      <div className="flex flex-col gap-4 min-w-0 max-w-full w-full flex-1 overflow-hidden">

        {/* COMPANY LOGO */}

        <div className="px-2 pt-1 pb-2 border-b border-line/40 shrink-0">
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
              } group relative py-1 min-h-[58px]`}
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
              <div className="flex items-center min-w-0 w-full flex-1 justify-center">
                <BrandLogo
                  customSrc={appLogo}
                  alt="Technomold IT Solutions Pvt Ltd"
                  className={`select-none object-contain transition-all block ${
                    isMobileDrawer
                      ? 'w-[165px] h-[38px] max-w-full'
                      : 'hidden lg:block w-[var(--brand-logo-w,198px)] h-[var(--brand-logo-h,44px)] max-w-full'
                  }`}
                />
                {!isMobileDrawer && (
                  <div
                    className="flex lg:hidden w-10 h-10 rounded-xl bg-accent/15 border border-accent/40 items-center justify-center font-display font-bold text-accent text-sm"
                    title="Technomold IT Admin"
                  >
                    TM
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
                  className="hidden lg:inline-block absolute right-0 bottom-0 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 focus-visible:opacity-100 transition-all text-[9.5px] font-bold text-accent bg-card-bg border border-accent/40 rounded-md px-1.5 py-0.5 uppercase select-none cursor-pointer shadow"
                >
                  UPLOAD
                </button>
              )}
            </div>

            {isMobileDrawer && (
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => onClose?.()}
                aria-label="Close navigation menu"
                className="w-11 h-11 rounded-xl bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* RESET LOGO */}

          {!isMobileDrawer && canUpdateBrand &&
            appLogo &&
            appLogo !==
              '/technomold-logo-transparent.png' && (
              <div className="hidden lg:flex pt-1 items-center justify-between text-[10px]">
                <span className="text-muted">
                  Custom logo
                </span>

                <button
                  type="button"
                  onClick={event => {
                    event.stopPropagation();
                    resetLogo();
                  }}
                  className="text-accent hover:underline font-semibold"
                >
                  Reset
                </button>
              </div>
            )}
        </div>

        {/* MAIN NAVIGATION */}

        <nav
          aria-label={isMobileDrawer ? 'Mobile main menu' : 'Main menu'}
          className="flex flex-col gap-1 overflow-y-auto overscroll-contain py-1 w-full max-w-full min-w-0 flex-1 scrollbar-none"
        >
          {visibleNavItems.map(item => {
            const Icon = item.icon;
            const targetPath = resolveItAdminPath(item.id);

            const badgeValue = item.badgeKey
              ? Number(
                  badgeCounts[item.badgeKey] ?? 0
                )
              : 0;

            const showBadge =
              Number.isFinite(badgeValue) &&
              badgeValue > 0;

            const badgeLabel =
              item.id === 'desk'
                ? 'Open tickets'
                : 'Unacknowledged security alerts';

            return (
              <React.Fragment key={item.id}>

                {item.id === 'help' && (
                  <div
                    aria-hidden="true"
                    className="border-t border-line/40 my-2"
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
                    `relative group w-full flex items-center px-[14px] py-[11px] rounded-full text-[14px] font-medium transition-all duration-150 text-left select-none cursor-pointer min-h-[44px] lg:min-h-0 no-underline ${
                      isIconCompact
                        ? 'md:justify-center md:px-2 lg:justify-between lg:px-[14px]'
                        : 'justify-between'
                    } ${
                      isActive
                        ? 'bg-surface2 text-ink border border-line shadow-sm'
                        : 'text-muted hover:text-ink hover:bg-surface2/60 border border-transparent'
                    }`
                  }
                >
                  {() => (
                    <>
                      <div
                        className={`flex items-center gap-2.5 min-w-0 flex-1 ${
                          isIconCompact
                            ? 'md:justify-center md:flex-none lg:justify-start lg:flex-1'
                            : ''
                        }`}
                      >
                        <Icon
                          className="w-4 h-4 shrink-0 transition-colors"
                        />

                        <span
                          className={
                            isIconCompact
                              ? 'md:hidden lg:inline break-words leading-tight'
                              : 'break-words leading-tight'
                          }
                        >
                          {item.label}
                        </span>
                      </div>

                      {showBadge && (
                        <span
                          title={`${badgeValue} ${badgeLabel}`}
                          className={`rounded-full font-bold border shrink-0 ${
                            isIconCompact
                              ? 'md:absolute md:top-1 md:right-1 md:px-1 md:min-w-[16px] md:h-4 md:flex md:items-center md:justify-center md:text-[9px] lg:static lg:ml-1.5 lg:px-2 lg:py-0.5 lg:h-auto lg:text-[11px]'
                              : 'ml-1.5 px-2 py-0.5 text-[11px]'
                          } ${
                            item.badgeColor ||
                            'bg-surface2 text-muted border-line'
                          }`}
                        >
                          {badgeValue > 99
                            ? '99+'
                            : badgeValue}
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
          <div className="sm:hidden pt-3 border-t border-line/40 shrink-0">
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
          backgroundColor: 'transparent',
          borderRight: '1px solid var(--line)',
          padding: '6px 10px 20px',
        }}
        className="hidden md:flex shrink-0 flex-col md:w-[72px] lg:w-[var(--rail,236px)] sticky top-0 z-40 h-[100dvh] max-h-[100dvh] min-w-0 max-w-full overflow-hidden scrollbar-none lg:min-w-[236px]"
      >
        {renderSidebarInner(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="presentation">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => onClose?.()}
            aria-hidden="true"
          />

          <aside
            id="it-mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile IT Administration Navigation"
            style={{
              backgroundColor: 'var(--drawer-bg, var(--glass-panel, #0a202a))',
              borderRight: '1px solid var(--line)',
              padding: '10px 12px 20px',
            }}
            className="relative z-10 w-[80%] max-w-[320px] h-[100dvh] flex flex-col border-r shadow-2xl overflow-hidden text-ink select-none"
          >
            {renderSidebarInner(true)}
          </aside>
        </div>
      )}
    </>
  );
}

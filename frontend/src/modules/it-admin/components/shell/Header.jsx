import React, { useState } from 'react';
import { Menu, Search, X } from 'lucide-react';

import { useStore } from '../../context/StoreContext';
import { NAV_STRUCTURE } from './LeftRail';

import { ProfileDropdown } from './ProfileDropdown';
import { GlobalSearch } from './GlobalSearch';
import { NotificationsMenu } from './NotificationsMenu';
import { AttendanceTracker } from './AttendanceTracker';
import { DashboardSwitcher } from '../../../../components/DashboardSwitcher.jsx';

const PAGE_TITLES = Object.fromEntries(
  NAV_STRUCTURE.map((item) => [item.id, item.label])
);

export function Header({ navOpen = false, onOpenNav, hamburgerRef }) {
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const { activePage, currentUser, isAuthenticated, showToast } = useStore();

  const pageTitle =
    PAGE_TITLES[activePage] || PAGE_TITLES.dashboard || 'Dashboard';

  const canShowAttendance = Boolean(isAuthenticated && currentUser);

  return (
    <header className="sticky top-0 z-30 w-full min-w-0 bg-[var(--bg)] border-b border-line px-4 sm:px-6 lg:px-8 h-14 flex items-center">
      <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:gap-3">
        {/* MOBILE HAMBURGER (<768px) + PAGE TITLE */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            ref={hamburgerRef}
            type="button"
            data-touch="compact"
            onClick={() => onOpenNav?.()}
            aria-label="Open navigation menu"
            aria-expanded={navOpen}
            aria-controls="it-mobile-nav-drawer"
            className="md:hidden w-8 h-8 -ml-1 rounded-[var(--radius-sm)] flex items-center justify-center text-ink hover:bg-surface2 border border-line transition-colors shrink-0 cursor-pointer"
          >
            <Menu size={18} strokeWidth={2} />
          </button>

          <div className="flex items-baseline gap-2.5 min-w-0 flex-1">
            <h1 className="font-display font-semibold text-[16px] sm:text-[18px] text-ink tracking-tight min-w-0 truncate whitespace-nowrap">
              {pageTitle}
            </h1>
            <span className="hidden xl:inline-block text-[11.5px] text-muted shrink-0">
              IT Operations Console
            </span>
          </div>
        </div>

        {/* HEADER ACTIONS */}
        <div className="ml-auto flex min-w-0 max-w-full flex-nowrap items-center justify-end gap-1.5 sm:gap-2 shrink-0">
          <div className="hidden sm:flex shrink-0 items-center">
            <DashboardSwitcher />
          </div>

          <div
            className={
              mobileSearchOpen
                ? 'fixed inset-x-0 top-0 z-50 bg-[var(--bg)] border-b border-line px-4 h-14 flex items-center gap-2 md:hidden'
                : 'hidden md:flex items-center w-44 lg:w-56 xl:w-64 max-w-full min-w-0 shrink-0'
            }
          >
            <div className="flex-1 min-w-0">
              <GlobalSearch />
            </div>
            {mobileSearchOpen && (
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                aria-label="Close search"
                className="w-8 h-8 rounded-[var(--radius-sm)] bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink shrink-0 cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <button
            type="button"
            data-touch="compact"
            onClick={() => setMobileSearchOpen(true)}
            aria-label="Open search"
            className="md:hidden w-8 h-8 rounded-[var(--radius-sm)] bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink hover:border-[var(--line-strong)] transition-colors shrink-0 cursor-pointer"
          >
            <Search size={14} />
          </button>

          {canShowAttendance && (
            <div
              className="flex shrink-0 items-center gap-1.5"
              aria-label="Employee attendance"
            >
              <AttendanceTracker currentUser={currentUser} showToast={showToast} />
            </div>
          )}

          <div className="flex shrink-0 items-center">
            <NotificationsMenu />
          </div>

          <div className="flex shrink-0 items-center">
            <ProfileDropdown />
          </div>
        </div>
      </div>
    </header>
  );
}

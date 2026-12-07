import React, { useState } from 'react';
import { Menu, Search, X } from 'lucide-react';

import { useStore } from '../../context/StoreContext';
import { NAV_STRUCTURE } from './LeftRail';

import { ProfileDropdown } from './ProfileDropdown';
import { GlobalSearch } from './GlobalSearch';
import { NotificationsMenu } from './NotificationsMenu';
import { AttendanceTracker } from './AttendanceTracker';
import { DashboardSwitcher } from '../../../../components/DashboardSwitcher.jsx';

// ============================================================
// IT ADMINISTRATION - PAGE TITLES
// ============================================================

const PAGE_TITLES = Object.fromEntries(
  NAV_STRUCTURE.map(item => [
    item.id,
    item.label
  ])
);

// ============================================================
// IT ADMINISTRATION - COMPACT PROFESSIONAL HEADER
// ============================================================

export function Header({
  navOpen = false,
  onOpenNav,
  hamburgerRef,
}) {
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const {
    activePage,
    currentUser,
    isAuthenticated,
    showToast,
  } = useStore();

  const pageTitle =
    PAGE_TITLES[activePage] ||
    PAGE_TITLES.dashboard ||
    'Dashboard';

  const canShowAttendance = Boolean(
    isAuthenticated &&
    currentUser
  );

  return (
    <header
      style={{ backgroundColor: 'color-mix(in srgb, var(--bg) 88%, transparent)' }}
      className="
        sticky top-0 z-30
        -mx-3 px-3 sm:-mx-4 sm:px-4 md:mx-0 md:px-0
        w-auto min-w-0
        border-b border-line/30
        py-1.5 mb-2 backdrop-blur-xl
      "
    >
      <div
        className="
          flex w-full min-w-0
          items-center justify-between
          gap-1.5 sm:gap-2.5
        "
      >

        {/* ================================================
            MOBILE HAMBURGER (<768px) + PAGE TITLE
        ================================================= */}

        <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
          <button
            ref={hamburgerRef}
            type="button"
            data-touch="compact"
            onClick={() => onOpenNav?.()}
            aria-label="Open navigation menu"
            aria-expanded={navOpen}
            aria-controls="it-mobile-nav-drawer"
            className="md:hidden w-9 h-9 -ml-1 rounded-xl flex items-center justify-center text-ink hover:bg-surface2 border border-transparent hover:border-line transition-colors shrink-0"
          >
            <Menu size={20} strokeWidth={2} />
          </button>

          <h1
            style={{
              fontSize: 'clamp(15px, 1.55vw, 22px)',
              lineHeight: 1.2,
            }}
            className="
              font-display font-bold
              text-ink tracking-tight min-w-0 flex-1
              truncate whitespace-nowrap
            "
          >
            {pageTitle}
          </h1>
        </div>

        {/* ================================================
            HEADER ACTIONS (Matching Employee Dashboard Header)
        ================================================= */}

        <div
          className="
            ml-auto
            flex min-w-0 max-w-full
            flex-nowrap
            items-center justify-end
            gap-1 sm:gap-2
            shrink-0
          "
        >
          {/* ROLE DASHBOARD SWITCHER */}

          <div className="hidden sm:flex shrink-0 items-center">
            <DashboardSwitcher />
          </div>

          {/* GLOBAL SEARCH */}

          <div
            style={
              mobileSearchOpen
                ? { backgroundColor: 'color-mix(in srgb, var(--bg) 96%, transparent)' }
                : undefined
            }
            className={
              mobileSearchOpen
                ? 'fixed inset-x-0 top-0 z-50 border-b border-line p-2.5 shadow-2xl flex items-center gap-2 backdrop-blur-xl md:hidden'
                : 'hidden md:flex items-center w-36 lg:w-44 xl:w-48 max-w-full min-w-0 shrink-0'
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
                className="w-11 h-11 rounded-full bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink shrink-0"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* MOBILE SEARCH ICON */}
          <button
            type="button"
            data-touch="compact"
            onClick={() => setMobileSearchOpen(true)}
            aria-label="Open search"
            className="md:hidden w-8 h-8 rounded-full bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink hover:border-accent/60 transition-colors shrink-0"
          >
            <Search size={14} />
          </button>

          {/* ATTENDANCE TRACKER */}

          {canShowAttendance && (
            <div
              className="
                flex shrink-0
                items-center
                gap-1.5
              "
              aria-label="Employee attendance"
            >
              <AttendanceTracker
                currentUser={currentUser}
                showToast={showToast}
              />
            </div>
          )}

          {/* NOTIFICATIONS */}

          <div className="flex shrink-0 items-center">
            <NotificationsMenu />
          </div>

          {/* PROFILE MANAGEMENT */}

          <div className="flex shrink-0 items-center">
            <ProfileDropdown />
          </div>

        </div>

      </div>
    </header>
  );
}
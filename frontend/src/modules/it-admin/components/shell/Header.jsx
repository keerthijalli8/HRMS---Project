import React from 'react';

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

export function Header() {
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
      className="
        relative z-30
        w-full min-w-0
        border-b border-line/40
        py-2
      "
    >
      <div
        className="
          flex w-full min-w-0
          flex-wrap xl:flex-nowrap
          items-center justify-between
          gap-x-4 gap-y-2
        "
      >

        {/* ================================================
            PAGE TITLE
        ================================================= */}

        <div className="flex min-w-0 shrink-0 items-center">

          <h1
            style={{
              fontSize: 'clamp(18px, 1.4vw, 21px)',
              lineHeight: 1.2,
            }}
            className="
              font-display font-bold
              text-ink tracking-tight
              whitespace-nowrap
            "
          >
            {pageTitle}
          </h1>

        </div>

        {/* ================================================
            HEADER ACTIONS
        ================================================= */}

        <div
          className="
            ml-auto
            flex min-w-0 max-w-full
            flex-wrap xl:flex-nowrap
            items-center justify-end
            gap-x-2 gap-y-2
          "
        >

          {/* GLOBAL SEARCH */}

          <div
            className="
              flex items-center
              w-[180px]
              lg:w-[200px]
              max-w-full
              min-w-0
              shrink
            "
          >
            <GlobalSearch />
          </div>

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

          {/* VERTICAL SEPARATOR */}

          <div
            className="
              hidden xl:block
              w-px h-6
              bg-line/60
              shrink-0
              mx-0.5
            "
            aria-hidden="true"
          />

          {/* ROLE DASHBOARD SWITCHER */}

          <div className="flex shrink-0 items-center">
            <DashboardSwitcher />
          </div>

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
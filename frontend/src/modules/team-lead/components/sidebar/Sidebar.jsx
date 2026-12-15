import React, { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { usePermissions } from '../../../../auth/AuthContext.jsx';
import { BrandLogo } from '../../../../components/BrandLogo.jsx';
import { DashboardSwitcher } from '../../../../components/DashboardSwitcher.jsx';
import { X } from 'lucide-react';

import {
  Clock,
  Calendar,
  BarChart3,
  LayoutDashboard,
  Users,
  FolderKanban,
  CheckSquare,
  CheckCircle,
  HelpCircle,
  FileClock,
  CalendarDays,
  Settings as SettingsIcon
} from 'lucide-react';

// ============================================================
// TEAM LEAD NAVIGATION
// ============================================================

const teamLeadNavItems = [
  {
    path: '/team-lead/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard
  },
  {
    path: '/team-lead/team',
    label: 'My Team',
    icon: Users
  },
  {
    path: '/team-lead/attendance',
    label: 'Attendance',
    icon: Clock,
    children: [
      {
        path: '/team-lead/my-attendance',
        label: 'My Attendance'
      },
      {
        path: '/team-lead/team-attendance',
        label: 'Team Attendance'
      }
    ]
  },
  {
    path: '/team-lead/leave',
    label: 'Leave Approvals',
    icon: Calendar
  },
  {
    path: '/team-lead/tasks',
    label: 'Task Management',
    icon: CheckSquare
  },
  {
    path: '/team-lead/timesheet-approval',
    label: 'Timesheet Approval',
    icon: FileClock
  },
  {
    path: '/team-lead/performance',
    label: 'Team Performance',
    icon: BarChart3
  },
  {
    path: '/team-lead/team-calendar',
    label: 'Calendar',
    icon: CalendarDays,
    children: [
      {
        path: '/team-lead/my-calendar',
        label: 'My Calendar'
      },
      {
        path: '/team-lead/team-calendar',
        label: 'Team Calendar'
      },
      {
        path: '/team-lead/company-calendar',
        label: 'Company Calendar'
      }
    ]
  },
  {
    path: '/team-lead/team-reports',
    label: 'Team Reports',
    icon: BarChart3
  },
  {
    path: '/team-lead/projects',
    label: 'Projects',
    icon: FolderKanban
  },
  {
    path: '/team-lead/approvals',
    label: 'Approvals',
    icon: CheckCircle
  },
  {
    path: '/team-lead/settings',
    label: 'Settings',
    icon: SettingsIcon
  }
];

// ============================================================
// REFERENCE TYPOGRAPHY
// ============================================================

const BODY_FONT =
  "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)";

const DATA_FONT =
  "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)";

const menuTextStyle = {
  fontFamily: BODY_FONT,
  fontSize: '14px',
  fontWeight: 500,
  lineHeight: '19px',
  letterSpacing: '0'
};

const sectionLabelStyle = {
  fontFamily: BODY_FONT,
  fontSize: '11px',
  fontWeight: 700,
  lineHeight: '16px',
  letterSpacing: '0.06em'
};

// ============================================================
// NAVIGATION ITEM STYLES
// ============================================================

const menuItemClass = `
  relative
  flex
  w-full
  min-h-[44px]
  lg:min-h-0
  items-center
  gap-2.5
  rounded-full
  border
  px-[14px]
  py-[11px]
  text-left
  font-body
  text-navigation
  font-medium
  transition-all
  duration-150
  focus-visible:outline-none
  focus-visible:ring-2
  focus-visible:ring-[#6ee7d080]
`;

// ============================================================
// ATTENDANCE SUBMENU
// ============================================================

const AttendanceNavGroup = ({ item, onNavigate, isTabletCompact = false }) => {

  const location = useLocation();

  const currentPath =
    location.pathname.replace(/\/+$/, '');

  const isActive =
    currentPath === item.path ||
    item.children.some(
      child => child.path === currentPath
    );

  const [expanded, setExpanded] =
    React.useState(isActive);

  React.useEffect(() => {

    if (isActive) {
      setExpanded(true);
    }

  }, [currentPath, isActive]);

  const Icon = item.icon;

  return (

    <div className="space-y-1">

      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={`submenu-${item.path.replace(/\W/g, "-")}`}
        title={item.label}
        aria-label={item.label}
        onClick={() =>
          setExpanded(previous => !previous)
        }
        className={`
          tl-nav-link
          ${menuItemClass}
          ${isTabletCompact ? 'md:justify-center lg:justify-start md:px-2 lg:px-[14px]' : ''}
          ${
            isActive
              ? 'is-active bg-surface2 text-ink border-line shadow-sm'
              : 'bg-transparent text-muted hover:text-ink hover:bg-surface2/60 border-transparent'
          }
        `}
        style={menuTextStyle}
      >

        <Icon
          size={16}
          strokeWidth={1.8}
          className="shrink-0"
          aria-hidden="true"
        />

        <span className={`min-w-0 flex-1 ${isTabletCompact ? 'md:hidden lg:inline' : ''}`}>
          {item.label}
        </span>

        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`
            shrink-0 transition-transform
            ${isTabletCompact ? 'md:hidden lg:inline-block' : ''}
            ${expanded ? 'rotate-180' : ''}
          `}
        >

          <path d="m6 9 6 6 6-6" />

        </svg>

      </button>

      {expanded && (

        <div
          id={`submenu-${item.path.replace(/\W/g, "-")}`}
          className={`
            ml-6 space-y-1 border-l
            border-line/50 pl-3
            ${isTabletCompact ? 'md:ml-1 md:pl-1.5 lg:ml-6 lg:pl-3' : ''}
          `}
        >

          {item.children.map(child => (

            <NavLink
              key={child.path}
              to={child.path}
              end
              title={child.label}
              aria-label={child.label}
              onClick={() => onNavigate?.()}
              className={({ isActive }) => `
                tl-nav-link
                flex min-h-[38px]
                items-center gap-2
                rounded-full border px-3.5 py-2
                transition-all duration-150
                ${isTabletCompact ? 'md:justify-center md:px-1.5 lg:justify-start lg:px-3.5' : ''}
                ${
                  isActive
                    ? 'is-active border-line bg-surface2 text-ink shadow-sm'
                    : 'bg-transparent border-transparent text-muted hover:bg-surface2/60 hover:text-ink'
                }
              `}
              style={{
                ...menuTextStyle,
                fontSize: '13px',
                fontWeight: 400
              }}
            >

              <span
                aria-hidden="true"
                className="
                  h-1.5 w-1.5 shrink-0
                  rounded-full bg-current
                "
              />

              <span className={isTabletCompact ? 'md:hidden lg:inline' : ''}>
                {child.label}
              </span>

            </NavLink>

          ))}

        </div>

      )}

    </div>

  );

};

// ============================================================
// TEAM LEAD SIDEBAR
// TEAM_LEAD_ONLY_NAVIGATION_V2
// ============================================================

const TL_ITEM_PERMISSION_MAP = {
  '/team-lead/dashboard': 'Dashboard',
  '/team-lead/team': 'Employees',
  '/team-lead/attendance': 'Attendance',
  '/team-lead/leave': 'Leaves',
  '/team-lead/performance': 'Performance',
  '/team-lead/team-reports': 'Reports & Audits',
  '/team-lead/my-payslip': 'Payroll',
  '/team-lead/settings': 'Settings',
};

export const Sidebar = ({
  onOpenHelpModal,
  allowedRoles = [],
  mobileOpen = false,
  onClose
}) => {
  const { canAccessModule } = usePermissions();
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (mobileOpen) {
      closeBtnRef.current?.focus();
    }
  }, [mobileOpen]);

  const authorizedRoles =
    Array.isArray(allowedRoles)
      ? allowedRoles
      : [];

  const isAuthorizedRole =
    authorizedRoles.includes('team-lead');

  const navItems =
    isAuthorizedRole
      ? teamLeadNavItems.filter((item) => {
          const mod = TL_ITEM_PERMISSION_MAP[item.path];
          return !mod || canAccessModule(mod);
        })
      : [];

  // ==========================================================
  // SIDEBAR UI
  // ==========================================================

  const renderSidebarBody = (isMobileDrawer = false) => (
    <>
      {/* COMPANY LOGO */}
      <div className={`shrink-0 px-3 lg:px-4 pt-3 pb-2 ${isMobileDrawer ? 'flex items-center justify-between gap-2 border-b border-line/40' : ''}`}>
        <div className="min-w-0 flex flex-col items-center lg:items-start">
          <BrandLogo
            className={`${isMobileDrawer ? 'block w-[165px] h-[38px]' : 'hidden lg:block w-[var(--brand-logo-w,198px)] h-[var(--brand-logo-h,44px)]'} max-w-full object-contain select-none`}
          />
          {!isMobileDrawer && (
            <div
              className="flex lg:hidden w-10 h-10 rounded-xl bg-accent/15 border border-accent/40 items-center justify-center font-display font-bold text-accent text-sm"
              title="Technomold Team Lead Portal"
            >
              TM
            </div>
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

      {/* SIDEBAR SEPARATOR */}
      {!isMobileDrawer && (
        <div
          className="mx-3 lg:mx-4 shrink-0"
          style={{ borderTop: '1px solid var(--line)' }}
        />
      )}

      {/* MAIN NAVIGATION */}
      <nav
        aria-label={isMobileDrawer ? 'Team Lead mobile navigation' : 'Team Lead navigation'}
        className="
          flex-1
          min-h-0
          overflow-y-auto
          overscroll-contain
          px-2 lg:px-3
          pt-3 lg:pt-4
          pb-4
          font-body
        "
      >
        {/* TEAM LEAD NAVIGATION ITEMS */}
        <div className="space-y-1">
          {navItems.map(item => {
            if (Array.isArray(item.children)) {
              return (
                <AttendanceNavGroup
                  key={item.path}
                  item={item}
                  isTabletCompact={!isMobileDrawer}
                  onNavigate={() => onClose?.()}
                />
              );
            }

            const Icon = item.icon;

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end
                title={item.label}
                aria-label={item.label}
                onClick={() => onClose?.()}
                className={({ isActive }) => `
                  tl-nav-link
                  ${menuItemClass}
                  ${!isMobileDrawer ? 'md:justify-center lg:justify-start md:px-2 lg:px-[14px]' : ''}
                  ${
                    isActive
                      ? 'is-active bg-surface2 text-ink border-line shadow-sm'
                      : 'bg-transparent text-muted hover:text-ink hover:bg-surface2/60 border-transparent'}
                `}
                style={menuTextStyle}
              >
                {() => (
                  <>
                    <Icon
                      size={16}
                      strokeWidth={1.8}
                      className="shrink-0"
                      aria-hidden="true"
                    />
                    <span
                      className={`min-w-0 font-body text-navigation leading-snug ${!isMobileDrawer ? 'md:hidden lg:inline' : ''}`}
                      style={menuTextStyle}
                    >
                      {item.label}
                    </span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>

        {/* HELP AND SUPPORT */}
        {isAuthorizedRole && (
          <div className="mt-2">
            <div
              className="mx-2 mb-3"
              style={{ borderTop: '1px solid var(--line)' }}
            />
            <div className={`px-3 pb-2 ${!isMobileDrawer ? 'hidden lg:block' : ''}`}>
              <span
                className="font-body text-[11px] font-semibold uppercase tracking-wider text-muted"
                style={sectionLabelStyle}
              >
                Support
              </span>
            </div>

            <button
              type="button"
              title="Help & Support"
              aria-label="Help & Support"
              onClick={() => {
                onClose?.();
                onOpenHelpModal?.();
              }}
              className={`
                ${menuItemClass}
                ${!isMobileDrawer ? 'md:justify-center lg:justify-start md:px-2 lg:px-[14px]' : ''}
                bg-transparent text-muted hover:text-ink hover:bg-surface2/60 border-transparent
              `}
              style={menuTextStyle}
            >
              <HelpCircle
                size={16}
                strokeWidth={1.8}
                className="shrink-0"
                aria-hidden="true"
              />
              <span
                className={`font-body text-navigation font-normal ${!isMobileDrawer ? 'md:hidden lg:inline' : ''}`}
                style={menuTextStyle}
              >
                Help &amp; Support
              </span>
            </button>
          </div>
        )}

        {/* UNAUTHORIZED ACCESS */}
        {!isAuthorizedRole && (
          <div
            className="rounded-xl border p-4 font-body text-bad"
            style={{
              fontFamily: BODY_FONT,
              fontSize: '14px',
              fontWeight: 400,
              lineHeight: '22px',
              backgroundColor: 'rgba(253,164,175,0.10)',
              borderColor: 'rgba(253,164,175,0.20)'
            }}
          >
            You do not have permission to access the Team Lead portal.
          </div>
        )}
      </nav>

      {isMobileDrawer && (
        <div className="sm:hidden px-3 py-3 border-t border-line/40 shrink-0">
          <DashboardSwitcher />
        </div>
      )}
    </>
  );

  return (
    <>
      <aside
        className="
          tl-sidebar
          hidden
          md:flex
          md:w-[72px]
          lg:w-[var(--rail,236px)]
          md:shrink-0
          flex-col
          h-[100dvh]
          sticky
          top-0
          border-r
          z-40
          select-none
          font-body
        "
        style={{
          fontFamily: BODY_FONT,
          backgroundColor: 'transparent',
          borderColor: 'var(--line)'
        }}
      >
        {renderSidebarBody(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="presentation">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => onClose?.()}
            aria-hidden="true"
          />

          <aside
            id="tl-mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
            style={{
              fontFamily: BODY_FONT,
              backgroundColor: 'var(--drawer-bg, #071b26)',
              borderColor: 'var(--line)'
            }}
            className="tl-sidebar relative z-10 w-[80%] max-w-[320px] h-[100dvh] flex flex-col border-r shadow-2xl overflow-hidden text-ink select-none"
          >
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
};

export default Sidebar;
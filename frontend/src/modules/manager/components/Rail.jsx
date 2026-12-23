import './ManagerRail.css';
import React, { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { X } from 'lucide-react';
import { usePermissions } from '../../../auth/AuthContext.jsx';
import { BrandLogo } from '../../../components/BrandLogo.jsx';
import { DashboardSwitcher } from '../../../components/DashboardSwitcher.jsx';
import {
  Home,
  Bell,
  Clock,
  Calendar,
  Users,
  CalendarDays,
  FileText,
  Target,
  CheckSquare,
  Video,
  Megaphone,
  BarChart3,
  User,
  Settings,
  FolderKanban,
  Receipt,
} from 'lucide-react';

const NAV_GROUPS = [
  {
    group: 'MAIN MENU',
    items: [
      { id: 'overview', label: 'Overview', route: '/manager/dashboard', icon: Home },
      { id: 'notifications', label: 'Notifications', route: '/manager/notifications', icon: Bell, badgeType: 'violet', badgeKey: 'unreadNotifs' },
    ],
  },
  {
    group: 'PEOPLE',
    items: [
      { id: 'attendance', label: 'Attendance', route: '/manager/attendance', icon: Clock },
      { id: 'leave', label: 'Leave Requests', route: '/manager/leave', icon: Calendar, badgeType: 'violet', badgeKey: 'leavePending' },
      { id: 'holidays', label: 'Company Calendar', route: '/manager/holidays', icon: CalendarDays },
      { id: 'team', label: 'Teams', route: '/manager/team', icon: Users },
      { id: 'shifts', label: 'Shifts', route: '/manager/shifts', icon: CalendarDays },
    ],
  },
  {
    group: 'WORK',
    items: [
      { id: 'projects', label: 'Projects', route: '/manager/projects', icon: FolderKanban },
      { id: 'tasks', label: 'Tasks & Workload', route: '/manager/tasks', icon: CheckSquare },
      { id: 'performance', label: 'Performance', route: '/manager/performance', icon: Target },
      { id: 'meetings', label: 'Meetings', route: '/manager/meetings', icon: Video },
      { id: 'announcements', label: 'Announcements', route: '/manager/announcements', icon: Megaphone },
    ],
  },
  {
    group: 'PERSONAL (AS EMPLOYEE)',
    items: [
      { id: 'mytasks', label: 'My Tasks', route: '/manager/mytasks', icon: CheckSquare },
      { id: 'mypayslips', label: 'My Payslips', route: '/manager/payslips', icon: Receipt },
      { id: 'myleave', label: 'My Leave & Attendance', route: '/manager/myleave', icon: Calendar },
    ],
  },
  {
    group: 'REPORTS',
    items: [
      { id: 'reports', label: 'Reports', route: '/manager/reports', icon: BarChart3 },
    ],
  },
  {
    group: 'ACCOUNT',
    items: [
      { id: 'profile', label: 'Profile', route: '/manager/profile', icon: User },
      { id: 'settings', label: 'Settings', route: '/manager/settings', icon: Settings },
    ],
  },
];

const MANAGER_ITEM_PERMISSION_MAP = {
  overview: 'Dashboard',
  notifications: 'Notifications',
  attendance: 'Attendance',
  leave: 'Leaves',
  team: 'Employees',
  performance: 'Performance',
  announcements: 'Announcements',
  mypayslips: 'Payroll',
  myleave: 'Leaves',
  reports: 'Reports & Audits',
  settings: 'Settings',
};

export default function Rail({
  pendingCounts = { leavePending: 0, unreadNotifs: 0 },
  mobileOpen = false,
  onClose,
}) {
  const { canAccessModule } = usePermissions();
  const closeBtnRef = useRef(null);

  const visibleGroups = NAV_GROUPS.map((grp) => ({
    ...grp,
    items: grp.items.filter((item) => {
      const mod = MANAGER_ITEM_PERMISSION_MAP[item.id];
      return !mod || canAccessModule(mod);
    }),
  })).filter((grp) => grp.items.length > 0);

  useEffect(() => {
    if (mobileOpen) {
      closeBtnRef.current?.focus();
    }
  }, [mobileOpen]);

  const renderNavBody = (isMobileDrawer = false) => (
    <div className="flex flex-col gap-3 min-h-0 flex-1 overflow-hidden">
      {/* Brand Header */}
      <div className={`flex items-center shrink-0 select-none ${isMobileDrawer ? 'justify-between px-4 py-3 border-b border-line/40' : 'justify-center lg:justify-start px-2 lg:px-4 py-2'}`}>
        <BrandLogo
          className={`${isMobileDrawer ? 'block w-[165px] h-[38px]' : 'hidden lg:block w-[var(--brand-logo-w,198px)] h-[var(--brand-logo-h,44px)]'} max-w-full object-contain select-none`}
        />
        {!isMobileDrawer && (
          <div
            className="flex lg:hidden w-10 h-10 rounded-xl bg-accent/15 border border-accent/40 items-center justify-center font-display font-bold text-accent text-sm"
            title="Technomold Manager Portal"
          >
            TM
          </div>
        )}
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

      {/* Scrollable Navigation List */}
      <nav
        className="flex flex-col gap-3 overflow-y-auto overscroll-contain px-2 lg:px-3 pb-3 flex-1 custom-scrollbar"
        aria-label={isMobileDrawer ? 'Mobile Main Menu' : 'Main Menu'}
      >
        {visibleGroups.map((grp, grpIdx) => (
          <div key={grp.group} className="flex flex-col gap-1 shrink-0">
            {!isMobileDrawer && grpIdx > 0 && (
              <div className="hidden md:block lg:hidden border-t border-line/30 mx-2 my-1" />
            )}
            <span className={`px-3 text-[10px] font-semibold tracking-wider uppercase text-muted/70 select-none ${!isMobileDrawer ? 'hidden lg:block' : ''}`}>
              {grp.group}
            </span>

            <div className="flex flex-col gap-1">
              {grp.items.map((item) => {
                const Icon = item.icon;
                const badgeCount = item.badgeKey ? pendingCounts[item.badgeKey] : null;

                return (
                  <NavLink
                    key={item.id}
                    to={item.route}
                    end={item.route === '/manager/dashboard'}
                    title={badgeCount ? `${item.label} (${badgeCount})` : item.label}
                    aria-label={badgeCount ? `${item.label} (${badgeCount})` : item.label}
                    onClick={() => onClose?.()}
                    className={({ isActive }) =>
                      `relative flex items-center gap-3 px-[14px] py-[10px] rounded-xl text-[14px] font-medium transition-all duration-150 select-none text-left min-h-[44px] lg:min-h-0 ${
                        !isMobileDrawer ? 'md:justify-center lg:justify-start md:px-2 lg:px-[14px]' : ''
                      } ${
                        isActive
                          ? 'text-on-accent bg-accent border border-transparent font-semibold'
                          : 'text-muted hover:text-ink hover:bg-surface2/60 border border-transparent'
                      }`
                    }
                  >
                    {() => (
                      <>
                        <Icon
                          size={18}
                          strokeWidth={1.8}
                          strokeLinecap="round"
                          className="shrink-0"
                        />
                        <span className={`truncate flex-1 ${!isMobileDrawer ? 'md:hidden lg:inline' : ''}`}>{item.label}</span>

                        {badgeCount !== null && badgeCount > 0 && (
                          <span
                            className={`rounded-full font-bold shrink-0 tabular-nums shadow-sm ${
                              !isMobileDrawer
                                ? 'md:absolute md:top-1 md:right-1 md:px-1 md:min-w-[16px] md:h-4 md:flex md:items-center md:justify-center md:text-[9px] lg:static lg:ml-auto lg:px-2 lg:py-0.5 lg:h-auto lg:text-[10.5px]'
                                : 'ml-auto px-2 py-0.5 text-[10.5px]'
                            } ${
                              badgeCount > 0
                                ? 'text-white'
                                : 'bg-surface2 text-muted border border-line'
                            }`}
                            style={badgeCount > 0 ? { backgroundColor: 'var(--accent2)' } : undefined}
                            title={`${badgeCount} unread / pending`}
                          >
                            {badgeCount}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {isMobileDrawer && (
        <div className="sm:hidden px-3 py-3 border-t border-line/40 shrink-0">
          <DashboardSwitcher />
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className="manager-professional-rail hidden md:flex md:w-[72px] lg:w-[250px] md:sticky md:top-0 md:h-[100dvh] flex-col justify-between py-4 px-0 border-r border-line/30 z-30 shrink-0"
        aria-label="Sidebar Navigation"
      >
        {renderNavBody(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="presentation">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => onClose?.()}
            aria-hidden="true"
          />

          <aside
            id="mgr-mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
            style={{ backgroundColor: 'var(--drawer-bg, var(--surface))' }}
            className="relative z-10 w-[80%] max-w-[320px] h-[100dvh] flex flex-col justify-between py-2 border-r border-line shadow-2xl overflow-hidden text-ink select-none"
          >
            {renderNavBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
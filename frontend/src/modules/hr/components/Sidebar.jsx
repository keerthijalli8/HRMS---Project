import React, { useState, useEffect, useMemo, useRef } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Clock,
  CalendarDays,
  Briefcase,
  UserCheck,
  TrendingUp,
  Wallet,
  Building2,
  GraduationCap,
  BarChart3,
  Megaphone,
  Settings,
  X,
  CheckSquare,
  FileText,
  Receipt,
  CalendarClock,
  LogOut,
  BadgeIndianRupee,
  ShieldCheck,
  Bell,
  UserCog,
  ClipboardCheck,
} from 'lucide-react';
import { usePermissions } from '../../../auth/AuthContext.jsx';
import { BrandLogo } from '../../../components/BrandLogo.jsx';
import { DashboardSwitcher } from '../../../components/DashboardSwitcher.jsx';
import { resolveHrPath } from '../routes.js';
import { getMyTasks, subscribeTasks } from '../services/taskStore.js';
import { useDbNotifications } from '../../../services/notificationsService.js';
import { getPendingCount, subscribeShifts } from '../services/shiftService.js';
import { getPendingLopCount, subscribeLop } from '../services/lopService.js';
import { getPendingLeaveCount, subscribeLeave } from '../services/leaveService.js';

const SIDEBAR_MODULES = [
  {
    id: 'dashboard-home',
    label: 'Executive Dashboard',
    icon: LayoutDashboard,
    route: 'dashboard',
    permission: 'Dashboard',
    section: 'WORKSPACE',
  },
  {
    id: 'my-tasks',
    label: 'My Tasks',
    icon: CheckSquare,
    route: 'my-tasks',
    permission: 'Dashboard',
    section: 'WORKSPACE',
  },
  {
    id: 'employee-directory',
    label: 'Employee Directory',
    icon: Users,
    route: 'employee-management',
    permission: 'Employees',
    section: 'PEOPLE & ORG',
  },
  {
    id: 'documents',
    label: 'Documents Vault',
    icon: FileText,
    route: 'documents',
    permission: 'Employees',
    section: 'PEOPLE & ORG',
  },
  {
    id: 'departments',
    label: 'Departments',
    icon: Building2,
    route: 'teams',
    permission: 'Employees',
    section: 'PEOPLE & ORG',
  },
  {
    id: 'attendance-desk',
    label: 'Attendance Desk',
    icon: Clock,
    route: 'attendance',
    permission: 'Attendance',
    section: 'TIME & LEAVE',
  },
  {
    id: 'shifts-roster',
    label: 'Shifts & Roster',
    icon: CalendarClock,
    route: 'shifts-roster',
    permission: 'Attendance',
    section: 'TIME & LEAVE',
  },
  {
    id: 'leave-requests',
    label: 'Leave Requests',
    icon: CalendarDays,
    route: 'leave',
    permission: 'Leaves',
    section: 'TIME & LEAVE',
  },
  {
    id: 'approvals',
    label: 'Pending Approvals',
    icon: ClipboardCheck,
    route: 'approvals',
    permission: 'Leaves',
    section: 'TIME & LEAVE',
  },
  {
    id: 'holidays',
    label: 'Holiday Calendar',
    icon: CalendarDays,
    route: '/hr/leave?tab=holidays',
    permission: 'Leaves',
    section: 'TIME & LEAVE',
  },
  {
    id: 'recruitment',
    label: 'Recruitment',
    icon: Briefcase,
    route: 'recruitment',
    permission: 'Employees',
    hrOnly: true,
    section: 'TALENT & GROWTH',
  },
  {
    id: 'onboarding-pipeline',
    label: 'Onboarding Pipeline',
    icon: UserCheck,
    route: 'onboarding',
    permission: 'Employees',
    hrOnly: true,
    section: 'TALENT & GROWTH',
  },
  {
    id: 'offboarding',
    label: 'Offboarding & Exits',
    icon: LogOut,
    route: 'offboarding',
    permission: 'Employees',
    hrOnly: true,
    section: 'TALENT & GROWTH',
  },
  {
    id: 'performance',
    label: 'Performance Management',
    icon: TrendingUp,
    route: 'performance',
    permission: 'Performance',
    section: 'TALENT & GROWTH',
  },
  {
    id: 'training',
    label: 'Training & Development',
    icon: GraduationCap,
    route: 'training',
    permission: 'Dashboard',
    section: 'TALENT & GROWTH',
  },
  {
    id: 'payroll-runs',
    label: 'Payroll & Payslips',
    icon: Wallet,
    route: 'payroll',
    permission: 'Payroll',
    section: 'COMPENSATION & INSIGHTS',
  },
  {
    id: 'lop',
    label: 'LOP Management',
    icon: BadgeIndianRupee,
    route: 'lop',
    permission: 'Payroll',
    section: 'COMPENSATION & INSIGHTS',
  },
  {
    id: 'benefits-allowances',
    label: 'Benefits & Allowances',
    icon: ShieldCheck,
    route: 'benefits-allowances',
    permission: 'Payroll',
    section: 'COMPENSATION & INSIGHTS',
  },
  {
    id: 'salary-structures',
    label: 'Salary Structures',
    icon: FileText,
    route: 'salary-structures',
    permission: 'Payroll',
    section: 'COMPENSATION & INSIGHTS',
  },
  {
    id: 'reimbursements',
    label: 'Reimbursements',
    icon: Receipt,
    route: 'reimbursements',
    permission: 'Payroll',
    section: 'COMPENSATION & INSIGHTS',
  },
  {
    id: 'reports-hub',
    label: 'Reports & Exports',
    icon: BarChart3,
    route: 'reports',
    permission: 'Reports & Audits',
    hrOnly: true,
    section: 'COMPENSATION & INSIGHTS',
  },
  {
    id: 'audit-logs',
    label: 'Audit Logs',
    icon: ShieldCheck,
    route: 'audit-logs',
    permission: 'Reports & Audits',
    hrOnly: true,
    section: 'COMPENSATION & INSIGHTS',
  },
  {
    id: 'announcements-feed',
    label: 'Announcements',
    icon: Megaphone,
    route: 'announcements',
    permission: 'Announcements',
    section: 'COMMUNICATION & ADMIN',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    icon: Bell,
    route: 'notifications',
    permission: 'Announcements',
    section: 'COMMUNICATION & ADMIN',
  },
  {
    id: 'hr-settings-main',
    label: 'HR Settings',
    icon: Settings,
    route: 'hr-settings',
    permission: 'Settings',
    hrOnly: true,
    section: 'COMMUNICATION & ADMIN',
  },
  {
    id: 'my-profile',
    label: 'My Profile',
    icon: UserCog,
    route: 'my-profile',
    permission: 'Settings',
    hrOnly: true,
    section: 'COMMUNICATION & ADMIN',
  },
  {
    id: 'account-settings',
    label: 'Account Settings',
    icon: UserCog,
    route: 'account-settings',
    permission: 'Settings',
    hrOnly: true,
    section: 'COMMUNICATION & ADMIN',
  },
];

const SECTIONS_ORDER = [
  'WORKSPACE',
  'PEOPLE & ORG',
  'TIME & LEAVE',
  'TALENT & GROWTH',
  'COMPENSATION & INSIGHTS',
  'COMMUNICATION & ADMIN',
];

export const Sidebar = ({ currentRoute, setCurrentRoute, currentUser, onNavigate, mobileOpen = false, onClose }) => {
  const { canAccessModule } = usePermissions();
  const navigate = useNavigate();
  const location = useLocation();
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (mobileOpen) {
      closeBtnRef.current?.focus();
    }
  }, [mobileOpen]);

  const [taskCount, setTaskCount] = useState(() => {
    const list = getMyTasks(currentUser);
    return list.filter((t) => t.status === 'Pending' || t.status === 'In Progress').length;
  });
  const { unreadCount } = useDbNotifications();
  const [shiftsPendingCount, setShiftsPendingCount] = useState(() => getPendingCount(currentUser));
  const [lopPendingCount, setLopPendingCount] = useState(() => getPendingLopCount());
  const [leavePendingCount, setLeavePendingCount] = useState(() => getPendingLeaveCount());

  useEffect(() => {
    const unsubTasks = subscribeTasks(() => {
      const list = getMyTasks(currentUser);
      setTaskCount(list.filter((t) => t.status === 'Pending' || t.status === 'In Progress').length);
    });
    const unsubShifts = subscribeShifts(() => setShiftsPendingCount(getPendingCount(currentUser)));
    const unsubLop = subscribeLop(() => setLopPendingCount(getPendingLopCount()));
    const unsubLeave = subscribeLeave(() => setLeavePendingCount(getPendingLeaveCount()));
    return () => {
      unsubTasks();
      unsubShifts();
      unsubLop();
      unsubLeave();
    };
  }, [currentUser]);

  const visibleModules = useMemo(() => {
    const role = (currentUser?.systemRole || currentUser?.role || '').toLowerCase();
    const isPrivileged = role.includes('admin') || role.includes('hr');
    return SIDEBAR_MODULES.filter((mod) => {
      if (mod.hrOnly && !isPrivileged) return false;
      if (mod.permission && !canAccessModule(mod.permission)) return false;
      return true;
    });
  }, [currentUser, canAccessModule]);

  const groupedSections = useMemo(() => {
    return SECTIONS_ORDER.map((sectionTitle) => ({
      title: sectionTitle,
      items: visibleModules.filter((m) => m.section === sectionTitle),
    })).filter((g) => g.items.length > 0);
  }, [visibleModules]);

  const isRouteActive = (routeKey) => {
    if (!routeKey) return false;
    if (routeKey.includes('?')) {
      const [pathPart, queryPart] = routeKey.split('?');
      return location.pathname === pathPart && location.search.includes(queryPart);
    }
    if (routeKey === 'leave' && location.pathname.startsWith('/hr/leave') && location.search.includes('tab=holidays')) {
      return false;
    }
    if (routeKey === 'dashboard') {
      return currentRoute === 'dashboard' || currentRoute === 'overview';
    }
    if (routeKey === 'teams') {
      return currentRoute === 'teams' || currentRoute === 'departments';
    }
    if (routeKey === 'hr-settings') {
      return currentRoute === 'hr-settings' || currentRoute === 'settings';
    }
    return currentRoute === routeKey;
  };

  const getBadgeForRoute = (route) => {
    if (route === 'my-tasks') return taskCount > 0 ? taskCount : null;
    if (route === 'notifications') return unreadCount > 0 ? unreadCount : null;
    if (route === 'shifts-roster') return shiftsPendingCount > 0 ? shiftsPendingCount : null;
    if (route === 'lop') return lopPendingCount > 0 ? lopPendingCount : null;
    if (route === 'leave' || route === 'approvals') return leavePendingCount > 0 ? leavePendingCount : null;
    if (route === 'payroll') return lopPendingCount > 0 ? lopPendingCount : null;
    if (route === 'attendance') return shiftsPendingCount > 0 ? shiftsPendingCount : null;
    if (route === 'announcements') return unreadCount > 0 ? unreadCount : null;
    return null;
  };

  const handleSelectRoute = (target) => {
    const targetPath = resolveHrPath(target);
    navigate(targetPath);
    if (onNavigate) onNavigate(target);
    else if (setCurrentRoute) setCurrentRoute(target);
    onClose?.();
  };

  const renderNavList = (isMobileDrawer = false) => (
    <nav
      aria-label={isMobileDrawer ? 'Mobile Main Navigation' : 'Main Navigation'}
      className="sidebar-scroll-container flex flex-1 min-h-0 flex-col gap-4 px-3 py-4 overflow-y-auto overscroll-contain"
    >
      {groupedSections.map((section, idx) => (
        <div key={section.title} className="flex flex-col gap-1">
          {idx > 0 && !isMobileDrawer && (
            <div className="hidden md:block lg:hidden border-t border-slate-200/60 mx-2 my-1" />
          )}
          <div className={`px-2.5 pb-1 text-[10px] font-semibold tracking-wider uppercase text-slate-400 select-none ${isMobileDrawer ? 'block' : 'hidden lg:block'}`}>
            {section.title}
          </div>

          {section.items.map((mod) => {
            const IconComp = mod.icon;
            const active = isRouteActive(mod.route);
            const badgeValue = getBadgeForRoute(mod.route);
            const targetPath = resolveHrPath(mod.route);

            return (
              <NavLink
                key={mod.id}
                to={targetPath}
                end={mod.route === 'dashboard'}
                onClick={() => onClose?.()}
                title={mod.label}
                className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-[#f0fdfa] text-[#0f766e] font-semibold'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <IconComp className={`w-4 h-4 shrink-0 ${active ? 'text-[#0f766e]' : 'text-slate-400'}`} />
                  <span className={`truncate ${isMobileDrawer ? 'inline' : 'md:hidden lg:inline'}`}>
                    {mod.label}
                  </span>
                </span>

                {badgeValue && (
                  <span
                    className={`items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums shrink-0 ${
                      isMobileDrawer ? 'inline-flex' : 'md:hidden lg:inline-flex'
                    } ${
                      active
                        ? 'bg-[#ccfbf1] text-[#0f766e]'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {badgeValue}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <>
      {/* Desktop (>=1024px) & Tablet (768-1023px) White Enterprise Sidebar */}
      <aside
        aria-label="HR Navigation Sidebar"
        style={{ backgroundColor: 'var(--sidebar-bg, #ffffff)', borderColor: 'rgba(226, 232, 240, 0.55)' }}
        className="hr-sidebar-clean hidden md:flex md:w-[72px] lg:w-[var(--rail,258px)] shrink-0 md:sticky md:top-0 md:h-[100dvh] flex-col border-r z-20 overflow-hidden select-none text-slate-900"
      >
        <div
          onClick={() => handleSelectRoute('dashboard')}
          className="h-16 px-4 flex items-center justify-center lg:justify-between shrink-0 cursor-pointer"
        >
          <div className="hidden lg:flex items-center gap-2.5 min-w-0">
            <BrandLogo className="h-8 w-auto max-w-[165px] object-contain" />
            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-[#f0fdfa] text-[#0f766e] shrink-0">
              HR
            </span>
          </div>
          <div
            className="flex lg:hidden w-9 h-9 rounded-xl bg-[#f0fdfa] items-center justify-center font-bold text-[#0f766e] text-xs"
            title="Technomold HR Portal"
          >
            HR
          </div>
        </div>

        {renderNavList(false)}
      </aside>

      {/* Mobile (<768px) Off-Canvas White Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="presentation">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm"
            onClick={() => onClose?.()}
            aria-hidden="true"
          />

          <aside
            id="hr-mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
            style={{ backgroundColor: 'var(--sidebar-bg, #ffffff)', borderColor: 'var(--border-color, #e2e8f0)' }}
            className="hr-sidebar-clean relative z-10 w-[82%] max-w-[310px] h-[100dvh] flex flex-col justify-between border-r shadow-2xl overflow-hidden text-slate-900"
          >
            <div className="h-16 flex items-center justify-between shrink-0 px-4">
              <div
                onClick={() => handleSelectRoute('dashboard')}
                className="flex items-center gap-2 cursor-pointer min-w-0"
              >
                <BrandLogo className="h-8 w-auto max-w-[155px] object-contain" />
                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-[#f0fdfa] text-[#0f766e]">
                  HR
                </span>
              </div>

              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => onClose?.()}
                className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 transition flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {renderNavList(true)}

            <div style={{ borderColor: '#e2e8f0' }} className="sm:hidden px-3 py-3 border-t shrink-0 bg-[#f8fafc]">
              <DashboardSwitcher />
            </div>
          </aside>
        </div>
      )}
    </>
  );
};

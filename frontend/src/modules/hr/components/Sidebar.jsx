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
  ChevronDown,
  ChevronRight,
  X,
  CheckSquare,
  FileText,
  CalendarClock,
  LogOut,
  BadgeIndianRupee,
  ShieldCheck,
  Bell,
  UserCog,
  ClipboardCheck,
} from 'lucide-react';
import { usePermissions } from '../../../auth/AuthContext.jsx';
import { DashboardSwitcher } from '../../../components/DashboardSwitcher.jsx';
import { resolveHrPath } from '../routes.js';
import { getMyTasks, subscribeTasks } from '../services/taskStore.js';
import { useDbNotifications } from '../../../services/notificationsService.js';
import { getPendingCount, subscribeShifts } from '../services/shiftService.js';
import { getPendingLopCount, subscribeLop } from '../services/lopService.js';
import { getPendingLeaveCount, subscribeLeave } from '../services/leaveService.js';

const SIDEBAR_MODULES = [
  {
    id: 'dashboard',
    label: 'Overview',
    icon: LayoutDashboard,
    route: 'dashboard',
    permission: 'Dashboard',
    section: 'WORKSPACE',
    children: [
      { id: 'dashboard-home', label: 'Executive Dashboard', route: 'dashboard', icon: LayoutDashboard },
      { id: 'my-tasks', label: 'My Tasks', route: 'my-tasks', icon: CheckSquare },
    ],
  },
  {
    id: 'employee-management',
    label: 'Employee Management',
    icon: Users,
    route: 'employee-management',
    permission: 'Employees',
    section: 'PEOPLE & ORG',
    children: [
      { id: 'employee-directory', label: 'Employee Directory', route: 'employee-management', icon: Users },
      { id: 'documents', label: 'Documents Vault', route: 'documents', icon: FileText },
    ],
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
    id: 'attendance',
    label: 'Attendance Management',
    icon: Clock,
    route: 'attendance',
    permission: 'Attendance',
    section: 'TIME & LEAVE',
    children: [
      { id: 'attendance-desk', label: 'Attendance Desk', route: 'attendance', icon: Clock },
      { id: 'shifts-roster', label: 'Shifts & Roster', route: 'shifts-roster', icon: CalendarClock },
    ],
  },
  {
    id: 'leave',
    label: 'Leave Management',
    icon: CalendarDays,
    route: 'leave',
    permission: 'Leaves',
    section: 'TIME & LEAVE',
    children: [
      { id: 'leave-requests', label: 'Leave Requests', route: 'leave', icon: CalendarDays },
      { id: 'approvals', label: 'Pending Approvals', route: 'approvals', icon: ClipboardCheck },
      { id: 'holidays', label: 'Holiday Calendar', route: '/hr/leave?tab=holidays', icon: CalendarDays },
    ],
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
    id: 'onboarding',
    label: 'Onboarding',
    icon: UserCheck,
    route: 'onboarding',
    permission: 'Employees',
    hrOnly: true,
    section: 'TALENT & GROWTH',
    children: [
      { id: 'onboarding-pipeline', label: 'Onboarding Pipeline', route: 'onboarding', icon: UserCheck },
      { id: 'offboarding', label: 'Offboarding & Exits', route: 'offboarding', icon: LogOut },
    ],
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
    id: 'payroll',
    label: 'Payroll',
    icon: Wallet,
    route: 'payroll',
    permission: 'Payroll',
    section: 'COMPENSATION & INSIGHTS',
    children: [
      { id: 'payroll-runs', label: 'Payroll & Payslips', route: 'payroll', icon: Wallet },
      { id: 'lop', label: 'LOP Management', route: 'lop', icon: BadgeIndianRupee },
      { id: 'benefits-allowances', label: 'Benefits & Allowances', route: 'benefits-allowances', icon: ShieldCheck },
    ],
  },
  {
    id: 'reports',
    label: 'HR Reports & Analytics',
    icon: BarChart3,
    route: 'reports',
    permission: 'Reports & Audits',
    hrOnly: true,
    section: 'COMPENSATION & INSIGHTS',
    children: [
      { id: 'reports-hub', label: 'Reports & Exports', route: 'reports', icon: BarChart3 },
      { id: 'audit-logs', label: 'Audit Logs', route: 'audit-logs', icon: ShieldCheck },
    ],
  },
  {
    id: 'announcements',
    label: 'Announcements',
    icon: Megaphone,
    route: 'announcements',
    permission: 'Announcements',
    section: 'COMMUNICATION & ADMIN',
    children: [
      { id: 'announcements-feed', label: 'Announcements', route: 'announcements', icon: Megaphone },
      { id: 'notifications', label: 'Notifications', route: 'notifications', icon: Bell },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    route: 'hr-settings',
    permission: 'Settings',
    hrOnly: true,
    section: 'COMMUNICATION & ADMIN',
    children: [
      { id: 'hr-settings-main', label: 'HR Settings', route: 'hr-settings', icon: Settings },
      { id: 'my-profile', label: 'My Profile', route: 'my-profile', icon: UserCog },
      { id: 'account-settings', label: 'Account Settings', route: 'account-settings', icon: UserCog },
    ],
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
    const isPrivileged = role.includes('super admin') || role.includes('admin') || role.includes('hr');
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

  const isParentActive = (mod) => {
    if (isRouteActive(mod.route)) return true;
    if (Array.isArray(mod.children)) {
      return mod.children.some((child) => isRouteActive(child.route));
    }
    return false;
  };

  const [expandedIds, setExpandedIds] = useState(() => {
    const initial = {};
    SIDEBAR_MODULES.forEach((mod) => {
      if (mod.children && isParentActive(mod)) {
        initial[mod.id] = true;
      }
    });
    return initial;
  });

  useEffect(() => {
    setExpandedIds((prev) => {
      const next = { ...prev };
      visibleModules.forEach((mod) => {
        if (mod.children && isParentActive(mod)) {
          next[mod.id] = true;
        }
      });
      return next;
    });
  }, [currentRoute, location.search, visibleModules]);

  const toggleExpand = (id, e) => {
    e.preventDefault();
    e.stopPropagation();
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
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
            <div className="hidden md:block lg:hidden border-t border-slate-800 mx-2 my-1" />
          )}
          <div className={`px-2.5 pb-1 text-[10px] font-bold tracking-wider uppercase text-slate-400 select-none ${isMobileDrawer ? 'block' : 'hidden lg:block'}`}>
            {section.title}
          </div>

          {section.items.map((mod) => {
            const IconComp = mod.icon;
            const active = isParentActive(mod);
            const hasChildren = Array.isArray(mod.children) && mod.children.length > 0;
            const isExpanded = Boolean(expandedIds[mod.id]);
            const badgeValue = getBadgeForRoute(mod.route);
            const targetPath = resolveHrPath(mod.route);

            return (
              <div key={mod.id} className="flex flex-col">
                <div className="relative flex items-center">
                  <NavLink
                    to={targetPath}
                    end={mod.route === 'dashboard'}
                    onClick={() => onClose?.()}
                    title={mod.label}
                    className={`flex-1 flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <IconComp className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                      <span className={`truncate ${isMobileDrawer ? 'inline' : 'md:hidden lg:inline'}`}>
                        {mod.label}
                      </span>
                    </span>

                    <span className={`flex items-center gap-1.5 shrink-0 ${isMobileDrawer ? 'flex' : 'md:hidden lg:flex'}`}>
                      {badgeValue && (
                        <span
                          className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold tabular-nums ${
                            active ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-200 border border-slate-700'
                          }`}
                        >
                          {badgeValue}
                        </span>
                      )}
                      {hasChildren && (
                        <button
                          type="button"
                          onClick={(e) => toggleExpand(mod.id, e)}
                          aria-label={`Toggle ${mod.label} submenu`}
                          aria-expanded={isExpanded}
                          className={`p-0.5 rounded hover:bg-white/10 transition-colors ${active ? 'text-white' : 'text-slate-400'}`}
                        >
                          {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </span>
                  </NavLink>
                </div>

                {hasChildren && isExpanded && (
                  <div className={`${isMobileDrawer ? 'flex' : 'hidden lg:flex'} flex-col gap-0.5 pl-7 pr-1 pt-1 pb-0.5`}>
                    {mod.children.map((child) => {
                      const childActive = isRouteActive(child.route);
                      const childBadge = getBadgeForRoute(child.route);
                      return (
                        <NavLink
                          key={child.id}
                          to={resolveHrPath(child.route)}
                          end={child.route === 'dashboard'}
                          onClick={() => onClose?.()}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
                            childActive
                              ? 'bg-slate-800 text-blue-400 font-semibold'
                              : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                          }`}
                        >
                          <span className="truncate">{child.label}</span>
                          {childBadge && (
                            <span className="inline-flex items-center justify-center min-w-[18px] h-4 px-1 rounded-full bg-slate-800 text-slate-300 text-[10px] font-semibold tabular-nums">
                              {childBadge}
                            </span>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <>
      {/* Desktop (>=1024px) & Tablet (768-1023px) Deep Navy Enterprise Sidebar */}
      <aside
        aria-label="HR Navigation Sidebar"
        style={{ backgroundColor: '#0f172a', borderColor: '#1e293b' }}
        className="hr-sidebar-clean hr-sidebar-keep-dark hidden md:flex md:w-[72px] lg:w-[var(--rail,258px)] shrink-0 md:sticky md:top-0 md:h-[100dvh] flex-col border-r z-20 overflow-hidden select-none text-slate-100"
      >
        <div
          onClick={() => handleSelectRoute('dashboard')}
          style={{ borderColor: '#1e293b' }}
          className="h-16 px-4 flex items-center justify-center lg:justify-between border-b shrink-0 cursor-pointer"
        >
          <div className="hidden lg:flex items-center gap-2.5 min-w-0">
            <img
              src="/technomold-logo-dark.png"
              alt="Technomold HR Portal"
              className="h-8 w-auto max-w-[165px] object-contain"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-600/20 text-blue-400 border border-blue-500/30 shrink-0">
              HR
            </span>
          </div>
          <div
            className="flex lg:hidden w-9 h-9 rounded-lg bg-blue-600 items-center justify-center font-bold text-white text-xs shadow-sm"
            title="Technomold HR Portal"
          >
            HR
          </div>
        </div>

        {renderNavList(false)}
      </aside>

      {/* Mobile (<768px) Off-Canvas Navy Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="presentation">
          <div
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-sm"
            onClick={() => onClose?.()}
            aria-hidden="true"
          />

          <aside
            id="hr-mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
            style={{ backgroundColor: '#0f172a', borderColor: '#1e293b' }}
            className="hr-sidebar-clean hr-sidebar-keep-dark relative z-10 w-[82%] max-w-[310px] h-[100dvh] flex flex-col justify-between border-r shadow-2xl overflow-hidden text-slate-100"
          >
            <div style={{ borderColor: '#1e293b' }} className="h-16 flex items-center justify-between border-b shrink-0 px-4">
              <div
                onClick={() => handleSelectRoute('dashboard')}
                className="flex items-center gap-2 cursor-pointer min-w-0"
              >
                <img
                  src="/technomold-logo-dark.png"
                  alt="Technomold HR Portal"
                  className="h-8 w-auto max-w-[155px] object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-600/20 text-blue-400 border border-blue-500/30">
                  HR
                </span>
              </div>

              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => onClose?.()}
                className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 transition flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {renderNavList(true)}

            <div style={{ borderColor: '#1e293b' }} className="sm:hidden px-3 py-3 border-t shrink-0 bg-slate-900/60">
              <DashboardSwitcher />
            </div>
          </aside>
        </div>
      )}
    </>
  );
};

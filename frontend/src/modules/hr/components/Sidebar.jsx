import React, { useState, useEffect, useMemo, useRef } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { usePermissions } from '../../../auth/AuthContext.jsx';
import { Icon } from './Icon.jsx';
import { BrandLogo } from '../../../components/BrandLogo.jsx';
import { DashboardSwitcher } from '../../../components/DashboardSwitcher.jsx';
import { navItems } from '../data/mockData.js';
import { resolveHrPath } from '../routes.js';
import { getMyTasks, subscribeTasks } from '../services/taskStore.js';
import { useDbNotifications } from '../../../services/notificationsService.js';
import { getPendingCount, subscribeShifts } from '../services/shiftService.js';
import { getPendingLopCount, subscribeLop } from '../services/lopService.js';
import { getPendingLeaveCount, subscribeLeave } from '../services/leaveService.js';

// Clean grouping: ACCOUNT lo only "Settings" matrame untundi
const NAV_GROUPS = [
  {
    title: "MAIN",
    ids: ["dashboard", "overview", "teams", "announcements", "notifications"]
  },
  {
    title: "WORK",
    ids: ["attendance", "leave", "my-tasks", "tasks", "shifts", "shifts-roster"]
  },
  {
    title: "PAYROLL & GROWTH",
    ids: ["payroll", "benefits-allowances", "performance", "lop"]
  },
  {
    title: "ADMINISTRATION",
    ids: ["recruitment", "employee-management", "onboarding", "offboarding", "approvals", "reports", "documents"]
  },
  {
    title: "ACCOUNT",
    ids: ["settings"]
  }
];

const HR_ITEM_PERMISSION_MAP = {
  dashboard: 'Dashboard',
  overview: 'Dashboard',
  'employee-management': 'Employees',
  teams: 'Employees',
  recruitment: 'Employees',
  onboarding: 'Employees',
  offboarding: 'Employees',
  attendance: 'Attendance',
  leave: 'Leaves',
  approvals: 'Leaves',
  payroll: 'Payroll',
  lop: 'Payroll',
  'benefits-allowances': 'Payroll',
  performance: 'Performance',
  announcements: 'Announcements',
  notifications: 'Notifications',
  reports: 'Reports & Audits',
  'audit-logs': 'Reports & Audits',
  settings: 'Settings',
};

export const Sidebar = ({ currentRoute, setCurrentRoute, currentUser, onNavigate, mobileOpen = false, onClose }) => {
  const { canAccessModule } = usePermissions();
  const navigate = useNavigate();
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (mobileOpen) {
      closeBtnRef.current?.focus();
    }
  }, [mobileOpen]);

  const [taskCount, setTaskCount] = useState(() => {
    const list = getMyTasks(currentUser);
    return list.filter(t => t.status === "Pending" || t.status === "In Progress").length;
  });

  const { unreadCount } = useDbNotifications();
  const [shiftsPendingCount, setShiftsPendingCount] = useState(() => getPendingCount(currentUser));
  const [lopPendingCount, setLopPendingCount] = useState(() => getPendingLopCount());
  const [leavePendingCount, setLeavePendingCount] = useState(() => getPendingLeaveCount());

  useEffect(() => {
    const unsubTasks = subscribeTasks(() => {
      const list = getMyTasks(currentUser);
      setTaskCount(list.filter(t => t.status === "Pending" || t.status === "In Progress").length);
    });
    const unsubShifts = subscribeShifts(() => {
      setShiftsPendingCount(getPendingCount(currentUser));
    });
    const unsubLop = subscribeLop(() => {
      setLopPendingCount(getPendingLopCount());
    });
    const unsubLeave = subscribeLeave(() => {
      setLeavePendingCount(getPendingLeaveCount());
    });
    return () => {
      unsubTasks();
      unsubShifts();
      unsubLop();
      unsubLeave();
    };
  }, [currentUser]);

  const visibleNavItems = useMemo(() => {
    const role = (currentUser?.systemRole || currentUser?.role || "").toLowerCase();
    const isSuperAdmin = role.includes("super admin") || role.includes("admin");
    const isHR = role.includes("hr");
    const isPrivileged = isSuperAdmin || isHR;

    let allItems = [...navItems];

    const ensureItem = (newItem) => {
      if (!allItems.some(i => i.id === newItem.id)) {
        allItems.push(newItem);
      }
    };

    ensureItem({ id: "employee-management", label: "Employee Management", icon: "users" });
    ensureItem({ id: "recruitment", label: "Recruitment", icon: "briefcase" });
    ensureItem({ id: "offboarding", label: "Offboarding", icon: "log-out" });
    ensureItem({ id: "teams", label: "Teams", icon: "users" });
    ensureItem({ id: "announcements", label: "Announcements", icon: "megaphone" });
    ensureItem({ id: "lop", label: "LOP Management", icon: "alert-triangle" });
    ensureItem({ id: "settings", label: "Settings", icon: "settings" });

    return allItems.filter(item => {
      if (item.id === "holiday-calendar") return false;

      if (["recruitment", "offboarding", "audit-logs", "hr-settings", "hrsettings", "onboarding", "reports"].includes(item.id) && !isPrivileged) {
        return false;
      }
      if (["audit-logs", "hr-settings", "hrsettings"].includes(item.id)) {
        return false;
      }
      if (item.hrOnly && !isPrivileged) return false;
      const permModule = HR_ITEM_PERMISSION_MAP[item.id];
      if (permModule && !canAccessModule(permModule)) return false;
      return true;
    });
  }, [currentUser, canAccessModule]);

  const groupedSections = useMemo(() => {
    const assignedIds = new Set();
    const sections = NAV_GROUPS.map(group => {
      const items = group.ids
        .map(id => visibleNavItems.find(item => item.id === id))
        .filter(Boolean)
        .filter((item, index, self) => self.findIndex(t => t.id === item.id) === index);

      items.forEach(i => assignedIds.add(i.id));
      return { title: group.title, items };
    }).filter(sec => sec.items.length > 0);

    return sections;
  }, [visibleNavItems]);

  const handleSelectRoute = (id) => {
    const targetPath = resolveHrPath(id);
    navigate(targetPath);
    if (onNavigate) {
      onNavigate(id);
    } else if (setCurrentRoute) {
      setCurrentRoute(id);
    }
    onClose?.();
  };

  const getBadgeForItem = (item) => {
    if (item.id === "my-tasks" || item.id === "tasks") return taskCount > 0 ? taskCount : null;
    if (item.id === "notifications") return unreadCount > 0 ? unreadCount : null;
    if (item.id === "shifts-roster" || item.id === "shifts") return shiftsPendingCount > 0 ? shiftsPendingCount : null;
    if (item.id === "lop") return lopPendingCount > 0 ? lopPendingCount : null;
    if (item.id === "leave") return leavePendingCount > 0 ? leavePendingCount : null;
    return item.badge || null;
  };

  const isRouteActive = (itemId) => {
    return currentRoute === itemId ||
      (itemId === "dashboard" && (currentRoute === "overview" || currentRoute === "dashboard")) ||
      (itemId === "my-tasks" && (currentRoute === "tasks" || currentRoute === "my-tasks")) ||
      (itemId === "shifts-roster" && (currentRoute === "shifts" || currentRoute === "shifts-roster")) ||
      (itemId === "benefits-allowances" && (currentRoute === "benefits" || currentRoute === "benefits-allowances" || currentRoute === "bonus")) ||
      (itemId === "settings" && (currentRoute === "settings" || currentRoute === "hr-settings" || currentRoute === "hrsettings")) ||
      (itemId === "employee-management" && (currentRoute === "employees" || currentRoute === "employee-management")) ||
      (itemId === "recruitment" && (currentRoute === "recruitment" || currentRoute === "hiring")) ||
      (itemId === "offboarding" && (currentRoute === "offboarding" || currentRoute === "exit"));
  };

  return (
    <>
      <style>{`
        .hr-sidebar-clean {
          box-sizing: border-box;
          padding: 0 !important;
          margin-inline: 0 !important;
          min-width: 0;
          font-family: var(--font-primary);
        }

        .hr-sidebar-clean .hr-sidebar-brand {
          width: 100%;
          min-height: 70px;
          padding: 12px 10px !important;
          margin: 0 !important;
          gap: 8px;
        }

        .hr-sidebar-clean .hr-sidebar-logo {
          width: 100%;
          justify-content: center;
          padding: 0;
          margin: 0;
        }

        .hr-sidebar-clean .hr-sidebar-logo img,
        .hr-sidebar-clean .hr-sidebar-logo svg {
          max-width: 100%;
          object-fit: contain;
        }

        .hr-sidebar-clean .hr-sidebar-navigation {
          box-sizing: border-box;
          width: 100% !important;
          min-width: 0;
          padding: 12px 8px !important;
          margin: 0 !important;
          gap: 16px !important;
          align-items: stretch !important;
          overflow-x: hidden;
          overflow-y: auto;
          scrollbar-width: thin;
          scrollbar-color: var(--line) transparent;
        }

        .hr-sidebar-clean .hr-sidebar-section {
          width: 100%;
          min-width: 0;
          padding: 0 !important;
          margin: 0 !important;
          gap: 3px;
        }

        .hr-sidebar-clean .hr-sidebar-section-title {
          padding: 0 10px 5px !important;
          margin: 0 !important;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: .55px;
          line-height: 1.5;
          text-transform: uppercase;
        }

        .hr-sidebar-clean .hr-sidebar-link {
          box-sizing: border-box;
          width: 100% !important;
          min-width: 0;
          min-height: 42px;
          height: auto;
          padding: 11px 14px !important;
          margin: 0 !important;
          gap: 10px;
          border-radius: 9999px;
          justify-content: space-between;
          font-size: var(--font-base, 14px);
          font-weight: 500;
          line-height: 1.35;
          text-decoration: none;
        }

        .hr-sidebar-clean .hr-sidebar-link-content {
          flex: 1 1 auto;
          width: auto;
          min-width: 0;
          gap: 10px !important;
          align-items: center;
          padding: 0 !important;
          margin: 0 !important;
        }

        .hr-sidebar-clean .hr-sidebar-link-content svg {
          width: 16px;
          height: 16px;
          min-width: 16px;
          flex-shrink: 0;
        }

        .hr-sidebar-clean .hr-sidebar-label {
          flex: 1 1 auto;
          min-width: 0;
          white-space: normal !important;
          overflow: visible !important;
          text-overflow: clip !important;
          overflow-wrap: anywhere;
          font-size: var(--font-base, 14px);
          line-height: 1.4;
        }

        .hr-sidebar-clean .hr-sidebar-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 20px;
          height: 20px;
          padding: 0 5px;
          margin-left: auto;
          border-radius: 6px;
          font-size: 10px;
          font-weight: 600;
          line-height: 1;
          flex-shrink: 0;
        }

        @media (min-width: 768px) and (max-width: 1023px) {
          .hr-sidebar-clean .hr-sidebar-link {
            justify-content: center;
            min-height: 44px;
            padding: 8px !important;
          }
          .hr-sidebar-clean .hr-sidebar-link-content {
            flex: 0 0 auto;
            justify-content: center;
          }
          .hr-sidebar-clean .hr-sidebar-badge {
            position: absolute;
            top: 3px;
            right: 3px;
            min-width: 16px;
            height: 16px;
            padding: 0 4px;
            border-radius: 9999px;
            font-size: 9px;
          }
        }

        .hr-sidebar-clean .hr-sidebar-active-indicator {
          left: 0;
          top: 50%;
          width: 3px;
          height: 20px;
          transform: translateY(-50%);
          border-radius: 0 3px 3px 0;
        }

        .hr-sidebar-clean .hr-sidebar-link:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: -2px;
        }

        .hr-sidebar-clean .hr-sidebar-navigation::-webkit-scrollbar {
          width: 4px;
        }

        .hr-sidebar-clean .hr-sidebar-navigation::-webkit-scrollbar-track {
          background: transparent;
        }

        .hr-sidebar-clean .hr-sidebar-navigation::-webkit-scrollbar-thumb {
          background: var(--line);
          border-radius: 6px;
        }
      `}</style>

      {/* Desktop (>=1024px) & Tablet (768-1023px) Sidebar */}
      <aside
        aria-label="Sidebar Navigation"
        className="hr-sidebar-clean hidden md:flex md:w-[72px] lg:w-[var(--rail,236px)] shrink-0 md:sticky md:top-0 md:h-[100dvh] flex-col bg-transparent border-r border-line z-20 overflow-hidden select-none font-sans"
      >
        {/* 1. Technomold Logo Header */}
        <div className="hr-sidebar-brand flex items-center justify-center lg:justify-between border-b border-line shrink-0">
          <div
            onClick={() => handleSelectRoute("dashboard")}
            className="hr-sidebar-logo flex items-center cursor-pointer group min-w-0"
          >
            <BrandLogo className="hidden lg:block w-[var(--brand-logo-w,198px)] h-[var(--brand-logo-h,44px)] max-w-full object-contain select-none" />
            <div
              className="flex lg:hidden w-10 h-10 rounded-xl bg-accent/15 border border-accent/40 items-center justify-center font-display font-bold text-accent text-sm"
              title="Technomold HR Portal"
            >
              TM
            </div>
          </div>
        </div>

        {/* 2. Grouped Navigation List */}
        <nav
          aria-label="Main Navigation"
          className="hr-sidebar-navigation sidebar-scroll-container flex flex-1 min-h-0 flex-col overflow-y-auto overscroll-contain"
        >
          {groupedSections.map((section, idx) => (
            <div key={section.title} className="hr-sidebar-section flex flex-col">
              {idx > 0 && (
                <div className="hidden md:block lg:hidden border-t border-line/30 mx-2 my-1" />
              )}
              <div className="hr-sidebar-section-title text-muted select-none hidden lg:block">
                {section.title}
              </div>

              {section.items.map(item => {
                const targetPath = resolveHrPath(item.id);
                const routeActive = isRouteActive(item.id);
                const badgeValue = getBadgeForItem(item);

                return (
                  <NavLink
                    key={item.id}
                    to={targetPath}
                    end={item.id === "dashboard"}
                    title={badgeValue ? `${item.label} (${badgeValue})` : item.label}
                    aria-label={badgeValue ? `${item.label} (${badgeValue})` : item.label}
                    className={({ isActive }) => {
                      const active = isActive || routeActive;
                      return `hr-sidebar-link relative flex items-center text-left cursor-pointer group transition-all duration-150 ${
                        active
                          ? "bg-surface2 text-ink border border-line shadow-sm font-medium"
                          : "text-muted hover:bg-surface2/60 hover:text-ink border border-transparent"
                      }`;
                    }}
                  >
                    {({ isActive }) => {
                      const active = isActive || routeActive;
                      return (
                        <>
                          <div className="hr-sidebar-link-content flex items-center min-w-0">
                            <Icon
                              name={item.icon}
                              className="w-4 h-4 shrink-0 transition-colors"
                            />
                            <span className="hr-sidebar-label md:hidden lg:inline">{item.label}</span>
                          </div>

                          {badgeValue && (
                            <span
                              className={`hr-sidebar-badge tabular-nums font-num shrink-0 ${
                                active
                                  ? "bg-accent/15 text-accent border border-accent/30"
                                  : "bg-surface2 text-muted border border-line"
                              }`}
                            >
                              {badgeValue}
                            </span>
                          )}
                        </>
                      );
                    }}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      {/* Mobile (<768px) Off-Canvas Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="presentation">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => onClose?.()}
            aria-hidden="true"
          />

          <aside
            id="hr-mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
            style={{ backgroundColor: 'var(--drawer-bg, #071b26)' }}
            className="hr-sidebar-clean relative z-10 w-[80%] max-w-[320px] h-[100dvh] flex flex-col justify-between border-r border-line shadow-2xl overflow-y-auto overscroll-contain text-ink"
          >
            <div className="hr-sidebar-brand flex items-center justify-between border-b border-line shrink-0 px-3 py-2.5">
              <div
                onClick={() => handleSelectRoute("dashboard")}
                className="flex items-center cursor-pointer min-w-0"
              >
                <BrandLogo className="block w-[165px] h-[38px] max-w-full object-contain select-none" />
              </div>

              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => onClose?.()}
                className="w-11 h-11 rounded-xl bg-surface2 border border-line text-ink hover:border-accent/60 transition flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Close navigation menu"
              >
                <Icon name="x" className="w-5 h-5" />
              </button>
            </div>

            <nav
              aria-label="Mobile Main Navigation"
              className="hr-sidebar-navigation sidebar-scroll-container flex flex-1 min-h-0 flex-col overflow-y-auto overscroll-contain"
            >
              {groupedSections.map(section => (
                <div key={section.title} className="hr-sidebar-section flex flex-col">
                  <div className="hr-sidebar-section-title text-muted select-none">
                    {section.title}
                  </div>

                  {section.items.map(item => {
                    const targetPath = resolveHrPath(item.id);
                    const routeActive = isRouteActive(item.id);
                    const badgeValue = getBadgeForItem(item);

                    return (
                      <NavLink
                        key={item.id}
                        to={targetPath}
                        end={item.id === "dashboard"}
                        onClick={() => onClose?.()}
                        className={({ isActive }) => {
                          const active = isActive || routeActive;
                          return `hr-sidebar-link relative flex items-center text-left cursor-pointer group transition-all duration-150 min-h-[44px] ${
                            active
                              ? "bg-surface2 text-ink border border-line shadow-sm font-medium"
                              : "text-muted hover:bg-surface2/60 hover:text-ink border border-transparent"
                          }`;
                        }}
                      >
                        {({ isActive }) => {
                          const active = isActive || routeActive;
                          return (
                            <>
                              <div className="hr-sidebar-link-content flex items-center min-w-0">
                                <Icon
                                  name={item.icon}
                                  className="w-4 h-4 shrink-0 transition-colors"
                                />
                                <span className="hr-sidebar-label">{item.label}</span>
                              </div>

                              {badgeValue && (
                                <span
                                  className={`hr-sidebar-badge tabular-nums font-num shrink-0 ${
                                    active
                                      ? "bg-accent/15 text-accent border border-accent/30"
                                      : "bg-surface2 text-muted border border-line"
                                  }`}
                                >
                                  {badgeValue}
                                </span>
                              )}
                            </>
                          );
                        }}
                      </NavLink>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="sm:hidden px-3 py-3 border-t border-line/40 shrink-0">
              <DashboardSwitcher />
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
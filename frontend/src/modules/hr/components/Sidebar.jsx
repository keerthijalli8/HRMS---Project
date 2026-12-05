import React, { useState, useEffect, useMemo } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Icon } from './Icon.jsx';
import { BrandLogo } from '../../../components/BrandLogo.jsx';
import { navItems } from '../data/mockData.js';
import { resolveHrPath } from '../routes.js';
import { getMyTasks, subscribeTasks } from '../services/taskStore.js';
import { getUnreadCountForUser, subscribeNotifications } from '../services/notificationStore.js';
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

export const Sidebar = ({ currentRoute, setCurrentRoute, currentUser, onNavigate }) => {
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [taskCount, setTaskCount] = useState(() => {
    const list = getMyTasks(currentUser);
    return list.filter(t => t.status === "Pending" || t.status === "In Progress").length;
  });

  const [unreadCount, setUnreadCount] = useState(() => getUnreadCountForUser(currentUser));
  const [shiftsPendingCount, setShiftsPendingCount] = useState(() => getPendingCount(currentUser));
  const [lopPendingCount, setLopPendingCount] = useState(() => getPendingLopCount());
  const [leavePendingCount, setLeavePendingCount] = useState(() => getPendingLeaveCount());

  useEffect(() => {
    const unsubTasks = subscribeTasks(() => {
      const list = getMyTasks(currentUser);
      setTaskCount(list.filter(t => t.status === "Pending" || t.status === "In Progress").length);
    });
    const unsubNotifs = subscribeNotifications(() => {
      setUnreadCount(getUnreadCountForUser(currentUser));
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
      unsubNotifs();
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
      return true;
    });
  }, [currentUser]);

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
    setMobileMenuOpen(false);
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
    <aside className="hr-sidebar-clean w-full md:w-[var(--rail,236px)] shrink-0 md:sticky md:top-0 h-auto md:h-screen flex flex-col bg-transparent border-r border-line z-20 overflow-hidden select-none font-sans">
      <style>{`
        .hr-sidebar-clean {
          box-sizing: border-box;
          padding: 0 !important;
          margin-inline: 0 !important;
          min-width: 0;
          font-family: Manrope, sans-serif;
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
          min-height: 38px;
          height: auto;
          padding: 8px 9px !important;
          margin: 0 !important;
          gap: 6px;
          border-radius: 8px;
          justify-content: space-between;
          font-size: 12px;
          font-weight: 500;
          line-height: 1.4;
          text-decoration: none;
          box-shadow: none !important;
        }

        .hr-sidebar-clean .hr-sidebar-link-content {
          flex: 1 1 auto;
          width: auto;
          min-width: 0;
          gap: 9px !important;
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
          font-size: 12px;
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

        @media (max-width: 767px) {
          .hr-sidebar-clean .hr-sidebar-brand {
            min-height: 58px;
            padding: 8px 12px !important;
          }

          .hr-sidebar-clean .hr-sidebar-logo {
            justify-content: flex-start;
          }

          .hr-sidebar-clean .hr-sidebar-navigation {
            padding: 8px !important;
          }
        }
      `}</style>

      {/* 1. Technomold Logo Header */}
      <div className="hr-sidebar-brand flex items-center justify-between border-b border-line shrink-0">
        <div
          onClick={() => handleSelectRoute("dashboard")}
          className="hr-sidebar-logo flex items-center cursor-pointer group min-w-0"
        >
          <BrandLogo className="block w-[var(--brand-logo-w,198px)] h-[var(--brand-logo-h,44px)] max-w-full object-contain select-none" />
        </div>

        {/* Mobile Hamburger Button */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(prev => !prev)}
          className="md:hidden p-2 rounded-lg bg-surface2 border border-line text-ink hover:border-accent/60 transition cursor-pointer"
          aria-label="Toggle Navigation Menu"
          aria-expanded={mobileMenuOpen}
        >
          <Icon name={mobileMenuOpen ? "x" : "menu"} className="w-4 h-4" />
        </button>
      </div>

      {/* 2. Grouped Navigation List */}
      <nav
        aria-label="Main Navigation"
        className={`${
          mobileMenuOpen ? "flex max-h-[65vh]" : "hidden md:flex"
        } hr-sidebar-navigation sidebar-scroll-container flex-1 min-h-0 flex-col overflow-y-auto`}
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
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) => {
                    const active = isActive || routeActive;
                    return `hr-sidebar-link relative flex items-center text-left cursor-pointer group transition-colors ${
                      active
                        ? "bg-surface2 text-accent border border-line font-semibold"
                        : "text-muted hover:bg-surface2/60 hover:text-ink border border-transparent"
                    }`;
                  }}
                >
                  {({ isActive }) => {
                    const active = isActive || routeActive;
                    return (
                      <>
                        {/* Active Left Pill Indicator */}
                        {active && (
                          <span className="hr-sidebar-active-indicator absolute bg-accent" />
                        )}

                        <div className="hr-sidebar-link-content flex items-center min-w-0">
                          <Icon
                            name={item.icon}
                            className={`w-4 h-4 shrink-0 transition-colors ${
                              active ? "text-accent" : "text-muted group-hover:text-ink"
                            }`}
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
    </aside>
  );
};
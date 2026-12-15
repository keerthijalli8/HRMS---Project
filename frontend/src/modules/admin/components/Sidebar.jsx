import { useEffect, useMemo, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Bell,
  Building2,
  CalendarDays,
  ChevronDown,
  Clock3,
  FileBarChart2,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  Megaphone,
  Palette,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
  Workflow,
  X,
} from "lucide-react";
import { useAuth } from "../../../auth/AuthContext.jsx";
import { useCompanyTheme } from "../context/CompanyThemeContext";
import { BrandLogo } from "../../../components/BrandLogo.jsx";
import { DashboardSwitcher } from "../../../components/DashboardSwitcher.jsx";

import "../style/Sidebar.css";

const SIDEBAR_GROUPS = [
  {
    id: "overview",
    title: "Overview",
    collapsible: false,
    items: [
      { title: "Dashboard", path: "/admin/dashboard", icon: LayoutDashboard, end: true, permissionModule: "Dashboard" },
    ],
  },
  {
    id: "people",
    title: "People Management",
    collapsible: true,
    items: [
      { title: "Employees", path: "/admin/employees", icon: Users, permissionModule: "Employees" },
      { title: "Departments", path: "/admin/departments", icon: Building2, end: true, permissionModule: "Departments" },
      { title: "Department Hierarchy", path: "/admin/departments/records", icon: GitBranch, permissionModule: "Departments" },
    ],
  },
  {
    id: "attendance-leave",
    title: "Attendance & Leave",
    collapsible: true,
    items: [
      { title: "Attendance", path: "/admin/attendance", icon: Clock3, permissionModule: "Attendance" },
      { title: "Leaves", path: "/admin/leaves", icon: CalendarDays, permissionModule: "Leaves" },
      { title: "Holiday Calendar", path: "/admin/calendar", icon: CalendarDays, permissionModule: "Attendance" },
    ],
  },
  {
    id: "payroll-performance",
    title: "Payroll & Performance",
    collapsible: true,
    items: [
      { title: "Payroll", path: "/admin/payroll", icon: Wallet, permissionModule: "Payroll" },
      { title: "Performance", path: "/admin/performance", icon: TrendingUp, permissionModule: "Performance" },
    ],
  },
  {
    id: "organization",
    title: "Organization",
    collapsible: true,
    items: [
      { title: "Organization Profile", path: "/admin/organization", icon: Building2, permissionModule: "Organization Profile" },
      { title: "User Management", path: "/admin/users", icon: UserCog },
      { title: "Role Management", path: "/admin/roles", icon: ShieldCheck },
      { title: "Company Branding", path: "/admin/settings/branding", icon: Palette, permissionModule: "Company Branding" },
    ],
  },
  {
    id: "administration",
    title: "Administration",
    collapsible: true,
    items: [
      { title: "Permissions", path: "/admin/permissions", icon: KeyRound },
      { title: "Workflow Management", path: "/admin/workflows", icon: Workflow, permissionModule: "Workflow Management" },
      { title: "HR Configuration", path: "/admin/hr-configuration", icon: SlidersHorizontal, permissionModule: "HR Configuration" },
      { title: "Integrations", path: "/admin/integrations", icon: Link2, permissionModule: "Integrations" },
      { title: "Settings", path: "/admin/settings", icon: Settings, end: true, permissionModule: "Settings" },
    ],
  },
  {
    id: "communication",
    title: "Communication",
    collapsible: true,
    items: [
      { title: "Announcements", path: "/admin/announcements", icon: Megaphone, permissionModule: "Announcements" },
      { title: "Notifications", path: "/admin/notifications", icon: Bell, permissionModule: "Notifications" },
      { title: "Help & Support", path: "/admin/help-support", icon: LifeBuoy },
    ],
  },
  {
    id: "reports",
    title: "Reports",
    collapsible: false,
    items: [
      { title: "Reports & Audits", path: "/admin/reports", icon: FileBarChart2, permissionModule: "Reports & Audits" },
    ],
  },
];

function isPathInGroup(group, pathname) {
  return group.items.some((item) => {
    if (pathname === item.path) return true;
    if (!item.end && pathname.startsWith(`${item.path}/`)) return true;
    if (item.path === "/admin/leaves" && pathname.startsWith("/admin/leave")) return true;
    if (item.path === "/admin/departments" && pathname === "/admin/departments/add") return true;
    return false;
  });
}

function Sidebar({ mobileOpen = false, onClose }) {
  const location = useLocation();
  const { canAccessModule } = useAuth();
  const { branding } = useCompanyTheme() || {};
  const closeBtnRef = useRef(null);

  const visibleGroups = useMemo(() => {
    return SIDEBAR_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!item.permissionModule) return true;
        return canAccessModule ? canAccessModule(item.permissionModule) : true;
      }),
    })).filter((group) => group.items.length > 0);
  }, [canAccessModule]);

  const [openGroups, setOpenGroups] = useState(() => {
    const initial = {};
    SIDEBAR_GROUPS.forEach((group) => {
      initial[group.id] = !group.collapsible || group.id === "people" || group.id === "attendance-leave" || isPathInGroup(group, location.pathname);
    });
    return initial;
  });

  useEffect(() => {
    const activeGroup = visibleGroups.find((g) => isPathInGroup(g, location.pathname));
    if (activeGroup && activeGroup.collapsible) {
      setOpenGroups((prev) => (prev[activeGroup.id] ? prev : { ...prev, [activeGroup.id]: true }));
    }
  }, [location.pathname, visibleGroups]);

  useEffect(() => {
    if (mobileOpen) {
      closeBtnRef.current?.focus();
    }
  }, [mobileOpen]);

  const toggleGroup = (groupId) => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const logoUrl = branding?.logoUrl === "/technomold-logo.png"
    ? "/technomold-logo-transparent.png"
    : branding?.logoUrl || "/technomold-logo-transparent.png";

  return (
    <aside
      id="admin-nav-sidebar"
      aria-label="Admin sidebar"
      className={`admin-sidebar d-flex flex-column${mobileOpen ? " is-mobile-open" : ""}`}
    >
      <div className="sidebar-brand">
        <BrandLogo className="sidebar-logo" customSrc={logoUrl} alt={branding?.companyName || "Technomold IT Solutions Pvt Ltd"} />
        <div className="sidebar-brand-compact" title={branding?.companyName || "Technomold Admin"}>TM</div>
        <button
          ref={closeBtnRef}
          type="button"
          className="sidebar-mobile-close"
          onClick={() => onClose?.()}
          aria-label="Close navigation menu"
        >
          <X size={20} />
        </button>
      </div>

      <nav className="sidebar-navigation" aria-label="Admin navigation">
        {visibleGroups.map((group) => {
          const isOpen = !group.collapsible || Boolean(openGroups[group.id]);
          return (
            <div
              key={group.id}
              className={`sidebar-navigation-group${isOpen ? " is-open" : ""}`}
            >
              {group.collapsible ? (
                <button
                  type="button"
                  className="sidebar-section-title"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(group.id)}
                >
                  <span>{group.title}</span>
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
              ) : (
                <div className="sidebar-section-title" style={{ cursor: "default" }}>
                  <span>{group.title}</span>
                </div>
              )}
              <div className="sidebar-menu">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={Boolean(item.end)}
                      title={item.title}
                      aria-label={item.title}
                      onClick={() => onClose?.()}
                      className={({ isActive }) => (isActive ? "active" : "")}
                    >
                      <Icon size={16} strokeWidth={1.85} aria-hidden="true" />
                      <span>{item.title}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="sidebar-mobile-switcher">
        <DashboardSwitcher />
      </div>
    </aside>
  );
}

export default Sidebar;

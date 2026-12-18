import { useEffect, useMemo, useRef } from "react";
import { NavLink } from "react-router-dom";
import {
  Bell,
  Building2,
  CalendarDays,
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
    items: [
      { title: "Dashboard", path: "/admin/dashboard", icon: LayoutDashboard, end: true, permissionModule: "Dashboard" },
    ],
  },
  {
    id: "people",
    title: "People Management",
    items: [
      { title: "Employees", path: "/admin/employees", icon: Users, permissionModule: "Employees" },
      { title: "Departments", path: "/admin/departments", icon: Building2, end: true, permissionModule: "Departments" },
      { title: "Department Hierarchy", path: "/admin/departments/records", icon: GitBranch, permissionModule: "Departments" },
    ],
  },
  {
    id: "payroll-performance",
    title: "Payroll & Performance",
    items: [
      { title: "Payroll", path: "/admin/payroll", icon: Wallet, permissionModule: "Payroll" },
      { title: "Performance", path: "/admin/performance", icon: TrendingUp, permissionModule: "Performance" },
    ],
  },
  {
    id: "organization",
    title: "Organization",
    items: [
      { title: "Organization Profile", path: "/admin/organization", icon: Building2, permissionModule: "Organization Profile" },
      { title: "User Management", path: "/admin/users", icon: UserCog },
      { title: "Role Management", path: "/admin/roles", icon: ShieldCheck },
      { title: "Holiday Calendar", path: "/admin/calendar", icon: CalendarDays, permissionModule: "Attendance" },
      { title: "Company Branding", path: "/admin/settings/branding", icon: Palette, permissionModule: "Company Branding" },
    ],
  },
  {
    id: "administration",
    title: "Administration",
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
    items: [
      { title: "Announcements", path: "/admin/announcements", icon: Megaphone, permissionModule: "Announcements" },
      { title: "Notifications", path: "/admin/notifications", icon: Bell, permissionModule: "Notifications" },
      { title: "Help & Support", path: "/admin/help-support", icon: LifeBuoy },
    ],
  },
  {
    id: "reports",
    title: "Reports",
    items: [
      { title: "Reports & Audits", path: "/admin/reports", icon: FileBarChart2, permissionModule: "Reports & Audits" },
    ],
  },
];

function Sidebar({ mobileOpen = false, onClose }) {
  const { canAccessModule } = useAuth();
  const { branding, adminTheme = "light" } = useCompanyTheme() || {};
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

  useEffect(() => {
    if (mobileOpen) {
      closeBtnRef.current?.focus();
    }
  }, [mobileOpen]);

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
        <BrandLogo
          className="sidebar-logo"
          customSrc={logoUrl}
          alt={branding?.companyName || "Technomold IT Solutions Pvt Ltd"}
          forceTheme={adminTheme === "classic" ? "dark" : "light"}
        />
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
        {visibleGroups.map((group) => (
          <div key={group.id} className="sidebar-navigation-group">
            <div className="sidebar-section-title">
              <span>{group.title}</span>
            </div>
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
        ))}
      </nav>

      <div className="sidebar-mobile-switcher">
        <DashboardSwitcher />
      </div>
    </aside>
  );
}

export default Sidebar;

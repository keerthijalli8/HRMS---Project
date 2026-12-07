import { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import {
  LayoutDashboard, Users, Building2,
  Wallet, ChartNoAxesCombined, Megaphone, ShieldCheck, Settings, UserCog, KeyRound, Workflow,
  Link2, SlidersHorizontal, LifeBuoy, X,
} from "lucide-react";
import { useCompanyTheme } from "../context/CompanyThemeContext";
import { BrandLogo } from "../../../components/BrandLogo.jsx";
import { DashboardSwitcher } from "../../../components/DashboardSwitcher.jsx";

import "../style/Sidebar.css";

const menuGroups = [
    { title: "MAIN", items: [{ title: "Dashboard", path: "/admin/dashboard", icon: LayoutDashboard }] },
  { title: "ORGANIZATION MANAGEMENT", items: [
    { title: "Organization Profile", path: "/admin/organization", icon: Building2 },
    { title: "User Management", path: "/admin/users", icon: UserCog },
    { title: "Role Management", path: "/admin/roles", icon: ShieldCheck },
    { title: "Permissions", path: "/admin/permissions", icon: KeyRound },
  ] },
  { title: "PEOPLE MANAGEMENT", items: [
    { title: "Employees", path: "/admin/employees", icon: Users },
    { title: "Departments", path: "/admin/departments", icon: Building2 },
  ] },
  { title: "HR OPERATIONS", items: [
    { title: "Payroll", path: "/admin/payroll", icon: Wallet },
    { title: "HR Configuration", path: "/admin/hr-configuration", icon: SlidersHorizontal },
    { title: "Workflow Management", path: "/admin/workflows", icon: Workflow },
  ] },
  { title: "EMPLOYEE DEVELOPMENT", items: [
    { title: "Performance Management", path: "/admin/performance", icon: ChartNoAxesCombined },
  ] },
  { title: "COMMUNICATION", items: [
    { title: "Announcements", path: "/admin/announcements", icon: Megaphone },
  ] },
  { title: "ANALYTICS", items: [
    { title: "Reports & Audits", path: "/admin/reports", icon: ChartNoAxesCombined },
  ] },
  { title: "ADMINISTRATION", items: [
    { title: "Integrations", path: "/admin/integrations", icon: Link2 },
  ] },
  { title: "SUPPORT", items: [
    { title: "Help & Support", path: "/admin/help-support", icon: LifeBuoy },
  ] },
  { title: "ACCOUNT", items: [
    { title: "Settings", path: "/admin/settings", icon: Settings },
  ] },
];

function Sidebar({ mobileOpen = false, onClose }) {
  const { branding } = useCompanyTheme() || {};
  const closeBtnRef = useRef(null);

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
        <div className="sidebar-menu">
          {menuGroups.flatMap((group) => group.items).map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === "/admin/dashboard"}
                title={item.title}
                aria-label={item.title}
                onClick={() => onClose?.()}
                className={({ isActive }) => isActive ? "active" : ""}
              >
                <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                <span>{item.title}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
      <div className="sidebar-mobile-switcher">
        <DashboardSwitcher />
      </div>
    </aside>
  );
}

export default Sidebar;
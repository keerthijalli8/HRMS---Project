
import { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import { BrandLogo } from "../../../../components/BrandLogo.jsx";
import { DashboardSwitcher } from "../../../../components/DashboardSwitcher.jsx";

import {
  LayoutDashboard,
  Building2,
  Building,
  CreditCard,
  Layers,
  Receipt,
  Puzzle,
  Users,
  ChartNoAxesCombined,
  Activity,
  ShieldCheck,
  Headset,
  Settings,
  CalendarDays,
  X
} from "lucide-react";

const navigationItems = [
  { name: "Dashboard", path: "/super-admin/dashboard", icon: LayoutDashboard },
  { name: "Tenant Management", path: "/super-admin/tenants", icon: Building2 },
  { name: "Organization Details", path: "/super-admin/organizations", icon: Building },
  { name: "Subscription Details", path: "/super-admin/subscriptions", icon: CreditCard },
  { name: "Plan Management", path: "/super-admin/plans", icon: Layers },
  { name: "Billing", path: "/super-admin/billing", icon: Receipt },
  { name: "Module Management", path: "/super-admin/modules", icon: Puzzle },
  { name: "Platform Users", path: "/super-admin/platform-users", icon: Users },
  { name: "Usage Analytics", path: "/super-admin/analytics", icon: ChartNoAxesCombined },
  { name: "Monitoring", path: "/super-admin/monitoring", icon: Activity },
  {
    name: "Security & Audit Logs",
    path: "/super-admin/security-audit-logs",
    icon: ShieldCheck
  },
  { name: "Support", path: "/super-admin/support", icon: Headset },
  { name: "Company Calendar", path: "/super-admin/calendar", icon: CalendarDays },
  { name: "Settings", path: "/super-admin/settings/general", icon: Settings }
];

export default function Sidebar({ mobileOpen = false, onClose }) {
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (mobileOpen) {
      closeBtnRef.current?.focus();
    }
  }, [mobileOpen]);

  return (
    <aside id="superadmin-nav-sidebar" className="sidebar" aria-label="Super Admin navigation">
      <div className="sidebar-brand">
        <BrandLogo
          className="brand-logo"
          alt="TechnoMold IT Solutions Pvt Ltd"
        />
        <div className="sidebar-brand-compact" title="TechnoMold Super Admin">
          TM
        </div>
        <button
          ref={closeBtnRef}
          type="button"
          className="mobile-sidebar-close"
          onClick={() => onClose?.()}
          aria-label="Close navigation menu"
        >
          <X size={20} />
        </button>
      </div>

      <div className="sidebar-divider" />

      <div className="sidebar-section-label">
        <span>MAIN MENU</span>
      </div>

      <nav className="sidebar-navigation">
        {navigationItems.map((item) => {
          const Icon = item.icon;

          return (
            <NavLink
              key={item.name}
              to={item.path}
              end={item.path === "/super-admin/dashboard"}
              title={item.name}
              aria-label={item.name}
              onClick={() => onClose?.()}
              className={({ isActive }) =>
                `sidebar-link ${isActive ? "active" : ""}`
              }
            >
              <Icon size={16} strokeWidth={1.8} />
              <span>{item.name}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="sidebar-mobile-switcher">
        <DashboardSwitcher />
      </div>
    </aside>
  );
}

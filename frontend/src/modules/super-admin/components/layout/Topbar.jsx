import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Search,
  ChevronDown,
  Menu,
  CalendarDays,
  Sun,
  Check,
  UserRound,
  Settings,
  LogOut,
  X,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../../../auth/AuthContext.jsx";
import { useTheme } from "../../../../context/ThemeContext.jsx";
import { DashboardSwitcher } from "../../../../components/DashboardSwitcher.jsx";
import { NotificationBellButton } from "../../../../components/NotificationBellDrawer.jsx";
import { HeaderGpsPunchButton } from "../../../../components/HeaderGpsPunchButton.jsx";
import { hasBackendSession } from "../../../../api/index.js";
import { SUPERADMIN_PAGE_NAMES } from "../../routes";
import { buildSearchRegistry, matchesSearch } from "../../utils/globalSearchRegistry";

const pageNames = SUPERADMIN_PAGE_NAMES;

const demoCompanies = [
  "Acme Technologies",
  "Bluewave Solutions",
  "Nova Systems",
  "Vertex Digital",
  "Cloudbridge Pvt Ltd",
  "Global Systems",
  "Bright Solutions",
];

const readSearchStorage = (key) => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const highlightSearchText = (text, query) => {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return text;
  const escaped = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(${escaped.join("|")})`, "ig");
  return String(text).split(pattern).map((part, index) =>
    words.some((word) => part.toLowerCase() === word.toLowerCase())
      ? <mark className="topbar-search-match" key={`${part}-${index}`}>{part}</mark>
      : part
  );
};

export default function Topbar({ onMenuClick, mobileOpen = false, hamburgerRef }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user: authUser, logout } = useAuth();
  const pageName = pageNames[location.pathname] || "Super Admin";
  const dateLabel = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const [firstName, setFirstName] = useState(() => {
    const authFirst = authUser?.name ? authUser.name.trim().split(/\s+/)[0] : "";
    if (authFirst) return authFirst;
    try {
      return localStorage.getItem("superAdminFirstName") || "Admin";
    } catch {
      return "Admin";
    }
  });
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [popover, setPopover] = useState("");
  const { theme: globalTheme, setTheme: setGlobalTheme } = useTheme();
  const [theme, setTheme] = useState(() => {
    if (globalTheme === "light") return "light";
    try {
      return localStorage.getItem("superAdminTheme") || "monsoon";
    } catch {
      return "monsoon";
    }
  });
  const searchRef = useRef(null);
  const topbarRef = useRef(null);
  const companyNames = useMemo(() => {
    const backend = hasBackendSession();
    try {
      const saved = JSON.parse(
        localStorage.getItem("hrms.superadmin.tenants.v1") || "[]"
      );
      const names = Array.isArray(saved)
        ? saved.map((tenant) => tenant.name).filter(Boolean)
        : [];
      return backend ? [...new Set(names)] : [...new Set([...demoCompanies, ...names])];
    } catch {
      return backend ? [] : demoCompanies;
    }
  }, []);

  useEffect(() => {
    if (globalTheme === "light" && theme !== "light") {
      setTheme("light");
    } else if (globalTheme === "dark" && theme === "light") {
      setTheme("monsoon");
    }
  }, [globalTheme]);

  useEffect(() => {
    const rootEl = topbarRef.current?.closest('.mod-superadmin');
    if (rootEl) {
      rootEl.setAttribute('data-theme', theme);
    }
    try {
      localStorage.setItem("superAdminTheme", theme);
    } catch {
      // The selected theme remains active for the current page.
    }
  }, [theme]);

  useEffect(() => {
    const handleShortcut = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.querySelector("input")?.focus();
      }
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    setMobileSearchOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const closePopovers = (event) => {
      if (!topbarRef.current?.contains(event.target)) {
        setPopover("");
        setSearchOpen(false);
        setMobileSearchOpen(false);
      }
    };

    document.addEventListener("pointerdown", closePopovers);
    return () => document.removeEventListener("pointerdown", closePopovers);
  }, []);

  useEffect(() => {
    const updateName = () => {
      try {
        setFirstName(localStorage.getItem("superAdminFirstName") || "Admin");
      } catch {
        setFirstName("Admin");
      }
    };

    window.addEventListener("superAdminProfileUpdated", updateName);
    return () => window.removeEventListener("superAdminProfileUpdated", updateName);
  }, []);

  const searchResults = useMemo(() => {
    const term = search.trim();
    if (!term) return [];

    const pages = buildSearchRegistry().filter((item) =>
      matchesSearch(item, term)
    );
    const companies = companyNames
      .map((name) => ({
        id: `company-${name}`,
        label: name,
        path: `/super-admin/organizations?search=${encodeURIComponent(name)}`,
        kind: "Company",
        searchText: name,
      }));
    const tenants = readSearchStorage("hrms.superadmin.tenants.v1").map((tenant) => ({
      id: `tenant-${tenant.id || tenant.name}`,
      label: tenant.name || tenant.id || "Tenant",
      path: `/super-admin/tenants?search=${encodeURIComponent(tenant.name || tenant.id || "")}`,
      kind: "Tenant",
      searchText: `${tenant.name || ""} ${tenant.id || ""} ${tenant.licenseKey || tenant.license?.key || ""}`,
    }));

    let users = [];
    let tickets = [];
    try {
      const savedUsers = JSON.parse(
        localStorage.getItem("hrms.superadmin.platformusers.v2") || "[]"
      );
      users = Array.isArray(savedUsers)
        ? savedUsers
            .map((user) => ({
              id: `user-${user.id}`,
              label: `${user.name || user.email} · ${user.role || "Platform user"}`,
              path: `/super-admin/platform-users?search=${encodeURIComponent(user.name || user.email || "")}`,
              kind: "Platform User",
              searchText: `${user.name || ""} ${user.email || ""} ${user.role || ""}`,
            }))
        : [];
      const savedTickets = JSON.parse(
        localStorage.getItem("hrms_super_admin_support_v2") || "[]"
      );
      tickets = Array.isArray(savedTickets)
        ? savedTickets
            .map((ticket) => ({
              id: `ticket-${ticket.id}`,
              label: `${ticket.id}: ${ticket.subject}`,
              path: `/super-admin/support?search=${encodeURIComponent(ticket.subject || ticket.id)}`,
              kind: "Support Ticket",
              searchText: `${ticket.subject || ""} ${ticket.company || ""} ${ticket.id || ""}`,
            }))
        : [];
    } catch {
      users = [];
      tickets = [];
    }

    const invoices = readSearchStorage("hrms.superadmin.billing.invoices.v1").map((invoice) => ({
      id: `invoice-${invoice.id}`,
      label: invoice.id,
      path: `/super-admin/billing?tab=invoices&search=${encodeURIComponent(invoice.id || "")}`,
      kind: "Invoice",
      searchText: `${invoice.id || ""} ${invoice.company || ""} ${invoice.status || ""}`,
    }));
    const plans = readSearchStorage("hrms.superadmin.plans.v2").map((plan) => ({
      id: `plan-${plan.id}`,
      label: plan.name,
      path: `/super-admin/plans?tab=plans&search=${encodeURIComponent(plan.name || "")}`,
      kind: "Subscription Plan",
      searchText: `${plan.name || ""} ${plan.tier || ""}`,
    }));
    const dynamicRecords = [...companies, ...tenants, ...users, ...tickets, ...invoices, ...plans]
      .filter((item) => matchesSearch(item, term));
    return [...pages, ...dynamicRecords].slice(0, 10);
  }, [companyNames, search]);

  return (
    <header className="topbar" ref={topbarRef}>
      <div className="topbar-left">
        <button
          ref={hamburgerRef}
          type="button"
          data-touch="compact"
          className="mobile-menu-button"
          onClick={onMenuClick}
          aria-label="Open navigation menu"
          aria-expanded={mobileOpen}
          aria-controls="superadmin-nav-sidebar"
        >
          <Menu size={21} />
        </button>

        <h1 className="topbar-page-title">{pageName}</h1>
      </div>

      <div className="topbar-right">
        <button
          type="button"
          data-touch="compact"
          className="topbar-mobile-search-btn"
          aria-label="Open search"
          onClick={() => {
            setMobileSearchOpen(true);
            window.setTimeout(() => searchRef.current?.querySelector("input")?.focus(), 40);
          }}
        >
          <Search size={17} />
        </button>

        <div className={`topbar-search-wrap${mobileSearchOpen ? " is-mobile-open" : ""}`} ref={searchRef}>
          <div className="topbar-search">
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search modules..."
              aria-label="Search pages and companies"
              value={search}
              onFocus={() => setSearchOpen(true)}
              onChange={(event) => {
                setSearch(event.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setSearchOpen(false);
                  setMobileSearchOpen(false);
                }
                if (event.key === "Enter" && searchResults[0]) {
                  navigate(searchResults[0].path);
                  setSearch("");
                  setSearchOpen(false);
                  setMobileSearchOpen(false);
                }
              }}
            />
            {!search && <kbd className="topbar-search-kbd">Ctrl K</kbd>}
          </div>

          {mobileSearchOpen && (
            <button
              type="button"
              className="topbar-mobile-search-close"
              aria-label="Close search"
              onClick={() => {
                setSearchOpen(false);
                setMobileSearchOpen(false);
              }}
            >
              <X size={17} />
            </button>
          )}

          {searchOpen && search.trim() && (
            <div className="topbar-popover topbar-search-popover">
              {searchResults.length ? (
                <div className="topbar-search-results" role="listbox">
                  {searchResults.map((item) => (
                    <button
                      type="button"
                      role="option"
                      key={item.id}
                      onClick={() => {
                        navigate(item.path);
                        setSearch("");
                        setSearchOpen(false);
                        setMobileSearchOpen(false);
                      }}
                    >
                      <span>{highlightSearchText(item.label, search)}</span>
                      <small>{item.parent ? `${item.kind} · ${item.parent}` : item.kind}</small>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="topbar-empty">No matching pages or companies.</p>
              )}
            </div>
          )}
        </div>

        <HeaderGpsPunchButton />
        <div className="topbar-action-wrap topbar-notification-wrap">
          <NotificationBellButton
            iconSize={17}
            onBeforeOpen={() => {
              setSearchOpen(false);
              setPopover("");
            }}
          />
        </div>

        <div className="topbar-switcher-wrap">
          <DashboardSwitcher />
        </div>

        <div className="topbar-profile-anchor">
          <button
            type="button"
            data-touch="compact"
            className="profile-menu"
            title={authUser?.name || firstName}
            aria-label="Open profile menu"
            aria-haspopup="menu"
            aria-expanded={popover === "profile"}
            onClick={() => {
              setSearchOpen(false);
              setPopover(popover === "profile" ? "" : "profile");
            }}
          >
            <div className="profile-avatar">
              {firstName.charAt(0).toUpperCase()}
            </div>
          </button>
          {popover === "profile" && (
            <div className="topbar-popover topbar-menu topbar-profile-menu" role="menu" aria-label="Super Admin profile menu">
              <div className="topbar-profile-header">
                <div className="topbar-profile-avatar">
                  {firstName.charAt(0).toUpperCase()}
                </div>
                <div className="topbar-profile-meta">
                  <strong>{authUser?.name || firstName}</strong>
                  <small>{authUser?.designation || authUser?.role || authUser?.email || "Super Admin"}</small>
                </div>
              </div>
              <button type="button" role="menuitem" onClick={() => { navigate("/super-admin/settings/profile"); setPopover(""); }}>
                <UserRound size={15} />
                <span>My profile</span>
              </button>
              <button type="button" role="menuitem" onClick={() => { navigate("/super-admin/settings"); setPopover(""); }}>
                <Settings size={15} />
                <span>Settings</span>
              </button>
              <div className="topbar-profile-divider" />
              <button
                type="button"
                role="menuitem"
                className="topbar-profile-signout"
                onClick={() => {
                  setPopover("");
                  logout();
                  navigate("/login", { replace: true });
                }}
              >
                <LogOut size={15} />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

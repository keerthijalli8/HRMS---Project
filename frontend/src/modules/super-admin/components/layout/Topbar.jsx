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
import { apiClient, hasBackendSession } from "../../../../api/index.js";
import { subscribeLiveSync } from "../../../../services/liveSync.js";
import { SUPERADMIN_PAGE_NAMES } from "../../routes";
import { getNotificationDestination } from "../../utils/notificationNavigation";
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

const initialNotifications = [
  {
    id: "notification-1",
    type: "subscriptionRenewal",
    relatedModule: "Subscription Details",
    targetSubmodule: "Overview",
    filterType: "focus",
    filterValue: "expiring",
    title: "Subscription renewal approaching",
    detail: "Bluewave Solutions renews in 2 days.",
    time: "15 minutes ago",
    read: false,
    relatedRecordId: "SUB-002",
  },
  {
    id: "notification-2",
    type: "organizationReview",
    relatedModule: "Tenant Management",
    targetSubmodule: "Overview",
    filterType: "status",
    filterValue: "Pending",
    title: "New organization awaiting review",
    detail: "Cloudbridge Pvt Ltd submitted a registration request.",
    time: "1 hour ago",
    read: false,
    relatedRecordId: "Cloudbridge Pvt Ltd",
  },
  {
    id: "notification-3",
    type: "monitoringResolved",
    relatedModule: "Monitoring",
    targetSubmodule: "Incidents & Alerts",
    filterType: "status",
    filterValue: "Resolved",
    title: "Monitoring alert resolved",
    detail: "Payroll API response time is back within target.",
    time: "Yesterday",
    read: true,
    relatedRecordId: "INC-1003",
  },
  {
    id: "notification-4",
    type: "supportTicket",
    relatedModule: "Support Management",
    targetSubmodule: "Support Tickets",
    filterType: "status",
    filterValue: "Open",
    title: "New support ticket",
    detail: "ABC Technologies opened a priority support ticket.",
    time: "2 hours ago",
    read: true,
    relatedRecordId: "TKT-001",
  },
  {
    id: "notification-5",
    type: "invoiceOverdue",
    relatedModule: "Billing",
    targetSubmodule: "Invoices",
    filterType: "status",
    filterValue: "Overdue",
    title: "Invoice overdue",
    detail: "Global Systems invoice INV-003 is overdue.",
    time: "3 hours ago",
    read: true,
    relatedRecordId: "INV-003",
  },
  {
    id: "notification-6",
    type: "paymentReceived",
    relatedModule: "Billing",
    targetSubmodule: "Invoices",
    filterType: "status",
    filterValue: "Paid",
    title: "Payment received",
    detail: "ABC Technologies paid invoice INV-001.",
    time: "Yesterday",
    read: true,
    relatedRecordId: "INV-001",
  },
  {
    id: "notification-7",
    type: "securityAlert",
    relatedModule: "Security & Audit Logs",
    targetSubmodule: "Security Alerts",
    filterType: "tab",
    filterValue: "alerts",
    title: "Security alert detected",
    detail: "A high-severity security event requires review.",
    time: "Yesterday",
    read: true,
    relatedRecordId: "Unauthorized Access Attempt",
  },
  {
    id: "notification-8",
    type: "platformUserCreated",
    relatedModule: "Platform Users",
    targetSubmodule: "All Users",
    filterType: "status",
    filterValue: "Active",
    title: "Platform user created",
    detail: "A new platform user was added successfully.",
    time: "Yesterday",
    read: true,
    relatedRecordId: "Admin One",
  },
  {
    id: "notification-9",
    type: "licenseActivationPending",
    relatedModule: "Tenant Management",
    targetSubmodule: "License Management",
    filterType: "status",
    filterValue: "Awaiting Activation",
    title: "License activation pending",
    detail: "Cloudbridge Pvt Ltd is awaiting license activation.",
    time: "2 days ago",
    read: true,
    relatedRecordId: "Cloudbridge Pvt Ltd",
  },
  {
    id: "notification-10",
    type: "moduleAccessChanged",
    relatedModule: "Module Management",
    targetSubmodule: "Activity History",
    filterType: "activity",
    filterValue: "Tenant Access Enabled",
    title: "Module access changed",
    detail: "Employee Management access was updated.",
    time: "2 days ago",
    read: true,
    relatedRecordId: "Acme Technologies",
  },
  {
    id: "notification-11",
    type: "subscriptionRenewal",
    relatedModule: "Subscription Details",
    targetSubmodule: "Overview",
    filterType: "focus",
    filterValue: "expiring",
    title: "New renewal reminder",
    detail: "Bluewave Solutions subscription renewal needs attention.",
    time: "Just now",
    read: false,
    relatedRecordId: "SUB-002",
  },
];

function readNotifications() {
  const backend = hasBackendSession();
  const normalize = (item) => ({
    ...item,
    notificationId: item.notificationId || item.id,
    description: item.description || item.detail,
    timestamp: item.timestamp || item.time,
    relatedRecordId: item.relatedRecordId || null,
    read: Boolean(item.read),
  });

  if (backend) {
    try {
      const saved = localStorage.getItem("superAdminNotifications");
      const parsed = saved ? JSON.parse(saved) : null;
      return Array.isArray(parsed)
        ? parsed
            .filter((item) => !String(item?.id || "").startsWith("notification-"))
            .map(normalize)
        : [];
    } catch {
      return [];
    }
  }

  try {
    const saved = localStorage.getItem("superAdminNotifications");
    const parsed = saved ? JSON.parse(saved) : null;
    if (!Array.isArray(parsed)) return initialNotifications.map(normalize);
    const savedById = new Map(parsed.map((item) => [item.id, item]));
    return initialNotifications.map((item) => normalize({ ...item, ...savedById.get(item.id) }));
  } catch {
    return initialNotifications.map(normalize);
  }
}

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
  const [notifications, setNotifications] = useState(readNotifications);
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
    let active = true;
    const isAnnVisible = (ann, nowMs = Date.now()) => {
      if (!ann) return false;
      const st = String(ann.status || "Published").toLowerCase();
      if (st === "draft" || st === "drafts" || st === "archived") return false;
      if (st === "scheduled" && ann.publishAt) {
        const ts = Date.parse(ann.publishAt);
        return !Number.isNaN(ts) && ts <= nowMs;
      }
      return true;
    };

    const mergeRemote = (serverNotifs, serverAnns) => {
      if (!active) return;
      setNotifications((previous) => {
        const prevById = new Map((Array.isArray(previous) ? previous : []).map((n) => [String(n.id), n]));
        let savedById = new Map();
        try {
          const saved = JSON.parse(localStorage.getItem("superAdminNotifications") || "[]");
          if (Array.isArray(saved)) {
            savedById = new Map(saved.map((n) => [String(n.id), n]));
          }
        } catch {
          // ignore
        }

        const mappedServer = (Array.isArray(serverNotifs) ? serverNotifs : []).map((n) => {
          const id = String(n.id);
          const prev = prevById.get(id) || savedById.get(id);
          const annId = n.meta?.announcementId ? String(n.meta.announcementId) : undefined;
          return {
            id,
            notificationId: id,
            announcementId: annId,
            type: annId || String(n.category || "").toLowerCase() === "announcement" ? "announcement" : n.category || "system",
            title: n.title,
            detail: n.message || n.desc || "",
            description: n.message || n.desc || "",
            time: (n.createdAt || "").slice(0, 10) || "Just now",
            timestamp: n.createdAt || "",
            read: prev ? Boolean(prev.read) : Boolean(n.isRead),
            relatedRecordId: null,
          };
        });

        const coveredAnnIds = new Set(mappedServer.map((n) => n.announcementId).filter(Boolean).map(String));
        const mappedAnns = (Array.isArray(serverAnns) ? serverAnns : [])
          .filter((a) => isAnnVisible(a))
          .filter((a) => !coveredAnnIds.has(String(a.id)))
          .map((a) => {
            const id = `ANN_NOTIF_${a.id}`;
            const prev = prevById.get(id) || savedById.get(id);
            const ts = a.publishAt || a.createdAt || "";
            const body = a.message || a.content || a.description || "";
            return {
              id,
              notificationId: id,
              announcementId: String(a.id),
              type: "announcement",
              title: a.title || "Announcement",
              detail: body,
              description: body,
              time: (typeof ts === "string" ? ts.slice(0, 10) : "") || "Announcement",
              timestamp: ts,
              read: prev ? Boolean(prev.read) : false,
              relatedRecordId: null,
            };
          });

        const remoteIds = new Set([...mappedServer, ...mappedAnns].map((item) => item.id));
        const existingLocal = (Array.isArray(previous) ? previous : []).filter(
          (item) =>
            !String(item.id).startsWith("NOTIF_") &&
            !String(item.id).startsWith("ANN_NOTIF_") &&
            !remoteIds.has(String(item.id))
        );
        return [...mappedServer, ...mappedAnns, ...existingLocal];
      });
    };

    const syncSuperAdminNotifs = () => {
      if (!hasBackendSession()) {
        try {
          const demoAnns = [
            ...(JSON.parse(localStorage.getItem("hrms_mgr_announcements_v1") || "[]") || []),
            ...(JSON.parse(localStorage.getItem("hrms_announcements_v1") || "[]") || []),
            ...(JSON.parse(localStorage.getItem("hrms_emp_announcements") || "[]") || []),
          ];
          const byId = new Map();
          demoAnns.forEach((a) => {
            if (a && a.id && !byId.has(String(a.id))) byId.set(String(a.id), a);
          });
          if (byId.size) {
            mergeRemote([], Array.from(byId.values()));
          }
        } catch {
          // ignore
        }
        return Promise.resolve();
      }
      return Promise.all([
        apiClient.get("/v1/notifications").catch(() => null),
        apiClient.get("/v1/announcements").catch(() => null),
      ])
        .then(([notifRes, annRes]) => {
          const dbNotifs = Array.isArray(notifRes?.data) ? notifRes.data : [];
          const dbAnns = Array.isArray(annRes?.data) ? annRes.data : [];
          mergeRemote(dbNotifs, dbAnns);
        })
        .catch(() => {});
    };

    syncSuperAdminNotifs();
    const unsub = subscribeLiveSync(
      ["notifications", "announcements", "holidays", "state"],
      syncSuperAdminNotifs
    );
    window.addEventListener("storage", syncSuperAdminNotifs);
    return () => {
      active = false;
      unsub();
      window.removeEventListener("storage", syncSuperAdminNotifs);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        "superAdminNotifications",
        JSON.stringify(notifications)
      );
    } catch {
      // Notification state remains available for the current page.
    }
  }, [notifications]);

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

  const unreadCount = notifications.filter((item) => !item.read).length;
  const newNotifications = notifications.filter((item) => !item.read);

  const toggleNotification = (notification) => {
    setNotifications((previous) =>
      previous.map((item) =>
        item.id === notification.id ? { ...item, read: true } : item
      )
    );
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:") && String(notification.id).startsWith("NOTIF_")) {
      apiClient.patch(`/v1/notifications/${encodeURIComponent(notification.id)}/read`, { isRead: true }).catch(() => {});
    }
    setPopover("");
    navigate(getNotificationDestination(notification));
  };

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

        <div className="topbar-action-wrap topbar-notification-wrap">
          <button
            type="button"
            data-touch="compact"
            className="topbar-icon-button notification-button"
            title="Notifications"
            aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
            aria-expanded={popover === "notifications"}
            onClick={() => {
              setSearchOpen(false);
              setPopover(popover === "notifications" ? "" : "notifications");
            }}
          >
            <Bell size={17} />
            <span
              className={`notification-count${unreadCount === 0 ? " is-zero" : ""}`}
              aria-label={`${unreadCount} unread notifications`}
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          </button>
          {popover === "notifications" && (
            <div className="topbar-popover topbar-notifications">
              <div className="topbar-notifications-heading">
                <strong>Notifications</strong>
              </div>
              {newNotifications.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`topbar-notification ${item.read ? "is-read" : ""}`}
                  onClick={() => toggleNotification(item)}
                >
                  <span className="topbar-notification-title">
                    {!item.read && <i />}
                    {item.title}
                  </span>
                  <span>{item.detail}</span>
                  <small>{item.time}</small>
                </button>
              ))}
              {!newNotifications.length && (
                <p className="topbar-empty">You’re all caught up.</p>
              )}
            </div>
          )}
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

import { useMemo, useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useNavigation } from "../../context/NavigationContext.jsx";
import {
  Area,
  AreaChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  readSubscriptionRecords,
  SUBSCRIPTION_RECORDS_UPDATED_EVENT,
  SUBSCRIPTION_STORAGE_KEY,
} from "../../utils/subscriptionRecords.js";
import {
  readTenantRecords,
  TENANT_RECORDS_UPDATED_EVENT,
  TENANT_STORAGE_KEY,
} from "../../utils/licenseKeys.js";
import {
  PLATFORM_USERS_STORAGE_KEY,
  PLATFORM_USERS_UPDATED_EVENT,
  readPlatformUserRecords,
} from "../../utils/platformUserRecords.js";
import {
  getDashboardPlanDistribution,
  getDashboardRecentActivities,
  getDashboardSubscriptionMetrics,
  getDashboardUserGrowthData,
} from "../../utils/dashboardMetrics.js";

import {
  Building2,
  Building,
  Users,
  CreditCard,
  IndianRupee,
  Clock,
  TrendingUp,
  TrendingDown,
  Activity,
  Server,
  Database,
  ArrowUpRight,
  ArrowRight,
  CircleCheck,
  Zap,
  UserPlus,
  Plus,
  FileText,
  LayoutDashboard,
  HeartPulse,
  ChartNoAxesCombined,
  List,
  Search,
  Filter,
  Eye,
  X,
  ShieldAlert,
} from "lucide-react";

import "./Dashboard.css";
import { apiClient, hasBackendSession } from "../../../../api/index.js";
import { subscribeLiveSync } from "../../../../services/liveSync.js";

const kpiData = [
  {
    title: "Total Tenants",
    value: "",
    change: "",
    trend: "up",
    description: "Saved tenant records",
    icon: Building2,
    color: "mint",
    path: "/super-admin/tenants",
    filter: "all",
  },
  {
    title: "Active Organizations",
    value: "",
    change: "",
    trend: "up",
    description: "Tenants with active status",
    icon: Building,
    color: "violet",
    path: "/super-admin/organizations",
    filter: "active",
  },
  {
    title: "Platform Users",
    value: "",
    change: "",
    trend: "up",
    description: "Saved platform-user records",
    icon: Users,
    color: "blue",
    path: "/super-admin/platform-users",
    filter: "all",
  },
  {
    title: "Active Subscriptions",
    value: "",
    change: "",
    trend: "up",
    description: "Verified active records",
    icon: CreditCard,
    color: "mint",
    path: "/super-admin/subscriptions",
    filter: "active",
  },
  {
    title: "Monthly Revenue",
    value: "",
    change: "",
    trend: "up",
    description: "Paid active subscriptions",
    icon: IndianRupee,
    color: "gold",
    path: "/super-admin/billing",
    filter: "paid",
  },
  {
    title: "Pending Payments",
    value: "",
    change: "",
    trend: "down",
    description: "Pending or overdue records",
    icon: Clock,
    color: "orange",
    path: "/super-admin/billing",
    filter: "pending",
  },
];

const dashboardSections = [
  { id: "overview", label: "Overview", count: "6 KPIs" },
  { id: "health", label: "Platform Health", count: "4" },
  { id: "subscriptions", label: "Subscriptions" },
  { id: "analytics", label: "Usage Analytics", count: "3" },
  { id: "activities", label: "Recent Activities", count: "5" },
  { id: "security", label: "Security Logs" },
];

const securityRecords = [];
const TENANT_ACTIVATION_ACTIVITY_KEY = "superAdminTenantActivationActivity";
const LEGACY_TENANT_ACTIVATION_ACTIVITY_KEY = "hrms.superadmin.activation.history.v1";

function readDashboardActivationHistory() {
  try {
    const stored =
      localStorage.getItem(TENANT_ACTIVATION_ACTIVITY_KEY) ||
      localStorage.getItem(LEGACY_TENANT_ACTIVATION_ACTIVITY_KEY);
    if (!stored) return { records: [], error: "" };

    const records = JSON.parse(stored);
    if (!Array.isArray(records)) {
      throw new TypeError("Tenant activation history must be stored as an array.");
    }
    return {
      records: records.filter((record) => record && typeof record === "object"),
      error: "",
    };
  } catch (error) {
    console.error("Unable to load tenant activity for the dashboard.", error);
    return {
      records: [],
      error: "Tenant activity could not be loaded from browser storage.",
    };
  }
}

const securitySummaryCards = [
  {
    label: "Total Security Events",
    value: securityRecords.length,
    filter: "all",
    tab: "all",
    tone: "mint",
  },
  {
    label: "Failed Login Attempts",
    value: securityRecords.filter((record) =>
      record.type === "Login" && record.status === "Failed"
    ).length,
    filter: "failed",
    tab: "login",
    tone: "orange",
  },
  {
    label: "Suspicious Activities",
    value: securityRecords.filter((record) => record.type === "Suspicious").length,
    filter: "suspicious",
    tab: "alerts",
    tone: "violet",
  },
  {
    label: "Active Security Alerts",
    value: securityRecords.filter((record) =>
      record.severity === "High" && record.status === "Open"
    ).length,
    filter: "active",
    tab: "alerts",
    tone: "red",
  },
];

function SectionHeading({ title, subtitle, action, onAction }) {
  return (
    <div className="dash-section-heading">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>

      {action && (
        <button className="dash-text-action" onClick={onAction}>
          {action}
          <ArrowRight size={15} />
        </button>
      )}
    </div>
  );
}

function KpiCard({ item }) {
  const navigate = useNavigate();
  const Icon = item.icon;
  const TrendIcon = item.trend === "up" ? TrendingUp : TrendingDown;
  const getDestination = () => {
    const params = new URLSearchParams();
    if (item.filter === "all") {
      params.set("status", "all");
      return `${item.path}${params.toString() ? `?${params}` : ""}`;
    }
    if (item.path === "/super-admin/billing") {
      params.set("status", item.filter);
      if (item.filter === "paid") params.set("kpi", "paid");
    } else if (item.path === "/super-admin/subscriptions") {
      params.set("status", item.filter);
    } else if (item.path === "/super-admin/organizations") {
      params.set("status", item.filter);
    } else if (item.path === "/super-admin/platform-users") {
      params.set("status", "all");
    } else {
      params.set("status", item.filter);
    }
    return `${item.path}?${params}`;
  };

  return (
    <button
      type="button"
      className="dash-kpi-card sa-main-kpi-card"
      onClick={() =>
        navigate(
          getDestination(),
          {
            state: {
              returnTo: "/super-admin/dashboard",
              returnLabel: `Dashboard – ${item.title}`,
              source: "Super Admin Dashboard",
              destination: item.path,
              filter: item.filter,
            },
          }
        )
      }
    >
      <div className="kpi-card-heading">
        <div className="kpi-title">{item.title}</div>
        <div className={`kpi-icon ${item.color}`}>
          <Icon size={19} />
        </div>
      </div>

      <div className="kpi-value">{item.value}</div>

      <div className="kpi-bottom">
        <span className={`kpi-change ${item.change ? item.trend : "neutral"}`}>
          {item.change ? <TrendIcon size={13} /> : null}
          {item.change || "—"}
        </span>

        <span className="kpi-description">
          {item.description}
        </span>
      </div>
    </button>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { user: authUser } = useNavigation();

  const [activeSection, setActiveSection] = useState(() => {
    try {
      return sessionStorage.getItem("superAdminDashboardSection") || "overview";
    } catch {
      return "overview";
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem("superAdminDashboardSection", activeSection);
    } catch {
      // Session state remains available for the current dashboard page.
    }
  }, [activeSection]);

  const [securitySearch, setSecuritySearch] = useState("");
  const [securitySeverity, setSecuritySeverity] = useState("All");
  const [securityType, setSecurityType] = useState("All");
  const [securityStatus, setSecurityStatus] = useState("All");
  const [selectedSecurityRecord, setSelectedSecurityRecord] = useState(null);
  const [initialSubscriptionState] = useState(() => {
    try {
      return { records: readSubscriptionRecords(), error: "" };
    } catch (error) {
      console.error("Unable to load subscription records for the dashboard.", error);
      return { records: [], error: "Subscription counts could not be loaded from browser storage." };
    }
  });
  const [subscriptionRecords, setSubscriptionRecords] = useState(initialSubscriptionState.records);
  const [subscriptionStorageError, setSubscriptionStorageError] = useState(initialSubscriptionState.error);
  const [tenantRecords, setTenantRecords] = useState(() => readTenantRecords());
  const [platformUsers, setPlatformUsers] = useState(readPlatformUserRecords);
  const userGrowthChart = getDashboardUserGrowthData(platformUsers, new Date(), {
    allowSampleFallback: !hasBackendSession(),
  });
  const usageData = userGrowthChart.data;
  const hasUsageChartData = usageData.length > 0;
  const isSampleAnalyticsData = userGrowthChart.source === "sample";
  const [initialActivationHistory] = useState(readDashboardActivationHistory);
  const [activationHistory, setActivationHistory] = useState(initialActivationHistory.records);
  const [activationHistoryError, setActivationHistoryError] = useState(initialActivationHistory.error);

  useEffect(() => {
    let active = true;
    const syncRemote = () => {
      if (!hasBackendSession()) return Promise.resolve();
      return Promise.all([
        apiClient.get("/v1/tenants").catch(() => null),
        apiClient.get("/v1/employees").catch(() => null),
      ]).then(([tenRes, empRes]) => {
        if (!active) return;
        if (Array.isArray(tenRes?.data)) {
          const nextTenants = tenRes.data.map((t) => ({
            id: t.id,
            name: t.name,
            plan: t.planName,
            status: t.status,
            employeesCount: t.employeesCount,
            domain: t.domain,
          }));
          setTenantRecords((prev) => (JSON.stringify(prev) === JSON.stringify(nextTenants) ? prev : nextTenants));
        }
        if (Array.isArray(empRes?.data)) {
          const nextUsers = empRes.data.map((e) => ({
            id: e.id,
            name: e.name,
            email: e.work_email,
            role: e.role || e.designation || "EMPLOYEE",
            status: e.is_active ? "Active" : "Suspended",
            createdAt: e.created_at || "",
          }));
          setPlatformUsers((prev) => (JSON.stringify(prev) === JSON.stringify(nextUsers) ? prev : nextUsers));
        }
      });
    };

    syncRemote();
    const unsub = subscribeLiveSync(
      ["tenants", "organization", "platform", "billing", "employees", "users", "audit"],
      syncRemote,
      { pollIntervalMs: 0, triggerOnFocus: false, debounceMs: 500 }
    );
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    const refreshSubscriptions = () => {
      try {
        setSubscriptionRecords(readSubscriptionRecords());
        setSubscriptionStorageError("");
      } catch (error) {
        console.error("Unable to refresh dashboard subscription records.", error);
        setSubscriptionRecords([]);
        setSubscriptionStorageError("Subscription counts could not be loaded from browser storage.");
      }
    };
    const refreshTenants = () => setTenantRecords(readTenantRecords());
    const refreshPlatformUsers = () => setPlatformUsers(readPlatformUserRecords());
    const refreshActivationHistory = () => {
      const result = readDashboardActivationHistory();
      setActivationHistory(result.records);
      setActivationHistoryError(result.error);
    };
    const refreshSubscriptionStorage = (event) => {
      if (event.key === SUBSCRIPTION_STORAGE_KEY) refreshSubscriptions();
    };
    const refreshTenantStorage = (event) => {
      if (event.key === TENANT_STORAGE_KEY) refreshTenants();
    };
    const refreshPlatformUserStorage = (event) => {
      if (event.key === PLATFORM_USERS_STORAGE_KEY) refreshPlatformUsers();
    };
    const refreshActivationStorage = (event) => {
      if (
        event.key === TENANT_ACTIVATION_ACTIVITY_KEY ||
        event.key === LEGACY_TENANT_ACTIVATION_ACTIVITY_KEY
      ) {
        refreshActivationHistory();
      }
    };
    const refreshLocalOnHydration = () => {
      refreshSubscriptions();
      refreshTenants();
      refreshPlatformUsers();
      refreshActivationHistory();
    };

    window.addEventListener("hrms:state-hydrated", refreshLocalOnHydration);
    window.addEventListener(SUBSCRIPTION_RECORDS_UPDATED_EVENT, refreshSubscriptions);
    window.addEventListener(TENANT_RECORDS_UPDATED_EVENT, refreshTenants);
    window.addEventListener("storage", refreshSubscriptionStorage);
    window.addEventListener("storage", refreshTenantStorage);
    window.addEventListener(PLATFORM_USERS_UPDATED_EVENT, refreshPlatformUsers);
    window.addEventListener("storage", refreshPlatformUserStorage);
    window.addEventListener("storage", refreshActivationStorage);
    return () => {
      window.removeEventListener("hrms:state-hydrated", refreshLocalOnHydration);
      window.removeEventListener(SUBSCRIPTION_RECORDS_UPDATED_EVENT, refreshSubscriptions);
      window.removeEventListener(TENANT_RECORDS_UPDATED_EVENT, refreshTenants);
      window.removeEventListener("storage", refreshSubscriptionStorage);
      window.removeEventListener("storage", refreshTenantStorage);
      window.removeEventListener(PLATFORM_USERS_UPDATED_EVENT, refreshPlatformUsers);
      window.removeEventListener("storage", refreshPlatformUserStorage);
      window.removeEventListener("storage", refreshActivationStorage);
    };
  }, []);

  const {
    activeSubscriptionCount,
    pendingPaymentCount,
    monthlyRevenue,
  } = getDashboardSubscriptionMetrics(subscriptionRecords);
  const planDistribution = getDashboardPlanDistribution(subscriptionRecords, tenantRecords);
  const subscriptionStatuses = [
    { name: "Active", color: "status-active", filter: "active" },
    { name: "Pending", color: "status-trial", filter: "pending" },
    { name: "Expired", color: "status-expired", filter: "expired" },
    { name: "Suspended", color: "status-suspended", filter: "suspended" },
    { name: "Cancelled", color: "status-expired", filter: "cancelled" },
  ].map((status) => ({
    ...status,
    count: subscriptionRecords.filter((record) => record.status === status.name).length,
  }));
  const planPalette = ["starter", "professional", "enterprise"];
  const subscriptionPlans = planDistribution.plans.map((plan, index) => {
    const colorName = ["starter", "professional", "enterprise"].includes(plan.name.toLowerCase())
      ? plan.name.toLowerCase()
      : planPalette[index % planPalette.length];
    return {
      ...plan,
      color: colorName,
      percentage: planDistribution.organizationCount
        ? Math.round((plan.organizations / planDistribution.organizationCount) * 100)
        : 0,
    };
  });
  const activityRecords = getDashboardRecentActivities(
    tenantRecords,
    subscriptionRecords,
    activationHistory
  );
  const activities = activityRecords.slice(0, 5);
  const dashboardDataError = [subscriptionStorageError, activationHistoryError]
    .filter(Boolean)
    .join(" ");
  const dashboardKpiData = kpiData.map((item) => {
    if (item.title === "Total Tenants") {
      return { ...item, value: tenantRecords.length.toLocaleString("en-IN") };
    }
    if (item.title === "Active Organizations") {
      return {
        ...item,
        value: tenantRecords.filter((tenant) => tenant.status === "Active").length.toLocaleString("en-IN"),
      };
    }
    if (item.title === "Platform Users") {
      return { ...item, value: platformUsers.length.toLocaleString("en-IN") };
    }
    if (item.title === "Active Subscriptions") {
      return { ...item, value: activeSubscriptionCount.toLocaleString("en-IN") };
    }
    if (item.title === "Monthly Revenue") {
      return {
        ...item,
        value: new Intl.NumberFormat("en-IN", {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 0,
        }).format(monthlyRevenue),
      };
    }
    if (item.title === "Pending Payments") {
      return { ...item, value: pendingPaymentCount.toLocaleString("en-IN") };
    }
    return item;
  });

  const securityFilteredRecords = useMemo(() => {
    const term = securitySearch.trim().toLowerCase();
    return securityRecords.filter((record) =>
      (!term || [record.id, record.date, record.user, record.company, record.activity, record.ip, record.severity, record.status]
        .join(" ").toLowerCase().includes(term)) &&
      (securitySeverity === "All" || record.severity === securitySeverity) &&
      (securityType === "All" || record.type === securityType) &&
      (securityStatus === "All" || record.status === securityStatus)
    );
  }, [securitySearch, securitySeverity, securityType, securityStatus]);

  const authFirstName = authUser?.name
    ? authUser.name.trim().split(/\s+/)[0]
    : "";
  const firstName =
    authFirstName || localStorage.getItem("superAdminFirstName") || "Admin";

  const hour = new Date().getHours();

  const greeting =
    hour < 12
      ? "Good morning"
      : hour < 17
      ? "Good afternoon"
      : "Good evening";

  const showSection = (section) =>
    activeSection === "overview" || activeSection === section;

  return (
    <div className="dashboard-page">

      {/* DASHBOARD HEADER */}

      <div className="dash-welcome">
        <div>
          <h1>
            {greeting}, {firstName}!
          </h1>

          <p>
            Here's what's happening across your HRMS platform today.
          </p>
        </div>
        {dashboardDataError && (
          <p className="dashboard-data-error" role="alert">{dashboardDataError}</p>
        )}

        <div className="dash-quick-actions">
          <button onClick={() => navigate("/super-admin/tenants")}>
            <Plus size={16} />
            Create Tenant
          </button>

          <button onClick={() => navigate("/super-admin/plans")}>
            <FileText size={16} />
            Manage Plans
          </button>
        </div>
      </div>

      {/* DASHBOARD SECTION PILLS */}

      <div className="dash-section-nav" role="tablist" aria-label="Dashboard sections">
        {dashboardSections.map((section) => (
          <button
            key={section.id}
            type="button"
            role="tab"
            aria-selected={activeSection === section.id}
            aria-pressed={activeSection === section.id}
            className={`dash-section-pill sa-pill-kpi ${
              activeSection === section.id ? "active" : ""
            }`}
            onClick={() => setActiveSection(section.id)}
          >
            <span>{section.label}</span>
            <small>
              {section.id === "security"
                ? securityRecords.length
                : section.id === "activities"
                ? activityRecords.length
                : section.id === "analytics"
                ? usageData.length
                : section.id === "subscriptions"
                ? subscriptionRecords.length
                : section.count}
            </small>
          </button>
        ))}
      </div>

      {/* OVERVIEW KPI CARDS */}

      {showSection("overview") && (
        <div className="dash-kpi-grid sa-main-kpi-grid">
          {dashboardKpiData.map((item) => (
            <KpiCard key={item.title} item={item} />
          ))}
        </div>
      )}

      {/* PLATFORM HEALTH */}

      {showSection("health") && (
        <section className="dash-section">
          <SectionHeading
            title="Platform Health"
            subtitle="Overview of your platform infrastructure"
            action="View Monitoring"
            onAction={() => navigate("/super-admin/monitoring")}
          />

          <div className="health-panel">
            <div className="health-panel-status">
              <div className="health-panel-status-copy">
                <span className="health-dot" />
                <strong>All Systems Operational</strong>
              </div>

              <span>
                All monitored services are responding normally
              </span>
            </div>

            <div className="health-grid">
              <div
                className="health-card"
                onClick={() => navigate("/super-admin/monitoring?tab=services&filter=Operational", { state: { returnTo: "/super-admin/dashboard", returnLabel: "Dashboard – System Status", source: "Super Admin Dashboard", destination: "/super-admin/monitoring", submodule: "Service Health", filter: "Operational" } })}
                role="button"
                tabIndex={0}
                onKeyDown={(event) =>
                  event.key === "Enter" && navigate("/super-admin/monitoring?tab=services&filter=Operational")
                }
              >
                <div className="health-icon mint">
                  <Activity size={20} />
                </div>

                <span className="health-label">System Status</span>
                <h3>Healthy</h3>

                <span className="health-small positive">
                  <CircleCheck size={13} />
                  All systems operational
                </span>
              </div>

              <div
                className="health-card"
                onClick={() => navigate("/super-admin/monitoring?tab=performance&filter=uptime", { state: { returnTo: "/super-admin/dashboard", returnLabel: "Dashboard – Server Uptime", source: "Super Admin Dashboard", destination: "/super-admin/monitoring", submodule: "Performance", filter: "Uptime" } })}
                role="button"
                tabIndex={0}
                onKeyDown={(event) =>
                  event.key === "Enter" && navigate("/super-admin/monitoring?tab=performance&filter=uptime")
                }
              >
                <div className="health-icon violet">
                  <Server size={20} />
                </div>

                <span className="health-label">Server Uptime</span>
                <h3>99.98%</h3>

                <span className="health-small positive">
                  <CircleCheck size={13} />
                  Within target
                </span>
              </div>

              <div
                className="health-card"
                onClick={() => navigate("/super-admin/monitoring?tab=api&filter=response", { state: { returnTo: "/super-admin/dashboard", returnLabel: "Dashboard – API Response", source: "Super Admin Dashboard", destination: "/super-admin/monitoring", submodule: "API Monitoring", filter: "Response Time" } })}
                role="button"
                tabIndex={0}
                onKeyDown={(event) =>
                  event.key === "Enter" && navigate("/super-admin/monitoring?tab=api&filter=response")
                }
              >
                <div className="health-icon blue">
                  <Zap size={20} />
                </div>

                <span className="health-label">API Response</span>
                <h3>142 ms</h3>

                <span className="health-small positive">
                  <TrendingDown size={13} />
                  Response time
                </span>
              </div>

              <div
                className="health-card"
                onClick={() => navigate("/super-admin/monitoring?tab=database&filter=usage", { state: { returnTo: "/super-admin/dashboard", returnLabel: "Dashboard – Database Usage", source: "Super Admin Dashboard", destination: "/super-admin/monitoring", submodule: "Database Monitoring", filter: "Database Usage" } })}
                role="button"
                tabIndex={0}
                onKeyDown={(event) =>
                  event.key === "Enter" && navigate("/super-admin/monitoring?tab=database&filter=usage")
                }
              >
                <div className="health-icon orange">
                  <Database size={20} />
                </div>

                <span className="health-label">Database Usage</span>
                <h3>68%</h3>

                <div className="health-progress">
                  <span style={{ width: "68%" }} />
                </div>

                <span className="health-small">
                  Storage utilization
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SUBSCRIPTION OVERVIEW */}

      {showSection("subscriptions") && (
        <section className="dash-section">
          <SectionHeading
            title="Subscription Overview"
            subtitle="Track subscription distribution and organization status"
            action="View All Subscriptions"
            onAction={() => navigate("/super-admin/subscriptions")}
          />

          <div className="subscription-panel">
            <div className="subscription-top">
              <div>
                <span className="subscription-total-label">
                  TOTAL SUBSCRIPTIONS
                </span>

                <h3>{subscriptionRecords.length.toLocaleString("en-IN")}</h3>

                <span className="subscription-growth">
                  <CreditCard size={14} />
                  Saved subscription records
                </span>
              </div>

              <div className="subscription-total-icon">
                <CreditCard size={24} />
              </div>
            </div>

            <div className="subscription-status-grid">
              {subscriptionStatuses.map((status) => (
                <button
                  key={status.name}
                  className="subscription-status"
                  onClick={() =>
                    navigate(
                      `/super-admin/subscriptions?status=${encodeURIComponent(status.filter)}`,
                      {
                        state: {
                          returnTo: "/super-admin/dashboard",
                          returnLabel: `Dashboard – ${status.name} Subscriptions`,
                          source: "Super Admin Dashboard",
                          destination: "/super-admin/subscriptions",
                          submodule: "Subscription Status",
                          filter: status.filter,
                        },
                      }
                    )
                  }
                >
                  <span className={`status-indicator ${status.color}`} />

                  <span className="status-name">{status.name}</span>

                  <strong>{status.count}</strong>

                  <ArrowUpRight
                    size={14}
                    className="status-arrow"
                  />
                </button>
              ))}
            </div>

            <div className="subscription-divider" />

            <div className="plan-overview-heading">
              <h3>Plan Distribution</h3>
              <span>Organizations by plan</span>
            </div>

            <div className="plan-distribution">
              {subscriptionPlans.map((plan) => (
                <button
                  key={plan.name}
                  className="plan-card"
                  onClick={() =>
                    navigate(
                      `/super-admin/subscriptions?plan=${encodeURIComponent(plan.name)}`
                    )
                  }
                >
                  <div className="plan-card-top">
                    <span className={`plan-dot ${plan.color}`} />
                    <span>{plan.name}</span>
                    <ArrowUpRight size={14} />
                  </div>

                  <strong>{plan.organizations}</strong>

                  <span className="plan-count-label">
                    Organizations
                  </span>

                  <div className="plan-progress">
                    <span
                      className={plan.color}
                      style={{ width: `${plan.percentage}%` }}
                    />
                  </div>

                  <span className="plan-percentage">
                    {plan.percentage}% of organizations
                  </span>
                </button>
              ))}
              {!subscriptionPlans.length && (
                <p className="dash-empty-state">
                  {subscriptionRecords.length
                    ? "No valid subscription records with selected plans."
                    : "No subscription records yet."}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* USAGE ANALYTICS */}

      {showSection("analytics") && (
        <section className="dash-section">
          <SectionHeading
            title="Usage Analytics"
            subtitle="Platform user growth and activity overview"
            action="View Analytics"
            onAction={() => navigate("/super-admin/analytics")}
          />

          <div className="analytics-panel">
            <div className="analytics-top">
              <div>
                <span className="analytics-label">
                  TOTAL PLATFORM USERS
                </span>

                <h3>{platformUsers.length}</h3>
              </div>

              <button
                className="analytics-period"
                onClick={() => navigate("/super-admin/analytics")}
              >
                This year
                <ArrowUpRight size={14} />
              </button>
            </div>

            <div className="analytics-chart">
              {hasUsageChartData ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={usageData}
                    margin={{ top: 20, right: 12, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="dashboardUserGrowthFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.32} />
                        <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="month"
                      interval={0}
                      tick={{ fill: "var(--muted)", fontSize: 10 }}
                      tickLine={false}
                      axisLine={{ stroke: "var(--line)" }}
                      minTickGap={0}
                    />
                    <YAxis
                      width={42}
                      allowDecimals={false}
                      domain={[0, "dataMax"]}
                      tick={{ fill: "var(--muted)", fontSize: 10 }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(value) => Number(value).toLocaleString("en-IN")}
                    />
                    <Tooltip
                      labelFormatter={(month) => `${month} ${new Date().getFullYear()}`}
                      formatter={(value) => [
                        `${Number(value).toLocaleString("en-IN")} users`,
                        isSampleAnalyticsData ? "Sample platform users" : "Platform users",
                      ]}
                      contentStyle={{
                        border: "1px solid var(--line)",
                        borderRadius: "10px",
                        background: "var(--surface2)",
                        color: "var(--ink)",
                        fontSize: "11px",
                      }}
                      labelStyle={{ color: "var(--muted)" }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="var(--accent)"
                      strokeWidth={2.5}
                      fill="url(#dashboardUserGrowthFill)"
                      dot={{ r: 3, fill: "var(--accent)", strokeWidth: 0 }}
                      activeDot={{ r: 5, fill: "var(--accent)" }}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey="value"
                        position="top"
                        formatter={(value) => Number(value).toLocaleString("en-IN")}
                        fill="var(--muted)"
                        fontSize={9}
                      />
                    </Area>
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <p className="dash-empty-state">No usage data available yet</p>
              )}
            </div>

            <div className="chart-footer">
              <span>
                <span className="chart-legend-dot" />
                {isSampleAnalyticsData
                  ? "Monthly user growth"
                  : "Saved platform-user growth"}
              </span>
              {isSampleAnalyticsData && (
                <span className="analytics-data-badge">Sample Analytics Data</span>
              )}
            </div>
          </div>
        </section>
      )}

      {/* RECENT ACTIVITIES */}

      {showSection("activities") && (
        <section className="dash-section">
          <SectionHeading
            title="Recent Activities"
            subtitle="Latest actions and updates across your platform"
            action="View Audit Logs"
            onAction={() => navigate("/super-admin/security-audit-logs?tab=all")}
          />

          <div className="activity-panel">
            {!activities.length && (
              <p className="dash-empty-state">No recent activity has been recorded.</p>
            )}
            {activities.map((activity) => {
              const Icon = activity.type === "tenant"
                ? Building2
                : activity.type === "activation"
                  ? ShieldAlert
                  : CreditCard;
              const activityColor = activity.type === "tenant"
                ? "mint"
                : activity.type === "activation"
                  ? "orange"
                  : "violet";

              return (
                <button
                  className="activity-row"
                  key={activity.id}
                  onClick={() => navigate(activity.path)}
                >
                  <div className={`activity-icon ${activityColor}`}>
                    <Icon size={18} />
                  </div>

                  <div className="activity-details">
                    <strong>{activity.title}</strong>
                    <span>{activity.description}</span>
                  </div>

                  <span className="activity-time">
                    {activity.time}
                  </span>

                  <ArrowUpRight
                    size={16}
                    className="activity-arrow"
                  />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* SECURITY */}

      {showSection("security") && (
        <section className="dash-section">
          <SectionHeading
            title="Security & Compliance"
            action="View Security Logs"
            onAction={() => navigate("/super-admin/security-audit-logs?tab=all", { state: { returnTo: "/super-admin/dashboard", returnLabel: "Dashboard – Security", source: "Super Admin Dashboard", destination: "/super-admin/security-audit-logs", submodule: "All Audit Logs", filter: "All" } })}
          />

          <div className="dash-security-summary">
            {securitySummaryCards.map((card) => {
              const params = new URLSearchParams({ tab: card.tab });
              if (card.filter === "failed") params.set("status", "Failed");
              if (card.filter === "suspicious") params.set("search", "Suspicious");
              if (card.filter === "active") params.set("severity", "High");
              return (
                <button
                  type="button"
                  key={card.label}
                  className={`dash-security-summary-card ${card.tone}`}
                  onClick={() => navigate(`/super-admin/security-audit-logs?${params}`, {
                    state: {
                      returnTo: "/super-admin/dashboard",
                      returnLabel: `Dashboard – ${card.label}`,
                      source: "Super Admin Dashboard",
                      destination: "/super-admin/security-audit-logs",
                      submodule: card.tab === "alerts" ? "Security Alerts" : card.tab === "login" ? "Login History" : "All Audit Logs",
                      filter: card.label,
                    },
                  })}
                >
                  <span>{card.label}</span>
                  <strong>{card.value}</strong>
                  <ArrowUpRight size={15} />
                </button>
              );
            })}
          </div>
          <div className="dash-security-table-panel">
            <div className="dash-security-toolbar">
              <div className="dash-security-search">
                <Search size={16} />
                <input
                  value={securitySearch}
                  onChange={(event) => setSecuritySearch(event.target.value)}
                  placeholder="Search security records..."
                  aria-label="Search security records"
                />
              </div>
              <select value={securitySeverity} onChange={(event) => setSecuritySeverity(event.target.value)} aria-label="Filter security severity">
                <option value="All">All Severity</option>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
              <select value={securityType} onChange={(event) => setSecurityType(event.target.value)} aria-label="Filter activity type">
                <option value="All">All Activity Types</option>
                <option value="Login">Login</option>
                <option value="Account">Account</option>
                <option value="Admin">Admin</option>
                <option value="Suspicious">Suspicious</option>
              </select>
              <select value={securityStatus} onChange={(event) => setSecurityStatus(event.target.value)} aria-label="Filter security status">
                <option value="All">All Status</option>
                <option value="Resolved">Resolved</option>
                <option value="Open">Open</option>
              </select>
              {(securitySearch || securitySeverity !== "All" || securityType !== "All" || securityStatus !== "All") && (
                <button
                  type="button"
                  className="dash-security-clear"
                  onClick={() => {
                    setSecuritySearch("");
                    setSecuritySeverity("All");
                    setSecurityType("All");
                    setSecurityStatus("All");
                  }}
                >
                  <X size={14} /> Clear
                </button>
              )}
            </div>

            <div className="dash-security-table-wrap">
              <table className="dash-security-table">
                <thead>
                  <tr>
                    <th>Date &amp; Time</th>
                    <th>User</th>
                    <th>Company</th>
                    <th>Activity</th>
                    <th>IP Address</th>
                    <th>Severity</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {securityFilteredRecords.map((record) => (
                    <tr key={record.id}>
                      <td>{record.date}</td>
                      <td>{record.user}</td>
                      <td>{record.company}</td>
                      <td>{record.activity}</td>
                      <td>{record.ip}</td>
                      <td><span className={`dash-severity ${record.severity.toLowerCase()}`}>{record.severity}</span></td>
                      <td><span className={`dash-security-status ${record.status.toLowerCase()}`}>{record.status}</span></td>
                      <td>
                        <button type="button" className="dash-security-view" onClick={() => setSelectedSecurityRecord(record)} aria-label={`View details for ${record.activity}`}>
                          <Eye size={15} /> View
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!securityFilteredRecords.length && (
                    <tr><td colSpan="8" className="dash-security-empty">No security event records are available.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="dash-security-count">{securityFilteredRecords.length} matching records</p>
          </div>

          {selectedSecurityRecord && (
            <div className="dash-security-modal-backdrop" role="presentation" onMouseDown={() => setSelectedSecurityRecord(null)}>
              <div className="dash-security-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
                <div className="dash-security-modal-heading">
                  <div>
                    <span>SECURITY RECORD</span>
                    <h3>{selectedSecurityRecord.activity}</h3>
                  </div>
                  <button type="button" onClick={() => setSelectedSecurityRecord(null)} aria-label="Close details"><X size={18} /></button>
                </div>
                <dl>
                  <dt>Record</dt><dd>{selectedSecurityRecord.id}</dd>
                  <dt>Date &amp; Time</dt><dd>{selectedSecurityRecord.date}</dd>
                  <dt>User</dt><dd>{selectedSecurityRecord.user}</dd>
                  <dt>Company</dt><dd>{selectedSecurityRecord.company}</dd>
                  <dt>IP Address</dt><dd>{selectedSecurityRecord.ip}</dd>
                  <dt>Severity</dt><dd>{selectedSecurityRecord.severity}</dd>
                  <dt>Status</dt><dd>{selectedSecurityRecord.status}</dd>
                </dl>
              </div>
            </div>
          )}
        </section>
      )}

    </div>
  );
}

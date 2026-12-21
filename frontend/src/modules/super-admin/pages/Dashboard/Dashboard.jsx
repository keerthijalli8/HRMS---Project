
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useNavigation } from "../../context/NavigationContext.jsx";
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
  getDashboardPlanDistribution,
  getDashboardRecentActivities,
  getDashboardSubscriptionMetrics,
} from "../../utils/dashboardMetrics.js";

import {
  Building2,
  Building,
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
  Plus,
  FileText,
  ShieldAlert,
} from "lucide-react";

import "./Dashboard.css";
import { apiClient, hasBackendSession } from "../../../../api/index.js";
import { subscribeLiveSync } from "../../../../services/liveSync.js";
import { mapBackendSubscription } from "../../utils/subscriptionRecords";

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
    path: "/super-admin/tenants",
    filter: "active",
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
  { id: "overview", label: "Overview", count: "5 KPIs" },
  { id: "health", label: "Platform Health", count: "4" },
  { id: "subscriptions", label: "Subscriptions" },
  { id: "activities", label: "Recent Activities", count: "5" },
];

const TENANT_ACTIVATION_ACTIVITY_KEY = "superAdminTenantActivationActivity";
const LEGACY_TENANT_ACTIVATION_ACTIVITY_KEY =
  "hrms.superadmin.activation.history.v1";

const normalizeOrganizationStatus = (value) => {
  const normalized = String(value || "").trim().toUpperCase();

  if (normalized === "ACTIVE") return "Active";
  if (normalized === "INACTIVE") return "Inactive";
  if (normalized === "PENDING") return "Pending";
  if (normalized === "SUSPENDED") return "Suspended";
  if (normalized === "REJECTED") return "Rejected";

  return String(value || "").trim() || "Unknown";
};

function readDashboardActivationHistory() {
  try {
    const stored =
      localStorage.getItem(TENANT_ACTIVATION_ACTIVITY_KEY) ||
      localStorage.getItem(LEGACY_TENANT_ACTIVATION_ACTIVITY_KEY);

    if (!stored) return { records: [], error: "" };

    const records = JSON.parse(stored);

    if (!Array.isArray(records)) {
      throw new TypeError(
        "Tenant activation history must be stored as an array."
      );
    }

    return {
      records: records.filter(
        (record) => record && typeof record === "object"
      ),
      error: "",
    };
  } catch (error) {
    console.error(
      "Unable to load tenant activity for the dashboard.",
      error
    );

    return {
      records: [],
      error: "Tenant activity could not be loaded from browser storage.",
    };
  }
}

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
  const TrendIcon =
    item.trend === "up" ? TrendingUp : TrendingDown;

  const getDestination = () => {
    const params = new URLSearchParams();

    if (item.filter === "all") {
      params.set("status", "all");
      return `${item.path}${
        params.toString() ? `?${params}` : ""
      }`;
    }

    if (item.path === "/super-admin/billing") {
      params.set("status", item.filter);

      if (item.filter === "paid") {
        params.set("kpi", "paid");
      }
    } else if (item.path === "/super-admin/subscriptions") {
      params.set("status", item.filter);
    } else if (item.path === "/super-admin/tenants") {
      params.set("status", item.filter);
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
        navigate(getDestination(), {
          state: {
            returnTo: "/super-admin/dashboard",
            returnLabel: `Dashboard – ${item.title}`,
            source: "Super Admin Dashboard",
            destination: item.path,
            filter: item.filter,
          },
        })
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
        <span
          className={`kpi-change ${
            item.change ? item.trend : "neutral"
          }`}
        >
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
      return (
        sessionStorage.getItem("superAdminDashboardSection") ||
        "overview"
      );
    } catch {
      return "overview";
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(
        "superAdminDashboardSection",
        activeSection
      );
    } catch {
      // Session state remains available for the current dashboard page.
    }
  }, [activeSection]);

  const [initialSubscriptionState] = useState(() => {
    try {
      return {
        records: readSubscriptionRecords(),
        error: "",
      };
    } catch (error) {
      console.error(
        "Unable to load subscription records for the dashboard.",
        error
      );

      return {
        records: [],
        error:
          "Subscription counts could not be loaded from browser storage.",
      };
    }
  });

  const [subscriptionRecords, setSubscriptionRecords] = useState(
    initialSubscriptionState.records
  );

  const [subscriptionStorageError, setSubscriptionStorageError] =
    useState(initialSubscriptionState.error);

  const [tenantRecords, setTenantRecords] = useState(() =>
    readTenantRecords()
  );

  const [initialActivationHistory] = useState(
    readDashboardActivationHistory
  );

  const [activationHistory, setActivationHistory] = useState(
    initialActivationHistory.records
  );

  const [activationHistoryError, setActivationHistoryError] =
    useState(initialActivationHistory.error);

  useEffect(() => {
    let active = true;

    const syncRemote = () => {
      if (!hasBackendSession()) return Promise.resolve();

      return Promise.all([
        apiClient.get("/v1/tenants").catch(() => null),
        apiClient
          .get("/v1/platform/organization-subscriptions")
          .catch(() => null),
      ]).then(([tenRes, subRes]) => {
        if (!active) return;

        if (Array.isArray(tenRes?.data)) {
          setTenantRecords(
            tenRes.data.map((t) => ({
              id: t.id,
              name: t.name,
              plan: t.planName,
              status: normalizeOrganizationStatus(
                t.organization?.status || t.status
              ),
              employeesCount: t.employeesCount,
              domain: t.domain,
            }))
          );
        }

        if (Array.isArray(subRes?.data)) {
          setSubscriptionRecords(
            subRes.data.map(mapBackendSubscription)
          );

          setSubscriptionStorageError("");
        }
      });
    };

    syncRemote();

    const unsub = subscribeLiveSync(
      [
        "tenants",
        "organization",
        "platform",
        "billing",
        "audit",
        "state",
      ],
      syncRemote
    );

    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    const refreshSubscriptions = () => {
      try {
        if (hasBackendSession()) return;

        setSubscriptionRecords(readSubscriptionRecords());
        setSubscriptionStorageError("");
      } catch (error) {
        console.error(
          "Unable to refresh dashboard subscription records.",
          error
        );

        setSubscriptionRecords([]);

        setSubscriptionStorageError(
          "Subscription counts could not be loaded from browser storage."
        );
      }
    };

    const refreshTenants = () => {
      if (hasBackendSession()) return;
      setTenantRecords(readTenantRecords());
    };

    const refreshActivationHistory = () => {
      const result = readDashboardActivationHistory();

      setActivationHistory(result.records);
      setActivationHistoryError(result.error);
    };

    const refreshSubscriptionStorage = (event) => {
      if (event.key === SUBSCRIPTION_STORAGE_KEY) {
        refreshSubscriptions();
      }
    };

    const refreshTenantStorage = (event) => {
      if (event.key === TENANT_STORAGE_KEY) {
        refreshTenants();
      }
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
      refreshActivationHistory();
    };

    window.addEventListener(
      "hrms:state-hydrated",
      refreshLocalOnHydration
    );

    window.addEventListener(
      SUBSCRIPTION_RECORDS_UPDATED_EVENT,
      refreshSubscriptions
    );

    window.addEventListener(
      TENANT_RECORDS_UPDATED_EVENT,
      refreshTenants
    );

    window.addEventListener(
      "storage",
      refreshSubscriptionStorage
    );

    window.addEventListener("storage", refreshTenantStorage);
    window.addEventListener("storage", refreshActivationStorage);

    return () => {
      window.removeEventListener(
        "hrms:state-hydrated",
        refreshLocalOnHydration
      );

      window.removeEventListener(
        SUBSCRIPTION_RECORDS_UPDATED_EVENT,
        refreshSubscriptions
      );

      window.removeEventListener(
        TENANT_RECORDS_UPDATED_EVENT,
        refreshTenants
      );

      window.removeEventListener(
        "storage",
        refreshSubscriptionStorage
      );

      window.removeEventListener(
        "storage",
        refreshTenantStorage
      );

      window.removeEventListener(
        "storage",
        refreshActivationStorage
      );
    };
  }, []);

  const {
    activeSubscriptionCount,
    pendingPaymentCount,
    monthlyRevenue,
  } = getDashboardSubscriptionMetrics(subscriptionRecords);

  const planDistribution = getDashboardPlanDistribution(
    subscriptionRecords,
    tenantRecords
  );

  const subscriptionStatuses = [
    {
      name: "Active",
      color: "status-active",
      filter: "active",
    },
    {
      name: "Pending",
      color: "status-trial",
      filter: "pending",
    },
    {
      name: "Expired",
      color: "status-expired",
      filter: "expired",
    },
    {
      name: "Suspended",
      color: "status-suspended",
      filter: "suspended",
    },
    {
      name: "Cancelled",
      color: "status-expired",
      filter: "cancelled",
    },
  ].map((status) => ({
    ...status,
    count: subscriptionRecords.filter(
      (record) => record.status === status.name
    ).length,
  }));

  const planPalette = [
    "starter",
    "professional",
    "enterprise",
  ];

  const subscriptionPlans = planDistribution.plans.map(
    (plan, index) => {
      const colorName = [
        "starter",
        "professional",
        "enterprise",
      ].includes(plan.name.toLowerCase())
        ? plan.name.toLowerCase()
        : planPalette[index % planPalette.length];

      return {
        ...plan,
        color: colorName,
        percentage: planDistribution.organizationCount
          ? Math.round(
              (plan.organizations /
                planDistribution.organizationCount) *
                100
            )
          : 0,
      };
    }
  );

  const activityRecords = getDashboardRecentActivities(
    tenantRecords,
    subscriptionRecords,
    activationHistory
  );

  const activities = activityRecords.slice(0, 5);

  const dashboardDataError = [
    subscriptionStorageError,
    activationHistoryError,
  ]
    .filter(Boolean)
    .join(" ");

  const dashboardKpiData = kpiData.map((item) => {
    if (item.title === "Total Tenants") {
      return {
        ...item,
        value: tenantRecords.length.toLocaleString("en-IN"),
      };
    }

    if (item.title === "Active Organizations") {
      return {
        ...item,
        value: tenantRecords
          .filter((tenant) => tenant.status === "Active")
          .length.toLocaleString("en-IN"),
      };
    }

    if (item.title === "Active Subscriptions") {
      return {
        ...item,
        value:
          activeSubscriptionCount.toLocaleString("en-IN"),
      };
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
      return {
        ...item,
        value:
          pendingPaymentCount.toLocaleString("en-IN"),
      };
    }

    return item;
  });

  const authFirstName = authUser?.name
    ? authUser.name.trim().split(/\s+/)[0]
    : "";

  const firstName =
    authFirstName ||
    localStorage.getItem("superAdminFirstName") ||
    "Admin";

  const hour = new Date().getHours();

  const greeting =
    hour < 12
      ? "Good morning"
      : hour < 17
        ? "Good afternoon"
        : "Good evening";

  const showSection = (section) =>
    activeSection === "overview" ||
    activeSection === section;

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
          <p className="dashboard-data-error" role="alert">
            {dashboardDataError}
          </p>
        )}

        <div className="dash-quick-actions">
          <button
            onClick={() => navigate("/super-admin/tenants")}
          >
            <Plus size={16} />
            Create Tenant
          </button>

          <button
            onClick={() => navigate("/super-admin/plans")}
          >
            <FileText size={16} />
            Manage Plans
          </button>
        </div>
      </div>

      {/* DASHBOARD SECTION PILLS */}

      <div
        className="dash-section-nav"
        role="tablist"
        aria-label="Dashboard sections"
      >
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
              {section.id === "activities"
                ? activityRecords.length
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
            <KpiCard
              key={item.title}
              item={item}
            />
          ))}
        </div>
      )}

      {/* PLATFORM HEALTH */}

      {showSection("health") && (
        <section className="dash-section">
          <SectionHeading
            title="Platform Health"
            subtitle="Overview of your platform infrastructure"
            action="View Usage Analytics"
            onAction={() =>
              navigate("/super-admin/monitoring")
            }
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
                onClick={() =>
                  navigate(
                    "/super-admin/monitoring?tab=services&filter=Operational",
                    {
                      state: {
                        returnTo: "/super-admin/dashboard",
                        returnLabel:
                          "Dashboard – System Status",
                        source: "Super Admin Dashboard",
                        destination: "/super-admin/monitoring",
                        submodule: "Service Health",
                        filter: "Operational",
                      },
                    }
                  )
                }
                role="button"
                tabIndex={0}
                onKeyDown={(event) =>
                  event.key === "Enter" &&
                  navigate(
                    "/super-admin/monitoring?tab=services&filter=Operational"
                  )
                }
              >
                <div className="health-icon mint">
                  <Activity size={20} />
                </div>

                <span className="health-label">
                  System Status
                </span>

                <h3>Healthy</h3>

                <span className="health-small positive">
                  <CircleCheck size={13} />
                  All systems operational
                </span>
              </div>

              <div
                className="health-card"
                onClick={() =>
                  navigate(
                    "/super-admin/monitoring?tab=performance&filter=uptime",
                    {
                      state: {
                        returnTo: "/super-admin/dashboard",
                        returnLabel:
                          "Dashboard – Server Uptime",
                        source: "Super Admin Dashboard",
                        destination: "/super-admin/monitoring",
                        submodule: "Performance",
                        filter: "Uptime",
                      },
                    }
                  )
                }
                role="button"
                tabIndex={0}
                onKeyDown={(event) =>
                  event.key === "Enter" &&
                  navigate(
                    "/super-admin/monitoring?tab=performance&filter=uptime"
                  )
                }
              >
                <div className="health-icon violet">
                  <Server size={20} />
                </div>

                <span className="health-label">
                  Server Uptime
                </span>

                <h3>99.98%</h3>

                <span className="health-small positive">
                  <CircleCheck size={13} />
                  Within target
                </span>
              </div>

              <div
                className="health-card"
                onClick={() =>
                  navigate(
                    "/super-admin/monitoring?tab=api&filter=response",
                    {
                      state: {
                        returnTo: "/super-admin/dashboard",
                        returnLabel:
                          "Dashboard – API Response",
                        source: "Super Admin Dashboard",
                        destination: "/super-admin/monitoring",
                        submodule: "API Monitoring",
                        filter: "Response Time",
                      },
                    }
                  )
                }
                role="button"
                tabIndex={0}
                onKeyDown={(event) =>
                  event.key === "Enter" &&
                  navigate(
                    "/super-admin/monitoring?tab=api&filter=response"
                  )
                }
              >
                <div className="health-icon blue">
                  <Zap size={20} />
                </div>

                <span className="health-label">
                  API Response
                </span>

                <h3>142 ms</h3>

                <span className="health-small positive">
                  <TrendingDown size={13} />
                  Response time
                </span>
              </div>

              <div
                className="health-card"
                onClick={() =>
                  navigate(
                    "/super-admin/monitoring?tab=database&filter=usage",
                    {
                      state: {
                        returnTo: "/super-admin/dashboard",
                        returnLabel:
                          "Dashboard – Database Usage",
                        source: "Super Admin Dashboard",
                        destination: "/super-admin/monitoring",
                        submodule: "Database Monitoring",
                        filter: "Database Usage",
                      },
                    }
                  )
                }
                role="button"
                tabIndex={0}
                onKeyDown={(event) =>
                  event.key === "Enter" &&
                  navigate(
                    "/super-admin/monitoring?tab=database&filter=usage"
                  )
                }
              >
                <div className="health-icon orange">
                  <Database size={20} />
                </div>

                <span className="health-label">
                  Database Usage
                </span>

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
            onAction={() =>
              navigate("/super-admin/subscriptions")
            }
          />

          <div className="subscription-panel">
            <div className="subscription-top">
              <div>
                <span className="subscription-total-label">
                  TOTAL SUBSCRIPTIONS
                </span>

                <h3>
                  {subscriptionRecords.length.toLocaleString(
                    "en-IN"
                  )}
                </h3>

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
                      `/super-admin/subscriptions?status=${encodeURIComponent(
                        status.filter
                      )}`,
                      {
                        state: {
                          returnTo: "/super-admin/dashboard",
                          returnLabel: `Dashboard – ${status.name} Subscriptions`,
                          source: "Super Admin Dashboard",
                          destination:
                            "/super-admin/subscriptions",
                          submodule: "Subscription Status",
                          filter: status.filter,
                        },
                      }
                    )
                  }
                >
                  <span
                    className={`status-indicator ${status.color}`}
                  />

                  <span className="status-name">
                    {status.name}
                  </span>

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
                      `/super-admin/subscriptions?plan=${encodeURIComponent(
                        plan.name
                      )}`
                    )
                  }
                >
                  <div className="plan-card-top">
                    <span
                      className={`plan-dot ${plan.color}`}
                    />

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
                      style={{
                        width: `${plan.percentage}%`,
                      }}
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

      {/* RECENT ACTIVITIES */}

      {showSection("activities") && (
        <section className="dash-section">
          <SectionHeading
            title="Recent Activities"
            subtitle="Latest actions and updates across your platform"
            action="View Audit Logs"
            onAction={() =>
              navigate(
                "/super-admin/security-audit-logs?tab=all"
              )
            }
          />

          <div className="activity-panel">
            {!activities.length && (
              <p className="dash-empty-state">
                No recent activity has been recorded.
              </p>
            )}

            {activities.map((activity) => {
              const Icon =
                activity.type === "tenant"
                  ? Building2
                  : activity.type === "activation"
                    ? ShieldAlert
                    : CreditCard;

              const activityColor =
                activity.type === "tenant"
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
                  <div
                    className={`activity-icon ${activityColor}`}
                  >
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
    </div>
  );
}

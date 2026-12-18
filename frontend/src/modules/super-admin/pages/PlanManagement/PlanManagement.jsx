import { Fragment, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { subscribeLiveSync } from "../../../../services/liveSync.js";
import {
  ArrowLeft,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Eye,
  HardDrive,
  LayoutDashboard,
  Layers3,
  Minus,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import {
  PLAN_CATALOG_UPDATED_EVENT,
  PLAN_STORAGE_KEY,
  readPlanRecords,
} from "../../utils/planCatalog";
import {
  LICENSE_STORAGE_KEY,
  TENANT_STORAGE_KEY,
  readLicenseRecords,
  readTenantRecords,
} from "../../utils/licenseKeys";
import {
  PLAN_DASHBOARDS,
  PLAN_MODULES,
} from "../../utils/planModuleInventory";
import {
  DEMO_PLAN_ACTIVITY,
  DEMO_RENEWALS,
} from "../../utils/planManagementMockData";
import { apiClient, hasBackendSession } from "../../../../api/index.js";
import "./PlanManagement.css";

const HISTORY_KEY = "superAdminPlanActivity";
const LEGACY_HISTORY_KEY = "hrms.superadmin.plans.history.v1";
const EXPIRING_DAYS = 30;
const TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "catalogue", label: "Plan Catalogue", icon: Layers3 },
  { id: "comparison", label: "Plan Comparison", icon: BarChart3 },
];

const currency = (value) =>
  value === null || value === undefined || value === ""
    ? "Not set"
    : new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(Number(value));

const todayISO = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const addDaysISO = (value, days) => {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const displayDate = (value) => {
  if (!value) return "Not set";
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? "Not set"
    : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const normalizedFeatures = (plan) =>
  (Array.isArray(plan?.features) ? plan.features : []).map((feature) =>
    typeof feature === "string" ? feature : feature?.name
  ).filter(Boolean);

const customFeatureNames = (plan) =>
  (Array.isArray(plan?.customFeatures) ? plan.customFeatures : [])
    .filter((feature) => feature.enabled !== false)
    .map((feature) => feature.name)
    .filter(Boolean);

const legacyPlanEntitlementLabels = (plan) =>
  [...new Set([...normalizedFeatures(plan), ...customFeatureNames(plan)])];

const planEntitlementLabels = (plan) => [
  ...new Set([
    ...legacyPlanEntitlementLabels(plan),
    ...PLAN_DASHBOARDS.flatMap((dashboard) => {
      const selected = Array.isArray(plan?.dashboardModules?.[dashboard.id])
        ? plan.dashboardModules[dashboard.id]
        : [];
      return selected.map((moduleKey) => {
        const module = dashboard.modules.find((item) =>
          normalizeEntitlementKey(item.route) === normalizeEntitlementKey(moduleKey) ||
          normalizeEntitlementKey(item.label) === normalizeEntitlementKey(moduleKey)
        );
        return `${dashboard.label} · ${module?.label || moduleKey}`;
      });
    }),
  ]),
];

const createEmptyDashboardModules = () =>
  Object.fromEntries(PLAN_DASHBOARDS.map((dashboard) => [dashboard.id, []]));

const normalizeEntitlementKey = (value) =>
  String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");

const createResolvedDashboardSelection = (dashboard, key, selected) => {
  const knownModuleKeys = new Set(dashboard.modules.flatMap((module) =>
    [module.label, module.route].filter(Boolean).map(normalizeEntitlementKey)
  ));
  const unknownModuleKeys = selected.filter((value) =>
    !knownModuleKeys.has(normalizeEntitlementKey(value))
  );
  if (unknownModuleKeys.length) {
    return {
      state: "unresolved",
      issue: `dashboardModules.${key} contains unknown module key(s): ${unknownModuleKeys.join(", ")}`,
      selected,
    };
  }
  return { state: "configured", key, selected };
};

const resolveDashboardSelection = (plan, dashboard) => {
  if (!dashboard) return { state: "unresolved", issue: "dashboard inventory key is missing" };

  const savedSelections = plan?.dashboardModules;
  if (!savedSelections || typeof savedSelections !== "object" || Array.isArray(savedSelections)) {
    return { state: "not-configured", selected: [] };
  }

  const canonicalKey = dashboard.id;
  if (Object.prototype.hasOwnProperty.call(savedSelections, canonicalKey)) {
    return Array.isArray(savedSelections[canonicalKey])
      ? createResolvedDashboardSelection(dashboard, canonicalKey, savedSelections[canonicalKey])
      : { state: "unresolved", issue: `dashboardModules.${canonicalKey} is not an array` };
  }

  const aliases = new Set([
    normalizeEntitlementKey(dashboard.id),
    normalizeEntitlementKey(dashboard.label),
    normalizeEntitlementKey(`${dashboard.id} Dashboard`),
    normalizeEntitlementKey(`${dashboard.label} Dashboard`),
  ]);
  const matchingKeys = Object.keys(savedSelections).filter((key) =>
    aliases.has(normalizeEntitlementKey(key))
  );
  const validKeys = matchingKeys.filter((key) => Array.isArray(savedSelections[key]));

  if (validKeys.length === 1) {
    const key = validKeys[0];
    return createResolvedDashboardSelection(dashboard, key, savedSelections[key]);
  }
  if (validKeys.length > 1) {
    return { state: "unresolved", issue: `dashboardModules has ambiguous keys: ${validKeys.join(", ")}` };
  }
  if (matchingKeys.length) {
    return { state: "unresolved", issue: `dashboardModules.${matchingKeys[0]} is not an array` };
  }
  const knownAliases = new Set(PLAN_DASHBOARDS.flatMap((item) => [
    normalizeEntitlementKey(item.id),
    normalizeEntitlementKey(item.label),
    normalizeEntitlementKey(`${item.id} Dashboard`),
    normalizeEntitlementKey(`${item.label} Dashboard`),
  ]));
  const unknownKeys = Object.keys(savedSelections).filter((key) =>
    !knownAliases.has(normalizeEntitlementKey(key))
  );
  if (unknownKeys.length) {
    return { state: "unresolved", issue: `unrecognized dashboardModules key(s): ${unknownKeys.join(", ")}` };
  }
  return { state: "not-configured", selected: [] };
};

const isModuleSelected = (selection, module) => {
  const candidates = [module.label, module.route]
    .filter(Boolean)
    .map(normalizeEntitlementKey);
  return selection.some((value) => candidates.includes(normalizeEntitlementKey(value)));
};

const getDashboardModuleSelection = (plan, dashboard) => {
  const selection = resolveDashboardSelection(plan, dashboard);
  const unresolvedInventoryModules = dashboard?.modules.filter((module) =>
    module.missingMetadata?.includes("label") && !module.route
  ) || [];
  const unresolvedInventoryIssue = unresolvedInventoryModules.length
    ? `module metadata is missing label and route for ${unresolvedInventoryModules.map((module) => module.label).join(", ")}`
    : "";
  const state = selection.state === "configured" && unresolvedInventoryIssue
    ? "unresolved"
    : selection.state;
  return {
    ...selection,
    state,
    issue: selection.issue || unresolvedInventoryIssue || undefined,
    configured: state === "configured",
    included: dashboard && selection.state === "configured"
      ? dashboard.modules.filter((module) => isModuleSelected(selection.selected, module))
      : [],
  };
};

const getPlanModuleAccess = (plan, dashboard, module) => {
  const selection = resolveDashboardSelection(plan, dashboard);
  if (selection.state !== "configured") return { ...selection, configured: false, included: false };
  if (!module || (!module.route && module.missingMetadata?.includes("label"))) {
    return { state: "unresolved", issue: "module label and route are missing", configured: false, included: false };
  }
  return {
    state: "configured",
    configured: true,
    included: isModuleSelected(selection.selected, module),
  };
};

const planModuleStatusLabel = (access) => {
  if (access.state === "unresolved") return "Unresolved";
  if (access.state === "not-configured") return "Not configured";
  return access.included ? "Included" : "Not included";
};

const getIncludedDashboardModules = (plan, dashboard) =>
  getDashboardModuleSelection(plan, dashboard).included;

const readStoredHistory = () => {
  try {
    const saved = localStorage.getItem(HISTORY_KEY) || localStorage.getItem(LEGACY_HISTORY_KEY);
    const parsed = saved ? JSON.parse(saved) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item) => !String(item.id || "").startsWith("DEMO-"))
      : [];
  } catch {
    return [];
  }
};

function getSubscriptionStatus(license, tenant, today, expiringLimit) {
  if (license?.expiresAt && license.expiresAt < today) return "Expired";
  if (["Expired", "Suspended", "Revoked", "Pending Activation"].includes(license?.status)) {
    return license.status;
  }
  if (license?.status === "Active" && tenant?.status === "Active") {
    return license.expiresAt && license.expiresAt <= expiringLimit
      ? "Expiring Soon"
      : "Active";
  }
  return license?.status || "Unknown";
}

function Modal({ title, subtitle, onClose, children, wide = false }) {
  return (
    <div
      className="pm-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`pm-modal${wide ? " pm-modal-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="pm-modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="pm-icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function Status({ value }) {
  const safe = String(value || "Unknown");
  return <span className={`pm-status pm-status-${safe.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{safe}</span>;
}

function EmptyState({ title, detail }) {
  return (
    <div className="pm-empty">
      <CircleHelp size={22} />
      <strong>{title}</strong>
      <span>{detail}</span>
    </div>
  );
}

export default function PlanManagement() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [plans, setPlans] = useState(readPlanRecords);
  const [tenants, setTenants] = useState(readTenantRecords);
  const [licenses, setLicenses] = useState(readLicenseRecords);
  const [history, setHistory] = useState(readStoredHistory);
  const [planDialog, setPlanDialog] = useState(null);
  const [editorDashboard, setEditorDashboard] = useState(PLAN_DASHBOARDS[0]?.id || "");
  const [expandedDashboardGroups, setExpandedDashboardGroups] = useState(() => new Set());
  const [pageError, setPageError] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);

  const requestedTab = searchParams.get("tab");
  const activeTab = TABS.some((tab) => tab.id === requestedTab) ? requestedTab : "overview";
  const recordType = searchParams.get("records") || "";
  const query = searchParams.get("search") || "";
  const statusFilter = searchParams.get("status") || "";
  const selectedPlanId = searchParams.get("planId") || "";
  const selectedPlanName = searchParams.get("plan") || "";
  const selectedDashboard = searchParams.get("dashboard") || "";
  const selectedModule = searchParams.get("module") || "";
  const selectedModuleDetailRoute = searchParams.get("moduleDetail") || "";
  const selectedModuleDetailLabel = searchParams.get("moduleLabel") || "";
  const isPlanModulesView = activeTab === "matrix" && searchParams.get("planModules") === "1";
  const isPlanModuleDetailView = isPlanModulesView && Boolean(selectedModuleDetailRoute || selectedModuleDetailLabel);
  const comparisonView = searchParams.get("comparisonView") === "allModules" ? "allModules" : "dashboard";
  const comparisonSearchTerm = query.trim().toLowerCase();
  const selectedOrganization = searchParams.get("organization") || "";
  const selectedTenantId = searchParams.get("tenantId") || "";
  const subscribedOnly = searchParams.get("subscribedOnly") === "1";
  const selectedActivityId = searchParams.get("activityId") || "";
  const selectedActivityType = searchParams.get("activityType") || "";
  const selectedRenewalId = searchParams.get("renewalId") || "";

  const updateParams = (updates, options = {}) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (value === null || value === undefined || value === "") next.delete(key);
      else next.set(key, String(value));
    });
    setSearchParams(next, options);
  };

  const refreshRecords = () => {
    setPlans(readPlanRecords());
    setTenants(readTenantRecords());
    setLicenses(readLicenseRecords());
  };

  useEffect(() => {
    let active = true;
    const syncPlans = () => {
      if (!hasBackendSession()) {
        if (active) refreshRecords();
        return Promise.resolve();
      }
      return Promise.all([
        apiClient.get("/v1/platform/plans").catch(() => null),
        apiClient.get("/v1/platform/licenses").catch(() => null),
        apiClient.get("/v1/tenants").catch(() => null),
      ]).then(([planRes, licRes, tenRes]) => {
        if (!active) return;
        if (Array.isArray(planRes?.data)) {
          localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(planRes.data));
          setPlans(readPlanRecords());
        } else if (!planRes) {
          setPageError("Unable to load plans from the backend. Try again later.");
        }
        if (Array.isArray(licRes?.data)) {
          localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(licRes.data));
          setLicenses(licRes.data);
        }
        if (Array.isArray(tenRes?.data)) {
          const mappedTenants = tenRes.data.map((t) => ({
            id: t.id,
            name: t.name,
            plan: t.planName,
            status: t.status,
            employeesCount: t.employeesCount,
          }));
          localStorage.setItem(TENANT_STORAGE_KEY, JSON.stringify(mappedTenants));
          setTenants(mappedTenants);
        }
      });
    };

    syncPlans();
    const unsub = subscribeLiveSync(["billing", "platform", "tenants", "state"], syncPlans);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    const refresh = () => refreshRecords();
    const onStorage = (event) => {
      if ([PLAN_STORAGE_KEY, TENANT_STORAGE_KEY, LICENSE_STORAGE_KEY].includes(event.key)) refresh();
    };
    window.addEventListener(PLAN_CATALOG_UPDATED_EVENT, refresh);
    window.addEventListener("hrms:tenant-updated", refresh);
    window.addEventListener("hrms:license-updated", refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PLAN_CATALOG_UPDATED_EVENT, refresh);
      window.removeEventListener("hrms:tenant-updated", refresh);
      window.removeEventListener("hrms:license-updated", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const today = todayISO();
  const expiringLimit = addDaysISO(today, EXPIRING_DAYS);
  const subscriptions = useMemo(() => licenses.map((license) => {
    const tenant = tenants.find((item) => item.id === license.tenantId);
    return {
      ...license,
      tenant,
      organization: tenant?.name || license.company || "Organization record unavailable",
      planName: tenant?.plan || license.plan || "Plan not set",
      status: getSubscriptionStatus(license, tenant, today, expiringLimit),
    };
  }), [licenses, tenants, today, expiringLimit]);

  const activePlans = plans.filter((plan) => plan.status === "Active");
  const activeSubscriptions = subscriptions.filter((item) => item.status === "Active");
  const expiringSubscriptions = subscriptions.filter((item) => item.status === "Expiring Soon");
  const expiredSubscriptions = subscriptions.filter((item) => item.status === "Expired");
  const subscribedOrganizations = new Set(
    subscriptions.map((item) => item.tenantId).filter(Boolean)
  ).size;

  const visiblePlans = useMemo(() => {
    const term = query.trim().toLowerCase();
    return plans.filter((plan) => {
      const featureText = planEntitlementLabels(plan).join(" ");
      const matchesSearch = `${plan.name} ${plan.tier || ""} ${plan.description || ""} ${featureText}`
        .toLowerCase().includes(term);
      const matchesStatus = !statusFilter || plan.status === statusFilter;
      const matchesName = !selectedPlanName || plan.name === selectedPlanName;
      const matchesPlan = !selectedPlanId || String(plan.id) === selectedPlanId;
      const hasLegacyModule = legacyPlanEntitlementLabels(plan)
        .some((feature) => feature.toLowerCase() === selectedModule.toLowerCase());
      const hasMappedModule = PLAN_MODULES.some((module) =>
        module.label.toLowerCase() === selectedModule.toLowerCase() &&
        isModuleSelected(plan.dashboardModules?.[module.dashboard] || [], module)
      );
      const matchesModule = !selectedModule || hasLegacyModule || hasMappedModule;
      return matchesSearch && matchesStatus && matchesName && matchesPlan && matchesModule;
    });
  }, [plans, query, statusFilter, selectedPlanId, selectedPlanName, selectedModule]);

  const visibleSubscriptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    return subscriptions.filter((item) => {
      const matchesSearch = `${item.organization} ${item.planName} ${item.tenantId || ""} ${item.key || ""}`
        .toLowerCase().includes(term);
      const matchesStatus = !statusFilter || item.status === statusFilter;
      const matchesPlan = !selectedPlanName || item.planName === selectedPlanName;
      const matchesOrganization = !selectedOrganization || item.organization === selectedOrganization;
      const matchesTenant = !selectedTenantId || String(item.tenantId) === selectedTenantId;
      const matchesSubscribedOrganization = !subscribedOnly || Boolean(item.tenantId && item.tenant);
      return matchesSearch && matchesStatus && matchesPlan && matchesOrganization && matchesTenant && matchesSubscribedOrganization;
    });
  }, [subscriptions, query, statusFilter, selectedPlanName, selectedOrganization, selectedTenantId, subscribedOnly]);

  const planDistribution = useMemo(() => plans.map((plan) => ({
    plan,
    count: subscriptions.filter((item) => item.planName === plan.name).length,
  })), [plans, subscriptions]);

  const upcomingRenewals = useMemo(() => subscriptions
    .filter((item) => item.status === "Expiring Soon")
    .sort((a, b) => String(a.expiresAt || "").localeCompare(String(b.expiresAt || ""))),
    [subscriptions]);

  const backend = hasBackendSession();
  const activityRecords = useMemo(() => [
    ...history.map((item) => ({
      ...item,
      organization: item.organization || "",
      source: "saved",
    })),
    ...(backend ? [] : DEMO_PLAN_ACTIVITY),
  ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)), [history, backend]);
  const recentActivity = useMemo(() => [
    ...activityRecords.filter((item) => item.source === "saved").slice(0, 3),
    ...activityRecords.filter((item) => item.source === "demo"),
  ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)), [activityRecords]);
  const visibleActivities = useMemo(() => {
    const term = query.trim().toLowerCase();
    return activityRecords.filter((item) => {
      const matchesSearch = [
        item.action,
        item.planName,
        item.organization,
        item.details,
        item.performedBy,
      ].join(" ").toLowerCase().includes(term);
      return matchesSearch &&
        (!selectedActivityId || item.id === selectedActivityId) &&
        (!selectedActivityType || item.action === selectedActivityType) &&
        (!selectedPlanName || item.planName === selectedPlanName) &&
        (!selectedOrganization || item.organization === selectedOrganization);
    });
  }, [activityRecords, query, selectedActivityId, selectedActivityType, selectedPlanName, selectedOrganization]);
  const visibleRenewals = useMemo(() => {
    if (backend) return [];
    const term = query.trim().toLowerCase();
    return DEMO_RENEWALS.filter((item) =>
      (!selectedRenewalId || item.id === selectedRenewalId) &&
      (!selectedPlanName || item.planName === selectedPlanName) &&
      (!selectedOrganization || item.organization === selectedOrganization) &&
      (!statusFilter || item.status === statusFilter) &&
      `${item.organization} ${item.planName} ${item.status}`.toLowerCase().includes(term)
    );
  }, [query, selectedRenewalId, selectedPlanName, selectedOrganization, statusFilter, backend]);
  const renewalDisplayRows = useMemo(() => [
    ...upcomingRenewals.map((item) => ({
      id: item.tenantId || item.key,
      organization: item.organization,
      planName: item.planName,
      renewalDate: item.expiresAt,
      status: item.status,
      source: "saved",
      tenantId: item.tenantId,
    })),
    ...(backend ? [] : DEMO_RENEWALS),
  ].sort((a, b) => String(a.renewalDate || "").localeCompare(String(b.renewalDate || ""))),
    [upcomingRenewals, backend]);

  const activePlan = plans.find((plan) => String(plan.id) === selectedPlanId)
    || plans.find((plan) => plan.name === selectedPlanName)
    || plans[0];
  const selectedComparisonPlan = plans.find((plan) => String(plan.id) === selectedPlanId)
    || plans.find((plan) => plan.name === selectedPlanName);
  const selectedDashboardDefinition = PLAN_DASHBOARDS.find((dashboard) => dashboard.id === selectedDashboard);
  const selectedDashboardIncludedModules = getIncludedDashboardModules(activePlan, selectedDashboardDefinition);
  const selectedDashboardIncludedLabels = new Set(selectedDashboardIncludedModules.map((module) => module.label));
  const selectedModuleRecord = PLAN_MODULES.find((module) =>
    module.dashboard === selectedDashboard &&
    module.label === selectedModuleDetailLabel &&
    (!selectedModuleDetailRoute || module.route === selectedModuleDetailRoute)
  );
  const selectedModuleIncluded = selectedModuleRecord
    ? selectedDashboardIncludedLabels.has(selectedModuleRecord.label)
    : false;
  const visibleModules = PLAN_MODULES.filter((item) =>
    (isPlanModulesView ? item.dashboard === selectedDashboard : !selectedDashboard || item.dashboard === selectedDashboard) &&
    (!selectedModule || item.label === selectedModule)
  );
  const searchedVisibleModules = visibleModules.filter((item) =>
    item.label.toLowerCase().includes(query.toLowerCase())
  );
  const comparisonInventory = PLAN_DASHBOARDS.flatMap((dashboard) =>
    dashboard.modules.map((module) => ({
      ...module,
      dashboard: dashboard.id,
      dashboardLabel: dashboard.label,
      dashboardDefinition: dashboard,
    }))
  );
  const comparisonDashboardGroups = PLAN_DASHBOARDS.map((dashboard) => {
    const dashboardModules = comparisonInventory.filter((module) => module.dashboard === dashboard.id);
    const matchesDashboard = `${dashboard.id} ${dashboard.label}`
      .toLowerCase()
      .includes(comparisonSearchTerm);
    const matchingModules = dashboardModules.filter((module) =>
      `${module.label} ${module.route || ""}`.toLowerCase().includes(comparisonSearchTerm)
    );
    const matchesSearch = !comparisonSearchTerm || matchesDashboard || matchingModules.length > 0;
    return {
      dashboard,
      modules: comparisonSearchTerm && !matchesDashboard ? matchingModules : dashboardModules,
      totalModules: dashboardModules.length,
      matchesSearch,
    };
  }).filter(({ matchesSearch }) => matchesSearch);
  useEffect(() => {
    if (activeTab !== "comparison" || !comparisonSearchTerm) return;
    const matchingDashboardIds = comparisonDashboardGroups.map(({ dashboard }) => dashboard.id);
    if (!matchingDashboardIds.length) return;
    setExpandedDashboardGroups((current) => {
      const next = new Set(current);
      matchingDashboardIds.forEach((id) => next.add(id));
      return next;
    });
  }, [activeTab, comparisonSearchTerm]);

  const openFilteredRecords = (type, filters = {}) => {
    updateParams({
      tab: type === "plans" ? "catalogue" : "overview",
      records: type,
      search: null,
      status: null,
      plan: null,
      planId: null,
      planModules: null,
      module: null,
      moduleDetail: null,
      moduleLabel: null,
      dashboard: null,
      designation: null,
      organization: null,
      tenantId: null,
      subscribedOnly: null,
      activityId: null,
      activityType: null,
      renewalId: null,
      ...filters,
    });
  };

  const openPlan = (plan) => {
    setPlanDialog({ mode: "view", plan });
  };

  const openPlanForm = (plan = null) => {
    setPageError("");
    setEditorDashboard(PLAN_DASHBOARDS[0]?.id || "");
    setPlanDialog({
      mode: plan ? "edit" : "create",
      plan: plan
        ? {
          ...plan,
          features: Array.isArray(plan.features) ? plan.features : [],
          customFeatures: Array.isArray(plan.customFeatures) ? plan.customFeatures : [],
          selectedDashboardIds: Array.isArray(plan.selectedDashboardIds)
            ? plan.selectedDashboardIds
            : PLAN_DASHBOARDS.filter((dashboard) =>
              Array.isArray(plan.dashboardModules?.[dashboard.id]) &&
              plan.dashboardModules[dashboard.id].length > 0
            ).map((dashboard) => dashboard.id),
        }
        : {
          name: "",
          tier: "",
          price: "",
          annualPrice: "",
          branches: "",
          storage: "",
          status: "Active",
          description: "",
          features: [],
          customFeatures: [],
          dashboardModules: createEmptyDashboardModules(),
          selectedDashboardIds: [],
        },
    });
  };

  const updateEditorDashboardSelection = (dashboardId, checked) => {
    setPlanDialog((current) => {
      if (!current) return current;
      const selectedDashboardIds = new Set(current.plan.selectedDashboardIds || []);
      if (checked) selectedDashboardIds.add(dashboardId);
      else selectedDashboardIds.delete(dashboardId);

      const dashboardModules = {
        ...current.plan.dashboardModules,
        ...(checked ? {} : { [dashboardId]: [] }),
      };
      return {
        ...current,
        plan: {
          ...current.plan,
          selectedDashboardIds: [...selectedDashboardIds],
          dashboardModules,
        },
      };
    });
  };

  const updateEditorModule = (dashboardId, moduleRecord, checked) => {
    setPlanDialog((current) => {
      if (!current) return current;
      if (!current.plan.selectedDashboardIds?.includes(dashboardId)) return current;
      const currentModules = Array.isArray(current.plan.dashboardModules?.[dashboardId])
        ? current.plan.dashboardModules[dashboardId]
        : [];
      const moduleKeys = [moduleRecord.route, moduleRecord.label]
        .filter(Boolean)
        .map(normalizeEntitlementKey);
      const remainingModules = currentModules.filter((module) =>
        !moduleKeys.includes(normalizeEntitlementKey(module))
      );
      const nextModules = checked
        ? [...new Set([...remainingModules, moduleRecord.route || moduleRecord.label])]
        : remainingModules;
      return {
        ...current,
        plan: {
          ...current.plan,
          dashboardModules: {
            ...current.plan.dashboardModules,
            [dashboardId]: nextModules,
          },
        },
      };
    });
  };

  const savePlan = async (event) => {
    event.preventDefault();
    if (savingPlan) return;
    setSavingPlan(true);
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    if (name.length < 2) {
      setPageError("Enter a plan name with at least two characters.");
      setSavingPlan(false);
      return;
    }
    if (plans.some((plan) =>
      plan.name.toLowerCase() === name.toLowerCase() &&
      String(plan.id) !== String(planDialog.plan.id)
    )) {
      setPageError("A plan with this name already exists.");
      setSavingPlan(false);
      return;
    }

    const optionalNumber = (field, integer = false, required = false) => {
      const raw = String(form.get(field) || "").trim();
      if (!raw) {
        if (required) throw new Error(`Enter a valid ${field} value.`);
        return null;
      }
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0 || (integer && !Number.isInteger(value))) {
        throw new Error(`Enter a valid ${field} value.`);
      }
      return value;
    };

    let payload;
    try {
      const selectedDashboardIds = planDialog.plan.selectedDashboardIds || [];
      const validDashboardIds = new Set(PLAN_DASHBOARDS.map((dashboard) => dashboard.id));
      if (!selectedDashboardIds.length) {
        throw new Error("Select at least one dashboard for this plan.");
      }
      if (selectedDashboardIds.some((dashboardId) => !validDashboardIds.has(dashboardId))) {
        throw new Error("The plan contains an invalid dashboard selection.");
      }
      const selectedDashboardSet = new Set(selectedDashboardIds);
      const dashboardModules = Object.fromEntries(PLAN_DASHBOARDS.map((dashboard) => {
        const selectedModules = selectedDashboardSet.has(dashboard.id)
          ? planDialog.plan.dashboardModules?.[dashboard.id] || []
          : [];
        const validModuleKeys = new Set(dashboard.modules.flatMap((module) =>
          [module.route, module.label].filter(Boolean).map(normalizeEntitlementKey)
        ));
        if (!Array.isArray(selectedModules) || selectedModules.some((moduleKey) =>
          !validModuleKeys.has(normalizeEntitlementKey(moduleKey))
        )) {
          throw new Error(`The ${dashboard.label} dashboard contains an invalid module selection.`);
        }
        return [dashboard.id, [...new Set(selectedModules)]];
      }));
      payload = {
        ...planDialog.plan,
        name,
        tier: String(form.get("tier") || "").trim() || name,
        description: String(form.get("description") || "").trim(),
        status: String(form.get("status") || "Active"),
        price: optionalNumber("price", false, true),
        annualPrice: optionalNumber("annualPrice", false, true),
        branches: optionalNumber("branches", true),
        storage: optionalNumber("storage", true),
        selectedDashboardIds: [...selectedDashboardSet],
        dashboardModules,
        customFeatures: planDialog.plan.customFeatures || [],
      };
    } catch (error) {
      setPageError(error.message);
      setSavingPlan(false);
      return;
    }

    const editing = planDialog.mode === "edit";
    let savedPlan = { ...payload, id: editing ? planDialog.plan.id : `PLN-${Date.now()}` };
    if (hasBackendSession()) {
      try {
        if (editing) {
          const res = await apiClient.put(`/v1/platform/plans/${encodeURIComponent(planDialog.plan.id)}`, payload);
          if (!res?.success || !res?.data?.id) {
            throw new Error("The backend did not return the updated plan.");
          }
          savedPlan = res.data;
        } else if (!editing) {
          const res = await apiClient.post("/v1/platform/plans", payload);
          if (!res?.success || !res?.data?.id) {
            throw new Error("The backend did not return the created plan.");
          }
          savedPlan = res.data;
        }
      } catch (err) {
        setPageError(err?.message || "Failed to persist plan to PostgreSQL.");
        setSavingPlan(false);
        return;
      }
    }
    let nextPlans = editing
      ? plans.map((plan) => String(plan.id) === String(planDialog.plan.id) ? { ...plan, ...savedPlan } : plan)
      : [...plans, savedPlan];

    if (hasBackendSession()) {
      try {
        const catalogue = await apiClient.get("/v1/platform/plans");
        if (!Array.isArray(catalogue?.data)) {
          throw new Error("The backend did not return a valid plan catalogue.");
        }
        localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(catalogue.data));
        nextPlans = readPlanRecords();
      } catch (err) {
        setPageError(err?.message || "Plan saved, but the catalogue could not be refreshed.");
        setSavingPlan(false);
        return;
      }
    }

    try {
      localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(nextPlans));
      window.dispatchEvent(new Event(PLAN_CATALOG_UPDATED_EVENT));
      setPlans(nextPlans);
      setPageError("");
    } catch {
      setPageError("Could not save plan changes to browser storage. Check browser storage availability and try again.");
      setSavingPlan(false);
      return;
    }

    const activity = {
      id: `ACT-${Date.now()}`,
      action: editing ? "Plan Updated" : "Plan Created",
      planName: name,
      details: editing ? `Updated the ${name} plan.` : `Created the ${name} plan.`,
      performedBy: "Super Admin",
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [activity, ...history];
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory));
      setHistory(nextHistory);
    } catch {
      setPageError("Plan changes were saved, but activity history could not be written to browser storage.");
    }
    setPlanDialog(null);
    setSavingPlan(false);
  };

  const changePlanStatus = async (plan) => {
    const nextStatus = plan.status === "Active" ? "Inactive" : "Active";
    const nextPlans = plans.map((item) =>
      String(item.id) === String(plan.id) ? { ...item, status: nextStatus } : item
    );
    if (hasBackendSession() && String(plan.id).startsWith("PLN")) {
      try {
        await apiClient.put(`/v1/platform/plans/${encodeURIComponent(plan.id)}`, { ...plan, status: nextStatus });
      } catch (error) {
        setPageError(error?.message || "Unable to update the plan status.");
        return;
      }
    }
    try {
      localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(nextPlans));
      window.dispatchEvent(new Event(PLAN_CATALOG_UPDATED_EVENT));
      setPlans(nextPlans);
    } catch {
      setPageError("Could not update plan status in browser storage.");
    }
  };

  const deletePlan = async (plan) => {
    if (subscriptions.some((item) => item.planName === plan.name)) {
      setPageError("This plan is referenced by stored license records. Update those records before deleting it.");
      setPlanDialog(null);
      return;
    }
    if (!window.confirm(`Delete the "${plan.name}" plan?`)) return;
    if (hasBackendSession() && String(plan.id).startsWith("PLN")) {
      try {
        await apiClient.delete(`/v1/platform/plans/${encodeURIComponent(plan.id)}`);
      } catch (error) {
        setPageError(error?.message || "Unable to delete the plan.");
        return;
      }
    }
    const nextPlans = plans.filter((item) => String(item.id) !== String(plan.id));
    try {
      localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(nextPlans));
      window.dispatchEvent(new Event(PLAN_CATALOG_UPDATED_EVENT));
      setPlans(nextPlans);
      setPlanDialog(null);
      setPageError("");
    } catch {
      setPageError("Could not delete the plan from browser storage.");
    }
  };

  const clearRecordFilters = () => updateParams({
    search: null,
    status: null,
    plan: null,
    planId: null,
    module: null,
    organization: null,
    tenantId: null,
    subscribedOnly: null,
    activityId: null,
    activityType: null,
    renewalId: null,
  });

  const setPlanDashboardModuleView = (dashboard, moduleRecord = null, preserveSearch = false) => {
    if (!activePlan || !dashboard) return;
    updateParams({
      tab: "matrix",
      records: null,
      ...(preserveSearch ? {} : { search: null }),
      status: null,
      plan: activePlan.name,
      planId: activePlan.id,
      planModules: "1",
      dashboard: dashboard.id,
      module: null,
      moduleDetail: moduleRecord?.route || null,
      moduleLabel: moduleRecord?.label || null,
      designation: null,
      organization: null,
      tenantId: null,
      subscribedOnly: null,
      activityId: null,
      activityType: null,
      renewalId: null,
    });
  };

  const openPlanDashboardModules = (dashboard) => setPlanDashboardModuleView(dashboard);
  const openPlanModuleDetails = (dashboard, moduleRecord) => setPlanDashboardModuleView(dashboard, moduleRecord, true);

  const returnToPlanModuleList = () => {
    updateParams({
      tab: "matrix",
      plan: activePlan?.name || selectedPlanName || null,
      planId: activePlan?.id || selectedPlanId || null,
      planModules: "1",
      dashboard: selectedDashboardDefinition?.id || selectedDashboard,
      module: null,
      moduleDetail: null,
      moduleLabel: null,
    });
  };

  const returnToDashboardAccessMatrix = () => {
    updateParams({
      tab: "matrix",
      records: null,
      search: null,
      plan: null,
      planId: activePlan?.id || null,
      planModules: null,
      dashboard: null,
      module: null,
      moduleDetail: null,
      moduleLabel: null,
      designation: null,
    });
  };

  const currentEditorDashboard = PLAN_DASHBOARDS.find((dashboard) => dashboard.id === editorDashboard)
    || PLAN_DASHBOARDS[0];
  const selectedEditorModules = Array.isArray(planDialog?.plan?.dashboardModules?.[editorDashboard])
    ? planDialog.plan.dashboardModules[editorDashboard]
    : [];
  const selectedEditorModuleCount = currentEditorDashboard.modules.filter((module) =>
    isModuleSelected(selectedEditorModules, module)
  ).length;
  const viewPlan = planDialog?.mode === "view" ? planDialog.plan : null;
  const viewPlanLegacyEntitlements = legacyPlanEntitlementLabels(viewPlan);
  const viewPlanDashboards = PLAN_DASHBOARDS.filter((dashboard) =>
    viewPlan?.selectedDashboardIds?.includes(dashboard.id)
  );
  const activeActivityRecord = activityRecords.find((item) => item.id === selectedActivityId);
  const activeRenewalRecord = DEMO_RENEWALS.find((item) => item.id === selectedRenewalId);

  const activeFilterLabels = [
    statusFilter && `Status: ${statusFilter}`,
    selectedPlanName && `Plan: ${selectedPlanName}`,
    selectedPlanId && activeTab === "catalogue" &&
    `Plan: ${plans.find((plan) => String(plan.id) === selectedPlanId)?.name || selectedPlanId}`,
    selectedModule && `Module: ${selectedModule}`,
    selectedDashboard && `Dashboard: ${selectedDashboard}`,
    selectedOrganization && `Organization: ${selectedOrganization}`,
    selectedTenantId && `Tenant: ${selectedTenantId}`,
    subscribedOnly && "Subscribed organizations",
    selectedActivityType && `Activity: ${selectedActivityType}`,
    selectedActivityId && `Selected activity: ${activeActivityRecord?.action || "Activity"}`,
    selectedRenewalId && `Renewal: ${activeRenewalRecord?.organization || "Selected record"}`,
  ].filter(Boolean);

  return (
    <main className="plan-management">
      <header className="pm-page-header">
        <div>
          <p>Manage plan entitlements and inspect the HRMS navigation inventory.</p>
        </div>
        <button type="button" className="pm-primary" onClick={() => openPlanForm()}>
          <Plus size={16} /> Create Plan
        </button>
      </header>

      <nav className="pm-tabs" aria-label="Plan management views">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            type="button"
            key={id}
            className={activeTab === id ? "is-active" : ""}
            aria-current={activeTab === id ? "page" : undefined}
            onClick={() => updateParams({
              tab: id,
              records: null,
              search: null,
              status: null,
              plan: null,
              planId: null,
              module: null,
              moduleDetail: null,
              moduleLabel: null,
              dashboard: null,
              designation: null,
              organization: null,
              tenantId: null,
              subscribedOnly: null,
              activityId: null,
              activityType: null,
              renewalId: null,
            })}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </nav>

      {pageError && (
        <div className="pm-alert" role="alert">
          <span>{pageError}</span>
          <button type="button" onClick={() => setPageError("")} aria-label="Dismiss error"><X size={16} /></button>
        </div>
      )}

      {recordType ? (
        <section className="pm-view">
          <div className="pm-view-heading">
            <div>
              <span className="pm-eyebrow">FILTERED RECORDS</span>
              <h2>{({
                plans: "Plans",
                subscriptions: "Subscriptions & licenses",
                renewals: "Upcoming renewals",
                activity: "Plan and subscription activity",
              })[recordType] || "Filtered records"}</h2>
              <p>{({
                plans: "Plan records from the existing browser-stored catalogue.",
                subscriptions: "Organization/license records from the existing tenant and license stores.",
                renewals: "Renewal records matching the selected filters.",
                activity: "Activity records matching the selected filters.",
              })[recordType] || "Filtered records from Plan Management."}</p>
            </div>
            <button type="button" className="pm-secondary" onClick={clearRecordFilters}>Clear filters</button>
          </div>
          <div className="pm-filter-bar">
            <label className="pm-search">
              <Search size={16} />
              <input
                value={query}
                onChange={(event) => updateParams({ search: event.target.value }, { replace: true })}
                placeholder={recordType === "plans" ? "Search plans..." : recordType === "activity" ? "Search activity..." : "Search organizations, plans, keys..."}
                aria-label="Search filtered records"
              />
            </label>
            {recordType === "activity" ? (
              <label>
                <span>Activity type</span>
                <select value={selectedActivityType} onChange={(event) => updateParams({ activityType: event.target.value })}>
                  <option value="">All activity</option>
                  {[...new Set(activityRecords.map((item) => item.action))].sort().map((action) => <option key={action} value={action}>{action}</option>)}
                </select>
              </label>
            ) : (
              <label>
                <span>Status</span>
                <select value={statusFilter} onChange={(event) => updateParams({ status: event.target.value })}>
                  <option value="">All statuses</option>
                  {(recordType === "plans"
                    ? ["Active", "Inactive"]
                    : recordType === "renewals"
                      ? ["Active", "Renewal Pending"]
                      : ["Active", "Expiring Soon", "Expired", "Pending Activation", "Suspended", "Revoked"]
                  ).map((status) => <option key={status} value={status}>{status}</option>)}
                </select>
              </label>
            )}
            {activeFilterLabels.map((label) => <span className="pm-filter-chip" key={label}>{label}</span>)}
          </div>
          {recordType === "activity" ? (
            <div className="pm-table-wrap">
              <table className="pm-table pm-filtered-table pm-activity-table">
                <thead><tr><th>Date / time</th><th>Activity type</th><th>Plan</th><th>Organization</th><th>Activity details</th></tr></thead>
                <tbody>
                  {visibleActivities.map((item) => (
                    <tr
                      key={item.id}
                      className={`pm-interactive-row${selectedActivityId === item.id ? " is-selected" : ""}`}
                      onClick={() => openFilteredRecords("activity", {
                        activityId: item.id,
                        activityType: item.action,
                        plan: item.planName,
                        organization: item.organization,
                      })}
                    >
                      <td className="pm-cell-date"><strong>{displayDate(String(item.timestamp || "").slice(0, 10))}</strong><small>{String(item.timestamp || "").slice(11, 16)}</small></td>
                      <td className="pm-cell-activity"><strong>{item.action}</strong></td>
                      <td className="pm-cell-plan"><strong>{item.planName || "—"}</strong></td>
                      <td className="pm-cell-organization"><strong>{item.organization || "—"}</strong></td>
                      <td className="pm-cell-details" title={item.details || ""}>{item.details || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!visibleActivities.length && <EmptyState title="No activity matches these filters" detail="Clear filters or choose another activity type." />}
            </div>
          ) : recordType === "renewals" ? (
            <div className="pm-table-wrap">
              <table className="pm-table pm-filtered-table pm-renewal-table">
                <thead><tr><th>Organization</th><th>Plan</th><th>Renewal date</th><th>Status</th></tr></thead>
                <tbody>
                  {visibleRenewals.map((item) => (
                    <tr
                      key={item.id}
                      className={`pm-interactive-row${selectedRenewalId === item.id ? " is-selected" : ""}`}
                      onClick={() => openFilteredRecords("renewals", {
                        renewalId: item.id,
                        plan: item.planName,
                        organization: item.organization,
                        status: item.status,
                      })}
                    >
                      <td className="pm-cell-organization"><strong>{item.organization}</strong></td>
                      <td className="pm-cell-plan"><strong>{item.planName}</strong></td>
                      <td className="pm-cell-date"><strong>{displayDate(item.renewalDate)}</strong></td>
                      <td><Status value={item.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!visibleRenewals.length && <EmptyState title="No renewals match these filters" detail="Clear filters to view all renewal records." />}
            </div>
          ) : recordType === "plans" ? (
            <div className="pm-table-wrap">
              <table className="pm-table">
                <thead><tr><th>Plan</th><th>Status</th><th>Monthly / employee</th><th>Yearly / employee</th><th>Entitlements</th><th /></tr></thead>
                <tbody>
                  {visiblePlans.map((plan) => (
                    <tr key={plan.id} className="pm-interactive-row" onClick={() => openPlan(plan)}>
                      <td><strong>{plan.name}</strong><small>{plan.description || "No description"}</small></td>
                      <td><Status value={plan.status} /></td>
                      <td>{currency(plan.price)}</td><td>{currency(plan.annualPrice)}</td>
                      <td>{planEntitlementLabels(plan).length}</td>
                      <td><button className="pm-icon-button" type="button" aria-label={`View ${plan.name}`} onClick={(event) => { event.stopPropagation(); openPlan(plan); }}><Eye size={16} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!visiblePlans.length && <EmptyState title="No plans match these filters" detail="Clear the filters or adjust the search." />}
            </div>
          ) : (
            <div className="pm-table-wrap">
              <table className="pm-table">
                <thead><tr><th>Organization</th><th>Plan</th><th>Status</th><th>Start date</th><th>Expiry / renewal</th><th>License</th></tr></thead>
                <tbody>
                  {visibleSubscriptions.map((item) => (
                    <tr key={item.tenantId || item.key}>
                      <td><strong>{item.organization}</strong><small>{item.tenantId || "Tenant not linked"}</small></td>
                      <td>{item.planName}</td><td><Status value={item.status} /></td>
                      <td>{displayDate(item.startsAt)}</td><td>{displayDate(item.expiresAt)}</td>
                      <td>{item.key ? `${item.key.slice(0, 9)}…` : "Not issued"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!visibleSubscriptions.length && (
                <EmptyState
                  title="No stored subscription records match"
                  detail={subscriptions.length
                    ? "Clear or adjust the filters to see matching organizations."
                    : "No tenant/license records are currently saved. Subscription billing records are not available in a shared API/store."}
                />
              )}
            </div>
          )}
          <p className="pm-record-count">Showing {({
            plans: visiblePlans.length,
            subscriptions: visibleSubscriptions.length,
            renewals: visibleRenewals.length,
            activity: visibleActivities.length,
          })[recordType] || 0} matching records</p>
        </section>
      ) : activeTab === "overview" ? (
        <section className="pm-view">
          <div className="pm-view-heading">
            <div><span className="pm-eyebrow">CATALOGUE HEALTH</span><h2>Plan and subscription overview</h2><p>Summary values reflect the existing plan catalogue and saved tenant/license records.</p></div>
          </div>
          <div className="pm-kpis">
            <button type="button" className="pm-kpi pm-kpi-violet" onClick={() => openFilteredRecords("plans")}>
              <span>Total Plans</span><strong>{plans.length}</strong><small>View all plans</small><Layers3 />
            </button>
            <button type="button" className="pm-kpi pm-kpi-green" onClick={() => openFilteredRecords("plans", { status: "Active" })}>
              <span>Active Plans</span><strong>{activePlans.length}</strong><small>View active plans</small><Check />
            </button>
            <button type="button" className="pm-kpi pm-kpi-blue" onClick={() => openFilteredRecords("subscriptions", { subscribedOnly: "1" })}>
              <span>Subscribed Organizations</span><strong>{subscribedOrganizations}</strong><small>View stored organizations</small><Building2 />
            </button>
            <button type="button" className="pm-kpi pm-kpi-green" onClick={() => openFilteredRecords("subscriptions", { status: "Active" })}>
              <span>Active Subscriptions</span><strong>{activeSubscriptions.length}</strong><small>View active subscriptions</small><Users />
            </button>
            <button type="button" className="pm-kpi pm-kpi-amber" onClick={() => openFilteredRecords("subscriptions", { status: "Expiring Soon" })}>
              <span>Expiring Soon</span><strong>{expiringSubscriptions.length}</strong><small>Next {EXPIRING_DAYS} days</small><CalendarClock />
            </button>
            <button type="button" className="pm-kpi pm-kpi-red" onClick={() => openFilteredRecords("subscriptions", { status: "Expired" })}>
              <span>Expired</span><strong>{expiredSubscriptions.length}</strong><small>View expired licenses</small><Clock3 />
            </button>
          </div>

          <div className="pm-overview-grid">
            <article className="pm-panel">
              <div className="pm-panel-heading"><div><h3>Subscriptions by plan</h3><p>Counts are based on saved license records.</p></div><Layers3 size={18} /></div>
              {planDistribution.length ? (
                <div className="pm-distribution">
                  {planDistribution.map(({ plan, count }) => (
                    <button
                      type="button"
                      key={plan.id}
                      disabled={!count}
                      onClick={() => openFilteredRecords("subscriptions", { plan: plan.name })}
                      className="pm-distribution-row"
                    >
                      <span className="pm-plan-dot" />
                      <span className="pm-distribution-plan">
                        <strong>{plan.name}</strong>
                        <small>Monthly / employee {currency(plan.price)} · Yearly / employee {currency(plan.annualPrice)}</small>
                      </span>
                      <span className="pm-distribution-count">{count} {count === 1 ? "organization" : "organizations"}</span>
                      <ArrowUpRight size={15} />
                    </button>
                  ))}
                </div>
              ) : <EmptyState title="No plan records" detail="Create a plan to populate the catalogue." />}
            </article>
            <article className="pm-panel">
              <div className="pm-panel-heading">
                <div><h3>Upcoming renewals</h3><p>Renewal dates, plans, and current statuses.</p></div>
              </div>
              {renewalDisplayRows.length ? (
                <div className="pm-renewals">
                  {renewalDisplayRows.map((item) => (
                    <button
                      type="button"
                      key={`${item.source}-${item.id}`}
                      onClick={() => item.source === "demo"
                        ? openFilteredRecords("renewals", {
                          renewalId: item.id,
                          plan: item.planName,
                          organization: item.organization,
                          status: item.status,
                        })
                        : openFilteredRecords("subscriptions", {
                          status: "Expiring Soon",
                          tenantId: item.tenantId,
                          organization: item.organization,
                        })}
                    >
                      <span><strong>{item.organization}</strong><small>{item.planName} · {item.status}</small></span>
                      <time>{displayDate(item.renewalDate)}</time>
                      <ArrowUpRight size={15} />
                    </button>
                  ))}
                </div>
              ) : <EmptyState title="No upcoming renewals found" detail="No renewal records are available." />}
            </article>
            <article className="pm-panel pm-activity-panel">
              <div className="pm-panel-heading">
                <div><h3>Recent plan activity</h3><p>Recent plan and subscription changes.</p></div>
              </div>
              {recentActivity.length ? (
                <div className="pm-activity-list">
                  {recentActivity.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => openFilteredRecords("activity", {
                        activityId: item.id,
                        activityType: item.action,
                        plan: item.planName,
                        organization: item.organization,
                      })}
                    >
                      <span className="pm-activity-mark"><ArrowDownRight size={14} /></span>
                      <span>
                        <strong>{item.action || "Plan activity"} · {item.planName || "Plan"}{item.organization ? ` · ${item.organization}` : ""}</strong>
                        <small>{item.details || "No details recorded"}</small>
                      </span>
                      <time>{displayDate(String(item.timestamp || "").slice(0, 10))} {String(item.timestamp || "").slice(11, 16)}</time>
                    </button>
                  ))}
                </div>
              ) : <EmptyState title="No saved plan activity" detail="Changes made in Plan Management will appear here." />}
            </article>
          </div>
        </section>
      ) : activeTab === "catalogue" ? (
        <section className="pm-view">
          <div className="pm-view-heading">
            <div><span className="pm-eyebrow">PLAN DEFINITIONS</span><h2>Plan Catalogue</h2><p>Search, inspect, and maintain the plans currently available in the catalogue.</p></div>
          </div>
          <div className="pm-filter-bar">
            <label className="pm-search"><Search size={16} /><input value={query} onChange={(event) => updateParams({ search: event.target.value }, { replace: true })} placeholder="Search plans, entitlements..." aria-label="Search plans" /></label>
            <label><span>Status</span><select value={statusFilter} onChange={(event) => updateParams({ status: event.target.value })}><option value="">All statuses</option><option>Active</option><option>Inactive</option></select></label>
            {activeFilterLabels.map((label) => <span className="pm-filter-chip" key={label}>{label}</span>)}
            {activeFilterLabels.length > 0 && <button type="button" className="pm-clear-inline" onClick={() => updateParams({ status: null, plan: null, planId: null, module: null, search: null })}>Clear filters</button>}
          </div>
          <div className="pm-plan-grid">
            {visiblePlans.map((plan) => {
              const features = planEntitlementLabels(plan);
              const uses = subscriptions.filter((item) => item.planName === plan.name).length;
              return (
                <article className="pm-plan-card" key={plan.id}>
                  <div className="pm-plan-card-top"><span className="pm-plan-icon"><Layers3 size={18} /></span><Status value={plan.status} /></div>
                  <button type="button" className="pm-plan-name" onClick={() => openPlan(plan)}>{plan.name}</button>
                  {plan.description && <p className="pm-plan-description">{plan.description}</p>}
                  <div className="pm-prices"><span><small>Monthly / employee</small><strong>{currency(plan.price)}</strong></span><span><small>Yearly / employee</small><strong>{currency(plan.annualPrice)}</strong></span></div>
                  <div className="pm-plan-limits">
                    <span><Building2 size={14} /> {plan.branches ?? "No organization limit set"} branches</span>
                    <span><SlidersHorizontal size={14} /> {features.length} plan entitlements</span>
                  </div>
                  <div className="pm-plan-features">
                    {features.slice(0, 5).map((feature) => <span key={feature}>{feature}</span>)}
                    {features.length > 5 && <span>+{features.length - 5} more</span>}
                    {!features.length && <span>No modules recorded</span>}
                  </div>
                  <button type="button" className="pm-usage-link" onClick={() => openFilteredRecords("subscriptions", { plan: plan.name })}>
                    {uses} stored {uses === 1 ? "organization" : "organizations"} <ArrowUpRight size={14} />
                  </button>
                  <div className="pm-card-actions">
                    <button type="button" className="pm-secondary" onClick={() => openPlan(plan)}><Eye size={15} /> View</button>
                    <button type="button" className="pm-secondary" onClick={() => openPlanForm(plan)}><Pencil size={15} /> Edit</button>
                    <button
                      type="button"
                      className={`pm-icon-button pm-plan-toggle ${plan.status === "Active" ? "is-active" : "is-inactive"}`}
                      title={plan.status === "Active" ? "Deactivate plan" : "Activate plan"}
                      aria-label={plan.status === "Active" ? "Deactivate plan" : "Activate plan"}
                      aria-pressed={plan.status === "Active"}
                      onClick={() => changePlanStatus(plan)}
                    >
                      {plan.status === "Active" ? <Power size={16} /> : <PowerOff size={16} />}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          {!visiblePlans.length && <EmptyState title="No plans match these filters" detail="Clear the search or status filter, or create a plan." />}
        </section>
      ) : activeTab === "matrix" && isPlanModuleDetailView ? (
        <section className="pm-view">
          <div className="pm-view-heading">
            <div>
              <span className="pm-eyebrow">MODULE DETAIL</span>
              <h2>{selectedModuleRecord?.label || "Module details"}</h2>
              <p>Module metadata and access for the selected plan.</p>
            </div>
            <button type="button" className="pm-secondary" onClick={returnToPlanModuleList}><ArrowLeft size={15} /> Back to modules</button>
          </div>
          {selectedModuleRecord ? (
            <>
              <article className="pm-module-summary">
                <div className="pm-module-detail-identity">
                  <span className="pm-module-detail-icon"><Layers3 size={24} /></span>
                  <div>
                    <span className="pm-module-dashboard">{selectedDashboardDefinition?.label || selectedDashboard} dashboard</span>
                    <h3>{selectedModuleRecord.label}</h3>
                  </div>
                </div>
                <div className="pm-module-access-panel">
                  <span>Plan Access</span>
                  <span className={`pm-module-inclusion ${selectedModuleIncluded ? "is-included" : "is-excluded"}`}>
                    {selectedModuleIncluded ? "Included" : "Not Included"}
                  </span>
                </div>
              </article>
              <section className="pm-module-info">
                <h3 className="pm-module-info-heading"><Layers3 size={18} /> Module Information</h3>
                <div className="pm-module-info-table-wrap">
                  <table className="pm-module-meta-table">
                    <tbody>
                      <tr><th>Selected Plan</th><td>{activePlan?.name || selectedPlanName || "Selected plan"}</td></tr>
                      <tr><th>Dashboard</th><td>{selectedDashboardDefinition?.label || selectedDashboard}</td></tr>
                      <tr><th>Module</th><td>{selectedModuleRecord.label}</td></tr>
                      <tr><th>Navigation Route</th><td><code>{selectedModuleRecord.route || "No route defined"}</code></td></tr>
                      <tr>
                        <th>Plan Access</th>
                        <td><span className={`pm-module-inclusion ${selectedModuleIncluded ? "is-included" : "is-excluded"}`}>{selectedModuleIncluded ? "Included" : "Not Included"}</span></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : <EmptyState title="Module details unavailable" detail="The selected dashboard/module combination is not in the current navigation inventory." />}
        </section>
      ) : activeTab === "matrix" && isPlanModulesView ? (
        <section className="pm-view">
          <div className="pm-view-heading">
            <div>
              <span className="pm-eyebrow">PLAN DASHBOARD ACCESS</span>
              <h2>{selectedDashboardDefinition?.label || "Dashboard"} modules</h2>
              <p>Review this plan’s saved module selections against the dashboard navigation.</p>
            </div>
            <button type="button" className="pm-secondary" onClick={returnToDashboardAccessMatrix}><ArrowLeft size={15} /> Dashboard Access Matrix</button>
          </div>
          <div className="pm-access-context">
            <span><strong>Plan</strong>{activePlan?.name || selectedPlanName || "Selected plan"}</span>
            <span><strong>Dashboard</strong>{selectedDashboardDefinition?.label || selectedDashboard || "Selected dashboard"}</span>
          </div>
          <div className="pm-filter-bar">
            <label className="pm-search"><Search size={16} /><input value={query} onChange={(event) => updateParams({ search: event.target.value }, { replace: true })} placeholder="Search dashboard modules..." aria-label="Search dashboard modules" /></label>
            {activeFilterLabels.map((label) => <span className="pm-filter-chip" key={label}>{label}</span>)}
            {(selectedModule || query) && (
              <button type="button" className="pm-clear-inline" onClick={() => updateParams({ module: null, search: null })}>Clear module filters</button>
            )}
          </div>
          {selectedDashboardDefinition && !selectedDashboardIncludedModules.length && (
            <div className="pm-module-empty-note" role="status">No modules included in this plan for {selectedDashboardDefinition.label}.</div>
          )}
          <div className="pm-module-grid">
            {searchedVisibleModules.map((item) => {
              const isIncluded = selectedDashboardIncludedLabels.has(item.label);
              const openModuleDetails = () => openPlanModuleDetails(selectedDashboardDefinition, item);
              return (
                <article className="pm-module-card" key={`${item.dashboard}-${item.route}-${item.label}`}>
                  <div className="pm-module-icon"><LayoutDashboard size={17} /></div>
                  <div className="pm-module-content">
                    <span className="pm-module-dashboard">{item.dashboard} dashboard</span>
                    <button type="button" className="pm-module-title" onClick={openModuleDetails}>{item.label}</button>
                    <small>{item.route}</small>
                    <span className={`pm-module-inclusion ${isIncluded ? "is-included" : "is-excluded"}`}>{isIncluded ? "Included in plan" : "Not included in plan"}</span>
                  </div>
                  <button type="button" className="pm-secondary pm-module-view" aria-label={`View ${item.label} details`} onClick={openModuleDetails}><Eye size={14} /> View</button>
                </article>
              );
            })}
          </div>
          {!searchedVisibleModules.length && <EmptyState title="No modules match these filters" detail="Clear the search or return to the Dashboard Access Matrix." />}
        </section>
      ) : activeTab === "matrix" ? (
        <section className="pm-view">
          <div className="pm-view-heading">
            <div><span className="pm-eyebrow">SUBSCRIPTION ENTITLEMENTS</span><h2>Dashboard Access Matrix</h2><p>Review the dashboards and navigation modules included in a company plan.</p></div>
            <label className="pm-select-label"><span>Selected plan</span><select value={activePlan ? String(activePlan.id) : ""} onChange={(event) => updateParams({ planId: event.target.value, plan: null, planModules: null })}>{plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label>
          </div>
          {activePlan ? (
            <div className="pm-dashboard-access-grid">
              {PLAN_DASHBOARDS.map((dashboard) => {
                const includedModules = getIncludedDashboardModules(activePlan, dashboard);
                const isIncluded = includedModules.length > 0;
                return (
                  <button
                    type="button"
                    className="pm-dashboard-access-card"
                    key={dashboard.id}
                    onClick={() => openPlanDashboardModules(dashboard)}
                  >
                    <span className="pm-dashboard-access-top">
                      <span className="pm-dashboard-access-icon"><LayoutDashboard size={17} /></span>
                      <span className={`pm-access-state ${isIncluded ? "is-included" : "is-excluded"}`}>{isIncluded ? "Included" : "Not included"}</span>
                    </span>
                    <strong className="pm-dashboard-access-name">{dashboard.label}</strong>
                    <span className="pm-dashboard-access-count"><strong>{includedModules.length}</strong> of {dashboard.modules.length} modules included</span>
                    <span className="pm-dashboard-access-action">View modules <ArrowUpRight size={14} /></span>
                  </button>
                );
              })}
            </div>
          ) : <EmptyState title="No plans available" detail="Create a plan to review its dashboard access." />}
        </section>
      ) : (
        <section className="pm-view pm-comparison-view">
          <div className="pm-view-heading">
            <div><span className="pm-eyebrow">SIDE-BY-SIDE ENTITLEMENTS</span><h2>Plan Comparison</h2><p>Compare plan pricing, limits, dashboards, and included navigation modules.</p></div>
          </div>
          {plans.length ? (
            <>
              <div className="pm-comparison-plan-grid">
                {plans.map((plan) => (
                  <article className="pm-comparison-plan-card" key={plan.id}>
                    <div className="pm-comparison-plan-card-head">
                      <button type="button" className="pm-comparison-plan-name" onClick={() => openPlan(plan)}>{plan.name}</button>
                      <Status value={plan.status} />
                    </div>
                    {plan.description && <p>{plan.description}</p>}
                    <div className="pm-comparison-plan-prices">
                      <div><span>Monthly / employee</span><strong>{currency(plan.price)}<small> / month</small></strong></div>
                      <div><span>Yearly / employee</span><strong>{currency(plan.annualPrice)}<small> / year</small></strong></div>
                    </div>
                    <div className="pm-comparison-plan-limits">
                      <span><Building2 size={15} /><small>Branch limit</small><strong>{plan.branches ?? "Not set"}</strong></span>
                      <span><HardDrive size={15} /><small>Storage limit</small><strong>{plan.storage ?? "Not set"}</strong></span>
                    </div>
                    <button type="button" className="pm-secondary" onClick={() => openPlan(plan)}><Eye size={14} /> View Plan</button>
                  </article>
                ))}
              </div>

              <div className="pm-comparison-toolbar">
                <div className="pm-comparison-view-controls" role="group" aria-label="Comparison view">
                  <button
                    type="button"
                    className={comparisonView === "dashboard" ? "is-active" : ""}
                    aria-pressed={comparisonView === "dashboard"}
                    onClick={() => updateParams({ comparisonView: "dashboard" })}
                  >
                    <LayoutDashboard size={15} /> By Dashboard
                  </button>
                  <button
                    type="button"
                    className={comparisonView === "allModules" ? "is-active" : ""}
                    aria-pressed={comparisonView === "allModules"}
                    onClick={() => updateParams({ comparisonView: "allModules" })}
                  >
                    <Layers3 size={15} /> All Modules
                  </button>
                </div>
                <label className="pm-search pm-comparison-search">
                  <Search size={16} />
                  <input
                    value={query}
                    onChange={(event) => updateParams({ search: event.target.value }, { replace: true })}
                    placeholder="Search dashboards or modules..."
                    aria-label="Search dashboards or modules"
                  />
                </label>
                <div className="pm-comparison-group-actions">
                  <button
                    type="button"
                    className="pm-secondary"
                    disabled={comparisonView !== "dashboard"}
                    onClick={() => setExpandedDashboardGroups(new Set(PLAN_DASHBOARDS.map((dashboard) => dashboard.id)))}
                  >
                    <ChevronDown size={15} /> Expand All
                  </button>
                  <button
                    type="button"
                    className="pm-secondary"
                    disabled={comparisonView !== "dashboard"}
                    onClick={() => setExpandedDashboardGroups(new Set())}
                  >
                    <ChevronRight size={15} /> Collapse All
                  </button>
                </div>
              </div>

              {(selectedPlanId || selectedPlanName || query) && (
                <div className="pm-comparison-active-filters" aria-label="Applied filters">
                  {(selectedPlanId || selectedPlanName) && (
                    <span className="pm-filter-chip">
                      Selected plan: {selectedComparisonPlan?.name || selectedPlanName || selectedPlanId}
                    </span>
                  )}
                  {query && <span className="pm-filter-chip">Search: {query}</span>}
                  <button
                    type="button"
                    className="pm-clear-inline"
                    onClick={() => updateParams({ plan: null, planId: null, dashboard: null, module: null, search: null })}
                  >
                    Clear filters
                  </button>
                </div>
              )}

              <div className="pm-comparison-wrap">
                <table className="pm-comparison-table">
                  <thead>
                    <tr>
                      <th scope="col">{comparisonView === "dashboard" ? "Dashboard (Total Modules)" : "Dashboard / Module"}</th>
                      {plans.map((plan) => (
                        <th key={plan.id} scope="col">
                          <button type="button" onClick={() => openPlan(plan)}>
                            <span>{plan.name}</span><Status value={plan.status} />
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  {comparisonView === "dashboard" ? (
                    comparisonDashboardGroups.length ? comparisonDashboardGroups.map(({ dashboard, modules, totalModules }) => {
                      const expanded = expandedDashboardGroups.has(dashboard.id);
                      const groupId = `pm-comparison-group-${dashboard.id.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
                      return (
                        <Fragment key={dashboard.id}>
                          <tbody>
                            <tr className="pm-comparison-dashboard-row">
                              <th scope="row">
                                <button
                                  type="button"
                                  className="pm-comparison-dashboard-toggle"
                                  aria-expanded={expanded}
                                  aria-controls={groupId}
                                  onClick={() => setExpandedDashboardGroups((current) => {
                                    const next = new Set(current);
                                    if (next.has(dashboard.id)) next.delete(dashboard.id);
                                    else next.add(dashboard.id);
                                    return next;
                                  })}
                                >
                                  {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                  <span><strong>{dashboard.label}</strong><small>{totalModules} modules</small></span>
                                </button>
                              </th>
                              {plans.map((plan) => {
                                const selection = getDashboardModuleSelection(plan, dashboard);
                                const count = selection.state === "configured"
                                  ? `${selection.included.length} / ${totalModules}`
                                  : `${selection.state === "unresolved" ? "Unresolved" : "Not configured"} / ${totalModules}`;
                                return (
                                  <td key={plan.id}>
                                    <button
                                      type="button"
                                      title={selection.issue || undefined}
                                      className={`pm-comparison-count ${selection.state === "configured" ? "" : selection.state === "unresolved" ? "is-unresolved" : "is-unconfigured"}`}
                                      aria-label={`${dashboard.label}: ${count} modules for ${plan.name}${selection.issue ? `; ${selection.issue}` : ""}`}
                                      onClick={() => openPlan(plan)}
                                    >
                                      {count}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          </tbody>
                          <tbody id={groupId} hidden={!expanded}>
                            {modules.map((module) => (
                              <tr className="pm-comparison-module-row" key={`${module.route}-${module.label}`}>
                                <th scope="row">
                                  <button
                                    type="button"
                                    className="pm-comparison-module-link"
                                    onClick={() => openPlanModuleDetails(dashboard, module)}
                                  >
                                    <span className="pm-comparison-module-indent" />
                                    <span>
                                      <strong>{module.label}</strong>
                                      {module.route
                                        ? <small>{module.route}</small>
                                        : <small className="pm-comparison-module-metadata-issue">Missing metadata: route</small>}
                                      {module.missingMetadata?.includes("label") && <small className="pm-comparison-module-metadata-issue">Missing metadata: label</small>}
                                    </span>
                                  </button>
                                </th>
                                {plans.map((plan) => {
                                  const access = getPlanModuleAccess(plan, dashboard, module);
                                  const label = planModuleStatusLabel(access);
                                  return (
                                    <td key={plan.id}>
                                      <button
                                        type="button"
                                        title={access.issue || undefined}
                                        className={`pm-comparison-access ${access.state === "unresolved" ? "is-unresolved" : access.state === "not-configured" ? "is-unconfigured" : access.included ? "is-included" : "is-excluded"}`}
                                        aria-label={`${module.label}: ${label} for ${plan.name}${access.issue ? `; ${access.issue}` : ""}`}
                                        onClick={() => openPlan(plan)}
                                      >
                                        {access.state === "configured"
                                          ? access.included ? <><Check size={14} /><span>Included</span></> : <><Minus size={14} /><span>Not included</span></>
                                          : <span>{label}</span>}
                                      </button>
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </Fragment>
                      );
                    }) : (
                      <tbody><tr><td colSpan={plans.length + 1}><EmptyState title="No dashboards match this search" detail="Try another dashboard or module name." /></td></tr></tbody>
                    )
                  ) : comparisonDashboardGroups.length ? (
                    comparisonDashboardGroups.map(({ dashboard, modules, totalModules }) => (
                      <tbody key={`all-${dashboard.id}`}>
                        <tr className="pm-comparison-dashboard-row">
                          <th scope="row">
                            <div className="pm-comparison-dashboard-heading">
                              <span><strong>{dashboard.label}</strong><small>{totalModules} modules</small></span>
                            </div>
                          </th>
                          {plans.map((plan) => {
                            const selection = getDashboardModuleSelection(plan, dashboard);
                            const count = selection.state === "configured"
                              ? `${selection.included.length} / ${totalModules}`
                              : `${selection.state === "unresolved" ? "Unresolved" : "Not configured"} / ${totalModules}`;
                            return (
                              <td key={plan.id}>
                                <button
                                  type="button"
                                  title={selection.issue || undefined}
                                  className={`pm-comparison-count ${selection.state === "configured" ? "" : selection.state === "unresolved" ? "is-unresolved" : "is-unconfigured"}`}
                                  aria-label={`${dashboard.label}: ${count} modules for ${plan.name}${selection.issue ? `; ${selection.issue}` : ""}`}
                                  onClick={() => openPlan(plan)}
                                >
                                  {count}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                        {modules.map((module) => (
                          <tr className="pm-comparison-module-row" key={`${module.route}-${module.label}`}>
                            <th scope="row">
                              <button type="button" className="pm-comparison-module-link" onClick={() => openPlanModuleDetails(dashboard, module)}>
                                <span className="pm-comparison-module-indent" />
                                <span>
                                  <strong>{module.label}</strong>
                                  {module.route
                                    ? <small>{module.route}</small>
                                    : <small className="pm-comparison-module-metadata-issue">Missing metadata: route</small>}
                                  {module.missingMetadata?.includes("label") && <small className="pm-comparison-module-metadata-issue">Missing metadata: label</small>}
                                </span>
                              </button>
                            </th>
                            {plans.map((plan) => {
                              const access = getPlanModuleAccess(plan, dashboard, module);
                              const label = planModuleStatusLabel(access);
                              return (
                                <td key={plan.id}>
                                  <button
                                    type="button"
                                    title={access.issue || undefined}
                                    className={`pm-comparison-access ${access.state === "unresolved" ? "is-unresolved" : access.state === "not-configured" ? "is-unconfigured" : access.included ? "is-included" : "is-excluded"}`}
                                    aria-label={`${module.label}: ${label} for ${plan.name}${access.issue ? `; ${access.issue}` : ""}`}
                                    onClick={() => openPlan(plan)}
                                  >
                                    {access.state === "configured"
                                      ? access.included ? <><Check size={14} /><span>Included</span></> : <><Minus size={14} /><span>Not included</span></>
                                      : <span>{label}</span>}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    ))
                  ) : (
                    <tbody><tr><td colSpan={plans.length + 1}><EmptyState title="No modules match this search" detail="Try another dashboard or module name." /></td></tr></tbody>
                  )}
                </table>
              </div>
            </>
          ) : <EmptyState title="No plans to compare" detail="Create or load plan records to see a comparison." />}
        </section>
      )}

      {planDialog?.mode === "view" && (
        <Modal title={planDialog.plan.name} subtitle="Plan details from the existing catalogue" onClose={() => setPlanDialog(null)} wide>
          <div className="pm-detail-grid">
            <div><span>Status</span><Status value={planDialog.plan.status} /></div>
            <div><span>Monthly / employee</span><strong>{currency(planDialog.plan.price)}</strong></div>
            <div><span>Yearly / employee</span><strong>{currency(planDialog.plan.annualPrice)}</strong></div>
            <div><span>Branch limit</span><strong>{planDialog.plan.branches ?? "Not set"}</strong></div>
            <div><span>Storage limit</span><strong>{planDialog.plan.storage ?? "Not set"}</strong></div>
          </div>
          {planDialog.plan.description && <p className="pm-detail-description">{planDialog.plan.description}</p>}
          <div className="pm-detail-entitlements">
            <h3>Saved plan entitlements</h3>
            <div className="pm-selected-dashboard-summary">
              <strong>Selected dashboards</strong>
              <span>
                {viewPlanDashboards.length
                  ? viewPlanDashboards.map((dashboard) => dashboard.label).join(", ")
                  : "No dashboards selected"}
              </span>
            </div>
            {viewPlanLegacyEntitlements.length > 0 && (
              <div className="pm-legacy-entitlements">
                <h4>Legacy plan entitlements</h4>
                <div>{viewPlanLegacyEntitlements.map((feature) => <span key={feature}>{feature}</span>)}</div>
              </div>
            )}
            {viewPlanDashboards.length > 0 && (
              <div className="pm-detail-dashboard-groups">
                <h4>Dashboard modules</h4>
                {viewPlanDashboards.map((dashboard) => (
                  <section key={dashboard.id}>
                    <strong>{dashboard.label}</strong>
                    <div>
                      {planDialog.plan.dashboardModules[dashboard.id].length
                        ? planDialog.plan.dashboardModules[dashboard.id].map((moduleKey) => {
                          const module = dashboard.modules.find((item) =>
                            normalizeEntitlementKey(item.route) === normalizeEntitlementKey(moduleKey) ||
                            normalizeEntitlementKey(item.label) === normalizeEntitlementKey(moduleKey)
                          );
                          return <span key={moduleKey}>{module?.label || moduleKey}</span>;
                        })
                        : <span className="pm-no-modules">No modules selected</span>}
                    </div>
                  </section>
                ))}
              </div>
            )}
            {!viewPlanLegacyEntitlements.length && !viewPlanDashboards.length && <p>No entitlements are recorded for this plan.</p>}
          </div>
          <footer className="pm-modal-actions">
            <button type="button" className="pm-secondary" onClick={() => openPlanForm(planDialog.plan)}><Pencil size={15} /> Edit Plan</button>
            <button
              type="button"
              className="pm-secondary"
              onClick={() => {
                const planName = planDialog.plan.name;
                setPlanDialog(null);
                openFilteredRecords("subscriptions", { plan: planName });
              }}
            >
              <Users size={15} /> View organizations
            </button>
            <button type="button" className="pm-danger" onClick={() => deletePlan(planDialog.plan)}>Delete Plan</button>
          </footer>
        </Modal>
      )}

      {(planDialog?.mode === "create" || planDialog?.mode === "edit") && (
        <Modal
          title={planDialog.mode === "edit" ? "Edit plan" : "Create plan"}
          subtitle="Plan changes are saved through the existing plan catalogue."
          onClose={() => { setPlanDialog(null); setPageError(""); }}
          wide
        >
          <form className="pm-plan-form" onSubmit={savePlan}>
            {pageError && <div className="pm-alert" role="alert">{pageError}</div>}
            <div className="pm-form-grid">
              <label>Plan name<input name="name" required minLength="2" defaultValue={planDialog.plan.name} /></label>
              <label>Tier / category<input name="tier" defaultValue={planDialog.plan.tier || ""} /></label>
              <label>Monthly / employee (INR)<input name="price" type="number" min="0" step="any" required defaultValue={planDialog.plan.price ?? ""} /></label>
              <label>Yearly / employee (INR)<input name="annualPrice" type="number" min="0" step="any" required defaultValue={planDialog.plan.annualPrice ?? ""} /></label>
              <label>Branch limit<input name="branches" type="number" min="0" step="1" defaultValue={planDialog.plan.branches ?? ""} /></label>
              <label>Storage limit<input name="storage" type="number" min="0" step="1" defaultValue={planDialog.plan.storage ?? ""} /></label>
              <label>Status<select name="status" defaultValue={planDialog.plan.status || "Active"}><option>Active</option><option>Inactive</option></select></label>
              <label className="pm-form-full">Description<textarea name="description" rows="3" defaultValue={planDialog.plan.description || ""} /></label>
            </div>
            <fieldset className="pm-feature-fieldset">
              <legend>HRMS navigation modules</legend>
              <p>Select any dashboards to include, then choose the navigation modules for each selected dashboard.</p>
              <div className="pm-dashboard-selection-grid" aria-label="Select dashboards included in this plan">
                {PLAN_DASHBOARDS.map((dashboard) => (
                  <label key={dashboard.id}>
                    <input
                      type="checkbox"
                      checked={planDialog.plan.selectedDashboardIds?.includes(dashboard.id) || false}
                      onChange={(event) => updateEditorDashboardSelection(dashboard.id, event.target.checked)}
                    />
                    <span>{dashboard.label}</span>
                  </label>
                ))}
              </div>
              <div className="pm-dashboard-module-editor">
                <div className="pm-editor-dashboard-tabs" role="tablist" aria-label="Company dashboards">
                  {PLAN_DASHBOARDS.map((dashboard) => {
                    const tabId = `pm-dashboard-tab-${dashboard.id.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
                    return (
                      <button
                        type="button"
                        role="tab"
                        key={dashboard.id}
                        id={tabId}
                        aria-controls="pm-dashboard-module-panel"
                        aria-selected={editorDashboard === dashboard.id}
                        className={editorDashboard === dashboard.id ? "is-active" : ""}
                        onClick={() => setEditorDashboard(dashboard.id)}
                      >
                        <strong>{dashboard.label}</strong>
                        <small>
                          {planDialog.plan.selectedDashboardIds?.includes(dashboard.id)
                            ? `${dashboard.modules.length} modules`
                            : "Not selected"}
                        </small>
                      </button>
                    );
                  })}
                </div>
                <section
                  className="pm-editor-module-panel"
                  id="pm-dashboard-module-panel"
                  role="tabpanel"
                  aria-labelledby={`pm-dashboard-tab-${currentEditorDashboard.id.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`}
                >
                  <header>
                    <strong>{currentEditorDashboard.label} modules</strong>
                    <span>
                      {planDialog.plan.selectedDashboardIds?.includes(editorDashboard)
                        ? `${selectedEditorModuleCount} selected`
                        : "Dashboard not included"}
                    </span>
                  </header>
                  {planDialog.plan.selectedDashboardIds?.includes(editorDashboard) ? (
                    <div className="pm-feature-options">
                      {currentEditorDashboard.modules.map((module) => (
                        <label key={`${module.route}-${module.label}`}>
                          <input
                            type="checkbox"
                            checked={isModuleSelected(selectedEditorModules, module)}
                            onChange={(event) => updateEditorModule(editorDashboard, module, event.target.checked)}
                          />
                          <span><strong>{module.label}</strong><small>{module.route}</small></span>
                        </label>
                      ))}
                      {!currentEditorDashboard.modules.length && <p>No navigation modules are available for this dashboard.</p>}
                    </div>
                  ) : (
                    <p className="pm-dashboard-not-selected">Select this dashboard above to configure its modules.</p>
                  )}
                </section>
              </div>
            </fieldset>
            <footer className="pm-modal-actions">
              {planDialog.mode === "edit" && (
                <button type="button" className="pm-secondary" onClick={() => { setPlanDialog(null); setPageError(""); }}>Cancel</button>
              )}
              <button type="submit" className="pm-primary" disabled={savingPlan}>
                {savingPlan ? "Saving…" : planDialog.mode === "edit" ? "Save changes" : "Create plan"}
              </button>
            </footer>
          </form>
        </Modal>
      )}

    </main>
  );
}

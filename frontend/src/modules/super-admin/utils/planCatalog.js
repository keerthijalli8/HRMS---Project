import { PLAN_PRICING } from "./planPricing";
import { PLAN_DASHBOARDS } from "./planModuleInventory";

export const PLAN_STORAGE_KEY = "hrms.superadmin.plans.v2";
export const PLAN_CATALOG_UPDATED_EVENT = "hrms:plan-catalog-updated";

export const PLAN_MODULES = [
  "Dashboard",
  "Employee Management",
  "Payroll",
  "Attendance",
  "Leave Management",
  "Recruitment",
  "Performance",
  "Reports & Analytics",
  "Document Management",
  "API Access",
  "Audit Logs",
];

const STARTER_FEATURES = [
  "Dashboard",
  "Employee Management",
  "Attendance",
  "Leave Management",
];

const PROFESSIONAL_FEATURES = PLAN_MODULES.filter(
  (module) => !["API Access", "Audit Logs"].includes(module)
);

const createDashboardModules = (features) => {
  const featureNames = new Set(features);
  return Object.fromEntries(PLAN_DASHBOARDS.map((dashboard) => [
    dashboard.id,
    dashboard.modules
      .filter((module) => featureNames.has(module.label) || featureNames.has(module.route))
      .map((module) => module.route || module.label),
  ]));
};

const normalizeDashboardKey = (value) =>
  String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");

const completeDashboardModules = (savedSelections, fallbackSelections) => {
  if (!savedSelections || typeof savedSelections !== "object" || Array.isArray(savedSelections)) {
    return fallbackSelections;
  }
  if (!Object.keys(savedSelections).length) return fallbackSelections;

  const knownKeys = new Set(PLAN_DASHBOARDS.flatMap((dashboard) => [
    normalizeDashboardKey(dashboard.id),
    normalizeDashboardKey(dashboard.label),
    normalizeDashboardKey(`${dashboard.id} Dashboard`),
    normalizeDashboardKey(`${dashboard.label} Dashboard`),
  ]));
  if (Object.keys(savedSelections).some((key) => !knownKeys.has(normalizeDashboardKey(key)))) {
    return savedSelections;
  }

  const completed = { ...savedSelections };
  PLAN_DASHBOARDS.forEach((dashboard) => {
    if (Object.prototype.hasOwnProperty.call(savedSelections, dashboard.id)) return;
    const aliases = new Set([
      normalizeDashboardKey(dashboard.id),
      normalizeDashboardKey(dashboard.label),
      normalizeDashboardKey(`${dashboard.id} Dashboard`),
      normalizeDashboardKey(`${dashboard.label} Dashboard`),
    ]);
    const matchingKeys = Object.keys(savedSelections).filter((key) =>
      aliases.has(normalizeDashboardKey(key))
    );
    if (matchingKeys.length === 1) {
      completed[dashboard.id] = savedSelections[matchingKeys[0]];
    } else if (matchingKeys.length === 0) {
      completed[dashboard.id] = fallbackSelections[dashboard.id];
    }
  });
  return completed;
};

export const DEFAULT_PLAN_RECORDS = [
  {
    id: 1,
    name: "Starter",
    tier: "Starter",
    price: PLAN_PRICING.Starter.monthly,
    annualPrice: PLAN_PRICING.Starter.annual,
    branches: 1,
    storage: 5,
    status: "Active",
    description: "Essential HR tools for small teams.",
    features: STARTER_FEATURES,
    dashboardModules: createDashboardModules(STARTER_FEATURES),
  },
  {
    id: 2,
    name: "Professional",
    tier: "Professional",
    price: PLAN_PRICING.Professional.monthly,
    annualPrice: PLAN_PRICING.Professional.annual,
    branches: 5,
    storage: 50,
    status: "Active",
    description: "Advanced HR tools for growing businesses.",
    features: PROFESSIONAL_FEATURES,
    dashboardModules: createDashboardModules(PROFESSIONAL_FEATURES),
  },
  {
    id: 3,
    name: "Enterprise",
    tier: "Enterprise",
    price: PLAN_PRICING.Enterprise.monthly,
    annualPrice: PLAN_PRICING.Enterprise.annual,
    branches: 25,
    storage: 250,
    status: "Active",
    description: "Complete HR management with advanced access.",
    features: [...PLAN_MODULES],
    dashboardModules: createDashboardModules(PLAN_MODULES),
  },
];

export function readPlanRecords() {
  try {
    const saved = localStorage.getItem(PLAN_STORAGE_KEY);
    if (!saved) return DEFAULT_PLAN_RECORDS;

    const data = JSON.parse(saved);
    if (!Array.isArray(data)) return DEFAULT_PLAN_RECORDS;

    return data.map((plan) => {
      const tier = plan.tier || plan.name;
      const savedPlan = { ...plan };
      delete savedPlan.users;
      const defaultPlan = DEFAULT_PLAN_RECORDS.find((item) =>
        item.name.toLowerCase() === String(plan.name || "").toLowerCase() ||
        item.tier.toLowerCase() === String(tier || "").toLowerCase()
      );
      const savedDashboardModules = plan.dashboardModules &&
        typeof plan.dashboardModules === "object" &&
        !Array.isArray(plan.dashboardModules) &&
        Object.keys(plan.dashboardModules).length > 0
        ? plan.dashboardModules
        : null;
      const features = Array.isArray(plan.features) ? plan.features : [];
      const defaultDashboardModules = defaultPlan
        ? createDashboardModules(Array.isArray(plan.features) ? features : defaultPlan.features)
        : null;

      return {
        ...savedPlan,
        tier,
        price: plan.price ?? null,
        annualPrice: plan.annualPrice ?? null,
        branches: plan.branches ?? null,
        storage: plan.storage ?? null,
        description: plan.description || "",
        features,
        ...(defaultPlan
          ? {
              dashboardModules: completeDashboardModules(
                savedDashboardModules || plan.dashboardModules,
                defaultDashboardModules
              ),
            }
          : savedDashboardModules
            ? { dashboardModules: savedDashboardModules }
            : plan.dashboardModules !== undefined
              ? { dashboardModules: plan.dashboardModules }
              : {}),
        customFeatures: Array.isArray(plan.customFeatures)
          ? plan.customFeatures.map((feature, index) => ({
              id: feature.id || `CF-${plan.id}-${index + 1}`,
              name: feature.name || String(feature),
              description: feature.description || "",
              enabled: feature.enabled !== false,
            }))
          : [],
      };
    });
  } catch {
    return DEFAULT_PLAN_RECORDS;
  }
}

import {
  readLicenseRecords,
  readTenantRecords,
  saveLicenseRecords,
  saveTenantRecords,
} from "./licenseKeys";
import { readPlanRecords } from "./planCatalog";
import { PLAN_DASHBOARDS } from "./planModuleInventory";

export const SUBSCRIPTION_STORAGE_KEY = "hrms.superadmin.subscriptions.v1";
export const SUBSCRIPTION_RECORDS_UPDATED_EVENT = "hrms:subscriptions-updated";
const LEGACY_SUBSCRIPTION_REQUESTS_KEY = "subscriptionRequests";

const todayISO = () => {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

const addBillingPeriod = (value, billing) => {
  const date = new Date(`${value}T12:00:00`);
  if (billing === "Annual") {
    date.setFullYear(date.getFullYear() + 1);
  } else {
    date.setMonth(date.getMonth() + 1);
  }
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

const createSubscriptionId = (records) => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const suffix = globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const id = `SUB-${suffix}`;
    if (!records.some((record) => record.id === id)) return id;
  }
  throw new Error("Unable to generate a unique subscription ID.");
};

const getPlan = (planId, planName) =>
  readPlanRecords().find((item) =>
    (planId != null && String(item.id) === String(planId)) ||
    item.name === planName
  );

const getPlanDashboardConfiguration = (plan) => {
  const knownDashboardIds = new Set(PLAN_DASHBOARDS.map((dashboard) => dashboard.id));
  const selectedDashboardIds = Array.isArray(plan?.selectedDashboardIds)
    ? [...new Set(plan.selectedDashboardIds.filter((id) => knownDashboardIds.has(id)))]
    : [];
  const dashboardModules = Object.fromEntries(PLAN_DASHBOARDS.map((dashboard) => [
    dashboard.id,
    selectedDashboardIds.includes(dashboard.id) &&
      Array.isArray(plan.dashboardModules?.[dashboard.id])
      ? [...plan.dashboardModules[dashboard.id]]
      : [],
  ]));
  return { selectedDashboardIds, dashboardModules };
};

const readLegacySubscriptionRequests = () => {
  const stored = localStorage.getItem(LEGACY_SUBSCRIPTION_REQUESTS_KEY);
  if (!stored) return [];

  try {
    const requests = JSON.parse(stored);
    if (!Array.isArray(requests)) {
      console.error("Legacy subscription requests must be stored as an array.");
      return [];
    }
    return requests;
  } catch (error) {
    console.error("Unable to parse legacy subscription requests.", error);
    return [];
  }
};

const migrateLegacySubscriptionRequests = (records) => {
  const tenants = readTenantRecords([]);
  const plans = readPlanRecords();
  const imported = [];

  readLegacySubscriptionRequests().forEach((request) => {
    if (!request || typeof request !== "object") return;
    const status = String(request.status || "Pending").trim().toLowerCase();
    if (!["pending", "pending payment", "pending subscription"].includes(status)) return;

    const tenantId = String(request.licenseTenantId || request.tenantId || "").trim();
    const tenant = tenants.find((item) => item.id === tenantId);
    const planName = String(request.plan || request.planName || "").trim();
    const billing = request.billing === "Annual" || request.billing === "Yearly"
      ? "Annual"
      : request.billing === "Monthly"
        ? "Monthly"
        : "";
    const employeeCount = Number(request.employees ?? request.employeeCount);
    if (!tenant || !planName || !billing || !Number.isInteger(employeeCount) || employeeCount < 1) {
      return;
    }

    const plan = plans.find((item) =>
      (request.planId != null && String(item.id) === String(request.planId)) ||
      item.name === planName
    );
    const savedRate = Number(request.perEmployeeRate);
    const savedAmount = Number(request.amount);
    const planRate = plan
      ? Number(billing === "Annual" ? plan.annualPrice : plan.price)
      : NaN;
    const rate = Number.isFinite(savedRate) && savedRate >= 0
      ? savedRate
      : Number.isFinite(savedAmount) && savedAmount >= 0
        ? savedAmount / employeeCount
        : planRate;
    const amount = Number.isFinite(savedAmount) && savedAmount >= 0
      ? savedAmount
      : rate * employeeCount;
    if (!Number.isFinite(rate) || rate < 0 || !Number.isFinite(amount) || amount < 0) return;

    const requestId = String(request.requestId || request.id || "").trim();
    const sourceRequestId = requestId ||
      `legacy:${tenantId}:${planName}:${billing}:${employeeCount}:${request.submittedAt || ""}`;
    if (records.some((item) => item.sourceRequestId === sourceRequestId) ||
        imported.some((item) => item.sourceRequestId === sourceRequestId)) {
      return;
    }

    const { selectedDashboardIds, dashboardModules } = getPlanDashboardConfiguration(plan);
    const submittedDate = request.submittedAt && !Number.isNaN(Date.parse(request.submittedAt))
      ? new Date(request.submittedAt).toISOString().slice(0, 10)
      : todayISO();
    imported.push({
      id: createSubscriptionId([...records, ...imported]),
      sourceRequestId,
      tenantId,
      orgId: tenantId,
      organization: tenant.name,
      requestDetails: {
        contactPerson: request.contactPerson || "",
        email: request.email || "",
        phone: request.phone || "",
      },
      planId: plan?.id ?? request.planId ?? "",
      plan: planName,
      billing,
      employeeCount,
      perEmployeeRate: rate,
      amount,
      startDate: submittedDate,
      renewalDate: addBillingPeriod(submittedDate, billing),
      status: "Pending",
      payment: "Pending",
      selectedDashboardIds,
      dashboardModules,
      entitlements: [],
      history: [{
        date: submittedDate,
        action: "Legacy subscription request imported",
        details: "Awaiting verified payment.",
      }],
    });
  });

  return imported;
};

export function readSubscriptionRecords() {
  const stored = localStorage.getItem(SUBSCRIPTION_STORAGE_KEY);
  let records = [];
  if (stored) {
    try {
      records = JSON.parse(stored);
    } catch (error) {
      console.error("Unable to parse stored subscription records.", error);
      throw new Error("Stored subscription records are invalid JSON.");
    }
    if (!Array.isArray(records)) {
      throw new Error("Stored subscription records must be an array.");
    }
  }

  const migratedRecords = migrateLegacySubscriptionRequests(records);
  if (migratedRecords.length) {
    records = [...records, ...migratedRecords];
    saveSubscriptionRecords(records);
  }
  return records;
}

export function saveSubscriptionRecords(records) {
  if (!Array.isArray(records)) {
    throw new TypeError("Subscription records must be saved as an array.");
  }
  localStorage.setItem(SUBSCRIPTION_STORAGE_KEY, JSON.stringify(records));
  window.dispatchEvent(new Event(SUBSCRIPTION_RECORDS_UPDATED_EVENT));
}

export function getSubscriptionKpiCounts(records, today, expiringLimit) {
  if (!Array.isArray(records)) {
    throw new TypeError("Subscription KPI counts require an array of subscription records.");
  }
  return {
    total: records.length,
    active: records.filter((record) => record.status === "Active").length,
    expiringSoon: records.filter((record) =>
      record.status === "Active" &&
      record.renewalDate >= today &&
      record.renewalDate <= expiringLimit
    ).length,
    pendingPayments: records.filter((record) =>
      record.payment === "Pending" || record.payment === "Overdue"
    ).length,
    cancelled: records.filter((record) => record.status === "Cancelled").length,
  };
}

export function createPendingSubscriptionRecord({
  tenantId,
  planId,
  planName,
  billing,
  employeeCount,
  sourceRequestId,
  requestDetails = {},
}) {
  const stableTenantId = String(tenantId || "").trim();
  if (!stableTenantId) {
    throw new Error("A stable tenant ID is required for a subscription.");
  }
  const tenant = readTenantRecords([]).find((item) => item.id === stableTenantId);
  if (!tenant) {
    throw new Error("The selected subscription is not associated with a saved tenant.");
  }

  const plan = getPlan(planId, planName);
  if (!plan || plan.status !== "Active") {
    throw new Error("Select an active plan before creating a subscription.");
  }
  if (!["Monthly", "Annual"].includes(billing)) {
    throw new Error("Select a valid subscription billing cycle.");
  }
  const count = Number(employeeCount);
  if (!Number.isInteger(count) || count < 1) {
    throw new Error("Enter a positive whole-number employee count.");
  }

  const rate = billing === "Annual" ? Number(plan.annualPrice) : Number(plan.price);
  if (!Number.isFinite(rate) || rate < 0) {
    throw new Error("The selected plan does not have a valid per-employee price.");
  }

  const records = readSubscriptionRecords();
  const existing = sourceRequestId
    ? records.find((item) => item.sourceRequestId === sourceRequestId)
    : null;
  if (existing) return existing;

  const today = todayISO();
  const { selectedDashboardIds, dashboardModules } = getPlanDashboardConfiguration(plan);
  const record = {
    id: createSubscriptionId(records),
    sourceRequestId: sourceRequestId || "",
    tenantId: stableTenantId,
    orgId: stableTenantId,
    organization: tenant.name,
    requestDetails: { ...requestDetails },
    planId: plan.id,
    plan: plan.name,
    billing,
    employeeCount: count,
    perEmployeeRate: rate,
    amount: rate * count,
    startDate: today,
    renewalDate: addBillingPeriod(today, billing),
    status: "Pending",
    payment: "Pending",
    selectedDashboardIds,
    dashboardModules,
    entitlements: [],
    history: [
      {
        date: today,
        action: "Subscription selected",
        details: "Awaiting verified payment.",
      },
    ],
  };

  saveSubscriptionRecords([...records, record]);
  return record;
}

const resolveSubscriptionEntitlements = (subscription) => {
  const selectedDashboardIds = new Set(subscription.selectedDashboardIds || []);
  const knownDashboards = new Map(PLAN_DASHBOARDS.map((dashboard) => [dashboard.id, dashboard]));
  const dashboardModules = subscription.dashboardModules || {};
  const invalidDashboardIds = [...selectedDashboardIds].filter((id) => !knownDashboards.has(id));
  if (invalidDashboardIds.length) {
    throw new Error(`Subscription contains unknown dashboard IDs: ${invalidDashboardIds.join(", ")}.`);
  }

  const modules = new Set();
  const effectiveDashboardModules = Object.fromEntries(PLAN_DASHBOARDS.map((dashboard) => {
    const selectedKeys = selectedDashboardIds.has(dashboard.id)
      ? dashboardModules[dashboard.id]
      : [];
    if (!Array.isArray(selectedKeys)) {
      throw new Error(`Subscription module configuration for ${dashboard.id} is invalid.`);
    }

    const resolved = selectedKeys.map((key) => {
      const module = dashboard.modules.find((item) => item.route === key || item.label === key);
      if (!module) {
        throw new Error(`Subscription contains an unknown module in the ${dashboard.id} dashboard.`);
      }
      modules.add(module.label);
      return module.route || module.label;
    });
    return [dashboard.id, resolved];
  }));

  return {
    selectedDashboardIds: [...selectedDashboardIds],
    dashboardModules: effectiveDashboardModules,
    modules: [...modules],
  };
};

export function activateSubscriptionAfterVerifiedPayment(subscriptionId, verification) {
  const transactionId = String(verification?.transactionId || "").trim();
  if (verification?.verified !== true || !transactionId) {
    throw new Error("Subscription activation requires verified payment and a transaction reference.");
  }

  const subscriptions = readSubscriptionRecords();
  const subscription = subscriptions.find((item) => item.id === subscriptionId);
  if (!subscription) {
    throw new Error("The subscription to activate could not be found.");
  }
  if (subscription.status === "Cancelled") {
    throw new Error("A cancelled subscription cannot be activated.");
  }
  if (subscription.status === "Active" && subscription.payment === "Paid") {
    return subscription;
  }
  if (!subscription.planId) {
    throw new Error("The saved subscription plan is unavailable; select a current plan before activation.");
  }

  const entitlements = resolveSubscriptionEntitlements(subscription);
  const tenants = readTenantRecords([]);
  const licenses = readLicenseRecords();
  const tenant = tenants.find((item) => item.id === subscription.tenantId);
  const license = licenses.find((item) => item.tenantId === subscription.tenantId);
  if (!tenant || !license) {
    throw new Error("The subscription tenant and license must both exist before activation.");
  }

  const today = todayISO();
  const activatedSubscription = {
    ...subscription,
    status: "Active",
    payment: "Paid",
    startDate: today,
    renewalDate: addBillingPeriod(today, subscription.billing),
    entitlements: entitlements.modules,
    paymentVerification: {
      transactionId,
      verifiedAt: verification.verifiedAt || new Date().toISOString(),
    },
    history: [
      ...(subscription.history || []),
      {
        date: today,
        action: "Payment verified and subscription activated",
        details: `Payment reference: ${transactionId}`,
      },
    ],
  };

  const nextTenants = tenants.map((item) =>
    item.id === tenant.id
      ? {
          ...item,
          plan: subscription.plan,
          planId: subscription.planId,
          subscriptionStatus: "Active Subscription",
          purchasedDashboards: entitlements.selectedDashboardIds,
          selectedDashboardIds: entitlements.selectedDashboardIds,
          selectedDashboards: entitlements.selectedDashboardIds,
          dashboardModules: entitlements.dashboardModules,
          subscriptionEntitlements: entitlements.modules,
          enabledModules: entitlements.modules,
          enabledFeatures: entitlements.modules,
          permissions: entitlements.modules,
        }
      : item
  );
  const nextLicenses = licenses.map((item) =>
    item.tenantId === license.tenantId
      ? {
          ...item,
          plan: subscription.plan,
          modules: entitlements.modules,
          purchasedDashboards: entitlements.selectedDashboardIds,
          dashboardModules: entitlements.dashboardModules,
        }
      : item
  );
  const nextSubscriptions = subscriptions.map((item) =>
    item.id === subscription.id ? activatedSubscription : item
  );

  try {
    saveTenantRecords(nextTenants);
    saveLicenseRecords(nextLicenses);
    saveSubscriptionRecords(nextSubscriptions);
  } catch (error) {
    const rollbackErrors = [];
    [
      () => saveTenantRecords(tenants),
      () => saveLicenseRecords(licenses),
      () => saveSubscriptionRecords(subscriptions),
    ].forEach((rollback) => {
      try {
        rollback();
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    });
    if (rollbackErrors.length) {
      console.error("Unable to fully roll back subscription activation.", rollbackErrors);
    }
    throw new Error(
      rollbackErrors.length
        ? "Subscription activation failed and browser storage could not be fully restored."
        : "Subscription activation could not be saved."
    );
  }

  return activatedSubscription;
}

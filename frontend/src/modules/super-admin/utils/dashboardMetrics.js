const VALID_SUBSCRIPTION_STATUSES = new Set([
  "active",
  "cancelled",
  "expired",
  "pending",
  "suspended",
  "trial",
]);

const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const SAMPLE_USER_GROWTH_DATA = [
  { month: "Jan", value: 35 },
  { month: "Feb", value: 41 },
  { month: "Mar", value: 48 },
  { month: "Apr", value: 55 },
  { month: "May", value: 62 },
  { month: "Jun", value: 69 },
  { month: "Jul", value: 76 },
  { month: "Aug", value: 83 },
  { month: "Sep", value: 90 },
  { month: "Oct", value: 97 },
  { month: "Nov", value: 104 },
  { month: "Dec", value: 111 },
];

const getValidUserGrowthPoints = (points) => {
  if (!Array.isArray(points)) return [];
  return points.filter((point) =>
    point &&
    typeof point.month === "string" &&
    point.month.trim() &&
    typeof point.value === "number" &&
    Number.isFinite(point.value) &&
    point.value >= 0
  );
};

const getValidTenantMap = (tenantRecords) =>
  new Map(
    tenantRecords
      .filter((tenant) => tenant && typeof tenant.id === "string" && tenant.id.trim())
      .map((tenant) => [tenant.id.trim(), tenant])
  );

export function getDashboardUserGrowthData(
  userRecords,
  now = new Date(),
  { allowSampleFallback = true } = {}
) {
  if (!Array.isArray(userRecords)) {
    throw new TypeError("Dashboard user growth requires an array of platform-user records.");
  }
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new TypeError("Dashboard user growth requires a valid reference date.");
  }

  const creationDates = userRecords
    .filter((record) => record && typeof record === "object")
    .map((record) => record.created_at || record.createdAt || record.registeredAt)
    .filter(Boolean)
    .map((value) => new Date(value))
    .filter((date) => !Number.isNaN(date.getTime()) && date <= now);

  const actualData = creationDates.length
    ? MONTH_LABELS.slice(0, now.getMonth() + 1).map((month, index) => {
        const monthEnd = index === now.getMonth()
          ? now.getTime()
          : new Date(now.getFullYear(), index + 1, 0, 23, 59, 59, 999).getTime();

        return {
          month,
          value: creationDates.filter((date) => date.getTime() <= monthEnd).length,
        };
      })
    : [];
  const validActualData = getValidUserGrowthPoints(actualData);
  if (validActualData.length) {
    return { source: "actual", data: validActualData };
  }

  if (!allowSampleFallback) {
    return { source: "empty", data: [] };
  }

  const fallbackData = getValidUserGrowthPoints(
    SAMPLE_USER_GROWTH_DATA.map((item) => ({ ...item }))
  );
  return {
    source: fallbackData.length ? "sample" : "empty",
    data: fallbackData,
  };
}

const formatActivityTime = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
};

export function getDashboardSubscriptionMetrics(subscriptionRecords) {
  if (!Array.isArray(subscriptionRecords)) {
    throw new TypeError("Dashboard subscription metrics require an array of records.");
  }

  const active = subscriptionRecords.filter(
    (record) => record.status === "Active"
  );
  const paidActive = active.filter((record) => record.payment === "Paid");

  return {
    activeSubscriptionCount: active.length,
    pendingPaymentCount: subscriptionRecords.filter(
      (record) => record.payment === "Pending" || record.payment === "Overdue"
    ).length,
    monthlyRevenue: paidActive.reduce((total, record) => {
      const amount = Number(record.amount);
      if (
        record.amount === null ||
        record.amount === undefined ||
        record.amount === "" ||
        !Number.isFinite(amount) ||
        amount < 0
      ) {
        console.error("Skipping a paid subscription with an invalid amount.", record);
        return total;
      }
      if (!["Monthly", "Annual"].includes(record.billing)) {
        console.error("Skipping a paid subscription with an invalid billing cycle.", record);
        return total;
      }
      return total + (record.billing === "Annual" ? amount / 12 : amount);
    }, 0),
  };
}

export function getDashboardPlanDistribution(subscriptionRecords, tenantRecords) {
  if (!Array.isArray(subscriptionRecords) || !Array.isArray(tenantRecords)) {
    throw new TypeError("Dashboard plan distribution requires subscription and tenant arrays.");
  }

  const tenantsById = getValidTenantMap(tenantRecords);
  const plans = new Map();
  const organizationIds = new Set();

  subscriptionRecords.forEach((record) => {
    if (!record || typeof record !== "object") return;
    const tenantId = String(record.tenantId || "").trim();
    const planName = String(record.plan || "").trim();
    const status = String(record.status || "").trim().toLowerCase();
    if (
      !tenantsById.has(tenantId) ||
      !planName ||
      !VALID_SUBSCRIPTION_STATUSES.has(status)
    ) {
      return;
    }

    if (!plans.has(planName)) plans.set(planName, new Set());
    plans.get(planName).add(tenantId);
    organizationIds.add(tenantId);
  });

  return {
    organizationCount: organizationIds.size,
    plans: Array.from(plans, ([name, tenantIds]) => ({
      name,
      organizations: tenantIds.size,
    })),
  };
}

export function getDashboardRecentActivities(
  tenantRecords,
  subscriptionRecords,
  activationRecords = []
) {
  if (
    !Array.isArray(tenantRecords) ||
    !Array.isArray(subscriptionRecords) ||
    !Array.isArray(activationRecords)
  ) {
    throw new TypeError("Dashboard activities require tenant, subscription, and activation arrays.");
  }

  const tenantsById = getValidTenantMap(tenantRecords);
  const tenantsByName = new Map(
    tenantRecords
      .filter((tenant) =>
        tenant &&
        typeof tenant.id === "string" &&
        tenant.id.trim() &&
        typeof tenant.name === "string" &&
        tenant.name.trim()
      )
      .map((tenant) => [tenant.name.trim().toLowerCase(), tenant])
  );
  const activities = [];

  tenantRecords.forEach((tenant) => {
    if (!tenant || typeof tenant !== "object") return;
    const timestamp = tenant.createdAt || tenant.date;
    const time = formatActivityTime(timestamp);
    const tenantId = String(tenant.id || "").trim();
    if (!tenantId || !tenant.name || !time) return;

    activities.push({
      id: `tenant:${tenantId}`,
      type: "tenant",
      title: "Tenant registered",
      description: `${tenant.name} was added to the platform.`,
      timestamp,
      time,
      path: `/super-admin/tenants?search=${encodeURIComponent(tenant.name)}`,
    });
  });

  activationRecords.forEach((entry) => {
    if (!entry || typeof entry !== "object" || !entry.company || !entry.action) return;
    const tenant = tenantsByName.get(String(entry.company).trim().toLowerCase());
    if (!tenant) return;
    const timestamp = entry.timestamp;
    const time = formatActivityTime(timestamp);
    if (!time) return;

    activities.push({
      id: `activation:${entry.id || `${tenant.id}:${timestamp}`}`,
      type: "activation",
      title: entry.action,
      description: [tenant.name, entry.details].filter(Boolean).join(" · "),
      timestamp,
      time,
      path: `/super-admin/tenants?search=${encodeURIComponent(tenant.name)}`,
    });
  });

  subscriptionRecords.forEach((record) => {
    if (!record || typeof record !== "object") return;
    const tenantId = String(record.tenantId || "").trim();
    const tenant = tenantsById.get(tenantId);
    if (!tenant) return;

    (Array.isArray(record.history) ? record.history : []).forEach((entry, index) => {
      if (!entry || typeof entry !== "object" || !entry.action) return;
      const timestamp = entry.timestamp || entry.date;
      const time = formatActivityTime(timestamp);
      if (!time) return;

      activities.push({
        id: `subscription:${record.id || tenantId}:${index}`,
        type: "subscription",
        title: entry.action,
        description: [tenant.name, entry.details].filter(Boolean).join(" · "),
        timestamp,
        time,
        path: `/super-admin/subscriptions?search=${encodeURIComponent(tenant.name)}`,
      });
    });
  });

  return activities.sort(
    (left, right) => new Date(right.timestamp).getTime() - new Date(left.timestamp).getTime()
  );
}

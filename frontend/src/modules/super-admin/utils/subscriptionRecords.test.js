// Runtime validation coverage for subscription storage separation and activation.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LICENSE_STORAGE_KEY,
  TENANT_STORAGE_KEY,
  saveLicenseRecords,
  saveTenantRecords,
} from "./licenseKeys";
import { PLAN_STORAGE_KEY } from "./planCatalog";
import {
  activateSubscriptionAfterVerifiedPayment,
  createPendingSubscriptionRecord,
  getSubscriptionKpiCounts,
  readSubscriptionRecords,
  saveSubscriptionRecords,
  SUBSCRIPTION_STORAGE_KEY,
} from "./subscriptionRecords";

class MemoryStorage {
  #records = new Map();

  getItem(key) {
    return this.#records.has(key) ? this.#records.get(key) : null;
  }

  setItem(key, value) {
    this.#records.set(key, String(value));
  }

  removeItem(key) {
    this.#records.delete(key);
  }
}

const tenant = {
  id: "TEN-TEST-001",
  name: "Subscription Test Company",
  status: "Active",
  plan: "",
  subscriptionStatus: "Pending Subscription",
  purchasedDashboards: [],
  subscriptionEntitlements: [],
  enabledModules: [],
};

const createLicenseOnlyTenant = () => {
  saveTenantRecords([tenant]);
  saveLicenseRecords([{
    tenantId: tenant.id,
    company: tenant.name,
    status: "Active",
    modules: [],
  }]);
};

describe("subscription record separation", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", new MemoryStorage());
    vi.stubGlobal("window", { dispatchEvent: vi.fn() });
    localStorage.removeItem(PLAN_STORAGE_KEY);
  });

  it("does not create a subscription record for a license-only tenant", () => {
    createLicenseOnlyTenant();

    expect(readSubscriptionRecords()).toEqual([]);
    expect(localStorage.getItem(SUBSCRIPTION_STORAGE_KEY)).toBeNull();
    expect(getSubscriptionKpiCounts([], "2026-12-01", "2026-12-08")).toEqual({
      total: 0,
      active: 0,
      expiringSoon: 0,
      pendingPayments: 0,
      cancelled: 0,
    });
  });

  it("creates a pending record on plan selection without tenant entitlements", () => {
    createLicenseOnlyTenant();
    const record = createPendingSubscriptionRecord({
      tenantId: tenant.id,
      planId: 1,
      planName: "Starter",
      billing: "Monthly",
      employeeCount: 12,
      sourceRequestId: "REQ-test-001",
    });

    expect(record.tenantId).toBe(tenant.id);
    expect(record.orgId).toBe(tenant.id);
    expect(record.status).toBe("Pending");
    expect(record.payment).toBe("Pending");
    expect(record.entitlements).toEqual([]);
    expect(record.amount).toBe(1200);
    expect(readSubscriptionRecords()).toHaveLength(1);

    const savedTenant = JSON.parse(localStorage.getItem(TENANT_STORAGE_KEY))[0];
    expect(savedTenant.plan).toBe("");
    expect(savedTenant.purchasedDashboards).toEqual([]);
    expect(savedTenant.subscriptionEntitlements).toEqual([]);
    expect(savedTenant.enabledModules).toEqual([]);
  });

  it("grants only selected plan entitlements after verified payment", () => {
    createLicenseOnlyTenant();
    const record = createPendingSubscriptionRecord({
      tenantId: tenant.id,
      planId: 1,
      planName: "Starter",
      billing: "Annual",
      employeeCount: 12,
      sourceRequestId: "REQ-test-002",
    });

    expect(() => activateSubscriptionAfterVerifiedPayment(record.id, {
      verified: false,
      transactionId: "not-verified",
    })).toThrow(/verified payment/);
    expect(JSON.parse(localStorage.getItem(TENANT_STORAGE_KEY))[0].purchasedDashboards).toEqual([]);

    const activated = activateSubscriptionAfterVerifiedPayment(record.id, {
      verified: true,
      transactionId: "TXN-test-002",
    });
    const savedTenant = JSON.parse(localStorage.getItem(TENANT_STORAGE_KEY))[0];
    const savedLicense = JSON.parse(localStorage.getItem(LICENSE_STORAGE_KEY))[0];

    expect(activated.status).toBe("Active");
    expect(activated.payment).toBe("Paid");
    expect(savedTenant.status).toBe("Active");
    expect(savedTenant.subscriptionStatus).toBe("Active Subscription");
    expect(savedTenant.purchasedDashboards).toEqual(record.selectedDashboardIds);
    expect(savedTenant.enabledModules.length).toBeGreaterThan(0);
    expect(savedLicense.modules).toEqual(savedTenant.enabledModules);
    Object.entries(savedTenant.dashboardModules).forEach(([dashboardId, modules]) => {
      if (!record.selectedDashboardIds.includes(dashboardId)) {
        expect(modules).toEqual([]);
      }
    });
  });

  it("migrates valid legacy plan-selection requests once without changing their quoted price", () => {
    createLicenseOnlyTenant();
    const request = {
      requestId: "REQ-legacy-001",
      licenseTenantId: tenant.id,
      company: tenant.name,
      plan: "Starter",
      billing: "Monthly",
      employees: 7,
      perEmployeeRate: 17,
      amount: 119,
      submittedAt: "2026-02-01T10:00:00.000Z",
      status: "Pending",
    };
    localStorage.setItem("subscriptionRequests", JSON.stringify([request]));

    const records = readSubscriptionRecords();
    const migrated = records[0];

    expect(records).toHaveLength(1);
    expect(migrated.tenantId).toBe(tenant.id);
    expect(migrated.plan).toBe("Starter");
    expect(migrated.perEmployeeRate).toBe(17);
    expect(migrated.amount).toBe(119);
    expect(migrated.status).toBe("Pending");
    expect(migrated.payment).toBe("Pending");
    expect(migrated.entitlements).toEqual([]);
    expect(migrated.selectedDashboardIds.length).toBeGreaterThan(0);
    expect(readSubscriptionRecords()).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem("subscriptionRequests"))).toEqual([request]);
  });

  it("preserves existing subscription records when creating another", () => {
    createLicenseOnlyTenant();
    const existing = {
      id: "SUB-EXISTING",
      tenantId: tenant.id,
      organization: tenant.name,
      plan: "Professional",
      status: "Active",
      payment: "Paid",
    };
    saveSubscriptionRecords([existing]);

    createPendingSubscriptionRecord({
      tenantId: tenant.id,
      planId: 1,
      planName: "Starter",
      billing: "Monthly",
      employeeCount: 3,
      sourceRequestId: "REQ-test-003",
    });

    const records = readSubscriptionRecords();
    expect(records[0]).toEqual(existing);
    expect(records).toHaveLength(2);
  });
});

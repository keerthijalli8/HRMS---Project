import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  migrateLegacyOrganizationRecords,
  readTenantRecords,
  resolveTenantId,
  saveTenantRecords,
  TENANT_STORAGE_KEY,
} from "./licenseKeys";
import {
  readSubscriptionRecords,
  SUBSCRIPTION_STORAGE_KEY,
} from "./subscriptionRecords";
import {
  PLATFORM_USERS_STORAGE_KEY,
  readPlatformUserRecords,
} from "./platformUserRecords";

class MemoryStorage {
  #records = new Map();

  getItem(key) {
    return this.#records.has(key) ? this.#records.get(key) : null;
  }

  setItem(key, value) {
    this.#records.set(key, String(value));
  }
}

describe("shared tenant records", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", new MemoryStorage());
    vi.stubGlobal("window", { dispatchEvent: vi.fn() });
  });

  it("does not seed organizations when no saved tenant or organization data exists", () => {
    expect(readTenantRecords()).toEqual([]);
    expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBeNull();
  });

  it("merges saved organizations into stable tenant IDs without replacing tenant data", () => {
    const savedTenant = {
      id: "TEN-020",
      name: "Hive Space Private LTD.",
      contact: "Tenant Contact",
      status: "Pending",
      plan: "",
      subscriptionStatus: "Pending Subscription",
      purchasedDashboards: [],
      subscriptionEntitlements: [],
    };
    localStorage.setItem(TENANT_STORAGE_KEY, JSON.stringify([savedTenant]));
    const legacyOrganizations = [
      {
        id: "ORG-001",
        name: "Hive Space Private LTD.",
        contact: "Old Contact",
        email: "hello@hivespace.example",
        phone: "555-0101",
        address: "Old address",
        plan: "Professional",
        status: "Active",
      },
      {
        id: "ORG-002",
        name: "Legacy Organization",
        email: "legacy@example.test",
        plan: "Enterprise",
        modules: ["Payroll"],
        status: "Active",
      },
    ];
    localStorage.setItem("hrms-organizations", JSON.stringify(legacyOrganizations));

    const tenants = readTenantRecords();

    expect(tenants).toHaveLength(2);
    expect(tenants[0]).toMatchObject({
      id: "TEN-020",
      name: "Hive Space Private LTD.",
      contact: "Tenant Contact",
      email: "hello@hivespace.example",
      status: "Pending",
      plan: "",
      legacyOrganizationPlan: "Professional",
      legacyOrganizationIds: ["ORG-001"],
    });
    expect(tenants[1]).toMatchObject({
      id: "ORG-002",
      name: "Legacy Organization",
      plan: "",
      legacyOrganizationPlan: "Enterprise",
      subscriptionStatus: "Pending Subscription",
      enabledModules: [],
    });
    expect(resolveTenantId("ORG-001", tenants)).toBe("TEN-020");
    expect(readSubscriptionRecords()).toEqual([]);
    expect(localStorage.getItem(SUBSCRIPTION_STORAGE_KEY)).toBeNull();

    const renamedTenant = { ...tenants[0], name: "Hive Space Ltd." };
    saveTenantRecords([renamedTenant, tenants[1]]);
    expect(readTenantRecords()).toHaveLength(2);
    expect(JSON.parse(localStorage.getItem("hrms-organizations"))).toEqual(legacyOrganizations);
  });

  it("keeps duplicate legacy names under one canonical tenant ID", () => {
    const result = migrateLegacyOrganizationRecords([], [
      { id: "ORG-101", name: "Northwind HR", email: "first@example.test" },
      { id: "ORG-102", name: "Northwind HR", phone: "555-0110" },
    ]);

    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({
      id: "ORG-101",
      name: "Northwind HR",
      email: "first@example.test",
      phone: "555-0110",
    });
    expect(result.records[0].legacyOrganizationIds).toContain("ORG-102");
  });

  it("omits known demo platform users while retaining saved user records", () => {
    localStorage.setItem(PLATFORM_USERS_STORAGE_KEY, JSON.stringify([
      { id: 1001, name: "Ananya Rao", email: "ananya.rao@example.com" },
      { id: 9001, name: "Real Admin", email: "admin@company.test" },
    ]));

    expect(readPlatformUserRecords()).toEqual([
      { id: 9001, name: "Real Admin", email: "admin@company.test" },
    ]);
  });
});

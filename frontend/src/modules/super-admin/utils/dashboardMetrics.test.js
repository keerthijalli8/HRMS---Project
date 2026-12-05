import { describe, expect, it } from "vitest";
import {
  getDashboardPlanDistribution,
  getDashboardRecentActivities,
  getDashboardSubscriptionMetrics,
  getDashboardUserGrowthData,
} from "./dashboardMetrics";

describe("dashboard user-growth chart data", () => {
  it("builds a cumulative monthly trend from saved platform-user creation dates", () => {
    const now = new Date(2026, 3, 15, 12);
    const result = getDashboardUserGrowthData([
      { created_at: "2025-12-10T10:00:00Z" },
      { createdAt: "2026-01-10T10:00:00Z" },
      { created_at: "2026-02-20T10:00:00Z" },
      { createdAt: "2026-04-20T10:00:00Z" },
      { created_at: "not-a-date" },
    ], now);

    expect(result.source).toBe("actual");
    expect(result.data).toEqual([
      { month: "Jan", value: 2 },
      { month: "Feb", value: 3 },
      { month: "Mar", value: 3 },
      { month: "Apr", value: 3 },
    ]);
  });

  it("uses the original monthly sample trend when no actual user dates exist", () => {
    const now = new Date(2026, 11, 4);
    const result = getDashboardUserGrowthData(
      [],
      now
    );

    expect(result.source).toBe("sample");
    expect(result.data).toHaveLength(12);
    expect(result.data.map((point) => point.month)).toEqual([
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ]);
    expect(result.data.every((point) =>
      typeof point.value === "number" && Number.isFinite(point.value)
    )).toBe(true);
    expect(result.data[0]).toEqual({ month: "Jan", value: 35 });
    expect(result.data[11]).toEqual({ month: "Dec", value: 111 });
    expect(
      getDashboardUserGrowthData([{ created_at: "not-a-date" }], now).source
    ).toBe("sample");
  });

  it("rejects invalid chart inputs", () => {
    expect(() => getDashboardUserGrowthData(null)).toThrow(TypeError);
    expect(() => getDashboardUserGrowthData([], new Date("invalid"))).toThrow(TypeError);
  });
});

describe("dashboard subscription metrics", () => {
  it("calculates active, payment, and monthly revenue KPIs from saved records", () => {
    const records = [
      { status: "Active", payment: "Paid", billing: "Monthly", amount: 56000 },
      { status: "Active", payment: "Paid", billing: "Annual", amount: 120000 },
      { status: "Active", payment: "Pending", billing: "Monthly", amount: 2000 },
      { status: "Pending", payment: "Overdue", billing: "Annual", amount: 12000 },
      { status: "Cancelled", payment: "Paid", billing: "Monthly", amount: 7000 },
    ];

    expect(getDashboardSubscriptionMetrics(records)).toEqual({
      activeSubscriptionCount: 3,
      pendingPaymentCount: 2,
      monthlyRevenue: 66000,
    });
  });

  it("returns zeroed metrics for an empty register and rejects non-array data", () => {
    expect(getDashboardSubscriptionMetrics([])).toEqual({
      activeSubscriptionCount: 0,
      pendingPaymentCount: 0,
      monthlyRevenue: 0,
    });
    expect(() => getDashboardSubscriptionMetrics(null)).toThrow(TypeError);
  });

  it("counts unique tenant organizations with valid saved plans only", () => {
    const tenants = [{ id: "tenant-1" }, { id: "tenant-2" }];
    const subscriptions = [
      { tenantId: "tenant-1", plan: "Professional", status: "Active" },
      { tenantId: "tenant-1", plan: "Professional", status: "Pending" },
      { tenantId: "tenant-2", plan: "Starter", status: "Pending" },
      { tenantId: "missing-tenant", plan: "Enterprise", status: "Active" },
      { tenantId: "tenant-2", plan: "", status: "Active" },
      { tenantId: "tenant-2", plan: "Enterprise", status: "Invalid" },
    ];

    expect(getDashboardPlanDistribution(subscriptions, tenants)).toEqual({
      organizationCount: 2,
      plans: [
        { name: "Professional", organizations: 1 },
        { name: "Starter", organizations: 1 },
      ],
    });
  });

  it("builds recent activities from saved tenant and subscription history", () => {
    const tenants = [
      { id: "tenant-1", name: "Acme", createdAt: "2026-01-01T10:00:00Z" },
    ];
    const subscriptions = [
      {
        id: "sub-1",
        tenantId: "tenant-1",
        history: [{ date: "2026-02-01", action: "Subscription selected", details: "Awaiting payment." }],
      },
      {
        id: "sub-orphan",
        tenantId: "missing-tenant",
        history: [{ date: "2026-03-01", action: "Should not appear" }],
      },
    ];

    expect(getDashboardRecentActivities(tenants, subscriptions, [
      {
        id: "activation-1",
        company: "Acme",
        action: "License activated",
        details: "License validated.",
        timestamp: "2026-03-01T10:00:00Z",
      },
    ])).toMatchObject([
      {
        id: "activation:activation-1",
        title: "License activated",
        description: "Acme · License validated.",
      },
      {
        id: "subscription:sub-1:0",
        title: "Subscription selected",
        description: "Acme · Awaiting payment.",
      },
      {
        id: "tenant:tenant-1",
        title: "Tenant registered",
      },
    ]);
  });
});

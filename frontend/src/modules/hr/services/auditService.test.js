import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMocks = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock("../../../api/index.js", () => ({
  apiClient: apiMocks,
  hasBackendSession: () => true,
}));

import { logEvent } from "./auditService.js";

describe("audit logging resilience", () => {
  beforeEach(() => {
    const storage = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
    });
    vi.stubGlobal("window", {
      dispatchEvent: vi.fn(),
      sessionStorage: {
        getItem: vi.fn(() => null),
        setItem: vi.fn(),
      },
    });
    apiMocks.post.mockReset();
  });

  it("does not throw when the audit API call is unavailable", () => {
    apiMocks.post.mockReturnValue(undefined);

    const event = logEvent({
      action: "leave_reviewed",
      category: "Approvals",
      module: "Leave",
    });

    expect(event).toEqual(expect.objectContaining({ action: "leave_reviewed" }));
  });
});


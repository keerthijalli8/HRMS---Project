import { describe, it, expect, beforeEach } from "vitest";
import {
  DEFAULT_ADMIN_THEME,
  getAdminThemeStorageKey,
  normalizeAdminTheme,
  readAdminThemePreference,
  saveAdminThemePreference,
} from "./adminTheme.js";

function installMemoryStorage() {
  const store = new Map();
  globalThis.window = globalThis.window || {};
  Object.assign(globalThis.window, {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => {
        store.set(k, String(v));
      },
      removeItem: (k) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
    },
    dispatchEvent: () => true,
  });
  globalThis.CustomEvent =
    globalThis.CustomEvent ||
    class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    };
}

describe("adminTheme preference persistence", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it("normalizes only Light and Classic admin themes cleanly", () => {
    expect(DEFAULT_ADMIN_THEME).toBe("light");
    expect(normalizeAdminTheme("light")).toBe("light");
    expect(normalizeAdminTheme("classic")).toBe("classic");
    expect(normalizeAdminTheme("dark")).toBe("classic");
    expect(normalizeAdminTheme("unknown")).toBe("light");
  });

  it("persists preferences independently per logged-in user and does not mutate global hrms_theme", () => {
    const adminOne = { employeeId: "ADM-101", email: "adm1@company.in" };
    const adminTwo = { employeeId: "ADM-202", email: "adm2@company.in" };

    expect(getAdminThemeStorageKey(adminOne)).not.toBe(
      getAdminThemeStorageKey(adminTwo)
    );
    expect(readAdminThemePreference(adminOne)).toBe("light");
    expect(readAdminThemePreference(adminTwo)).toBe("light");

    saveAdminThemePreference("classic", adminOne);
    expect(readAdminThemePreference(adminOne)).toBe("classic");
    expect(readAdminThemePreference(adminTwo)).toBe("light");

    saveAdminThemePreference("light", adminOne);
    saveAdminThemePreference("classic", adminTwo);
    expect(readAdminThemePreference(adminOne)).toBe("light");
    expect(readAdminThemePreference(adminTwo)).toBe("classic");
    expect(globalThis.window.localStorage.getItem("hrms_theme")).toBeNull();
  });
});

export const ADMIN_THEME_OPTIONS = ["light", "classic"];
export const DEFAULT_ADMIN_THEME = "light";
export const ADMIN_THEME_STORAGE_PREFIX = "hrms_admin_theme_";
export const ADMIN_THEME_EVENT = "hrms:admin-theme-changed";

export function normalizeAdminTheme(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "classic" || normalized === "dark" || normalized === "glass") {
    return "classic";
  }
  return "light";
}

export function resolveAdminUserKey(user) {
  const raw =
    user?.employeeId ||
    user?.employee_id ||
    user?.id ||
    user?.email ||
    "default";
  return encodeURIComponent(String(raw).trim().toLowerCase() || "default");
}

export function getAdminThemeStorageKey(user) {
  return `${ADMIN_THEME_STORAGE_PREFIX}${resolveAdminUserKey(user)}`;
}

export function readAdminThemePreference(user) {
  if (typeof window === "undefined" || !window.localStorage) {
    return DEFAULT_ADMIN_THEME;
  }
  try {
    const saved = window.localStorage.getItem(getAdminThemeStorageKey(user));
    if (!saved) return DEFAULT_ADMIN_THEME;
    return normalizeAdminTheme(saved);
  } catch {
    return DEFAULT_ADMIN_THEME;
  }
}

export function applyAdminThemeToRoot(themeChoice) {
  if (typeof document === "undefined") return;
  const resolved = normalizeAdminTheme(themeChoice);
  const roots = document.querySelectorAll(".mod-admin");
  roots.forEach((root) => {
    root.dataset.adminTheme = resolved;
    root.dataset.tpl = resolved === "classic" ? "glass" : "enterprise";
    root.dataset.themeMode = resolved === "classic" ? "dark" : "light";
    root.dataset.bsTheme = resolved === "classic" ? "dark" : "light";
  });
}

export function saveAdminThemePreference(themeChoice, user) {
  const resolved = normalizeAdminTheme(themeChoice);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(getAdminThemeStorageKey(user), resolved);
    } catch {
      // Ignore storage quota / privacy errors
    }
  }
  applyAdminThemeToRoot(resolved);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(ADMIN_THEME_EVENT, {
        detail: { theme: resolved, key: getAdminThemeStorageKey(user) },
      })
    );
  }
  return resolved;
}

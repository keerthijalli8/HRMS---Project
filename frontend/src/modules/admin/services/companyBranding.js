import { apiClient, hasBackendSession } from "../../../api/index.js";

export const BRANDING_STORAGE_BUCKET = "company-branding";
export const BRANDING_THEME_ACTION = "Apply Theme Across Company";

export const DEFAULT_BRANDING = {
  tenantId: "",
  companyName: "HRMS India",
  brandName: "HRMS India",
  tagline: "People operations, beautifully organized.",
  logoUrl: "/technomold-logo-transparent.png",
  faviconUrl: "/technomold-favicon-transparent.png",
  loginLogoUrl: "",
  preset: "Enterprise Navy & Blue",
  mode: "light",
  fontFamily: "Inter",
  fontSize: "14px",
  borderRadius: "12px",
  cardStyle: "Clean",
  sidebarStyle: "Light",
  layoutDensity: "Comfortable",
  colors: {
    primary: "#1e3a8a",
    secondary: "#2563eb",
    accent: "#2563eb",
    sidebarBackground: "#ffffff",
    sidebarText: "#0f172a",
    topbarBackground: "#ffffff",
    topbarText: "#0f172a",
    dashboardBackground: "#f8fafc",
    cardBackground: "#ffffff",
    button: "#2563eb",
    buttonText: "#ffffff",
    border: "#e2e8f0",
    link: "#1d4ed8",
    success: "#059669",
    warning: "#d97706",
    error: "#dc2626",
  },
};

export const PRESETS = {
  "Enterprise Navy & Blue": DEFAULT_BRANDING,

  "Monsoon Glass Default": {
    ...DEFAULT_BRANDING,
    preset: "Monsoon Glass Default",
    mode: "dark",
    borderRadius: "22px",
    colors: {
      primary: "#6ee7d0",
      secondary: "#9b8cff",
      accent: "#6ee7d0",
      sidebarBackground: "#06141c",
      sidebarText: "#ecfbf8",
      topbarBackground: "rgba(6, 20, 28, 0.78)",
      topbarText: "#ecfbf8",
      dashboardBackground: "#06141c",
      cardBackground: "rgba(17, 38, 47, 0.76)",
      button: "#6ee7d0",
      buttonText: "#032a24",
      border: "rgba(196, 230, 231, 0.16)",
      link: "#6ee7d0",
      success: "#5eead4",
      warning: "#fcd34d",
      error: "#fda4af",
    },
  },

  "Corporate Blue": {
    ...DEFAULT_BRANDING,
    preset: "Corporate Blue",
    colors: {
      ...DEFAULT_BRANDING.colors,
      primary: "#1e40af",
      secondary: "#3b82f6",
      accent: "#2563eb",
      button: "#2563eb",
      link: "#1d4ed8",
    },
  },

  "Professional Green": {
    ...DEFAULT_BRANDING,
    preset: "Professional Green",
    colors: {
      ...DEFAULT_BRANDING.colors,
      primary: "#047857",
      secondary: "#10b981",
      accent: "#059669",
      button: "#059669",
      link: "#047857",
    },
  },

  "Modern Purple": {
    ...DEFAULT_BRANDING,
    preset: "Modern Purple",
    colors: {
      ...DEFAULT_BRANDING.colors,
      primary: "#6d28d9",
      secondary: "#8b5cf6",
      accent: "#7c3aed",
      button: "#7c3aed",
      link: "#6d28d9",
    },
  },

  "Elegant Dark": {
    ...DEFAULT_BRANDING,
    preset: "Elegant Dark",
    mode: "dark",
    colors: {
      ...DEFAULT_BRANDING.colors,
      primary: "#fbbf24",
      secondary: "#d1d5db",
      accent: "#fbbf24",
      sidebarBackground: "#0f172a",
      sidebarText: "#f8fafc",
      topbarBackground: "rgba(15, 23, 42, 0.92)",
      topbarText: "#f8fafc",
      dashboardBackground: "#0b1120",
      button: "#d97706",
      buttonText: "#ffffff",
      border: "rgba(148, 163, 184, 0.2)",
      link: "#fbbf24",
      cardBackground: "rgba(15, 23, 42, 0.88)",
    },
  },
};

export function getTenantId(user = null) {
  return String(
    user?.app_metadata?.tenant_id ||
      user?.app_metadata?.organization_id ||
      user?.user_metadata?.tenant_id ||
      localStorage.getItem("hrms-active-tenant-id") ||
      "demo-tenant"
  );
}

const normalizePermissionRole = (role) => {
  const raw = String(role || "").trim();
  const upper = raw.toUpperCase();
  if (
    [
      "ADMIN",
      "ADMINISTRATOR",
      "ORGANIZATION ADMIN",
      "SYSTEM ADMINISTRATOR",
      "COMPANY ADMIN",
      "ADMINISTRATION",
      "HR_ADMIN",
      "HR ADMIN",
    ].includes(upper)
  ) {
    return "Organization Admin";
  }
  if (upper === "HR" || upper === "HR MANAGER") return "HR Manager";
  return raw;
};

const elevatedBrandingRoles = new Set([
  "ADMIN",
  "ADMINISTRATOR",
  "ORGANIZATION ADMIN",
  "SYSTEM ADMINISTRATOR",
  "COMPANY ADMIN",
  "ADMINISTRATION",
  "HR_ADMIN",
  "HR ADMIN",
  "HR",
]);

function storedPermission(type, id) {
  if (!id) return null;

  try {
    return JSON.parse(
      localStorage.getItem(`hrms-permissions-${type}-${id}`) || "null"
    );
  } catch {
    return null;
  }
}

function permissionAllows(permission, action) {
  return Boolean(
    permission?.modules?.["Company Branding"] &&
      permission?.actions?.["Company Branding"]?.[action]
  );
}

export function canViewCompanyBranding(profile = {}, person = null) {
  const role =
    person?.role ||
    profile.role ||
    profile.accessRole ||
    profile.designation ||
    "Employee";

  if (elevatedBrandingRoles.has(String(role).trim().toUpperCase())) return true;

  const roleName = normalizePermissionRole(role);
  const userIds = [profile.id, profile.employeeId].filter(Boolean);

  return (
    userIds.some(
      (id) =>
        permissionAllows(
          storedPermission("user", id),
          "View Company Branding"
        ) ||
        permissionAllows(
          storedPermission("user", id),
          BRANDING_THEME_ACTION
        )
    ) ||
    [role, roleName].some(
      (name) =>
        permissionAllows(
          storedPermission("role", name),
          "View Company Branding"
        ) ||
        permissionAllows(
          storedPermission("role", name),
          BRANDING_THEME_ACTION
        )
    )
  );
}

export function canManageCompanyBranding(profile = {}, person = null) {
  const role =
    person?.role ||
    profile.role ||
    profile.accessRole ||
    profile.designation ||
    "Employee";

  if (elevatedBrandingRoles.has(String(role).trim().toUpperCase())) return true;

  const roleName = normalizePermissionRole(role);
  const userIds = [profile.id, profile.employeeId].filter(Boolean);

  return (
    userIds.some((id) =>
      permissionAllows(
        storedPermission("user", id),
        BRANDING_THEME_ACTION
      )
    ) ||
    [role, roleName].some((name) =>
      permissionAllows(
        storedPermission("role", name),
        BRANDING_THEME_ACTION
      )
    )
  );
}

function cacheKey(tenantId) {
  return `hrms-company-branding-${tenantId}`;
}

function mergeBranding(row, tenantId) {
  const source = row?.settings || row || {};

  return {
    ...DEFAULT_BRANDING,
    ...source,
    tenantId,
    colors: {
      ...DEFAULT_BRANDING.colors,
      ...(source.colors || {}),
    },
  };
}

export async function loadCompanyBranding(tenantId) {
  if (hasBackendSession()) {
    try {
      const stateKey = `hrms_org_branding_${tenantId || "default"}`;
      const [stateRes, orgRes] = await Promise.all([
        apiClient.get(`/state/${encodeURIComponent(stateKey)}`).catch(() => null),
        apiClient.get("/v1/organization").catch(() => null),
      ]);
      const rawVal = stateRes?.data?.value ?? stateRes?.value;
      const remoteBranding = typeof rawVal === "string" ? JSON.parse(rawVal) : (rawVal || {});
      const orgData = orgRes?.data || {};
      const merged = mergeBranding(
        {
          ...(typeof remoteBranding === "object" ? remoteBranding : {}),
          ...(orgData.name ? { companyName: orgData.name } : {}),
          ...(orgData.tagline ? { tagline: orgData.tagline } : {}),
        },
        tenantId
      );
      localStorage.setItem(cacheKey(tenantId), JSON.stringify(merged));
      return merged;
    } catch {
      // Fallback cleanly to local cache below
    }
  }
  try {
    const cached = JSON.parse(
      localStorage.getItem(cacheKey(tenantId)) || "{}"
    );

    return mergeBranding(cached, tenantId);
  } catch {
    return mergeBranding({}, tenantId);
  }
}

export async function saveCompanyBranding(branding, tenantId) {
  const saved = mergeBranding(
    {
      ...branding,
      tenantId,
    },
    tenantId
  );

  localStorage.setItem(cacheKey(tenantId), JSON.stringify(saved));
  if (hasBackendSession()) {
    const stateKey = `hrms_org_branding_${tenantId || "default"}`;
    await Promise.all([
      apiClient.put(`/state/${encodeURIComponent(stateKey)}`, { value: saved }),
      ...(saved.companyName || saved.tagline
        ? [
            apiClient
              .put("/v1/organization", {
                ...(saved.companyName ? { name: saved.companyName } : {}),
                ...(saved.tagline ? { tagline: saved.tagline } : {}),
              })
              .catch(() => null),
          ]
        : []),
    ]);
  }
  return saved;
}

export async function cacheCompanyBranding(branding, tenantId) {
  const cached = mergeBranding(branding, tenantId);

  localStorage.setItem(cacheKey(tenantId), JSON.stringify(cached));
  return cached;
}

/*
 * Without Supabase Storage, uploaded image files are converted to data URLs.
 * The returned URL can be used by the current frontend and saved with branding.
 * Large files may use significant browser storage if saved in localStorage.
 */
export async function uploadCompanyBrandingAsset(file, tenantId, kind) {
  if (!file) {
    throw new Error("Please select a file to upload.");
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Unable to read the selected file."));
      }
    };

    reader.onerror = () => {
      reject(new Error("Failed to read the selected file."));
    };

    reader.readAsDataURL(file);
  });
}

export function applyCompanyBranding(branding, themeMode, adminTheme = "light") {
  const root = document.querySelector(".mod-admin");
  if (!root) return;

  const isClassic = adminTheme === "classic";
  const activeTheme = themeMode === "dark" ? "dark" : "light";
  const c = branding.colors;

  root.dataset.adminTheme = isClassic ? "classic" : "light";
  root.dataset.tpl = "enterprise";
  root.dataset.themeMode = activeTheme;

  const colorProps = [
    "--accent",
    "--accent2",
    "--good",
    "--warn",
    "--bad",
    "--ink",
    "--line",
    "--brand-primary",
    "--sidebar-bg",
    "--sidebar-text",
    "--topbar-bg",
    "--dashboard-bg",
    "--card-bg",
    "--button-bg",
    "--button-text",
    "--link",
  ];

  if (isClassic || activeTheme === "dark") {
    colorProps.forEach((prop) => root.style.removeProperty(prop));
    if (isClassic) {
      root.style.removeProperty("--radius");
      root.style.removeProperty("--font-body");
      root.style.removeProperty("font-size");
    } else {
      root.style.setProperty("--radius", branding.borderRadius || "12px");
      root.style.setProperty("--font-body", branding.fontFamily || "Inter");
      root.style.fontSize = branding.fontSize || "14px";
    }
    return;
  }

  if (activeTheme === "light" && branding.preset === "Enterprise Navy & Blue") {
    // Let enterprise light-mode CSS tokens control crisp white/navy/blue surfaces
    colorProps.forEach((prop) => root.style.removeProperty(prop));
    root.style.setProperty("--radius", branding.borderRadius || "12px");
    root.style.setProperty("--font-body", branding.fontFamily || "Inter");
    root.style.fontSize = branding.fontSize || "14px";
    return;
  }

  Object.entries({
    "--accent": c.accent,
    "--accent2": c.secondary,
    "--good": c.success,
    "--warn": c.warning,
    "--bad": c.error,
    "--ink": c.topbarText,
    "--line": c.border,
    "--brand-primary": c.primary,
    "--sidebar-bg": c.sidebarBackground,
    "--sidebar-text": c.sidebarText,
    "--topbar-bg": c.topbarBackground,
    "--dashboard-bg": c.dashboardBackground,
    "--card-bg": c.cardBackground,
    "--button-bg": c.button,
    "--button-text": c.buttonText,
    "--link": c.link,
    "--radius": branding.borderRadius,
    "--font-body": branding.fontFamily,
  }).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });

  root.style.fontSize = branding.fontSize;
}
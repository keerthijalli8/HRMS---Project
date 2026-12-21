
export const LICENSE_STORAGE_KEY = "hrms.superadmin.licenses.v1";
export const TENANT_STORAGE_KEY = "hrms.superadmin.tenants.v1";
export const TENANT_RECORDS_UPDATED_EVENT = "hrms:tenant-updated";
export const LICENSE_STATUSES = [
  "Pending Activation",
  "Active",
  "Expired",
  "Suspended",
  "Terminated",
  "Revoked",
];

const LEGACY_ORGANIZATION_STORAGE_KEY = "hrms-organizations";
const ORGANIZATION_MIGRATION_KEY = "hrms.superadmin.tenants.organization-migration.v1";
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

const normalizeCompanyName = (value) =>
  String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");

const hasValue = (value) =>
  value !== null && value !== undefined && String(value).trim() !== "";

const fillMissing = (record, field, value) =>
  hasValue(record[field]) || !hasValue(value) ? record[field] : value;

export function migrateLegacyOrganizationRecords(tenants, organizations) {
  const migrated = [...tenants];
  const legacyIds = new Map();
  let changed = false;

  organizations.forEach((organization, index) => {
    if (!organization || typeof organization !== "object") return;
    const name = String(
      organization.name || organization.company || organization.organization || ""
    ).trim();
    if (!name) return;

    const legacyId = String(
      organization.id || organization.organizationId || organization.tenantId || ""
    ).trim();
    const normalizedName = normalizeCompanyName(name);
    const existing = migrated.find((tenant) =>
      tenant && typeof tenant === "object" && (
        (legacyId && (
          tenant.id === legacyId ||
          (Array.isArray(tenant.legacyOrganizationIds) &&
            tenant.legacyOrganizationIds.includes(legacyId))
        )) ||
        normalizeCompanyName(tenant.name) === normalizedName
      )
    );

    if (existing) {
      const aliases = new Set(existing.legacyOrganizationIds || []);
      if (legacyId && legacyId !== existing.id) aliases.add(legacyId);
      const updated = {
        ...existing,
        name: fillMissing(existing, "name", name),
        contact: fillMissing(existing, "contact", organization.contact || organization.contactPerson),
        contactPerson: fillMissing(existing, "contactPerson", organization.contactPerson || organization.contact),
        email: fillMissing(existing, "email", organization.email),
        phone: fillMissing(existing, "phone", organization.phone || organization.phoneNumber),
        location: fillMissing(existing, "location", organization.location),
        address: fillMissing(existing, "address", organization.address || organization.companyAddress),
        companyAddress: fillMissing(existing, "companyAddress", organization.companyAddress || organization.address),
        industry: fillMissing(existing, "industry", organization.industry),
        website: fillMissing(existing, "website", organization.website),
        employeeCount: fillMissing(existing, "employeeCount", organization.employeeCount ?? organization.employees),
        activeUsers: fillMissing(existing, "activeUsers", organization.activeUsers),
        date: fillMissing(existing, "date", organization.date || organization.createdAt),
        legacyOrganizationPlan: fillMissing(
          existing,
          "legacyOrganizationPlan",
          organization.plan
        ),
        legacyOrganizationIds: [...aliases],
      };
      migrated[migrated.indexOf(existing)] = updated;
      if (legacyId) legacyIds.set(legacyId, updated.id);
      changed = true;
      return;
    }

    let id = legacyId || `ORG-LEGACY-${normalizedName || index + 1}`;
    if (migrated.some((tenant) => tenant.id === id)) {
      id = `ORG-LEGACY-${normalizedName || index + 1}`;
      let suffix = 2;
      while (migrated.some((tenant) => tenant.id === id)) {
        id = `ORG-LEGACY-${normalizedName || index + 1}-${suffix}`;
        suffix += 1;
      }
    }
    const legacyPlan = organization.plan || "";
    migrated.push({
      ...organization,
      id,
      name,
      contact: organization.contact || organization.contactPerson || "",
      contactPerson: organization.contactPerson || organization.contact || "",
      email: organization.email || "",
      phone: organization.phone || organization.phoneNumber || "",
      location: organization.location || "",
      address: organization.address || organization.companyAddress || "",
      companyAddress: organization.companyAddress || organization.address || "",
      employeeCount: organization.employeeCount ?? organization.employees ?? "",
      status: organization.status || "Pending",
      date: organization.date || organization.createdAt || "",
      plan: "",
      subscriptionStatus: "Pending Subscription",
      purchasedDashboards: [],
      selectedDashboards: [],
      selectedDashboardIds: [],
      dashboardModules: {},
      subscriptionEntitlements: [],
      enabledModules: [],
      enabledFeatures: [],
      permissions: [],
      legacyOrganizationPlan: legacyPlan,
      legacyOrganizationIds: legacyId ? [legacyId] : [],
    });
    if (legacyId) legacyIds.set(legacyId, id);
    changed = true;
  });

  return { records: migrated, legacyIds, changed };
}

export function resolveTenantId(reference, tenants = readTenantRecords()) {
  const value = String(reference || "").trim();
  if (!value) return null;
  const exact = tenants.find((tenant) => tenant.id === value);
  if (exact) return exact.id;

  const legacyIdMatch = tenants.find((tenant) =>
    Array.isArray(tenant.legacyOrganizationIds) &&
    tenant.legacyOrganizationIds.includes(value)
  );
  if (legacyIdMatch) return legacyIdMatch.id;

  const normalizedName = normalizeCompanyName(value);
  return tenants.find((tenant) =>
    normalizeCompanyName(tenant.name) === normalizedName
  )?.id || null;
}

export function todayISO() {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function addMonthsISO(value, months) {
  const date = new Date(`${value}T00:00:00`);
  date.setMonth(date.getMonth() + Number(months || 0));
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function readLicenseRecords() {
  try {
    const records = JSON.parse(localStorage.getItem(LICENSE_STORAGE_KEY) || "[]");
    return Array.isArray(records) ? records : [];
  } catch {
    return [];
  }
}

export function saveLicenseRecords(records) {
  localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(records));
  window.dispatchEvent(new Event("hrms:license-updated"));
}

export function readTenantRecords(fallback = []) {
  let tenants;
  try {
    const records = JSON.parse(localStorage.getItem(TENANT_STORAGE_KEY) || "null");
    tenants = Array.isArray(records) ? records : fallback;
  } catch (error) {
    console.error("Unable to read tenant records from browser storage.", error);
    return fallback;
  }

  try {
    if (localStorage.getItem(ORGANIZATION_MIGRATION_KEY) === "true") return tenants;
    const legacyValue = localStorage.getItem(LEGACY_ORGANIZATION_STORAGE_KEY);
    if (legacyValue) {
      const organizations = JSON.parse(legacyValue);
      if (!Array.isArray(organizations)) {
        throw new Error("Legacy organization records must be stored as an array.");
      }

      const result = migrateLegacyOrganizationRecords(tenants, organizations);
      if (result.changed) {
        localStorage.setItem(TENANT_STORAGE_KEY, JSON.stringify(result.records));
        window.dispatchEvent(new Event(TENANT_RECORDS_UPDATED_EVENT));
        tenants = result.records;
      }
    }
    localStorage.setItem(ORGANIZATION_MIGRATION_KEY, "true");
  } catch (error) {
    console.error("Unable to migrate legacy organization records.", error);
  }

  return tenants;
}

export function saveTenantRecords(records) {
  localStorage.setItem(TENANT_STORAGE_KEY, JSON.stringify(records));
  window.dispatchEvent(new Event(TENANT_RECORDS_UPDATED_EVENT));
}

export function createLicenseKey(records = []) {
  const existingKeys = new Set(
    records.map((record) => String(record.key || "").toUpperCase())
  );
  const bytes = new Uint8Array(16);

  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      bytes.forEach((_, index) => {
        bytes[index] = Math.floor(Math.random() * 256);
      });
    }

    const token = Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
    const key = `TMHR-${token.slice(0, 4)}-${token.slice(4, 8)}-${token.slice(8, 12)}-${token.slice(12, 16)}`;
    if (!existingKeys.has(key)) return key;
  }

  throw new Error("Unable to generate a unique license key.");
}

export function getLicenseStatus(license, now = todayISO()) {
  if (!license) return "Not Issued";
  if (["Revoked", "Suspended", "Terminated"].includes(license.status)) {
    return license.status;
  }
  if (license.expiresAt && license.expiresAt < now) return "Expired";
  if (license.source === "backend") return license.status || "Pending Activation";
  if (license.status === "Active" && !license.activatedAt) return "Pending Activation";
  return license.status || "Pending Activation";
}

export function validateLicenseKey(value, licenses = readLicenseRecords(), tenants = readTenantRecords()) {
  const key = String(value || "").trim().toUpperCase();
  const license = licenses.find(
    (record) => String(record.key || "").toUpperCase() === key
  );

  if (!license) {
    return { valid: false, message: "License key not found. Check the key and try again." };
  }

  const tenant = tenants.find((record) => record.id === license.tenantId);
  if (!tenant || !license.tenantId) {
    return { valid: false, message: "This license is not associated with a valid tenant." };
  }
  if (tenant.status === "Rejected") {
    return { valid: false, message: "This tenant registration was rejected." };
  }
  if (tenant.status === "Suspended") {
    return { valid: false, message: "This tenant has been suspended by the platform administrator." };
  }
  if (license.status === "Revoked") {
    return { valid: false, message: "This license has been revoked. Contact your platform administrator." };
  }
  if (license.status === "Suspended") {
    return { valid: false, message: "This license is suspended. Contact your platform administrator." };
  }
  if (license.status === "Terminated") {
    return { valid: false, message: "This license has been terminated. Contact your platform administrator." };
  }
  if (license.expiresAt && license.expiresAt < todayISO()) {
    return { valid: false, message: "This license has expired. Contact your platform administrator." };
  }
  if (license.startsAt && license.startsAt > todayISO()) {
    return { valid: false, message: "This license is not active yet." };
  }
  if (license.activatedAt) {
    return {
      valid: false,
      alreadyActivated: true,
      license,
      tenant,
      message: "This license has already been activated. Continue to the existing company workspace.",
    };
  }
  if (!["Pending Activation", "Active"].includes(license.status)) {
    return { valid: false, message: "This license is not available for activation." };
  }

  return { valid: true, license, tenant };
}

export function isCompanyLicenseActive(tenantId, licenses = readLicenseRecords()) {
  const license = licenses.find((record) => record.tenantId === tenantId);
  return Boolean(
    license &&
      license.status === "Active" &&
      license.activatedAt &&
      (!license.expiresAt || license.expiresAt >= todayISO())
  );
}

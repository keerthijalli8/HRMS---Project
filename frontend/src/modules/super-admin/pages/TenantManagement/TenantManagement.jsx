import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import { apiClient, getStoredToken, hasBackendSession } from "../../../../api/index.js";
import { subscribeLiveSync } from "../../../../services/liveSync.js";
import {
  Building2,
  GitBranch,
  Pencil,
  CheckCircle2,
  Ban,
  Plus,
  Search,
  Filter,
  MoreVertical,
  Eye,
  EyeOff,
  PauseCircle,
  PlayCircle,
  X,
  CalendarDays,
  Mail,
  Phone,
  MapPin,
  Layers3,
  LayoutGrid,
  Clock3,
  ShieldCheck,
  CircleX,
  Copy,
  RefreshCw,
  Download,
  KeyRound,
  ExternalLink,
  ArrowLeft,
} from "lucide-react";
import "./TenantManagement.css";
import { notifySaveSuccess } from "../../utils/saveNavigation";
import { downloadPdf } from "../../utils/pdfDownload";
import {
  addMonthsISO,
  createLicenseKey,
  getLicenseStatus,
  readLicenseRecords,
  readTenantRecords,
  saveLicenseRecords,
  saveTenantRecords,
  todayISO,
  validateLicenseKey,
} from "../../utils/licenseKeys";
import {
  PLAN_CATALOG_UPDATED_EVENT,
  PLAN_STORAGE_KEY,
  readPlanRecords,
} from "../../utils/planCatalog";
import { PLAN_DASHBOARDS } from "../../utils/planModuleInventory";
import { mapBackendSubscription } from "../../utils/subscriptionRecords";

const ACTIVATION_HISTORY_KEY = "superAdminTenantActivationActivity";
const LEGACY_ACTIVATION_HISTORY_KEY = "hrms.superadmin.activation.history.v1";

function readActivationHistory() {
  try {
    const raw = localStorage.getItem(ACTIVATION_HISTORY_KEY) || localStorage.getItem(LEGACY_ACTIVATION_HISTORY_KEY);
    const records = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(records)) {
      throw new Error("Stored activation history is not a record list.");
    }
    return { records: records.map((item) => ({ ...item, performedBy: item.performedBy || "Super Admin" })), error: "" };
  } catch (error) {
    console.error("Unable to read activation history from browser storage.", error);
    return {
      records: [],
      error: "Unable to read activation history from browser storage.",
    };
  }
}

function readTenants() {
  return readTenantRecords();
}

const normalizeModuleKey = (value) =>
  String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");

const normalizeOrganizationStatus = (value) => {
  const normalized = String(value || "").trim().toUpperCase();
  if (normalized === "ACTIVE") return "Active";
  if (normalized === "INACTIVE") return "Inactive";
  if (normalized === "PENDING") return "Pending";
  if (normalized === "SUSPENDED") return "Suspended";
  if (normalized === "REJECTED") return "Rejected";
  return String(value || "").trim() || "Unknown";
};

const getTenantSubscriptionStatus = (tenant, subscription) =>
  subscription?.status || "No Subscription";

const getEffectiveTenantStatus = (tenant) => normalizeOrganizationStatus(tenant?.status);

const getTenantDashboardState = (tenant, license) => {
  const dashboardModules = tenant?.dashboardModules && Object.keys(tenant.dashboardModules).length
    ? tenant.dashboardModules
    : license?.dashboardModules || {};
  const explicitSelection = Array.isArray(tenant?.purchasedDashboards)
    ? tenant.purchasedDashboards
    : Array.isArray(tenant?.selectedDashboardIds)
      ? tenant.selectedDashboardIds
      : Array.isArray(tenant?.selectedDashboards)
        ? tenant.selectedDashboards
        : Array.isArray(license?.selectedDashboardIds)
          ? license.selectedDashboardIds
          : null;
  const selectedIds = explicitSelection
    ? new Set(explicitSelection.map(normalizeModuleKey))
    : null;
  return {
    selectedDashboardIds: selectedIds
      ? PLAN_DASHBOARDS.filter((dashboard) => selectedIds.has(normalizeModuleKey(dashboard.id)) || selectedIds.has(normalizeModuleKey(dashboard.label))).map((dashboard) => dashboard.id)
      : PLAN_DASHBOARDS.filter((dashboard) => Array.isArray(dashboardModules?.[dashboard.id]) && dashboardModules[dashboard.id].length > 0).map((dashboard) => dashboard.id),
    dashboardModules,
  };
};

const getTenantSelectedDashboardNames = (tenant, license) => {
  const state = getTenantDashboardState(tenant, license);

  return PLAN_DASHBOARDS
    .filter((dashboard) => state.selectedDashboardIds.includes(dashboard.id))
    .map((dashboard) => dashboard.label);
};

function createEmptyForm() {
  return {
    name: "",
    domain: "",
    status: "Pending",
    tagline: "",
    contact: "",
    email: "",
    phone: "",
    adminName: "",
    adminEmail: "",
    adminPhone: "",
    adminDesignation: "Tenant Admin",
    adminStatus: "Active",
    location: "",
    address: "",
    licenseKey: "",
    licenseStartDate: todayISO(),
    validityMonths: "12",
    licenseExpiryDate: addMonthsISO(todayISO(), 12),
    planName: "",
    initialAdminPassword: "",
    confirmAdminPassword: "",
  };
}

function getPasswordStrength(password) {
  const value = String(password || "");
  let score = 0;
  if (value.length >= 8) score += 1;
  if (/[A-Z]/.test(value)) score += 1;
  if (/[a-z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;
  return {
    score,
    label: score >= 5 ? "Strong" : score >= 3 ? "Medium" : "Weak",
  };
}

function isValidPhone(value) {
  return !value || /^[+()\-\s\d]{7,20}$/.test(String(value).trim());
}

function mapBackendLicense(license) {
  return {
    source: "backend",
    id: license.id,
    tenantId: license.tenantId,
    organizationId: license.organizationId,
    company: license.company,
    key: license.key || license.licenseKey,
    plan: license.planName,
    modules: Array.isArray(license.meta?.modules) ? license.meta.modules : [],
    dashboardModules: license.meta?.dashboardModules || {},
    selectedDashboardIds: Array.isArray(license.meta?.selectedDashboardIds)
      ? license.meta.selectedDashboardIds
      : [],
    enabledFeatures: Array.isArray(license.meta?.enabledFeatures)
      ? license.meta.enabledFeatures
      : [],
    issueDate: license.tenantCreatedAt
      ? String(license.tenantCreatedAt).slice(0, 10)
      : "",
    tenantCreatedAt: license.tenantCreatedAt || license.tenant_created_at || "",
    startsAt: license.meta?.startsAt || license.issuedAt,
    expiresAt: license.expiresAt,
    validityMonths: license.validityDays ? Math.max(1, Math.round(Number(license.validityDays) / 30)) : "",
    status: license.status,
    activatedAt: license.meta?.activatedAt || "",
    previousKeys: Array.isArray(license.meta?.previousKeys)
      ? license.meta.previousKeys
      : [],
    suspensionReason: license.meta?.suspensionReason || "",
    createdAt: license.createdAt || license.created_at || "",
  };
}

function associateLicenseWithCanonicalTenant(license, tenants) {
  if (!license?.tenantId || tenants.some((tenant) => tenant.id === license.tenantId)) {
    return license;
  }
  const matches = tenants.filter((tenant) =>
    tenant.name?.trim().toLowerCase() === license.company?.trim().toLowerCase()
  );
  return matches.length === 1
    ? { ...license, tenantId: matches[0].id, organizationId: license.organizationId || matches[0].organizationId }
    : license;
}

function selectCurrentLicenses(records, tenants = []) {
  const tenantPlans = new Map(tenants.map((tenant) => [tenant.id, tenant.plan]));
  const byTenant = new Map();
  records
    .filter((license) => license?.tenantId)
    .sort((left, right) => String(right.createdAt || right.issueDate || "").localeCompare(String(left.createdAt || left.issueDate || "")))
    .forEach((license) => {
      const normalized = {
        ...license,
        plan: license.plan || tenantPlans.get(license.tenantId) || "Enterprise",
      };
      const tenant = tenants.find((item) => item.id === normalized.tenantId);
      const tenantCreatedAt = tenant?.createdAt || tenant?.date || normalized.tenantCreatedAt;
      normalized.tenantCreatedAt = tenantCreatedAt || "";
      normalized.issueDate = tenantCreatedAt ? String(tenantCreatedAt).slice(0, 10) : "";
      if (!byTenant.has(normalized.tenantId)) {
        byTenant.set(normalized.tenantId, normalized);
      }
    });
  return [...byTenant.values()];
}

const pillOptions = [
  { label: "Tenants", value: "Tenants", icon: Building2 },
  { label: "Branches", value: "Branches", icon: GitBranch },
  { label: "License Management", value: "License Management", icon: KeyRound },
];

function readExistingBranches() {
  try {
    const raw = localStorage.getItem("hrms-branches");
    const records = raw ? JSON.parse(raw) : [];
    return Array.isArray(records) ? records : [];
  } catch (error) {
    console.warn("Unable to read existing branch records from browser storage.", error);
    return [];
  }
}

function createEmptyBranchForm() {
  return {
    name: "",
    code: "",
    city: "",
    address: "",
    email: "",
    phone: "",
    manager: "",
    employees: "0",
    status: "Active",
  };
}

function readManagedLicenses(tenants) {
  return readLicenseRecords().map((license) => {
    const tenant = tenants.find((item) => item.id === license.tenantId);
    return {
      ...license,
      company: tenant?.name || license.company || "Unknown tenant",
      modules: Array.isArray(license.modules) ? license.modules : [],
      previousKeys: Array.isArray(license.previousKeys) ? license.previousKeys : [],
    };
  });
}

function addDaysISO(value, days) {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function getActivationAttentionReason(license, tenant, licenses = []) {
  if (!license || !tenant || license.tenantId !== tenant.id || license.company !== tenant.name) {
    return "License key does not match a valid tenant record.";
  }

  const keyOwner = licenses.find(
    (record) => String(record.key || "").toUpperCase() === String(license.key || "").toUpperCase()
  );
  if (keyOwner && keyOwner.tenantId !== tenant.id) {
    return "License key is associated with a different tenant.";
  }
  if (!/^TMHR-[A-Z0-9]{4}(?:-[A-Z0-9]{4}){3}$/.test(license.key || "")) {
    return "License key format is invalid.";
  }

  const missingFields = [
    ["name", "company name"],
    ["contact", "contact person"],
    ["email", "contact email"],
    ["phone", "phone number"],
    ["location", "company location"],
  ].filter(([field]) => !String(tenant[field] || "").trim());
  if (missingFields.length) {
    return `Required company information is missing: ${missingFields.map(([, label]) => label).join(", ")}.`;
  }

  const status = getLicenseStatus(license);
  if (status === "Expired") return "License has expired.";
  if (status === "Suspended" || tenant.status === "Suspended") {
    return "Company or license is suspended.";
  }
  if (status === "Revoked") return "License has been revoked.";
  if (status === "Terminated") return "License has been terminated.";
  if (tenant.status === "Rejected") return "Company application was rejected.";
  if (tenant.status === "Pending") return "Activation approval is pending.";
  return "";
}

function getCompanyActivationState(license, tenant, licenses = []) {
  const status = getLicenseStatus(license);
  const attentionReason = getActivationAttentionReason(license, tenant, licenses);
  if (
    attentionReason ||
    ["Expired", "Suspended", "Terminated", "Revoked"].includes(status) ||
    ["Suspended", "Rejected"].includes(tenant?.status)
  ) {
    return "Needs Attention";
  }
  return license.activatedAt && status === "Active"
    ? "Activated"
    : "Awaiting Activation";
}

function getActivationActionGroups(license, tenant, licenses) {
  const status = getLicenseStatus(license);
  const state = getCompanyActivationState(license, tenant, licenses);
  const reason = getActivationAttentionReason(license, tenant, licenses);
  const suspended = tenant?.status === "Suspended" || status === "Suspended";
  const pending = tenant?.status === "Pending";
  const expired = status === "Expired";
  const attention = state === "Needs Attention" &&
    reason !== "Activation approval is pending." &&
    reason !== "Company or license is suspended." &&
    reason !== "License has expired.";
  const action = (id, label, icon, danger = false) => ({
    id,
    label,
    icon,
    danger,
  });
  const groups = [[action("view", "View Details", Eye)]];

  if (state === "Activated") {
    groups.push([
      action("copy", "Copy License Key", Copy),
      action("review-activation", "Review Activation Details", ShieldCheck),
    ]);
  }
  if (suspended) {
    groups.push([
      action("review-suspension", "Review Suspension", Eye),
      action("reactivate", "Reactivate Company", PlayCircle),
      action("copy", "Copy License Key", Copy),
    ]);
  }
  if (pending) {
    groups.push([
      action("review-application", "Review Application", Eye),
      action("copy", "Copy License Key", Copy),
    ]);
  }
  if (expired) {
    groups.push([
      action("review-expiry", "Review Expiry Details", CalendarDays),
      action("extend", "Extend License", CalendarDays),
      action("regenerate", "Regenerate License Key", RefreshCw),
    ]);
  }
  if (attention) {
    groups.push([
      action("review-attention", "Review Attention Reason", ShieldCheck),
      action("resolve", "Resolve Issue", KeyRound),
    ]);
  }
  if (!suspended && !pending && !expired && !attention && state !== "Activated") {
    groups.push([
      action("review-activation", "Review Activation Details", ShieldCheck),
    ]);
  }

  return groups;
}

export default function TenantManagement() {
  const [activationHistoryRead] = useState(readActivationHistory);
  const [searchParams] = useSearchParams();
  const requestedStatus = searchParams.get("status");
  const requestedView = searchParams.get("view");
  const requestedSearch = searchParams.get("search") || "";
  const [tenants, setTenants] = useState(() => hasBackendSession() ? [] : readTenants());

  useEffect(() => {
    let active = true;
    const syncTenants = () => {
      if (!hasBackendSession()) {
        if (active) {
          const fresh = readTenants();
          setTenants(fresh);
          setLicenses(readManagedLicenses(fresh));
          setPlans(readPlanRecords());
        }
        return Promise.resolve();
      }
      return Promise.all([
        apiClient.get("/v1/tenants"),
        apiClient.get("/v1/platform/licenses").catch(() => null),
        apiClient.get("/v1/branches").catch(() => null),
        apiClient.get("/v1/platform/organization-subscriptions").catch(() => null),
      ])
        .then(([tenantRes, licenseRes, branchRes, subscriptionRes]) => {
          const tenantRows = Array.isArray(tenantRes?.data)
            ? tenantRes.data
            : Array.isArray(tenantRes?.data?.data)
              ? tenantRes.data.data
              : [];
          if (!active || !tenantRows.length && tenantRes?.data === undefined) return;
          const mapped = tenantRows.map((t) => {
            const source = t?.tenant && typeof t.tenant === "object"
              ? { ...t.tenant, ...t }
              : t;
            const organization = source?.organization || {};
            const createdAt = source?.createdAt ?? source?.created_at;
            return {
            id: source.id,
            name: organization.name || source.name,
            domain: organization.domain || source.domain || "",
            contact: source.admin?.name || source.theme?.contact || "",
            email: source.admin?.email || source.theme?.email || "",
            phone: source.admin?.phone || source.theme?.phone || "",
            location: source.theme?.location || "",
            address: source.theme?.address || "",
            tagline: organization.tagline || source.theme?.tagline || "",
            adminDesignation: source.admin?.designation || source.theme?.adminDesignation || "Tenant Admin",
            adminStatus: source.admin?.status || source.theme?.adminStatus || "Active",
            plan: organization.planName || source.planName || "Enterprise",
            users: Number(source.employeesCount || 0),
            status: normalizeOrganizationStatus(organization.status || source.status),
            organizationStatus: organization.status || source.status || "",
            modules: source.modules && typeof source.modules === "object" ? source.modules : {},
            dashboardModules: source.modules?.dashboardModules || {},
            selectedDashboardIds: Array.isArray(source.modules?.selectedDashboardIds)
              ? source.modules.selectedDashboardIds
              : [],
            theme: { ...(organization.theme || {}), ...(source.theme || {}) },
            createdAt: createdAt || "",
            date: createdAt
              ? String(createdAt).slice(0, 10)
              : "",
            organizationId: source.organizationId || organization.id || "",
            branches: Array.isArray(source.branches) ? source.branches : [],
            license: source.license || null,
            };
          });
          setTenants(mapped);
          if (Array.isArray(branchRes?.data)) {
            setBranchRecords(branchRes.data.map((branch) => ({
              ...branch,
              orgId: branch.organizationId || "",
            })));
          } else {
            setBranchRecords([]);
          }
          if (Array.isArray(licenseRes?.data) && licenseRes.data.length) {
            setLicenses(selectCurrentLicenses(
              licenseRes.data.map(mapBackendLicense).map((license) => associateLicenseWithCanonicalTenant(license, mapped)),
              mapped
            ));
          } else {
            setLicenses(
              selectCurrentLicenses(tenantRows
                .filter((tenant) => tenant.license)
                .map((tenant) => mapBackendLicense(tenant.license)), mapped)
            );
          }
          setSubscriptions(Array.isArray(subscriptionRes?.data)
            ? subscriptionRes.data.map(mapBackendSubscription)
            : []);
        })
        .catch(() => { });
    };

    syncTenants();
    const unsub = subscribeLiveSync(["tenants", "organization", "billing", "platform", "branches", "state"], syncTenants);
    return () => {
      active = false;
      unsub();
    };
  }, []);
  const [licenses, setLicenses] = useState(() => hasBackendSession() ? [] : readManagedLicenses(readTenants()));
  const [subscriptions, setSubscriptions] = useState([]);
  const [plans, setPlans] = useState(readPlanRecords);
  const [search, setSearch] = useState(requestedSearch);
  const [statusFilter, setStatusFilter] = useState(() => {
    const status = requestedStatus?.toLowerCase();
    return ["active", "pending", "suspended", "rejected"].includes(status)
      ? status[0].toUpperCase() + status.slice(1)
      : "All";
  });
  const [showModal, setShowModal] = useState(false);
  const [editingTenant, setEditingTenant] = useState(null);
  const [companyEditForm, setCompanyEditForm] = useState({});
  const [companyEditError, setCompanyEditError] = useState("");
  const [isSavingCompany, setIsSavingCompany] = useState(false);
  const [showInitialPassword, setShowInitialPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [tenantDetailsSource, setTenantDetailsSource] = useState("Tenant Management");
  const [licenseMessage, setLicenseMessage] = useState(activationHistoryRead.error);
  const [licenseFormMessage, setLicenseFormMessage] = useState("");
  const [licenseGenerationTarget, setLicenseGenerationTarget] = useState(null);
  const [isGeneratingLicense, setIsGeneratingLicense] = useState(false);
  const [generatedLicenseDetails, setGeneratedLicenseDetails] = useState(null);
  const [form, setForm] = useState(createEmptyForm);
  const [openLicenseMenu, setOpenLicenseMenu] = useState(null);
  const [activationReview, setActivationReview] = useState(null);
  const [extendLicenseTarget, setExtendLicenseTarget] = useState(null);
  const [newLicenseExpiry, setNewLicenseExpiry] = useState("");
  const [activationHistory, setActivationHistory] = useState(activationHistoryRead.records);
  const [activationHistoryLoadFailed] = useState(Boolean(activationHistoryRead.error));
  const [viewMode, setViewMode] = useState("tenants");
  const [licenseSearch, setLicenseSearch] = useState("");
  const [licenseStatusFilter, setLicenseStatusFilter] = useState("All");
  const [activationSearch, setActivationSearch] = useState("");
  const [activationStatusFilter, setActivationStatusFilter] = useState("All");
  const [activationPlanFilter, setActivationPlanFilter] = useState("All");
  const [activationKpiFilter, setActivationKpiFilter] = useState("All");
  const [branchRecords, setBranchRecords] = useState(() => hasBackendSession() ? [] : readExistingBranches());
  const [selectedBranchTenantId, setSelectedBranchTenantId] = useState(null);
  const [branchDetailTab, setBranchDetailTab] = useState("Branches");
  const [branchSearch, setBranchSearch] = useState("");
  const [branchStatusFilter, setBranchStatusFilter] = useState("All");
  const [branchSort, setBranchSort] = useState("name");
  const [branchPage, setBranchPage] = useState(1);
  const [branchDialog, setBranchDialog] = useState(null);
  const [branchForm, setBranchForm] = useState(createEmptyBranchForm);
  const [branchError, setBranchError] = useState("");
  const [openBranchMenu, setOpenBranchMenu] = useState(null);
  useEffect(() => {
    const refreshPlans = () => setPlans(readPlanRecords());
    const onStorage = (event) => {
      if (event.key === PLAN_STORAGE_KEY) refreshPlans();
    };
    window.addEventListener(PLAN_CATALOG_UPDATED_EVENT, refreshPlans);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PLAN_CATALOG_UPDATED_EVENT, refreshPlans);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    setSearch(searchParams.get("search") || "");
    if (requestedView === "licenses" || requestedView === "activation") {
      setViewMode("licenses");
      setActivationStatusFilter("All");
    } else if (requestedView === "branches") {
      setViewMode("branches");
    } else {
      setViewMode("tenants");
      setStatusFilter(
        ["active", "pending", "suspended", "rejected"].includes((searchParams.get("status") || "").toLowerCase())
          ? `${searchParams.get("status")[0].toUpperCase()}${searchParams.get("status").slice(1)}`
          : "All"
      );
    }
  }, [searchParams, requestedView]);
  const selectedLicense = selectedTenant
    ? licenses.find((license) => license.tenantId === selectedTenant.id)
    : null;
  const selectedSubscription = selectedTenant
    ? subscriptions.find((subscription) =>
      subscription.tenantId === selectedTenant.id ||
      subscription.organizationId === selectedTenant.organizationId
    )
    : null;
  const licenseDisplayStatus = getLicenseStatus(selectedLicense);
  const selectedActivationIssue = selectedLicense && selectedTenant
    ? getActivationAttentionReason(selectedLicense, selectedTenant, licenses)
    : "";
  const selectedIsSuspended = selectedTenant?.status === "Suspended" ||
    selectedLicense?.status === "Suspended";

  useEffect(() => {
    try {
      saveTenantRecords(tenants);
    } catch {
      setLicenseMessage("Unable to save tenant changes in browser storage.");
    }
  }, [tenants]);

  useEffect(() => {
    try {
      saveLicenseRecords(licenses);
    } catch {
      setLicenseMessage("Unable to save license changes in browser storage.");
    }
  }, [licenses]);

  useEffect(() => {
    if (selectedTenant?.id) setLicenseMessage("");
  }, [selectedTenant?.id]);

  useEffect(() => {
    if (activationHistoryLoadFailed && !activationHistory.length) return;
    try {
      localStorage.setItem(ACTIVATION_HISTORY_KEY, JSON.stringify(activationHistory));
    } catch {
      setLicenseMessage("Unable to save activation history in browser storage.");
    }
  }, [activationHistory, activationHistoryLoadFailed]);

  useEffect(() => {
    if (!openLicenseMenu) return undefined;
    const closeMenu = (event) => {
      if (!event.target.closest(".tenant-license-menu") &&
        !event.target.closest(".tenant-license-menu-trigger")) {
        setOpenLicenseMenu(null);
      }
    };
    const closeOnScroll = () => setOpenLicenseMenu(null);
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpenLicenseMenu(null);
    };

    document.addEventListener("mousedown", closeMenu);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeOnScroll);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", closeOnScroll);
    };
  }, [openLicenseMenu]);

  const recordActivationEvent = (company, action, details, tenantId = "") => {
    setActivationHistory((previous) => [
      {
        id: `ACT-${Date.now()}`,
        company,
        tenantId,
        action,
        details,
        timestamp: new Date().toISOString(),
        performedBy: "Super Admin",
      },
      ...previous,
    ]);
  };

  const updateLicenseRecord = async (license, update, message) => {
    const updatedLicense = update(license);
    const token = getStoredToken();
    let persistedLicense = updatedLicense;
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        const response = await apiClient.patch(`/v1/platform/licenses/${encodeURIComponent(license.id)}`, {
          licenseKey: updatedLicense.key,
          planName: updatedLicense.plan,
          status: updatedLicense.status,
          expiresAt: updatedLicense.expiresAt,
          meta: {
            startsAt: updatedLicense.startsAt,
            activatedAt: updatedLicense.activatedAt || "",
            previousKeys: updatedLicense.previousKeys || [],
            modules: updatedLicense.modules || [],
            dashboardModules: updatedLicense.dashboardModules || {},
            enabledFeatures: updatedLicense.enabledFeatures || [],
            ...(updatedLicense.suspensionReason ? { suspensionReason: updatedLicense.suspensionReason } : {}),
          },
        });
        if (!response?.success || !response.data) throw new Error("License API did not confirm the change.");
        persistedLicense = mapBackendLicense(response.data);
      } catch (error) {
        setLicenseMessage(error?.message || "License change could not be saved to the backend.");
        return false;
      }
    }
    const nextLicenses = licenses.map((item) =>
      item.tenantId === license.tenantId ? persistedLicense : item
    );
    try {
      saveLicenseRecords(nextLicenses);
      setLicenses(nextLicenses);
      setLicenseMessage(message);
      notifySaveSuccess(message);
      return true;
    } catch {
      setLicenseMessage("Unable to save the license change in browser storage.");
      return false;
    }
  };

  const licenseStats = [
    {
      label: "Total Licenses",
      value: licenses.length,
      icon: KeyRound,
      color: "purple",
      filter: "All",
    },
    {
      label: "Active",
      value: licenses.filter((license) => getLicenseStatus(license) === "Active").length,
      icon: CheckCircle2,
      color: "mint",
      filter: "Active",
    },
    {
      label: "Awaiting Activation",
      value: licenses.filter((license) =>
        !license.activatedAt &&
        ["Pending Activation", "Active"].includes(getLicenseStatus(license))
      ).length,
      icon: Clock3,
      color: "blue",
      filter: "Awaiting Activation",
    },
    {
      label: "Expired",
      value: licenses.filter((license) => getLicenseStatus(license) === "Expired").length,
      icon: CalendarDays,
      color: "red",
      filter: "Expired",
    },
  ];

  const activationStats = [
    {
      label: "Total Companies",
      value: licenses.length,
      icon: Building2,
      color: "purple",
      filter: "All",
    },
    {
      label: "Activated",
      value: licenses.filter((license) =>
        getCompanyActivationState(
          license,
          tenants.find((tenant) => tenant.id === license.tenantId),
          licenses
        ) === "Activated"
      ).length,
      icon: CheckCircle2,
      color: "mint",
      filter: "Activated",
    },
    {
      label: "Awaiting Activation",
      value: licenses.filter((license) =>
        getCompanyActivationState(
          license,
          tenants.find((tenant) => tenant.id === license.tenantId),
          licenses
        ) === "Awaiting Activation"
      ).length,
      icon: Clock3,
      color: "blue",
      filter: "Awaiting Activation",
    },
    {
      label: "Needs Attention",
      value: licenses.filter((license) =>
        getCompanyActivationState(
          license,
          tenants.find((tenant) => tenant.id === license.tenantId),
          licenses
        ) === "Needs Attention"
      ).length,
      icon: Ban,
      color: "red",
      filter: "Needs Attention",
    },
  ];

  const getBranchesForTenant = (tenant) => {
    if (!tenant) return [];
    const backendBranches = Array.isArray(tenant.branches)
      ? tenant.branches.map((branch) => ({
        ...branch,
        tenantId: tenant.id,
        orgId: branch.orgId || branch.organizationId || tenant.organizationId,
      }))
      : [];
    const storedBranches = branchRecords
      .filter((branch) =>
        branch.tenantId === tenant.id ||
        (!branch.tenantId && tenant.organizationId &&
          (branch.orgId === tenant.organizationId || branch.organizationId === tenant.organizationId))
      )
      .map((branch) => ({ ...branch, tenantId: tenant.id }));
    const byId = new Map();
    const sources = hasBackendSession() ? storedBranches : [...storedBranches, ...backendBranches];
    sources.forEach((branch, index) => {
      const key = branch.id || `${tenant.id}-${branch.code || branch.name || index}`;
      byId.set(key, branch);
    });
    return [...byId.values()];
  };

  const branchCompanies = useMemo(() => tenants.map((tenant) => ({
    ...tenant,
    branchCount: getBranchesForTenant(tenant).length,
    branchStatus: getEffectiveTenantStatus(
      tenant,
      licenses.find((license) => license.tenantId === tenant.id)
    ),
  })), [tenants, licenses, branchRecords]);

  const selectedBranchCompany = branchCompanies.find((tenant) => tenant.id === selectedBranchTenantId)
    || branchCompanies[0]
    || null;

  const selectedCompanyBranches = useMemo(() => {
    const source = getBranchesForTenant(selectedBranchCompany);
    const query = branchSearch.trim().toLowerCase();
    return source
      .filter((branch) => branchStatusFilter === "All" || String(branch.status || "Active") === branchStatusFilter)
      .filter((branch) => !query || [branch.name, branch.code, branch.city, branch.address, branch.manager]
        .join(" ").toLowerCase().includes(query))
      .sort((left, right) => String(left[branchSort] || "").localeCompare(String(right[branchSort] || ""), undefined, { numeric: true }))
  }, [selectedBranchCompany, branchRecords, branchSearch, branchStatusFilter, branchSort]);

  const branchPageSize = 8;
  const branchPageCount = Math.max(1, Math.ceil(selectedCompanyBranches.length / branchPageSize));
  const visibleBranches = selectedCompanyBranches.slice((branchPage - 1) * branchPageSize, branchPage * branchPageSize);

  useEffect(() => {
    if (!selectedBranchTenantId && branchCompanies.length) {
      setSelectedBranchTenantId(branchCompanies[0].id);
    } else if (selectedBranchTenantId && !branchCompanies.some((tenant) => tenant.id === selectedBranchTenantId)) {
      setSelectedBranchTenantId(branchCompanies[0]?.id || null);
    }
  }, [branchCompanies, selectedBranchTenantId]);

  useEffect(() => {
    setBranchPage(1);
  }, [selectedBranchTenantId, branchSearch, branchStatusFilter, branchSort]);

  const filteredTenants = useMemo(() => {
    return tenants.filter((tenant) => {
      const matchesSearch = [
        tenant.name,
        tenant.id,
        tenant.contact,
        tenant.email,
        tenant.location,
        tenant.address,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase());

      const matchesStatus =
        statusFilter === "All" ||
        getEffectiveTenantStatus(
          tenant,
          licenses.find((license) => license.tenantId === tenant.id)
        ) === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [tenants, licenses, search, statusFilter]);

  const handlePillClick = (value) => {
    if (value === "Branches") {
      setViewMode("branches");
      setBranchDetailTab("Branches");
      setSearch("");
      setOpenBranchMenu(null);
      return;
    }

    if (value === "License Management") {
      setViewMode("licenses");
      setOpenLicenseMenu(null);
      setLicenseSearch("");
      setLicenseStatusFilter("All");
      return;
    }

    setViewMode("tenants");
    setStatusFilter("All");
    setSearch("");
  };

  const openBranchDialog = (mode, branch = null) => {
    setBranchError("");
    setOpenBranchMenu(null);
    setBranchDialog({ mode, branch });
    setBranchForm(branch ? {
      name: branch.name || "",
      code: branch.code || "",
      city: branch.city || branch.location || "",
      address: branch.address || "",
      email: branch.email || "",
      phone: branch.phone || "",
      manager: branch.manager || "",
      employees: String(branch.employees ?? 0),
      status: branch.status || "Active",
    } : createEmptyBranchForm());
  };

  const handleBranchFormChange = (event) => {
    const { name, value } = event.target;
    setBranchForm((current) => ({ ...current, [name]: value }));
  };

  const saveBranch = async (event) => {
    event.preventDefault();
    if (!selectedBranchCompany || branchDialog?.mode === "view") return;
    const required = ["name", "code", "city", "address"];
    const missing = required.filter((field) => !String(branchForm[field] || "").trim());
    if (missing.length) {
      setBranchError(`Enter the required branch information: ${missing.join(", ")}.`);
      return;
    }
    if (branchForm.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(branchForm.email.trim())) {
      setBranchError("Enter a valid branch contact email address.");
      return;
    }
    if (!isValidPhone(branchForm.phone)) {
      setBranchError("Enter a valid branch contact phone number.");
      return;
    }
    const current = getBranchesForTenant(selectedBranchCompany);
    const duplicate = current.some((branch) =>
      String(branch.code || "").trim().toLowerCase() === branchForm.code.trim().toLowerCase() &&
      branch.id !== branchDialog.branch?.id
    );
    if (duplicate) {
      setBranchError("Branch code must be unique within this company.");
      return;
    }
    const normalized = {
      ...(branchDialog.branch || {}),
      id: branchDialog.branch?.id || `BR-${Date.now()}`,
      tenantId: selectedBranchCompany.id,
      orgId: selectedBranchCompany.organizationId || branchDialog.branch?.orgId || "",
      ...Object.fromEntries(Object.entries(branchForm).map(([key, value]) => [key, key === "employees" ? Number(value || 0) : String(value).trim()])),
    };
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        const payload = {
          tenantId: normalized.tenantId,
          organizationId: normalized.orgId || undefined,
          name: normalized.name,
          code: normalized.code,
          city: normalized.city,
          address: normalized.address,
          email: normalized.email,
          phone: normalized.phone,
          manager: normalized.manager,
          employees: normalized.employees,
          status: normalized.status,
        };
        const response = branchDialog.branch?.id
          ? await apiClient.patch(`/v1/branches/${encodeURIComponent(branchDialog.branch.id)}`, payload)
          : await apiClient.post("/v1/branches", payload);
        const saved = response?.data || response;
        if (!saved?.id) throw new Error("The branch API did not return a branch ID.");
        Object.assign(normalized, saved, {
          tenantId: saved.tenantId || normalized.tenantId,
          orgId: saved.organizationId || normalized.orgId,
        });
      } catch (error) {
        setBranchError(error?.message || "Branch could not be saved to the backend.");
        return;
      }
    }
    setBranchRecords((records) => {
      const without = records.filter((branch) => branch.id !== normalized.id);
      return [...without, normalized];
    });
    setBranchDialog(null);
    setBranchError("");
    setLicenseMessage(`Branch ${normalized.name} was saved successfully.`);
  };

  const deleteBranch = async (branch) => {
    setOpenBranchMenu(null);
    if (Number(branch.employees || 0) > 0) {
      const token = getStoredToken();
      if (token && !token.startsWith("hrms-test-only:") && String(branch.id).startsWith("BR_")) {
        try {
          await apiClient.patch(`/v1/branches/${encodeURIComponent(branch.id)}`, { status: "Inactive" });
        } catch (error) {
          setLicenseMessage(error?.message || "Branch could not be archived.");
          return;
        }
      }
      setBranchRecords((records) => records.map((item) => item.id === branch.id ? { ...item, status: "Inactive" } : item));
      setLicenseMessage("This branch has related employees and was marked Inactive instead of being deleted.");
      return;
    }
    if (!window.confirm(`Delete ${branch.name}? This cannot be undone in this session.`)) return;
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:") && String(branch.id).startsWith("BR_")) {
      try {
        await apiClient.delete(`/v1/branches/${encodeURIComponent(branch.id)}`);
      } catch (error) {
        setLicenseMessage(error?.message || "Branch could not be deleted from the backend.");
        return;
      }
    }
    setBranchRecords((records) => records.filter((item) => item.id !== branch.id));
    setLicenseMessage(`${branch.name} was removed successfully.`);
  };

  const handleStatusChange = (value) => {
    setStatusFilter(value);
  };

  const handleFormChange = (event) => {
    const { name, value } = event.target;
    setForm((previous) => {
      const next = { ...previous, [name]: value };
      if (name === "contact") next.adminName = value;
      if (name === "email") next.adminEmail = value;
      if (name === "phone") next.adminPhone = value;
      if (name === "validityMonths" || name === "licenseStartDate") {
        next.licenseExpiryDate = addMonthsISO(
          next.licenseStartDate,
          next.validityMonths
        );
      }
      return next;
    });
  };

  const handleEdit = (tenant) => {
    const license = licenses.find((item) => item.tenantId === tenant.id);
    setEditingTenant(tenant);
    setCompanyEditForm({
      name: tenant.name || "",
      domain: tenant.domain || "",
      tagline: tenant.tagline || "",
      planName: tenant.plan || "Enterprise",
      contact: tenant.contact || "",
      email: tenant.email || "",
      phone: tenant.phone || "",
      location: tenant.location || "",
      address: tenant.address || "",
      status: normalizeOrganizationStatus(tenant.organizationStatus || tenant.status),
      createdAt: tenant.date || "",
      adminName: tenant.contact || "",
      adminEmail: tenant.email || "",
      adminPhone: tenant.phone || "",
      adminDesignation: tenant.adminDesignation || "Tenant Admin",
      adminStatus: tenant.adminStatus || "Active",
      validityMonths: license?.validityMonths || "",
      licenseStartDate: license?.startsAt || license?.issueDate || "",
      licenseExpiryDate: license?.expiresAt || "",
      licenseKey: license?.key || "",
      licenseStatus: license ? getLicenseStatus(license) : "Not Issued",
    });
    setCompanyEditError("");
    setOpenLicenseMenu(null);
  };

  const handleCompanyEditChange = (event) => {
    const { name, value } = event.target;
    setCompanyEditForm((previous) => ({ ...previous, [name]: value }));
  };

  const saveCompanyDetails = async (event) => {
    event.preventDefault();
    if (!editingTenant || isSavingCompany) return;
    setIsSavingCompany(true);
    const requiredFields = [
      ["name", "company name"],
      ["adminName", "admin name"],
      ["adminEmail", "admin email"],
    ];
    const missingFields = requiredFields
      .filter(([field]) => !String(companyEditForm[field] || "").trim());
    if (missingFields.length) {
      setCompanyEditError(
        `Enter the required information: ${missingFields.map(([, label]) => label).join(", ")}.`
      );
      setIsSavingCompany(false);
      return;
    }
    if (companyEditForm.phone && !isValidPhone(companyEditForm.phone)) {
      setCompanyEditError("Enter a valid contact phone number.");
      setIsSavingCompany(false);
      return;
    }
    if (companyEditForm.domain && !/^(https?:\/\/)?[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d+)?$/i.test(String(companyEditForm.domain).trim())) {
      setCompanyEditError("Enter a valid organization domain.");
      setIsSavingCompany(false);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(companyEditForm.adminEmail).trim())) {
      setCompanyEditError("Enter a valid admin email address.");
      setIsSavingCompany(false);
      return;
    }
    if (companyEditForm.adminPhone && !isValidPhone(companyEditForm.adminPhone)) {
      setCompanyEditError("Enter a valid admin phone number.");
      setIsSavingCompany(false);
      return;
    }
    if (companyEditForm.createdAt && !/^\d{4}-\d{2}-\d{2}$/.test(String(companyEditForm.createdAt).trim())) {
      setCompanyEditError("Select a valid created date.");
      setIsSavingCompany(false);
      return;
    }
    const duplicateAdminEmail = tenants.some((tenant) =>
      tenant.id !== editingTenant.id && String(tenant.email || "").trim().toLowerCase() === String(companyEditForm.adminEmail).trim().toLowerCase()
    );
    if (duplicateAdminEmail) {
      setCompanyEditError("That email address is already assigned to another tenant admin.");
      setIsSavingCompany(false);
      return;
    }

    const updatedDetails = Object.fromEntries(
      Object.entries(companyEditForm).map(([field, value]) => [
        field,
        typeof value === "string" ? value.trim() : value,
      ])
    );
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        await apiClient.patch(`/v1/tenants/${encodeURIComponent(editingTenant.id)}`, {
          name: updatedDetails.name,
          domain: updatedDetails.domain || undefined,
          tagline: updatedDetails.tagline || "",
          planName: updatedDetails.planName || editingTenant.plan || "Enterprise",
          status: updatedDetails.status,
          modules: editingTenant.modules || {},
          ...(updatedDetails.createdAt && updatedDetails.createdAt !== editingTenant.date
            ? { createdAt: updatedDetails.createdAt }
            : {}),
          theme: {
            ...(editingTenant.theme || {}),
            contact: updatedDetails.adminName,
            email: updatedDetails.adminEmail,
            phone: updatedDetails.phone,
            location: updatedDetails.location,
            address: updatedDetails.address,
            tagline: updatedDetails.tagline,
          },
        });
        await apiClient.patch(`/v1/tenants/${encodeURIComponent(editingTenant.id)}/admin`, {
          name: updatedDetails.adminName,
          email: updatedDetails.adminEmail.toLowerCase(),
          phone: updatedDetails.adminPhone,
          designation: updatedDetails.adminDesignation || "Tenant Admin",
          status: updatedDetails.adminStatus || "Active",
        });
      } catch (error) {
        setCompanyEditError(error?.message || "Company details could not be saved to the backend.");
        setIsSavingCompany(false);
        return;
      }
    }
    const nextTenants = tenants.map((tenant) =>
      tenant.id === editingTenant.id
        ? {
          ...tenant,
          ...updatedDetails,
          contact: updatedDetails.adminName,
          email: updatedDetails.adminEmail.toLowerCase(),
          phone: updatedDetails.adminPhone,
          adminDesignation: updatedDetails.adminDesignation || "Tenant Admin",
          adminStatus: updatedDetails.adminStatus || "Active",
          plan: updatedDetails.planName || tenant.plan,
          status: normalizeOrganizationStatus(updatedDetails.status),
          organizationStatus: updatedDetails.status,
          date: updatedDetails.createdAt || tenant.date || "",
          createdAt: updatedDetails.createdAt || tenant.createdAt || "",
          theme: {
            ...(tenant.theme || {}),
            contact: updatedDetails.adminName,
            email: updatedDetails.adminEmail,
            phone: updatedDetails.phone,
            location: updatedDetails.location,
            address: updatedDetails.address,
            tagline: updatedDetails.tagline,
          },
        }
        : tenant
    );
    const nextLicenses = licenses.map((license) =>
      license.tenantId === editingTenant.id
        ? { ...license, company: updatedDetails.name }
        : license
    );
    try {
      saveTenantRecords(nextTenants);
      saveLicenseRecords(nextLicenses);
    } catch {
      try {
        saveTenantRecords(tenants);
        saveLicenseRecords(licenses);
      } catch {
        setCompanyEditError("Company details could not be saved or rolled back in browser storage.");
        setIsSavingCompany(false);
        return;
      }
      setCompanyEditError("Company details could not be saved in browser storage.");
      setIsSavingCompany(false);
      return;
    }

    setTenants(nextTenants);
    setLicenses(nextLicenses);
    setSelectedTenant((current) => current?.id === editingTenant.id
      ? nextTenants.find((tenant) => tenant.id === editingTenant.id) || current
      : current);
    recordActivationEvent(
      updatedDetails.name,
      "Company information updated",
      "Company profile details were corrected."
    );
    setEditingTenant(null);
    setCompanyEditError("");
    setLicenseMessage(`${updatedDetails.name} company information was updated.`);
    notifySaveSuccess("Company information updated successfully.");
    setIsSavingCompany(false);
  };

  const handleAddTenant = async (event) => {
    event.preventDefault();

    const {
      licenseKey: formLicenseKey,
      initialAdminPassword,
      confirmAdminPassword,
      ...tenantForm
    } = form;
    const adminName = String(tenantForm.adminName || tenantForm.contact || "").trim();
    const adminEmail = String(tenantForm.adminEmail || tenantForm.email || "").trim().toLowerCase();
    const adminPhone = String(tenantForm.adminPhone || tenantForm.phone || "").trim();
    const passwordStrength = getPasswordStrength(initialAdminPassword);
    if (!licenseGenerationTarget) {
      if (!initialAdminPassword || passwordStrength.score < 5) {
        setLicenseFormMessage("Initial Admin Password must be at least 8 characters and include uppercase, lowercase, number, and special character.");
        return;
      }
      if (initialAdminPassword !== confirmAdminPassword) {
        setLicenseFormMessage("Initial Admin Password and Confirm Password must match.");
        return;
      }
    }
    const licenseKey = String(formLicenseKey || "").trim().toUpperCase();
    const existingLicenses = [...readLicenseRecords(), ...licenses];
    const existingLicenseKeys = new Set(
      existingLicenses.map((license) => String(license.key || "").toUpperCase())
    );
    if (!licenseKey || existingLicenseKeys.has(licenseKey)) {
      if (licenseKey && existingLicenseKeys.has(licenseKey)) {
        try {
          const replacementKey = createLicenseKey(existingLicenses);
          setForm((previous) => ({ ...previous, licenseKey: replacementKey }));
          setLicenseFormMessage("That key is already in use. A new key was generated; review it and submit again.");
        } catch (error) {
          console.error("Unable to generate a replacement tenant license key.", error);
          setLicenseFormMessage("Unable to generate a unique license key. Try again.");
        }
      } else {
        setLicenseFormMessage("Generate a license key before creating this tenant.");
      }
      return;
    }

    const nextNumber =
      Math.max(
        0,
        ...tenants.map(
          (tenant) => Number(tenant.id.replace("TEN-", "")) || 0
        )
      ) + 1;

    const newTenant = {
      ...tenantForm,
      id: `TEN-${String(nextNumber).padStart(3, "0")}`,
      status: "Pending",
      date: "",
      plan: tenantForm.planName || "Enterprise",
      subscriptionStatus: "Pending Subscription",
      purchasedDashboards: [],
      selectedDashboards: [],
      subscriptionEntitlements: [],
      enabledModules: [],
      enabledFeatures: [],
      permissions: [],
      dashboardModules: Object.fromEntries(PLAN_DASHBOARDS.map((dashboard) => [dashboard.id, []])),
    };

    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        const response = await apiClient.post("/v1/tenants", {
          name: newTenant.name,
          domain: newTenant.domain || undefined,
          planName: newTenant.plan || "Enterprise",
          status: newTenant.status || "Pending",
          employeesCount: Number(newTenant.users || 0),
          contactPerson: adminName,
          email: adminEmail,
          phone: adminPhone,
          location: newTenant.location,
          address: newTenant.address,
          theme: { contact: newTenant.contact, email: newTenant.email, phone: newTenant.phone, location: newTenant.location, address: newTenant.address, tagline: newTenant.tagline },
          initialAdminPassword,
          licenseKey,
          licenseStartDate: newTenant.licenseStartDate,
          licenseExpiryDate: newTenant.licenseExpiryDate,
        });
        const backendTenantId = response?.id || response?.data?.id;
        if (!backendTenantId) {
          setLicenseFormMessage("Tenant creation did not return a tenant ID.");
          return;
        }
        newTenant.id = backendTenantId;
        newTenant.organizationId = response.organizationId || response.data?.organizationId || "";
        const createdAt = response?.createdAt ?? response?.created_at;
        newTenant.date = createdAt ? String(createdAt).slice(0, 10) : "";
      } catch (error) {
        console.error("Unable to create the tenant through the backend.", error);
        setLicenseFormMessage(error?.message || "Tenant creation failed. No success notification was sent.");
        return;
      }
    }

    let newLicense;
    try {
      newLicense = {
        tenantId: newTenant.id,
        company: newTenant.name,
        key: licenseKey,
        plan: newTenant.plan,
        modules: [],
        dashboardModules: { ...newTenant.dashboardModules },
        enabledFeatures: [],
        issueDate: newTenant.date || "",
        startsAt: newTenant.licenseStartDate,
        expiresAt: newTenant.licenseExpiryDate,
        status: "Pending Activation",
        activatedAt: "",
        previousKeys: [],
      };
      const nextTenants = [newTenant, ...tenants];
      const nextLicenses = [newLicense, ...licenses];
      saveTenantRecords(nextTenants);
      saveLicenseRecords(nextLicenses);
    } catch (error) {
      console.error("Unable to save the tenant and its generated license.", error);
      try {
        saveTenantRecords(tenants);
        saveLicenseRecords(licenses);
      } catch (rollbackError) {
        console.error("Unable to restore tenant and license records after the save failed.", rollbackError);
        setLicenseFormMessage("Tenant creation failed and the saved records could not be restored. Review Tenant Management before retrying.");
        return;
      }
      setLicenseFormMessage("Unable to save the tenant and its license. Please try again.");
      return;
    }

    setTenants((previous) => [newTenant, ...previous]);
    setLicenses((previous) => [newLicense, ...previous]);
    recordActivationEvent(newTenant.name, "Tenant Created", "Tenant and its initial license were created.", newTenant.id);
    setForm(createEmptyForm());
    setLicenseFormMessage("");
    setShowModal(false);
    setSelectedTenant(newTenant);
    setViewMode("tenants");
    setStatusFilter("Pending");
    setSearch("");
    notifySaveSuccess("Tenant created successfully.");
  };

  const toggleTenantStatus = async (tenant) => {
    if (tenant.status === "Pending") {
      return;
    }

    if (tenant.status === "Rejected") {
      return;
    }

    const nextStatus =
      tenant.status === "Suspended" ? "Active" : "Suspended";

    const confirmed = window.confirm(
      `${nextStatus === "Active" ? "Reactivate" : "Suspend"} ${tenant.name}?`
    );

    if (!confirmed) return;
    let suspensionReason = tenant.suspensionReason || "";
    if (nextStatus === "Suspended") {
      const enteredReason = window.prompt(`Enter a suspension reason for ${tenant.name}:`);
      if (enteredReason === null) return;
      suspensionReason = enteredReason;
      if (!suspensionReason.trim()) {
        setLicenseMessage("A suspension reason is required.");
        return;
      }
    }

    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        await apiClient.patch(`/v1/tenants/${encodeURIComponent(tenant.id)}`, { status: nextStatus });
      } catch (error) {
        setLicenseMessage(error?.message || "Tenant status could not be updated.");
        return;
      }
    }

    setTenants((previous) =>
      previous.map((item) =>
        item.id === tenant.id
          ? {
            ...item,
            status: nextStatus,
            ...(nextStatus === "Suspended"
              ? { suspensionReason: suspensionReason.trim() }
              : {}),
          }
          : item
      )
    );

  };

  const openTenantDetails = (tenant, sourceLabel = "Tenant Management") => {
    setTenantDetailsSource(sourceLabel);
    setSelectedTenant(tenant);
    setOpenLicenseMenu(null);
  };

  const closeAddModal = () => {
    if (isGeneratingLicense) return;
    setShowModal(false);
    setLicenseGenerationTarget(null);
    setGeneratedLicenseDetails(null);
    setForm(createEmptyForm());
    setLicenseFormMessage("");
  };

  const openGenerateLicense = (tenant) => {
    if (licenses.some((license) => license.tenantId === tenant.id)) {
      setLicenseMessage("This company already has a license.");
      return;
    }
    const availablePlan = plans.find((plan) =>
      plan.name === tenant.plan && plan.status !== "Inactive"
    ) || plans.find((plan) => plan.status !== "Inactive");
    setLicenseGenerationTarget(tenant);
    setForm({
      ...createEmptyForm(),
      name: tenant.name,
      contact: tenant.contact,
      email: tenant.email,
      phone: tenant.phone,
      location: tenant.location,
      address: tenant.address,
      planName: availablePlan?.name || tenant.plan || "",
    });
    setLicenseFormMessage("");
    setGeneratedLicenseDetails(null);
    setShowModal(true);
  };

  const handleGenerateLicense = async (event) => {
    event.preventDefault();
    if (!licenseGenerationTarget || isGeneratingLicense) return;
    if (licenses.some((license) => license.tenantId === licenseGenerationTarget.id)) {
      setLicenseFormMessage("This company already has a license.");
      return;
    }
    if (!form.planName) {
      setLicenseFormMessage("Select an existing subscription plan.");
      return;
    }
    if (!form.licenseExpiryDate || form.licenseExpiryDate < form.licenseStartDate) {
      setLicenseFormMessage("License expiry date must be on or after the issue date.");
      return;
    }

    setIsGeneratingLicense(true);
    setLicenseFormMessage("");
    try {
      const response = await apiClient.post("/v1/platform/licenses", {
        tenantId: licenseGenerationTarget.id,
        organizationId: licenseGenerationTarget.organizationId || undefined,
        company: licenseGenerationTarget.name,
        planName: form.planName,
        status: "Pending Activation",
        issuedAt: form.licenseStartDate,
        expiresAt: form.licenseExpiryDate,
        meta: {
          startsAt: form.licenseStartDate,
          modules: licenseGenerationTarget.enabledModules || [],
          dashboardModules: licenseGenerationTarget.dashboardModules || {},
          enabledFeatures: licenseGenerationTarget.enabledFeatures || [],
        },
      });
      if (!response?.success || !response.data) {
        throw new Error("License API did not confirm generation.");
      }
      const generatedLicense = mapBackendLicense(response.data);
      if (!generatedLicense.key) {
        throw new Error("License API did not return the generated license key.");
      }
      setLicenses((previous) => [
        generatedLicense,
        ...previous.filter((license) => license.tenantId !== generatedLicense.tenantId),
      ]);
      setTenants((previous) =>
        previous.map((tenant) =>
          tenant.id === generatedLicense.tenantId
            ? {
                ...tenant,
                plan: generatedLicense.plan,
                organizationId: generatedLicense.organizationId || tenant.organizationId,
                subscriptionStatus: "Active Subscription",
              }
            : tenant
        )
      );
      setLicenseMessage(`License key generated for ${licenseGenerationTarget.name}.`);
      setGeneratedLicenseDetails(generatedLicense);
      setForm((previous) => ({ ...previous, licenseKey: generatedLicense.key }));
      Promise.all([
        apiClient.get("/v1/tenants"),
        apiClient.get("/v1/platform/licenses"),
      ])
        .then(([tenantRes, licenseRes]) => {
          if (Array.isArray(tenantRes?.data)) {
            setTenants((previous) => {
              const byId = new Map(previous.map((tenant) => [tenant.id, tenant]));
              tenantRes.data.forEach((tenant) => {
                byId.set(tenant.id, {
                  ...(byId.get(tenant.id) || {}),
                  plan: tenant.planName || "Enterprise",
                  organizationId: tenant.organizationId || "",
                  subscriptionStatus: tenant.license
                    ? "Active Subscription"
                    : byId.get(tenant.id)?.subscriptionStatus,
                });
              });
              return [...byId.values()];
            });
          }
          if (Array.isArray(licenseRes?.data)) {
            setLicenses(selectCurrentLicenses(licenseRes.data.map(mapBackendLicense), tenants));
          }
        })
        .catch((refreshError) => {
          console.warn("License was generated but tenant data refresh failed.", refreshError);
        });
      notifySaveSuccess("License key generated successfully.");
    } catch (error) {
      console.error("Unable to generate a tenant license.", error);
      setLicenseFormMessage(error?.message || "Unable to generate the license key.");
    } finally {
      setIsGeneratingLicense(false);
    }
  };

  const generateFormLicenseKey = () => {
    try {
      const nextKey = createLicenseKey([...readLicenseRecords(), ...licenses]);
      setForm((previous) => ({ ...previous, licenseKey: nextKey }));
      setLicenseFormMessage("");
    } catch (error) {
      console.error("Unable to generate a unique tenant license key.", error);
      setLicenseFormMessage("Unable to generate a unique license key. Try again.");
    }
  };

  const openAddModal = () => {
    setForm(createEmptyForm());
    setLicenseFormMessage("");
    setShowModal(true);
    generateFormLicenseKey();
  };

  const copyFormLicenseKey = async () => {
    try {
      await navigator.clipboard.writeText(form.licenseKey);
      setLicenseFormMessage("License key copied.");
    } catch (error) {
      console.error("Unable to copy the generated tenant license key.", error);
      setLicenseFormMessage("Copy is unavailable here. Select and copy the license key manually.");
    }
  };

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("All");
  };

  const copyLicenseKey = async (license) => {
    try {
      await navigator.clipboard.writeText(license.key);
      setLicenseMessage(`License key copied for ${license.company}.`);
    } catch {
      setLicenseMessage("Copy is unavailable here. Select and copy the license key manually.");
    }
  };

  const downloadLicenseDetails = (license) => {
    const tenant = tenants.find((item) => item.id === license.tenantId);
    downloadPdf(
      `License_Details_${license.tenantId}.pdf`,
      `License Details - ${license.tenantId}`,
      [
        {
          heading: "Company details",
          rows: [
            { label: "Company name", value: tenant?.name || license.company },
            { label: "Tenant ID", value: license.tenantId },
            { label: "Email", value: tenant?.email || "Not provided" },
            { label: "Phone", value: tenant?.phone || "Not provided" },
            { label: "Location", value: tenant?.location || "Not provided" },
            { label: "Company address", value: tenant?.address || "Not provided" },
            { label: "User count", value: Number(tenant?.users || 0).toLocaleString("en-IN") },
            { label: "Subscription plan", value: tenant?.plan || license.plan || "Not assigned" },
            { label: "Registration date", value: tenant?.date || "Not provided" },
          ],
        },
        {
          heading: "License details",
          rows: [
            { label: "License key", value: license.key },
            { label: "Status", value: getLicenseStatus(license) },
            { label: "License start date", value: license.startsAt || "Not provided" },
            { label: "Expiry date", value: license.expiresAt || "Not provided" },
            { label: "Activation date", value: license.activatedAt || "Not activated" },
          ],
        },
        {
          heading: "Enabled modules",
          fullWidth: true,
          rows: [
            {
              label: "Modules",
              value: license.modules?.length ? license.modules.join(", ") : "None",
            },
          ],
        },
      ],
      {
        reportTitle: "LICENSE DETAILS",
        subtitle: `${tenant?.name || license.company} | Tenant ID: ${license.tenantId}`,
      }
    );
    setLicenseMessage(`License details downloaded for ${license.company}.`);
  };

  const regenerateLicense = (license) => {
    const tenant = tenants.find((item) => item.id === license.tenantId);
    const companyName = tenant?.name || license.company;
    const confirmed = window.confirm(
      `Regenerate the license for ${companyName}? The existing key will stop working immediately and the company must activate the new key.`
    );
    if (!confirmed) return;
    try {
      updateLicenseRecord(license, (current) => ({
        ...current,
        company: tenant?.name || current.company,
        key: createLicenseKey(licenses),
        status: "Pending Activation",
        activatedAt: "",
        issueDate: tenant?.createdAt || tenant?.date || "",
        previousKeys: [...(current.previousKeys || []), current.key],
      }), `A new license key was generated for ${companyName}.`);
    } catch {
      setLicenseMessage("Unable to generate and save a new license key.");
    }
  };

  const extendLicense = (license) => {
    const currentExpiry = new Date(`${license.expiresAt}T00:00:00`);
    const baseline = currentExpiry > new Date() ? currentExpiry : new Date();
    baseline.setMonth(baseline.getMonth() + 12);
    const expiresAt = [
      baseline.getFullYear(),
      String(baseline.getMonth() + 1).padStart(2, "0"),
      String(baseline.getDate()).padStart(2, "0"),
    ].join("-");
    updateLicenseRecord(
      license,
      (current) => ({
        ...current,
        expiresAt,
        status: current.status === "Expired"
          ? current.activatedAt
            ? "Active"
            : "Pending Activation"
          : current.status,
      }),
      `License validity extended through ${expiresAt}.`
    );
  };

  const openLicenseExtension = (license) => {
    const baseDate = license.expiresAt > todayISO()
      ? license.expiresAt
      : todayISO();
    setNewLicenseExpiry(addMonthsISO(baseDate, 12));
    setExtendLicenseTarget(license);
    setLicenseMessage("");
  };

  const saveLicenseExtension = async (event) => {
    event.preventDefault();
    if (!extendLicenseTarget) return;
    const minimumDate = addDaysISO(
      extendLicenseTarget.expiresAt > todayISO()
        ? extendLicenseTarget.expiresAt
        : todayISO(),
      1
    );
    if (!newLicenseExpiry || newLicenseExpiry < minimumDate) {
      setLicenseMessage(`Choose an expiry date on or after ${minimumDate}.`);
      return;
    }

    const nextStatus = getLicenseStatus(extendLicenseTarget) === "Expired"
      ? extendLicenseTarget.activatedAt
        ? "Active"
        : "Pending Activation"
      : extendLicenseTarget.status;
    const saved = await updateLicenseRecord(
      extendLicenseTarget,
      (current) => ({
        ...current,
        expiresAt: newLicenseExpiry,
        status: nextStatus,
      }),
      `License validity extended through ${newLicenseExpiry}.`
    );
    if (saved) setExtendLicenseTarget(null);
  };

  const changeLicenseStatus = async (license, status) => {
    const actionLabel = status === "Active"
      ? (license.status === "Pending Activation" ? "Activate" : "Reactivate")
      : status === "Suspended"
        ? "Suspend"
        : status === "Terminated"
          ? "Terminate"
          : "Revoke";
    const confirmed = window.confirm(
      `${actionLabel} the license for ${license.company}?`
    );
    if (!confirmed) return;
    let suspensionReason = "";
    if (status === "Suspended") {
      suspensionReason = window.prompt(`Enter a suspension reason for ${license.company}:`);
      if (suspensionReason === null) return;
      if (!suspensionReason.trim()) {
        setLicenseMessage("A suspension reason is required.");
        return;
      }
    }
    updateLicenseRecord(
      license,
      (current) => ({
        ...current,
        status,
        ...(status === "Active"
          ? { activatedAt: current.activatedAt || todayISO() }
          : {}),
        ...(status === "Suspended"
          ? { suspensionReason: suspensionReason.trim() }
          : {}),
      }),
      `License status updated to ${status}.`
    );
  };

  const runLicenseAction = (action, license) => {
    setOpenLicenseMenu(null);
    if (action === "view") {
      const tenant = tenants.find((item) => item.id === license.tenantId);
      if (tenant) openTenantDetails(tenant, "License Management");
    } else if (action === "activate") {
      changeLicenseStatus(license, "Active");
    } else if (action === "copy") {
      copyLicenseKey(license);
    } else if (action === "download") {
      downloadLicenseDetails(license);
    } else if (action === "regenerate") {
      regenerateLicense(license);
    } else if (action === "extend") {
      extendLicense(license);
    } else if (action === "suspend") {
      changeLicenseStatus(license, "Suspended");
    } else if (action === "terminate") {
      changeLicenseStatus(license, "Terminated");
    } else if (action === "revoke") {
      changeLicenseStatus(license, "Revoked");
    }
  };

  const toggleLicenseMenu = (event, license, menuHeight = 250) => {
    if (openLicenseMenu?.licenseId === license.tenantId) {
      setOpenLicenseMenu(null);
      return;
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    const width = 248;
    const topBelow = bounds.bottom + 5;
    const top = topBelow + menuHeight <= window.innerHeight - 8
      ? topBelow
      : Math.max(8, bounds.top - menuHeight - 5);
    setOpenLicenseMenu({
      licenseId: license.tenantId,
      top,
      left: Math.max(8, Math.min(bounds.right - width, window.innerWidth - width - 8)),
    });
  };

  const validateCompanyActivation = (license) => {
    const tenant = tenants.find((item) => item.id === license.tenantId);
    if (!tenant || license.company !== tenant.name) {
      return { valid: false, message: "License key does not match a valid tenant record." };
    }

    const keyOwner = licenses.find(
      (item) => String(item.key || "").toUpperCase() === String(license.key || "").toUpperCase()
    );
    if (!keyOwner || keyOwner.tenantId !== tenant.id) {
      return { valid: false, message: "License key does not match this tenant." };
    }

    const validation = validateLicenseKey(license.key, licenses, tenants);
    if (!validation.valid) return validation;

    const missingFields = [
      ["name", "company name"],
      ["contact", "contact person"],
      ["email", "contact email"],
      ["phone", "phone number"],
      ["location", "company location"],
    ].filter(([field]) => !String(tenant[field] || "").trim());
    if (missingFields.length) {
      return {
        valid: false,
        message: `Required company information is missing: ${missingFields.map(([, label]) => label).join(", ")}.`,
      };
    }

    return { valid: true, license, tenant };
  };

  const openActivationReview = (license) => {
    setActivationReview(license);
    setLicenseMessage("");
  };

  const approveAndActivateCompany = () => {
    if (!activationReview) return;
    const result = validateCompanyActivation(activationReview);
    if (!result.valid) {
      setLicenseMessage(result.message);
      return;
    }

    const activatedAt = todayISO();
    const nextLicenses = licenses.map((item) =>
      item.tenantId === activationReview.tenantId
        ? { ...item, status: "Active", activatedAt }
        : item
    );
    const nextTenants = tenants.map((tenant) =>
      tenant.id === activationReview.tenantId
        ? {
          ...tenant,
          status: "Active",
          activatedAt,
          enabledModules: activationReview.modules || tenant.enabledModules || [],
          permissions: Array.isArray(tenant.permissions)
            ? tenant.permissions.filter((module) =>
              (activationReview.modules || tenant.enabledModules || []).includes(module)
            )
            : activationReview.modules || tenant.enabledModules || [],
        }
        : tenant
    );

    try {
      saveTenantRecords(nextTenants);
      saveLicenseRecords(nextLicenses);
    } catch {
      try {
        saveTenantRecords(tenants);
        saveLicenseRecords(licenses);
      } catch {
        setLicenseMessage("Activation could not be saved or rolled back in browser storage.");
        return;
      }
      setLicenseMessage("Activation could not be saved in browser storage.");
      return;
    }

    setTenants(nextTenants);
    setLicenses(nextLicenses);
    recordActivationEvent(
      activationReview.company,
      "Company activated",
      "License was validated, approved and activated."
    );
    setActivationReview(null);
    setLicenseMessage(`${activationReview.company} was approved and activated.`);
  };

  const rejectActivationApplication = (license) => {
    const reason = window.prompt(`Enter a rejection reason for ${license.company}:`);
    if (reason === null) return;
    if (!reason.trim()) {
      setLicenseMessage("A rejection reason is required.");
      return;
    }
    const confirmed = window.confirm(
      `Reject ${license.company}'s application with this reason?\n\n${reason.trim()}`
    );
    if (!confirmed) return;

    const nextTenants = tenants.map((tenant) =>
      tenant.id === license.tenantId
        ? { ...tenant, status: "Rejected", rejectionReason: reason.trim() }
        : tenant
    );
    try {
      saveTenantRecords(nextTenants);
    } catch {
      setLicenseMessage("The rejection could not be saved in browser storage.");
      return false;
    }
    setTenants(nextTenants);
    recordActivationEvent(license.company, "Application rejected", reason.trim());
    setLicenseMessage(`${license.company} was rejected: ${reason.trim()}`);
    return true;
  };

  const reopenRejectedApplication = (license) => {
    const restoredTenants = tenants.map((tenant) =>
      tenant.id === license.tenantId && tenant.status === "Rejected"
        ? { ...tenant, status: "Pending" }
        : tenant
    );
    const validation = validateLicenseKey(license.key, licenses, restoredTenants);
    if (!validation.valid) {
      setLicenseMessage(validation.message);
      return;
    }
    const confirmed = window.confirm(
      `Reopen ${license.company}'s application for review?`
    );
    if (!confirmed) return;

    const nextTenants = restoredTenants.map((tenant) =>
      tenant.id === license.tenantId
        ? { ...tenant, rejectionReason: "" }
        : tenant
    );
    try {
      saveTenantRecords(nextTenants);
    } catch {
      setLicenseMessage("The application could not be reopened in browser storage.");
      return;
    }
    setTenants(nextTenants);
    recordActivationEvent(
      license.company,
      "Application reopened",
      "Application returned to Pending Approval for review."
    );
    setLicenseMessage(`${license.company} was returned to Pending Approval.`);
  };

  const reactivateCompany = (license) => {
    const tenant = tenants.find((item) => item.id === license.tenantId);
    const confirmed = window.confirm(
      `Reactivate ${license.company}? The license and company record must pass validation.`
    );
    if (!confirmed) return;
    const restoredLicense = { ...license, status: "Active" };
    const restoredTenants = tenants.map((item) =>
      item.id === license.tenantId ? { ...item, status: "Active" } : item
    );
    const validation = validateLicenseKey(
      license.key,
      licenses.map((item) =>
        item.tenantId === license.tenantId ? restoredLicense : item
      ),
      restoredTenants
    );
    const missingFields = [
      ["name", "company name"],
      ["contact", "contact person"],
      ["email", "contact email"],
      ["phone", "phone number"],
      ["location", "company location"],
    ].filter(([field]) => !String(tenant?.[field] || "").trim());
    if ((!validation.valid && !validation.alreadyActivated) || missingFields.length) {
      setLicenseMessage(
        validation.message ||
        `Complete required information first: ${missingFields.map(([, label]) => label).join(", ")}.`
      );
      return;
    }

    const nextTenants = restoredTenants;
    const nextLicenses = licenses.map((item) =>
      item.tenantId === license.tenantId
        ? { ...item, status: "Active" }
        : item
    );
    try {
      saveTenantRecords(nextTenants);
      saveLicenseRecords(nextLicenses);
    } catch {
      try {
        saveTenantRecords(tenants);
        saveLicenseRecords(licenses);
      } catch {
        setLicenseMessage("Company reactivation could not be saved or rolled back in browser storage.");
        return;
      }
      setLicenseMessage("Company reactivation could not be saved in browser storage.");
      return;
    }
    setTenants(nextTenants);
    setLicenses(nextLicenses);
    recordActivationEvent(license.company, "Company reactivated", "Suspension cleared by Super Admin.");
    setLicenseMessage(`${license.company} was reactivated.`);
  };

  const resolveActivationIssue = (license, tenant) => {
    if (!tenant) {
      setLicenseMessage("The company record for this license could not be found.");
      return;
    }

    const reason = getActivationAttentionReason(license, tenant, licenses);
    const status = getLicenseStatus(license);
    if (reason.startsWith("Required company information is missing:")) {
      handleEdit(tenant);
    } else if (tenant.status === "Rejected") {
      reopenRejectedApplication(license);
    } else if (status === "Revoked" || reason.toLowerCase().includes("license key")) {
      regenerateLicense(license);
    } else if (tenant.status === "Suspended" || status === "Suspended") {
      reactivateCompany(license);
    } else if (status === "Expired") {
      openLicenseExtension(license);
    } else {
      openActivationReview(license);
    }
  };

  const runActivationAction = (action, license, tenant) => {
    setOpenLicenseMenu(null);
    if (action === "view") {
      if (tenant) openTenantDetails(tenant, "Company Activation");
    } else if (action === "copy") {
      copyLicenseKey(license);
    } else if (action === "review-activation" || action === "review-suspension" ||
      action === "review-expiry" || action === "review-attention") {
      if (tenant) openTenantDetails(tenant, "Company Activation");
    } else if (action === "review-application") {
      openActivationReview(license);
    } else if (action === "reactivate") {
      reactivateCompany(license);
    } else if (action === "extend") {
      openLicenseExtension(license);
    } else if (action === "regenerate") {
      regenerateLicense(license);
    } else if (action === "resolve") {
      resolveActivationIssue(license, tenant);
    }
  };

  const filteredLicenses = useMemo(() => licenses.filter((license) => {
    const status = getLicenseStatus(license);
    const query = licenseSearch.trim().toLowerCase();
    const tenant = tenants.find((item) => item.id === license.tenantId);
    const matchesText = !query ||
      [license.tenantId, license.company, license.key, license.plan, tenant?.email]
        .join(" ")
        .toLowerCase()
        .includes(query);
    const matchesStatus = licenseStatusFilter === "All" ||
      (licenseStatusFilter === "Awaiting Activation"
        ? !license.activatedAt && ["Pending Activation", "Active"].includes(status)
        : status === licenseStatusFilter);
    return matchesText && matchesStatus;
  }), [licenses, tenants, licenseSearch, licenseStatusFilter]);

  const resetLicenseFilters = () => {
    setLicenseSearch("");
    setLicenseStatusFilter("All");
  };

  const filteredActivations = useMemo(() => licenses.filter((license) => {
    const status = getLicenseStatus(license);
    const tenant = tenants.find((item) => item.id === license.tenantId);
    const query = activationSearch.trim().toLowerCase();
    const matchesText = !query ||
      [license.tenantId, license.company, tenant?.email, license.plan]
        .join(" ")
        .toLowerCase()
        .includes(query);
    const activationState = getCompanyActivationState(license, tenant, licenses);
    const matchesStatus = activationStatusFilter === "All" ||
      activationStatusFilter === status ||
      activationStatusFilter === activationState;
    const matchesPlan = activationPlanFilter === "All" ||
      license.plan === activationPlanFilter;
    const matchesKpi = activationKpiFilter === "All" ||
      activationKpiFilter === activationState;
    return matchesText && matchesStatus && matchesPlan && matchesKpi;
  }), [
    licenses,
    tenants,
    activationSearch,
    activationStatusFilter,
    activationPlanFilter,
    activationKpiFilter,
  ]);

  const handleActivationKpiClick = (filter) => {
    setActivationKpiFilter(filter);
    setActivationStatusFilter("All");
    setActivationPlanFilter("All");
    setActivationSearch("");
  };

  const resetActivationFilters = () => {
    setActivationSearch("");
    setActivationStatusFilter("All");
    setActivationPlanFilter("All");
    setActivationKpiFilter("All");
  };

  const getTableDescription = () => {
    if (statusFilter !== "All") {
      return `${statusFilter} organizations`;
    }

    return "View and manage all platform tenants";
  };
  const activationReviewValidation = activationReview
    ? validateCompanyActivation(activationReview)
    : null;
  const extensionMinimumDate = extendLicenseTarget
    ? addDaysISO(
      extendLicenseTarget.expiresAt > todayISO()
        ? extendLicenseTarget.expiresAt
        : todayISO(),
      1
    )
    : "";

  return (
    <div className="tenant-page">
      <div className="tenant-heading">
        <div>
          <p>
            Manage organizations registered on your HRMS platform.
          </p>
        </div>

        <button
          type="button"
          className="tenant-add-btn"
          onClick={openAddModal}
        >
          <Plus size={18} />
          Add New Tenant
        </button>
      </div>

      <nav className="tenant-pill-nav" role="tablist" aria-label="Tenant Management navigation">
        {pillOptions.map((pill) => {
          const Icon = pill.icon;
          const viewForPill = {
            Tenants: "tenants",
            Branches: "branches",
            "License Management": "licenses",
          }[pill.value];
          const isActive = viewMode === viewForPill;

          return (
            <button
              type="button"
              role="tab"
              key={pill.value}
              className={`tenant-pill sa-pill-kpi ${isActive ? "active" : ""}`}
              onClick={() => handlePillClick(pill.value)}
              aria-selected={isActive}
            >
              <Icon size={17} />
              <span>{pill.label}</span>

              {pill.value === "Branches" && (
                <span className="tenant-pill-count">
                  {branchCompanies.reduce((total, tenant) => total + tenant.branchCount, 0)}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {viewMode === "branches" && (
        <section className="tenant-branches-layout" aria-label="Branches">
          <aside className="tenant-branch-companies">
            <div className="tenant-branch-panel-heading">
              <div><span>COMPANIES</span><h2>Branches</h2></div>
              <strong>{branchCompanies.length}</strong>
            </div>
            <div className="tenant-branch-search">
              <Search size={17} />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search companies..." />
            </div>
            <div className="tenant-branch-company-list">
              {branchCompanies.filter((tenant) => [tenant.name, tenant.id].join(" ").toLowerCase().includes(search.toLowerCase())).map((tenant) => (
                <button type="button" key={tenant.id} className={`tenant-branch-company ${selectedBranchCompany?.id === tenant.id ? "selected" : ""}`} onClick={() => { setSelectedBranchTenantId(tenant.id); setBranchDetailTab("Branches"); }}>
                  <span className="tenant-branch-company-icon"><Building2 size={17} /></span>
                  <span className="tenant-branch-company-copy"><strong>{tenant.name}</strong><small>{tenant.id}</small><span><i className={`tenant-branch-status-dot ${String(tenant.branchStatus).toLowerCase().replaceAll(" ", "-")}`} />{tenant.branchStatus} · {tenant.branchCount} {tenant.branchCount === 1 ? "branch" : "branches"}</span></span>
                </button>
              ))}
              {!branchCompanies.filter((tenant) => [tenant.name, tenant.id].join(" ").toLowerCase().includes(search.toLowerCase())).length && <p className="tenant-branch-empty">No companies match your search.</p>}
            </div>
          </aside>

          <div className="tenant-branch-details">
            {selectedBranchCompany ? (
              <>
                <div className="tenant-branch-company-header">
                  <div><span>SELECTED COMPANY</span><h2>{selectedBranchCompany.name}</h2><p>{selectedBranchCompany.id} · {selectedBranchCompany.branchStatus}</p></div>
                  <div className="tenant-branch-header-actions"><button type="button" className="tenant-secondary-btn" onClick={() => handleEdit(selectedBranchCompany)}><Building2 size={15} /> Edit Company</button><button type="button" className="tenant-submit-btn" onClick={() => openBranchDialog("create")}><Plus size={15} /> Add Branch</button></div>
                </div>
                <div className="tenant-branch-summary"><div><span>Tenant ID</span><strong>{selectedBranchCompany.id}</strong></div><div><span>Status</span><strong>{selectedBranchCompany.branchStatus}</strong></div><div><span>Total branches</span><strong>{selectedBranchCompany.branchCount}</strong></div><div><span>Admin</span><strong>{selectedBranchCompany.contact || "Not available"}</strong></div></div>
                <div className="tenant-branch-tabs" role="tablist">
                  {["Branches", "Admin Details", "Tenant Details"].map((tab) => <button type="button" role="tab" aria-selected={branchDetailTab === tab} className={branchDetailTab === tab ? "active" : ""} key={tab} onClick={() => setBranchDetailTab(tab)}>{tab}</button>)}
                </div>
                {branchDetailTab === "Branches" && <>
                  <div className="tenant-branch-toolbar"><div className="tenant-search"><Search size={17} /><input value={branchSearch} onChange={(event) => setBranchSearch(event.target.value)} placeholder="Search branches..." /></div><div className="tenant-filter"><Filter size={16} /><select value={branchStatusFilter} onChange={(event) => setBranchStatusFilter(event.target.value)}><option>All</option><option>Active</option><option>Inactive</option><option>Pending</option></select></div><select className="tenant-branch-sort" value={branchSort} onChange={(event) => setBranchSort(event.target.value)} aria-label="Sort branches"><option value="name">Sort by name</option><option value="code">Sort by code</option><option value="employees">Sort by employees</option></select></div>
                  <div className="tenant-table-wrapper"><table className="tenant-table tenant-branch-table"><thead><tr><th>S.No</th><th>Branch Name</th><th>Branch Code</th><th>Location</th><th>Branch Manager</th><th>Employees</th><th>Status</th><th>Actions</th></tr></thead><tbody>{visibleBranches.map((branch, index) => <tr key={branch.id || `${branch.code}-${index}`}><td>{(branchPage - 1) * branchPageSize + index + 1}</td><td><strong>{branch.name || "Unnamed branch"}</strong><small>{branch.address || "Address not available"}</small></td><td>{branch.code || "Not available"}</td><td>{branch.city || branch.location || "Not available"}</td><td>{branch.manager || "Not assigned"}</td><td>{Number(branch.employees || 0).toLocaleString("en-IN")}</td><td><span className={`tenant-status ${String(branch.status || "Active").toLowerCase()}`}><span />{branch.status || "Active"}</span></td><td><div className="tenant-action-wrap"><button type="button" className="tenant-action-btn" onClick={() => setOpenBranchMenu(openBranchMenu === branch.id ? null : branch.id)} aria-label={`Actions for ${branch.name}`}><MoreVertical size={17} /></button>{openBranchMenu === branch.id && <div className="tenant-action-menu"><button type="button" onClick={() => openBranchDialog("view", branch)}><Eye size={15} /> View Details</button><button type="button" onClick={() => openBranchDialog("edit", branch)}><Building2 size={15} /> Edit Branch</button><button type="button" onClick={() => deleteBranch(branch)}><Ban size={15} /> Delete Branch</button></div>}</div></td></tr>)}{!visibleBranches.length && <tr><td colSpan="8" className="tenant-empty"><GitBranch size={25} /><strong>No branch records available</strong><span>There are no branch records for this company in the available data source.</span></td></tr>}</tbody></table></div>
                  {branchPageCount > 1 && <div className="tenant-branch-pagination"><button type="button" className="tenant-reset-btn" disabled={branchPage === 1} onClick={() => setBranchPage((page) => page - 1)}>Previous</button><span>Page {branchPage} of {branchPageCount}</span><button type="button" className="tenant-reset-btn" disabled={branchPage === branchPageCount} onClick={() => setBranchPage((page) => page + 1)}>Next</button></div>}
                </>}
                {branchDetailTab === "Admin Details" && <div className="tenant-branch-info-grid"><div><span>Admin name</span><strong>{selectedBranchCompany.contact || "Not available"}</strong></div><div><span>Email</span><strong>{selectedBranchCompany.email || "Not available"}</strong></div><div><span>Phone</span><strong>{selectedBranchCompany.phone || "Not available"}</strong></div><div><span>Designation</span><strong>{selectedBranchCompany.adminDesignation || "Tenant Admin"}</strong></div></div>}
                {branchDetailTab === "Tenant Details" && <div className="tenant-branch-info-grid"><div><span>Tenant ID</span><strong>{selectedBranchCompany.id}</strong></div><div><span>Organization ID</span><strong>{selectedBranchCompany.organizationId || "Not available"}</strong></div><div><span>Domain</span><strong>{selectedBranchCompany.domain || "Not available"}</strong></div><div><span>Plan</span><strong>{selectedBranchCompany.plan || "Not subscribed"}</strong></div></div>}
              </>
            ) : <div className="tenant-branch-empty tenant-branch-empty-large"><GitBranch size={28} /><strong>No companies available</strong><span>Tenant records are required before branches can be displayed.</span></div>}
          </div>
        </section>
      )}

      {branchDialog && (
        <div className="tenant-modal-overlay" onClick={() => setBranchDialog(null)}>
          <div className="tenant-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="tenant-modal-header"><div><span>BRANCH MANAGEMENT</span><h2>{branchDialog.mode === "create" ? "Add Branch" : branchDialog.mode === "edit" ? "Edit Branch" : "Branch Details"}</h2><p>{selectedBranchCompany?.name} · {selectedBranchCompany?.id}</p></div><button type="button" className="tenant-modal-close" onClick={() => setBranchDialog(null)} aria-label="Close branch dialog"><X size={20} /></button></div>
            <form onSubmit={saveBranch}><div className="tenant-form-grid"><label>Branch Name *<input name="name" value={branchForm.name} onChange={handleBranchFormChange} disabled={branchDialog.mode === "view"} required /></label><label>Branch Code *<input name="code" value={branchForm.code} onChange={handleBranchFormChange} disabled={branchDialog.mode === "view"} required /></label><label>Location / City *<input name="city" value={branchForm.city} onChange={handleBranchFormChange} disabled={branchDialog.mode === "view"} required /></label><label>Branch Manager<input name="manager" value={branchForm.manager} onChange={handleBranchFormChange} disabled={branchDialog.mode === "view"} /></label><label className="tenant-form-full">Complete Address *<textarea name="address" value={branchForm.address} onChange={handleBranchFormChange} disabled={branchDialog.mode === "view"} rows="3" required /></label><label>Contact Email<input type="email" name="email" value={branchForm.email} onChange={handleBranchFormChange} disabled={branchDialog.mode === "view"} /></label><label>Contact Phone<input name="phone" value={branchForm.phone} onChange={handleBranchFormChange} disabled={branchDialog.mode === "view"} inputMode="tel" /></label><label>Employees<input type="number" min="0" name="employees" value={branchForm.employees} onChange={handleBranchFormChange} disabled={branchDialog.mode === "view"} /></label><label>Branch Status<select name="status" value={branchForm.status} onChange={handleBranchFormChange} disabled={branchDialog.mode === "view"}><option>Active</option><option>Inactive</option><option>Pending</option></select></label></div>{branchError && <p className="tenant-form-error" role="alert">{branchError}</p>}<div className="tenant-modal-footer"><button type="button" className="tenant-cancel-btn" onClick={() => setBranchDialog(null)}>Close</button>{branchDialog.mode !== "view" && <button type="submit" className="tenant-submit-btn"><CheckCircle2 size={15} /> Save Changes</button>}</div></form>
          </div>
        </div>
      )}

      {viewMode === "tenants" && (
        <>
          <section className="tenant-table-section">
            <div className="tenant-table-header">
              <div>
                <h2>Registered Organizations</h2>
                <p>{getTableDescription()}</p>
              </div>

              <span className="tenant-count">
                {filteredTenants.length} Organizations
              </span>
            </div>

            <div className="tenant-toolbar">
              <div className="tenant-search">
                <Search size={18} />
                <input
                  type="text"
                  placeholder="Search by name, ID, contact..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />

                {search && (
                  <button
                    type="button"
                    className="tenant-search-clear"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              <div className="tenant-filter">
                <Filter size={17} />
                <select
                  value={statusFilter}
                  onChange={(event) =>
                    handleStatusChange(event.target.value)
                  }
                  aria-label="Filter by status"
                >
                  <option value="All">All Status</option>
                  <option value="Active">Active</option>
                  <option value="Pending">Pending</option>
                  <option value="Suspended">Suspended</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>

              <button
                type="button"
                className="tenant-reset-btn"
                onClick={clearFilters}
              >
                Reset
              </button>
            </div>

            <div className="tenant-table-wrapper">
              <table className="tenant-table">
                <thead>
                  <tr>
                    <th>Tenant Name</th>
                    <th>Tenant ID</th>
                    <th>Admin Details</th>
                    <th>Branch Count</th>
                    <th>Subscription Plan</th>
                    <th>Status</th>
                    <th>Created Date</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredTenants.map((tenant) => {
                    const tenantLicense = licenses.find((license) => license.tenantId === tenant.id);
                    const subscription = subscriptions.find((item) =>
                      item.tenantId === tenant.id || item.organizationId === tenant.organizationId
                    );
                    const subscriptionStatus = getTenantSubscriptionStatus(tenant, subscription);
                    const selectedDashboards = getTenantSelectedDashboardNames(tenant, tenantLicense);
                    const licenseStatus = getEffectiveTenantStatus(tenant);
                    return (
                      <tr key={tenant.id}>
                        <td>
                          <div className="tenant-org">
                            <div className="tenant-org-icon">
                              <Building2 size={19} />
                            </div>
                            <div>
                              <strong>{tenant.name}</strong>
                            </div>
                          </div>
                        </td>

                        <td>{tenant.id}</td>

                        <td>
                          <div className="tenant-contact">
                            <strong>{tenant.contact}</strong>
                            <span>{tenant.email}</span>
                          </div>
                        </td>

                        <td>{getBranchesForTenant(tenant).length}</td>

                        {false && <td>
                          <span className={`tenant-license-status ${licenseStatus.toLowerCase().replaceAll(" ", "-")}`}>
                            {licenseStatus}
                          </span>
                          {tenantLicense?.key && (
                            <span className="tenant-license-key-preview">
                              {tenantLicense.key.replace(/.(?=.{4})/g, "•")}
                            </span>
                          )}
                        </td>}

                        {false && <td>
                          <span className={`tenant-status ${subscriptionStatus.toLowerCase().replaceAll(" ", "-")}`}>
                            <span />
                            {subscriptionStatus}
                          </span>
                        </td>}

                        <td>
                          <span className={`tenant-plan ${tenant.plan ? tenant.plan.toLowerCase() : "not-subscribed"}`}>
                            {tenant.plan || "Not Subscribed"}
                          </span>
                        </td>

                        {false && <td className="tenant-dashboard-summary">
                          {selectedDashboards.length ? selectedDashboards.join(", ") : "None"}
                        </td>}

                        {false && <td>
                          {tenantLicense?.expiresAt || tenant.licenseExpiryDate || "Not set"}
                        </td>}

                        <td>
                          <span
                            className={`tenant-status ${getEffectiveTenantStatus(tenant, tenantLicense).toLowerCase().replaceAll(" ", "-")}`}
                          >
                            <span />
                            {getEffectiveTenantStatus(tenant, tenantLicense)}
                          </span>
                        </td>

                        <td>{tenant.date || "Not set"}</td>

                        <td>
                          <div className="tenant-action-wrap">
                            <button
                              type="button"
                              className="tenant-action-btn"
                              onClick={() => openTenantDetails(tenant)}
                              title="View details"
                              aria-label={`View ${tenant.name}`}
                            >
                              <Eye size={17} />
                            </button>
                            <button
                              type="button"
                              className="tenant-action-btn"
                              onClick={() => handleEdit(tenant)}
                              title="Edit tenant"
                              aria-label={`Edit ${tenant.name}`}
                            >
                              <Pencil size={17} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {filteredTenants.length === 0 && (
                    <tr>
                      <td colSpan="11" className="tenant-empty">
                        <Building2 size={25} />
                        <strong>No organizations found</strong>
                        <span>
                          Try changing your search or filter selections.
                        </span>
                        <button type="button" onClick={clearFilters}>
                          Clear all filters
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {viewMode === "licenses" && (
        <>
          <div className="tenant-stats-grid sa-main-kpi-grid">
            {licenseStats.map((stat) => {
              const Icon = stat.icon;
              const isSelected = licenseStatusFilter === stat.filter;
              return (
                <button
                  type="button"
                  key={stat.label}
                  className={`tenant-stat-card sa-main-kpi-card ${isSelected ? "selected" : ""}`}
                  onClick={() => {
                    setLicenseStatusFilter(stat.filter);
                    setLicenseSearch("");
                  }}
                  aria-pressed={isSelected}
                >
                  <div className="tenant-stat-content">
                    <div className="sa-kpi-heading">
                      <span>{stat.label}</span>
                      <div className={`tenant-stat-icon ${stat.color}`}>
                        <Icon size={18} />
                      </div>
                    </div>
                    <h2>{stat.value.toLocaleString("en-IN")}</h2>
                  </div>
                </button>
              );
            })}
          </div>
          <section className="tenant-table-section tenant-license-management">
            <div className="tenant-table-header">
              <div>
                <h2>Tenant Licenses</h2>
                <p>Issue, activate, extend, suspend, or revoke company licenses.</p>
              </div>
              <span className="tenant-count">{filteredLicenses.length} Licenses</span>
            </div>
            <div className="tenant-toolbar">
              <div className="tenant-search">
                <Search size={18} />
                <input
                  type="search"
                  value={licenseSearch}
                  onChange={(event) => setLicenseSearch(event.target.value)}
                  placeholder="Search tenant, company, or key..."
                />
              </div>
              <div className="tenant-filter">
                <Filter size={17} />
                <select
                  value={licenseStatusFilter}
                  onChange={(event) => setLicenseStatusFilter(event.target.value)}
                  aria-label="Filter licenses by status"
                >
                  <option>All</option>
                  {["Awaiting Activation", "Active", "Expired", "Suspended", "Terminated", "Revoked"].map((status) => (
                    <option key={status}>{status}</option>
                  ))}
                </select>
              </div>
              <button type="button" className="tenant-reset-btn" onClick={resetLicenseFilters}>Reset</button>
            </div>
            {licenseMessage && <p className="tenant-license-message tenant-license-global-message" role="status">{licenseMessage}</p>}
            <div className="tenant-table-wrapper">
              <table className="tenant-table tenant-license-table">
                <thead>
                  <tr>
                    <th>Tenant ID</th>
                    <th>Company</th>
                    <th>License Key</th>
                    <th>Plan</th>
                    <th>Issue Date</th>
                    <th>Expiry Date</th>
                    <th>Activation</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLicenses.map((license) => {
                    const status = getLicenseStatus(license);
                    return (
                      <tr key={license.tenantId}>
                        <td><strong>{license.tenantId}</strong></td>
                        <td>{license.company}</td>
                        <td><code>{license.key}</code></td>
                        <td>{license.plan || "Not Subscribed"}</td>
                        <td>{license.issueDate}</td>
                        <td>{license.expiresAt}</td>
                        <td>{license.activatedAt ? "Activated" : "Not activated"}</td>
                        <td><span className={`tenant-license-status ${status.toLowerCase().replaceAll(" ", "-")}`}>{status}</span></td>
                        <td>
                          <div className="tenant-license-row-actions">
                            <button
                              type="button"
                              className="tenant-license-menu-trigger"
                              onClick={(event) => toggleLicenseMenu(event, license)}
                              aria-label={`License actions for ${license.company}`}
                              aria-expanded={openLicenseMenu?.licenseId === license.tenantId}
                              title="License actions"
                            >
                              <MoreVertical size={18} />
                            </button>
                          </div>
                          {openLicenseMenu?.licenseId === license.tenantId &&
                            createPortal(
                              <div
                                className="tenant-license-menu"
                                role="menu"
                                aria-label={`${license.company} license actions`}
                                style={{
                                  position: "fixed",
                                  top: openLicenseMenu.top,
                                  left: openLicenseMenu.left,
                                }}
                              >
                                <button type="button" role="menuitem" onClick={() => runLicenseAction("view", license)}>
                                  <Eye size={15} /> View License Details
                                </button>
                                <div className="tenant-license-menu-separator" />
                                {!["Revoked", "Terminated"].includes(status) && (
                                  <>
                                    {["Pending Activation", "Suspended"].includes(status) && (
                                      <button type="button" role="menuitem" onClick={() => runLicenseAction("activate", license)}>
                                        <PlayCircle size={15} /> {status === "Pending Activation" ? "Activate License" : "Reactivate License"}
                                      </button>
                                    )}
                                    <button type="button" role="menuitem" onClick={() => runLicenseAction("regenerate", license)}>
                                      <RefreshCw size={15} /> Regenerate License
                                    </button>
                                    <button type="button" role="menuitem" onClick={() => runLicenseAction("extend", license)}>
                                      <CalendarDays size={15} /> Extend License
                                    </button>
                                    <div className="tenant-license-menu-separator" />
                                  </>
                                )}
                                {status === "Terminated" ? (
                                  <button type="button" role="menuitem" className="danger" onClick={() => runLicenseAction("revoke", license)}>
                                    <Ban size={15} /> Revoke License
                                  </button>
                                ) : !["Revoked", "Terminated"].includes(status) && (
                                  <>
                                    <button type="button" role="menuitem" className="danger" onClick={() => runLicenseAction("suspend", license)}>
                                      <PauseCircle size={15} /> Suspend License
                                    </button>
                                    <button type="button" role="menuitem" className="danger" onClick={() => runLicenseAction("terminate", license)}>
                                      <ShieldCheck size={15} /> Terminate License
                                    </button>
                                  </>
                                )}
                              </div>,
                              document.querySelector(".mod-superadmin") || document.body
                            )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredLicenses.length === 0 && (
                    <tr><td colSpan="9" className="tenant-empty">No licenses match the selected filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {viewMode === "activation" && (
        <>
          <div className="tenant-stats-grid sa-main-kpi-grid">
            {activationStats.map((stat) => {
              const Icon = stat.icon;
              const isSelected = activationKpiFilter === stat.filter;
              return (
                <button
                  type="button"
                  key={stat.label}
                  className={`tenant-stat-card sa-main-kpi-card ${isSelected ? "selected" : ""}`}
                  onClick={() => handleActivationKpiClick(stat.filter)}
                  aria-pressed={isSelected}
                >
                  <div className="tenant-stat-content">
                    <div className="sa-kpi-heading">
                      <span>{stat.label}</span>
                      <div className={`tenant-stat-icon ${stat.color}`}>
                        <Icon size={18} />
                      </div>
                    </div>
                    <h2>{stat.value.toLocaleString("en-IN")}</h2>
                  </div>
                </button>
              );
            })}
          </div>

          <section className="tenant-table-section tenant-license-management">
            <div className="tenant-table-header">
              <div>
                <h2>Company Activation Management</h2>
                <p>Review company activation status and manage tenant access keys.</p>
              </div>
              <span className="tenant-count">{filteredActivations.length} Companies</span>
            </div>
            <div className="tenant-toolbar">
              <div className="tenant-search">
                <Search size={18} />
                <input
                  type="search"
                  value={activationSearch}
                  onChange={(event) => setActivationSearch(event.target.value)}
                  placeholder="Search company, tenant, or email..."
                  aria-label="Search company activations"
                />
              </div>
              <div className="tenant-filter">
                <Filter size={17} />
                <select
                  value={activationStatusFilter}
                  onChange={(event) => {
                    setActivationStatusFilter(event.target.value);
                    setActivationKpiFilter("All");
                  }}
                  aria-label="Filter company activations by status"
                >
                  <option value="All">All Activation Statuses</option>
                  <option value="Activated">Activated</option>
                  <option value="Awaiting Activation">Awaiting Activation</option>
                  <option value="Needs Attention">Needs Attention</option>
                  {["Expired", "Suspended", "Terminated", "Revoked"].map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>
              <div className="tenant-filter">
                <Filter size={17} />
                <select
                  value={activationPlanFilter}
                  onChange={(event) => setActivationPlanFilter(event.target.value)}
                  aria-label="Filter company activations by plan"
                >
                  <option value="All">All Plans</option>
                  {["Starter", "Professional", "Enterprise"].map((plan) => (
                    <option key={plan} value={plan}>{plan}</option>
                  ))}
                </select>
              </div>
              <button type="button" className="tenant-reset-btn" onClick={resetActivationFilters}>Reset</button>
            </div>
            {licenseMessage && <p className="tenant-license-message tenant-license-global-message" role="status">{licenseMessage}</p>}
            <div className="tenant-table-wrapper">
              <table className="tenant-table tenant-license-table tenant-activation-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Tenant ID</th>
                    <th>Plan</th>
                    <th>License Key</th>
                    <th>Activation</th>
                    <th>Attention Reason</th>
                    <th>Issue Date</th>
                    <th>Company Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredActivations.map((license) => {
                    const tenant = tenants.find((item) => item.id === license.tenantId);
                    const activationState = getCompanyActivationState(license, tenant, licenses);
                    const issue = getActivationAttentionReason(license, tenant, licenses) ||
                      (!license.activatedAt ? "License is not yet activated." : "—");
                    const actionGroups = getActivationActionGroups(license, tenant, licenses);
                    const seenActions = new Set();
                    const menuEntries = [];
                    actionGroups.forEach((group) => {
                      const uniqueGroup = group.filter((entry) => {
                        if (seenActions.has(entry.id)) return false;
                        seenActions.add(entry.id);
                        return true;
                      });
                      if (uniqueGroup.length) {
                        if (menuEntries.length) {
                          menuEntries.push({
                            id: `separator-${menuEntries.length}`,
                            separator: true,
                          });
                        }
                        menuEntries.push(...uniqueGroup);
                      }
                    });
                    const menuHeight =
                      menuEntries.filter((entry) => !entry.separator).length * 34 +
                      menuEntries.filter((entry) => entry.separator).length * 11 +
                      12;
                    return (
                      <tr key={license.tenantId}>
                        <td>
                          <div className="tenant-org">
                            <div className="tenant-org-icon"><Building2 size={19} /></div>
                            <div>
                              <strong>{license.company}</strong>
                              <span>{tenant?.email || "No email on file"}</span>
                            </div>
                          </div>
                        </td>
                        <td><strong>{license.tenantId}</strong></td>
                        <td>{license.plan || "Not Subscribed"}</td>
                        <td><code>{license.key.replace(/.(?=.{4})/g, "•")}</code></td>
                        <td>{activationState}</td>
                        <td className="tenant-activation-reason">{issue}</td>
                        <td>{license.issueDate || "—"}</td>
                        <td>
                          <span className={`tenant-license-status ${(tenant?.status || "Unknown").toLowerCase().replaceAll(" ", "-")}`}>
                            {tenant?.status || "Unknown"}
                          </span>
                        </td>
                        <td>
                          <div className="tenant-license-row-actions">
                            <button
                              type="button"
                              className="tenant-license-menu-trigger"
                              onClick={(event) => toggleLicenseMenu(
                                event,
                                license,
                                menuHeight
                              )}
                              aria-label={`Company actions for ${license.company}`}
                              aria-haspopup="menu"
                              aria-expanded={openLicenseMenu?.licenseId === license.tenantId}
                              title="Company actions"
                            >
                              <MoreVertical size={18} />
                            </button>
                          </div>
                          {openLicenseMenu?.licenseId === license.tenantId &&
                            createPortal(
                              <div
                                className="tenant-license-menu"
                                role="menu"
                                aria-label={`${license.company} activation actions`}
                                style={{
                                  position: "fixed",
                                  top: openLicenseMenu.top,
                                  left: openLicenseMenu.left,
                                }}
                              >
                                {menuEntries.map((entry) => entry.separator ? (
                                  <div
                                    key={entry.id}
                                    className="tenant-license-menu-separator"
                                  />
                                ) : (
                                  <button
                                    key={entry.id}
                                    type="button"
                                    role="menuitem"
                                    className={entry.danger ? "danger" : ""}
                                    onClick={() => runActivationAction(entry.id, license, tenant)}
                                  >
                                    <entry.icon size={15} />
                                    {entry.label}
                                  </button>
                                ))}
                              </div>,
                              document.querySelector(".mod-superadmin") || document.body
                            )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredActivations.length === 0 && (
                    <tr><td colSpan="9" className="tenant-empty">No company activations match the selected filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
          <section className="tenant-table-section tenant-activation-history">
            <div className="tenant-table-header">
              <div>
                <h2>Activation Activity</h2>
                <p>Recent approval and company activation decisions.</p>
              </div>
            </div>
            {activationHistory.length ? activationHistory.slice(0, 5).map((entry) => (
              <div className="tenant-activation-history-row" key={entry.id}>
                <strong>{entry.action}</strong>
                <span>{entry.company} — {entry.details}</span>
                <time dateTime={entry.timestamp}>{new Date(entry.timestamp).toLocaleString("en-IN")}</time>
              </div>
            )) : <p className="tenant-license-message">No activation activity recorded.</p>}
          </section>
        </>
      )}

      {showModal && (
        <div
          className="tenant-modal-overlay"
          onClick={closeAddModal}
        >
          <div
            className="tenant-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="tenant-modal-header">
              <div>
                <span>{licenseGenerationTarget ? "LICENSE GENERATION" : "ORGANIZATION REGISTRATION"}</span>
                <h2>{licenseGenerationTarget ? "Generate License Key" : "Add New Tenant"}</h2>
                <p>
                  {licenseGenerationTarget
                    ? `Issue a license for ${licenseGenerationTarget.name} (${licenseGenerationTarget.id}).`
                    : "Create the company record and issue its unique license key."}
                </p>
              </div>

              <button
                type="button"
                onClick={closeAddModal}
                className="tenant-modal-close"
                aria-label="Close modal"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={licenseGenerationTarget ? handleGenerateLicense : handleAddTenant}>
              <div className="tenant-form-grid">
                {!licenseGenerationTarget && <h3 className="tenant-form-section-heading tenant-form-full">Organization Information</h3>}
                <label>
                  Company Name *
                  <input
                    name="name"
                    value={form.name}
                    onChange={handleFormChange}
                    placeholder="Enter company name"
                    readOnly={Boolean(licenseGenerationTarget)}
                    required
                  />
                </label>

                {!licenseGenerationTarget && <>
                  <label>
                    Organization Domain
                    <input name="domain" value={form.domain} onChange={handleFormChange} placeholder="company.example.com" />
                  </label>
                  <label>
                    Organization Status
                    <select name="status" value={form.status} onChange={handleFormChange}>
                      <option>Pending</option>
                      <option>Active</option>
                      <option>Suspended</option>
                    </select>
                  </label>
                  <label>
                    Subscription Plan *
                    <select name="planName" value={form.planName} onChange={handleFormChange} required>
                      <option value="">Select a plan</option>
                      {plans.filter((plan) => plan.status !== "Inactive").map((plan) => <option key={plan.id} value={plan.name}>{plan.name}</option>)}
                    </select>
                  </label>
                  <label>
                    Organization Tagline
                    <input name="tagline" value={form.tagline} onChange={handleFormChange} placeholder="Short organization description" />
                  </label>
                </>}

                {!licenseGenerationTarget && <label>
                  Contact Person *
                  <input
                    name="contact"
                    value={form.contact}
                    onChange={handleFormChange}
                    placeholder="Enter contact person"
                    required
                  />
                </label>}

                {!licenseGenerationTarget && <label>
                  Contact Email *
                  <input
                    type="email"
                    name="email"
                    value={form.email}
                    onChange={handleFormChange}
                    placeholder="organization@example.com"
                    required
                  />
                </label>}

                {!licenseGenerationTarget && <label>
                  Phone Number
                  <input
                    name="phone"
                    value={form.phone}
                    onChange={handleFormChange}
                    placeholder="Enter phone number"
                  />
                </label>}

                {!licenseGenerationTarget && <label>
                  Location
                  <input
                    name="location"
                    value={form.location}
                    onChange={handleFormChange}
                    placeholder="City / Location"
                  />
                </label>}

                {!licenseGenerationTarget && <label className="tenant-form-full">
                  Company Address *
                  <input
                    name="address"
                    value={form.address}
                    onChange={handleFormChange}
                    placeholder="Street, city, state, postal code"
                    required
                  />
                </label>}

                {!licenseGenerationTarget && <>
                  <h3 className="tenant-form-section-heading tenant-form-full">Tenant Admin Information</h3>
                  <label>
                    Admin Name *
                    <input name="adminName" value={form.adminName} onChange={handleFormChange} required />
                  </label>
                  <label>
                    Admin Email Address *
                    <input type="email" name="adminEmail" value={form.adminEmail} onChange={handleFormChange} required />
                  </label>
                  <label>
                    Admin Phone Number
                    <input name="adminPhone" value={form.adminPhone} onChange={handleFormChange} inputMode="tel" />
                  </label>
                  <label>
                    Designation
                    <input name="adminDesignation" value={form.adminDesignation} onChange={handleFormChange} />
                  </label>
                  <label>
                    Account Status
                    <select name="adminStatus" value={form.adminStatus} onChange={handleFormChange}>
                      <option>Active</option>
                      <option>Inactive</option>
                    </select>
                  </label>
                  <label className="tenant-password-field">
                    Initial Admin Password *
                    <span className="tenant-password-control">
                      <input type={showInitialPassword ? "text" : "password"} name="initialAdminPassword" value={form.initialAdminPassword} onChange={handleFormChange} placeholder="Create a strong password" autoComplete="new-password" required />
                      <button type="button" className="tenant-password-toggle" onClick={() => setShowInitialPassword((value) => !value)} aria-label={showInitialPassword ? "Hide initial admin password" : "Show initial admin password"}>
                        {showInitialPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </span>
                    {form.initialAdminPassword && <span className={`tenant-password-strength ${getPasswordStrength(form.initialAdminPassword).label.toLowerCase()}`}>Password strength: {getPasswordStrength(form.initialAdminPassword).label}</span>}
                  </label>
                  <label className="tenant-password-field">
                    Confirm Password *
                    <span className="tenant-password-control">
                      <input type={showConfirmPassword ? "text" : "password"} name="confirmAdminPassword" value={form.confirmAdminPassword} onChange={handleFormChange} placeholder="Re-enter the password" autoComplete="new-password" required />
                      <button type="button" className="tenant-password-toggle" onClick={() => setShowConfirmPassword((value) => !value)} aria-label={showConfirmPassword ? "Hide confirmation password" : "Show confirmation password"}>
                        {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </span>
                  </label>
                </>}

                {licenseGenerationTarget && (
                  <label className="tenant-form-full">
                    Subscription Plan *
                    <select
                      name="planName"
                      value={form.planName}
                      onChange={handleFormChange}
                      required
                    >
                      <option value="">Select a plan</option>
                      {plans
                        .filter((plan) => plan.status !== "Inactive")
                        .map((plan) => (
                          <option key={plan.id} value={plan.name}>
                            {plan.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}

                {!licenseGenerationTarget && <h3 className="tenant-form-section-heading tenant-form-full">License Information</h3>}
                <label>
                  License Validity (months) *
                  <input
                    type="number"
                    name="validityMonths"
                    min="1"
                    max="120"
                    value={form.validityMonths}
                    onChange={handleFormChange}
                    required
                  />
                </label>
                <label>
                  License Start Date *
                  <input
                    type="date"
                    name="licenseStartDate"
                    value={form.licenseStartDate}
                    onChange={handleFormChange}
                    required
                  />
                </label>
                <label>
                  License Expiry Date
                  <input
                    type="date"
                    name="licenseExpiryDate"
                    value={form.licenseExpiryDate}
                    readOnly
                  />
                </label>

                {!licenseGenerationTarget && <label>
                  License Status
                  <input value="Pending Activation" readOnly />
                </label>}

                <div className="tenant-form-full tenant-license-key-field">
                  <label htmlFor="new-tenant-license-key">License Key *</label>
                  <div className="tenant-license-key-controls">
                    <input
                      id="new-tenant-license-key"
                      type="text"
                      value={form.licenseKey}
                      readOnly
                      aria-label="Generated license key"
                    />
                    <button
                      type="button"
                      className="tenant-license-key-action"
                      onClick={licenseGenerationTarget
                      ? handleGenerateLicense
                      : generateFormLicenseKey}
                      disabled={Boolean(form.licenseKey) || isGeneratingLicense}
                    >
                      <RefreshCw size={14} />
                      {isGeneratingLicense ? "Generating..." : "Generate License Key"}
                    </button>
                    <button
                      type="button"
                      className="tenant-license-key-action"
                      onClick={copyFormLicenseKey}
                      disabled={!form.licenseKey || isGeneratingLicense}
                    >
                      <Copy size={14} />
                      Copy License Key
                    </button>
                  </div>
                  {licenseFormMessage && (
                    <p className="tenant-license-message" role="status">
                      {licenseFormMessage}
                    </p>
                  )}
                </div>

                {generatedLicenseDetails && (
                  <div className="tenant-form-full tenant-generated-license-details">
                    <h3>Generated License Details</h3>
                    <div className="tenant-details-grid">
                      <div>
                        <Building2 size={17} />
                        <span>Company Name</span>
                        <strong>{generatedLicenseDetails.company}</strong>
                      </div>
                      <div>
                        <Layers3 size={17} />
                        <span>Tenant ID</span>
                        <strong>{generatedLicenseDetails.tenantId}</strong>
                      </div>
                      <div>
                        <Building2 size={17} />
                        <span>Organization ID</span>
                        <strong>{generatedLicenseDetails.organizationId}</strong>
                      </div>
                      <div>
                        <KeyRound size={17} />
                        <span>License ID</span>
                        <strong>{generatedLicenseDetails.id}</strong>
                      </div>
                      <div>
                        <ShieldCheck size={17} />
                        <span>Subscription Plan</span>
                        <strong>{generatedLicenseDetails.plan}</strong>
                      </div>
                      <div>
                        <CheckCircle2 size={17} />
                        <span>License Status</span>
                        <strong>{getLicenseStatus(generatedLicenseDetails)}</strong>
                      </div>
                      <div>
                        <CalendarDays size={17} />
                        <span>Issue Date</span>
                        <strong>{generatedLicenseDetails.issueDate}</strong>
                      </div>
                      <div>
                        <CalendarDays size={17} />
                        <span>Expiry Date</span>
                        <strong>{generatedLicenseDetails.expiresAt}</strong>
                      </div>
                    </div>
                  </div>
                )}

              </div>

              <div className="tenant-modal-footer">
                <button
                  type="button"
                  className="tenant-cancel-btn"
                  onClick={closeAddModal}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="tenant-submit-btn"
                  disabled={licenseGenerationTarget
                    ? isGeneratingLicense || Boolean(form.licenseKey)
                    : !form.licenseKey}
                >
                  <KeyRound size={17} />
                  {isGeneratingLicense
                    ? "Generating..."
                    : licenseGenerationTarget && !form.licenseKey
                      ? "Generate License Key"
                      : licenseGenerationTarget
                        ? "License Generated"
                        : "Create Tenant & Generate License"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingTenant && (
        <div
          className="tenant-modal-overlay"
          onClick={() => setEditingTenant(null)}
        >
          <div
            className="tenant-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-company-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="tenant-modal-header">
              <div>
                <span>COMPANY INFORMATION</span>
                <h2 id="edit-company-title">Edit Company Details</h2>
                <p>{editingTenant.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTenant(null)}
                className="tenant-modal-close"
                aria-label="Close company details form"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={saveCompanyDetails}>
              <div className="tenant-form-grid">
                <h3 className="tenant-form-section-heading tenant-form-full">Organization Information</h3>
                <label>
                  Company Name *
                  <input
                    name="name"
                    value={companyEditForm.name || ""}
                    onChange={handleCompanyEditChange}
                    required
                  />
                </label>
                <label>
                  Organization Domain
                  <input
                    name="domain"
                    value={companyEditForm.domain || ""}
                    onChange={handleCompanyEditChange}
                    placeholder="company.example.com"
                  />
                </label>
                <label>
                  Organization Status
                  <select
                    name="status"
                    value={companyEditForm.status || "Active"}
                    onChange={handleCompanyEditChange}
                  >
                    <option>Active</option>
                    <option>Inactive</option>
                    <option>Pending</option>
                    <option>Suspended</option>
                    <option>Rejected</option>
                  </select>
                </label>
                <label>
                  Subscription Plan
                  <select
                    name="planName"
                    value={companyEditForm.planName || "Enterprise"}
                    onChange={handleCompanyEditChange}
                  >
                    {plans.filter((plan) => plan.status !== "Inactive").map((plan) => (
                      <option key={plan.id || plan.name} value={plan.name}>{plan.name}</option>
                    ))}
                    {!plans.some((plan) => plan.name === companyEditForm.planName) && (
                      <option value={companyEditForm.planName || "Enterprise"}>
                        {companyEditForm.planName || "Enterprise"}
                      </option>
                    )}
                  </select>
                </label>
                <label className="tenant-form-full">
                  Organization Tagline
                  <input
                    name="tagline"
                    value={companyEditForm.tagline || ""}
                    onChange={handleCompanyEditChange}
                    placeholder="Short organization description"
                  />
                </label>
                <label>
                  Phone Number
                  <input
                    name="phone"
                    value={companyEditForm.phone || ""}
                    onChange={handleCompanyEditChange}
                  />
                </label>
                <label>
                  Company Location
                  <input
                    name="location"
                    value={companyEditForm.location || ""}
                    onChange={handleCompanyEditChange}
                  />
                </label>
                <label className="tenant-form-full">
                  Company Address
                  <input
                    name="address"
                    value={companyEditForm.address || ""}
                    onChange={handleCompanyEditChange}
                  />
                </label>
                <h3 className="tenant-form-section-heading tenant-form-full">Tenant Admin Information</h3>
                <label>
                  Admin Name *
                  <input name="adminName" value={companyEditForm.adminName || ""} onChange={handleCompanyEditChange} required />
                </label>
                <label>
                  Admin Email Address *
                  <input type="email" name="adminEmail" value={companyEditForm.adminEmail || ""} onChange={handleCompanyEditChange} required />
                </label>
                <label>
                  Admin Phone Number
                  <input name="adminPhone" value={companyEditForm.adminPhone || ""} onChange={handleCompanyEditChange} inputMode="tel" />
                </label>
                <label>
                  Designation
                  <input name="adminDesignation" value={companyEditForm.adminDesignation || ""} onChange={handleCompanyEditChange} />
                </label>
                <label>
                  Account Status
                  <select name="adminStatus" value={companyEditForm.adminStatus || "Active"} onChange={handleCompanyEditChange}>
                    <option>Active</option>
                    <option>Inactive</option>
                  </select>
                </label>
                <p className="tenant-form-hint tenant-form-full">Role, tenant relationships and passwords are not editable here.</p>
                <h3 className="tenant-form-section-heading tenant-form-full">License Information</h3>
                <label>
                  License Validity (Months)
                  <input value={companyEditForm.validityMonths || "Not available"} readOnly />
                </label>
                <label>
                  License Start Date
                  <input type="date" value={companyEditForm.licenseStartDate || ""} readOnly />
                </label>
                <label>
                  License Expiry Date
                  <input type="date" value={companyEditForm.licenseExpiryDate || ""} readOnly />
                </label>
                <label>
                  License Key
                  <input value={companyEditForm.licenseKey || "Not issued"} readOnly />
                </label>
                <label>
                  License Status
                  <input value={companyEditForm.licenseStatus || "Not Issued"} readOnly />
                </label>
                <h3 className="tenant-form-section-heading tenant-form-full">Created Date</h3>
                <label>
                  Created Date
                  <input type="date" name="createdAt" value={companyEditForm.createdAt || ""} onChange={handleCompanyEditChange} />
                </label>
              </div>
              {companyEditError && (
                <p className="tenant-form-error" role="alert">
                  {companyEditError}
                </p>
              )}
              <div className="tenant-modal-footer">
                <button
                  type="button"
                  className="tenant-cancel-btn"
                  onClick={() => setEditingTenant(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="tenant-submit-btn" disabled={isSavingCompany}>
                  <CheckCircle2 size={15} /> {isSavingCompany ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedTenant && (
        <div
          className="tenant-modal-overlay"
          onClick={() => setSelectedTenant(null)}
        >
          <div
            className="tenant-modal tenant-details-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="tenant-modal-header">
              <div>
                <span>TENANT INFORMATION</span>
                <h2>{selectedTenant.name}</h2>
                <p>{selectedTenant.id}</p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTenant(null)}
                className="tenant-modal-close"
                aria-label="Close details"
              >
                <X size={20} />
              </button>
            </div>

            <div className="tenant-details-grid">
              <div>
                <Building2 size={17} />
                <span>Company Name</span>
                <strong>{selectedTenant.name || "Not provided"}</strong>
              </div>

              <div>
                <KeyRound size={17} />
                <span>Tenant ID</span>
                <strong>{selectedTenant.id || "Not provided"}</strong>
              </div>

              <div>
                <Building2 size={17} />
                <span>Organization Domain</span>
                <strong>{selectedTenant.domain || "Not provided"}</strong>
              </div>

              <div>
                <Layers3 size={17} />
                <span>Organization Status</span>
                <strong>{normalizeOrganizationStatus(selectedTenant.organizationStatus || selectedTenant.status)}</strong>
              </div>

              <div>
                <Phone size={17} />
                <span>Phone</span>
                <strong>{selectedTenant.phone || "Not provided"}</strong>
              </div>

              <div>
                <Building2 size={17} />
                <span>Admin Name</span>
                <strong>{selectedTenant.contact || "Not provided"}</strong>
              </div>

              <div>
                <Mail size={17} />
                <span>Admin Email</span>
                <strong>{selectedTenant.email || "Not provided"}</strong>
              </div>

              <div>
                <MapPin size={17} />
                <span>Location</span>
                <strong>{selectedTenant.location || "Not provided"}</strong>
              </div>

              <div>
                <ShieldCheck size={17} />
                <span>License Status</span>
                <strong>{getLicenseStatus(selectedLicense)}</strong>
              </div>

              <div>
                <Layers3 size={17} />
                <span>Subscription Status</span>
                <strong>{getTenantSubscriptionStatus(selectedTenant, selectedSubscription)}</strong>
              </div>

              <div>
                <Layers3 size={17} />
                <span>Selected Plan</span>
                <strong>{selectedTenant.plan || "Not provided"}</strong>
              </div>

              <div>
                <CalendarDays size={17} />
                <span>License Expiry Date</span>
                <strong>{selectedSubscription?.expiryDate || selectedLicense?.expiresAt || selectedTenant.licenseExpiryDate || "Not provided"}</strong>
              </div>
            </div>

            {selectedIsSuspended ? (
              <p className="tenant-activation-review-note attention" role="status">
                <strong>Suspension reason:</strong>{" "}
                {selectedTenant.suspensionReason ||
                  selectedLicense?.suspensionReason ||
                  "No suspension reason was recorded."}
              </p>
            ) : selectedActivationIssue ? (
              <p className="tenant-activation-review-note attention" role="status">
                <strong>Activation attention:</strong> {selectedActivationIssue}
              </p>
            ) : null}

            <section className="tenant-license-panel">
              <div className="tenant-license-heading">
                <div>
                  <span>COMPANY ACCESS</span>
                  <strong>License Key</strong>
                </div>
                {selectedLicense && (
                  <span
                    className={`tenant-license-status ${licenseDisplayStatus?.toLowerCase()}`}
                  >
                    {licenseDisplayStatus}
                  </span>
                )}
              </div>

              {selectedLicense ? (
                <>
                  <code className="tenant-license-value">
                    {selectedLicense.key}
                  </code>
                  <div className="tenant-details-grid tenant-license-details-grid">
                    <div>
                      <CalendarDays size={17} />
                      <span>License Status</span>
                      <strong>{licenseDisplayStatus || "Not provided"}</strong>
                    </div>
                    <div>
                      <CalendarDays size={17} />
                      <span>License Start Date</span>
                      <strong>{selectedLicense.startsAt || "Not provided"}</strong>
                    </div>
                    <div>
                      <CalendarDays size={17} />
                      <span>License Expiry Date</span>
                      <strong>{selectedLicense.expiresAt || "Not provided"}</strong>
                    </div>
                    <div>
                      <ShieldCheck size={17} />
                      <span>Activation Status</span>
                      <strong>{selectedLicense.activatedAt ? `Activated ${selectedLicense.activatedAt}` : "Not activated"}</strong>
                    </div>
                  </div>
                  <div className="tenant-license-actions">
                    <button type="button" onClick={() => downloadLicenseDetails(selectedLicense)}>
                      <Download size={14} />
                      Download details
                    </button>
                    {!["Revoked", "Terminated"].includes(selectedLicense.status) && (
                      <>
                        <button type="button" onClick={() => regenerateLicense(selectedLicense)}>
                          <RefreshCw size={14} />
                          Regenerate
                        </button>
                        <button type="button" onClick={() => extendLicense(selectedLicense)}>
                          <CalendarDays size={14} />
                          Extend 12 months
                        </button>
                      </>
                    )}
                    {["Suspended", "Pending Activation"].includes(selectedLicense.status) ? (
                      <button type="button" onClick={() => changeLicenseStatus(selectedLicense, "Active")}>
                        <PlayCircle size={14} />
                        {selectedLicense.status === "Pending Activation" ? "Activate" : "Reactivate"}
                      </button>
                    ) : null}
                    {!["Suspended", "Revoked", "Terminated"].includes(selectedLicense.status) && (
                      <button type="button" onClick={() => changeLicenseStatus(selectedLicense, "Suspended")}>
                        <PauseCircle size={14} />
                        Suspend
                      </button>
                    )}
                    {selectedLicense.status === "Terminated" ? (
                      <button type="button" onClick={() => changeLicenseStatus(selectedLicense, "Revoked")}>
                        <Ban size={14} />
                        Revoke
                      </button>
                    ) : !["Revoked", "Terminated"].includes(selectedLicense.status) && (
                      <button type="button" onClick={() => changeLicenseStatus(selectedLicense, "Terminated")}>
                        <ShieldCheck size={14} />
                        Terminate
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <p>No license has been generated for this tenant.</p>
              )}
              {licenseMessage && (
                <p className="tenant-license-message" role="status">
                  {licenseMessage}
                </p>
              )}
            </section>

          </div>
        </div>
      )}

      {extendLicenseTarget && (
        <div
          className="tenant-modal-overlay"
          onClick={() => setExtendLicenseTarget(null)}
        >
          <div
            className="tenant-modal tenant-license-extension-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="license-extension-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="tenant-modal-header">
              <div>
                <span>LICENSE MANAGEMENT</span>
                <h2 id="license-extension-title">Extend License</h2>
                <p>{extendLicenseTarget.company} · {extendLicenseTarget.tenantId}</p>
              </div>
              <button
                type="button"
                onClick={() => setExtendLicenseTarget(null)}
                className="tenant-modal-close"
                aria-label="Close license extension"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={saveLicenseExtension}>
              <div className="tenant-form-grid">
                <label>
                  Current Expiry Date
                  <input
                    type="date"
                    value={extendLicenseTarget.expiresAt || ""}
                    readOnly
                  />
                </label>
                <label>
                  New Expiry Date *
                  <input
                    type="date"
                    value={newLicenseExpiry}
                    min={extensionMinimumDate}
                    onChange={(event) => setNewLicenseExpiry(event.target.value)}
                    required
                  />
                </label>
              </div>
              {licenseMessage && (
                <p className="tenant-license-message" role="status">
                  {licenseMessage}
                </p>
              )}
              <div className="tenant-modal-footer">
                <button
                  type="button"
                  className="tenant-cancel-btn"
                  onClick={() => setExtendLicenseTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="tenant-submit-btn">
                  <CalendarDays size={15} /> Save New Expiry Date
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activationReview && (
        <div
          className="tenant-modal-overlay"
          onClick={() => setActivationReview(null)}
        >
          <div
            className="tenant-modal tenant-activation-review-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="activation-review-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="tenant-modal-header">
              <div>
                <span>COMPANY ACTIVATION REVIEW</span>
                <h2 id="activation-review-title">{activationReview.company}</h2>
                <p>{activationReview.tenantId} · {activationReview.plan || "Not Subscribed"}</p>
              </div>
              <button
                type="button"
                onClick={() => setActivationReview(null)}
                className="tenant-modal-close"
                aria-label="Close activation review"
              >
                <X size={20} />
              </button>
            </div>

            <div className="tenant-details-grid">
              <div>
                <Mail size={17} />
                <span>Email</span>
                <strong>{tenants.find((tenant) => tenant.id === activationReview.tenantId)?.email || "Not provided"}</strong>
              </div>
              <div>
                <Phone size={17} />
                <span>Phone</span>
                <strong>{tenants.find((tenant) => tenant.id === activationReview.tenantId)?.phone || "Not provided"}</strong>
              </div>
              <div>
                <KeyRound size={17} />
                <span>License Key</span>
                <strong>{activationReview.key}</strong>
              </div>
              <div>
                <CalendarDays size={17} />
                <span>Validity</span>
                <strong>{activationReview.startsAt} – {activationReview.expiresAt}</strong>
              </div>
              <div>
                <ShieldCheck size={17} />
                <span>License Status</span>
                <strong>{getLicenseStatus(activationReview)}</strong>
              </div>
              <div>
                <Building2 size={17} />
                <span>Company Status</span>
                <strong>{tenants.find((tenant) => tenant.id === activationReview.tenantId)?.status || "Unknown"}</strong>
              </div>
            </div>

            <p
              className={`tenant-activation-validation ${activationReviewValidation?.valid ? "valid" : "invalid"}`}
              role="status"
            >
              {activationReviewValidation?.valid
                ? "License, tenant association, dates, status and required company information are valid."
                : activationReviewValidation?.message}
            </p>

            <div className="tenant-modal-footer">
              <button
                type="button"
                className="tenant-cancel-btn"
                onClick={() => setActivationReview(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

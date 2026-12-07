import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { notifySaveSuccess } from "../../utils/saveNavigation";
import { employeeAccessApi, getStoredToken } from "../../../../api/client.js";
import { apiClient } from "../../../../api/index.js";
import { subscribeLiveSync } from "../../../../services/liveSync.js";
import { useAuth } from "../../../../auth/AuthContext.jsx";
import {
  readTenantRecords,
  resolveTenantId,
  TENANT_RECORDS_UPDATED_EVENT,
  TENANT_STORAGE_KEY,
} from "../../utils/licenseKeys";
import {
  PLATFORM_USERS_STORAGE_KEY,
  PLATFORM_USERS_UPDATED_EVENT,
  readPlatformUserRecords,
} from "../../utils/platformUserRecords";

import {
  Plus, Search, Pencil, Trash2, Eye, Power,
  Users, UserCheck, UserX, ShieldCheck,
  LayoutDashboard, List, History, Settings2,
  ArrowRight, Activity, Clock3, CalendarDays,
  X, Check, RotateCcw,
  ChevronLeft, ChevronRight, Ban,
  Download, Save, ClipboardCheck, AlertCircle,
  RefreshCw, MoreVertical
} from "lucide-react";

import "./PlatformUsers.css";
import { downloadAuthorizedCsv } from "../../utils/digitalSignature";

// ============================================================
// CONFIGURATION
// ============================================================

const USERS_KEY = PLATFORM_USERS_STORAGE_KEY;
const HISTORY_KEY = "superAdminPlatformUserActivity";
const LEGACY_HISTORY_KEY =
  "hrms.superadmin.platformusers.history.v1";
const ROLES_KEY = "hrms.superadmin.platformusers.roles.v1";
const EMPLOYEES_KEY = "hrms.superadmin.platformemployees.v1";
const ACCESS_RECORDS_KEY = "hrms.superadmin.employeeaccess.v1";
const ACCESS_REQUESTS_KEY = "hrms.superadmin.accessrequests.v1";

const PAGE_SIZE = 5;

const MODULES = [
  "Dashboard",
  "Platform Users",
  "Tenant Management",
  "Plan Management",
  "Billing Management",
  "Module Management",
  "Employee Management",
  "Payroll",
  "Attendance",
  "Leave Management",
  "Recruitment",
  "Performance",
  "Reports & Analytics",
  "Audit Logs",
  "Settings"
];

const DEFAULT_ROLES = [
  {
    name: "Platform Admin",
    description: "Full platform administration access.",
    permissions: [...MODULES]
  },
  {
    name: "Support",
    description: "Support and operational assistance.",
    permissions: [
      "Dashboard",
      "Platform Users",
      "Tenant Management",
      "Settings"
    ]
  },
  {
    name: "Manager",
    description: "Manage HRMS operations and reports.",
    permissions: [
      "Dashboard",
      "Employee Management",
      "Payroll",
      "Attendance",
      "Leave Management",
      "Recruitment",
      "Performance",
      "Reports & Analytics"
    ]
  },
  {
    name: "Auditor",
    description: "Review reports and audit activities.",
    permissions: [
      "Dashboard",
      "Reports & Analytics",
      "Audit Logs"
    ]
  }
];

const EMPTY_FORM = {
  name: "",
  email: "",
  mobile: "",
  role: "Platform Admin",
  status: "Active",
  organization: "Platform",
  tenantId: "",
  department: "",
  tenant: "All Tenants",
  permissions: null
};

const INITIAL_EMPLOYEES = [
  {
    id: "TM-1042",
    name: "Ananya Rao",
    work_email: "ananya.rao@example.com",
    department: "Finance",
    organization: "Mariner Technologies",
    designation: "Finance Manager",
    role: "EMPLOYEE",
    is_active: 1,
    accountStatus: "Active",
    joiningDate: "2021-04-12"
  },
  {
    id: "TM-1043",
    name: "Rohan Mehta",
    work_email: "rohan.mehta@example.com",
    department: "Engineering",
    organization: "Northstar Analytics",
    designation: "Senior Software Engineer",
    role: "EMPLOYEE",
    is_active: 1,
    accountStatus: "Active",
    joiningDate: "2020-09-07"
  },
  {
    id: "TM-1044",
    name: "Priya Nair",
    work_email: "priya.nair@example.com",
    department: "Human Resources",
    organization: "Cedarline Retail",
    designation: "HR Business Partner",
    role: "HR",
    is_active: 1,
    accountStatus: "Active",
    joiningDate: "2019-02-18"
  },
  {
    id: "TM-1045",
    name: "Vikram Desai",
    work_email: "vikram.desai@example.com",
    department: "Operations",
    organization: "Mariner Technologies",
    designation: "Operations Lead",
    role: "EMPLOYEE",
    is_active: 1,
    accountStatus: "Active",
    joiningDate: "2018-11-26"
  },
  {
    id: "TM-1046",
    name: "Kavya Iyer",
    work_email: "kavya.iyer@example.com",
    department: "Product",
    organization: "BluePeak Logistics",
    designation: "Product Designer",
    role: "EMPLOYEE",
    is_active: 0,
    accountStatus: "Terminated",
    joiningDate: "2022-01-10"
  },
  {
    id: "TM-1047",
    name: "Arjun Kapoor",
    work_email: "arjun.kapoor@example.com",
    department: "Sales",
    organization: "Mariner Technologies",
    designation: "Account Executive",
    role: "EMPLOYEE",
    is_active: 1,
    accountStatus: "Active",
    joiningDate: "2023-06-05"
  },
  {
    id: "TM-1048",
    name: "Nisha Kulkarni",
    work_email: "nisha.kulkarni@example.com",
    department: "Customer Support",
    organization: "Cedarline Retail",
    designation: "Support Specialist",
    role: "EMPLOYEE",
    is_active: 1,
    accountStatus: "Active",
    joiningDate: "2022-08-22"
  },
  {
    id: "TM-1049",
    name: "Farhan Ali",
    work_email: "farhan.ali@example.com",
    department: "Data",
    organization: "Northstar Analytics",
    designation: "Data Analyst",
    role: "EMPLOYEE",
    is_active: 1,
    accountStatus: "Active",
    joiningDate: "2020-03-16"
  }
];

const INITIAL_HISTORY = [
  {
    id: "ACT-2026-1201",
    action: "User Created",
    userName: "Ananya Rao",
    details: "Created a Platform Admin account",
    timestamp: "2026-12-01T10:30:00",
    ipAddress: "192.0.2.41",
    status: "Completed"
  },
  {
    id: "ACT-2026-1198",
    action: "User Activated",
    userName: "Vikram Desai",
    details: "Activated platform user account",
    timestamp: "2026-11-29T16:20:00",
    ipAddress: "192.0.2.42",
    status: "Completed"
  },
  {
    id: "ACT-2026-1194",
    action: "User Deactivated",
    userName: "Kavya Iyer",
    details: "Deactivated user account",
    timestamp: "2026-11-28T14:15:00",
    ipAddress: "192.0.2.43",
    status: "Completed"
  },
  {
    id: "ACT-2026-1189",
    action: "Password Reset",
    userName: "Rohan Mehta",
    details: "Password reset initiated",
    timestamp: "2026-11-26T10:15:00",
    ipAddress: "192.0.2.44",
    status: "Completed"
  },
  {
    id: "ACT-2026-1184",
    action: "User Updated",
    userName: "Ananya Rao",
    details: "Updated user profile information",
    timestamp: "2026-11-24T12:10:00",
    ipAddress: "192.0.2.41",
    status: "Completed"
  }
].map(item => ({
  ...item,
  performedBy: "Super Admin"
}));

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "users", label: "All Users", icon: List },
  { id: "history", label: "Activity History", icon: History },
  { id: "suspensions", label: "Suspension & Termination", icon: Ban },
  { id: "approvals", label: "Approval Requests", icon: ClipboardCheck }
];

const STATUS_OPTIONS = [
  "Active",
  "Inactive",
  "Suspended"
];

const ACCESS_STATUSES = [
  "SCHEDULED",
  "SUSPENDED",
  "TERMINATED",
  "EXPIRED",
  "CANCELLED",
  "REINSTATED",
  "REVERSED"
];

const INITIAL_ACCESS_RECORDS = [
  {
    id: "ACT-6001",
    employee_id: "TM-1044",
    employee_name: "Priya Nair",
    employee_role: "HR",
    department: "Human Resources",
    designation: "HR Business Partner",
    organization: "Cedarline Retail",
    action_type: "TEMPORARY_SUSPENSION",
    reason: "Pending Investigation",
    remarks: "Investigation review scheduled with HR.",
    start_date: "2026-11-20",
    end_date: "2026-12-20",
    effective_status: "SUSPENDED",
    cancellation_pending: true,
    created_by: "Ananya Rao",
    created_at: "2026-11-19T13:15:00"
  },
  {
    id: "ACT-6002",
    employee_id: "TM-1045",
    employee_name: "Vikram Desai",
    employee_role: "EMPLOYEE",
    department: "Operations",
    designation: "Operations Lead",
    organization: "Mariner Technologies",
    action_type: "TEMPORARY_SUSPENSION",
    reason: "Policy Violation",
    remarks: "Scheduled pending the final review meeting.",
    start_date: "2026-12-10",
    end_date: "2026-12-24",
    effective_status: "SCHEDULED",
    cancellation_pending: false,
    created_by: "Ananya Rao",
    created_at: "2026-12-01T09:10:00"
  },
  {
    id: "ACT-6003",
    employee_id: "TM-1046",
    employee_name: "Kavya Iyer",
    employee_role: "EMPLOYEE",
    department: "Product",
    designation: "Product Designer",
    organization: "BluePeak Logistics",
    action_type: "PERMANENT_TERMINATION",
    reason: "Management Decision",
    remarks: "Termination effective after review.",
    start_date: "2026-11-15",
    end_date: null,
    effective_status: "TERMINATED",
    cancellation_pending: true,
    created_by: "Ananya Rao",
    created_at: "2026-11-14T15:40:00"
  },
  {
    id: "ACT-6004",
    employee_id: "TM-1047",
    employee_name: "Arjun Kapoor",
    employee_role: "EMPLOYEE",
    department: "Sales",
    designation: "Account Executive",
    organization: "Mariner Technologies",
    action_type: "TEMPORARY_SUSPENSION",
    reason: "Unauthorized Absence",
    remarks: "Suspension period has ended.",
    start_date: "2026-09-01",
    end_date: "2026-09-30",
    effective_status: "EXPIRED",
    cancellation_pending: false,
    created_by: "Rohan Mehta",
    created_at: "2026-08-30T11:25:00"
  },
  {
    id: "ACT-6005",
    employee_id: "TM-1048",
    employee_name: "Nisha Kulkarni",
    employee_role: "EMPLOYEE",
    department: "Customer Support",
    designation: "Support Specialist",
    organization: "Cedarline Retail",
    action_type: "TEMPORARY_SUSPENSION",
    reason: "Disciplinary Action",
    remarks: "Suspension cancelled after review.",
    start_date: "2026-10-20",
    end_date: "2026-11-05",
    effective_status: "CANCELLED",
    cancellation_pending: false,
    created_by: "Ananya Rao",
    created_at: "2026-10-19T16:00:00"
  },
  {
    id: "ACT-6006",
    employee_id: "TM-1049",
    employee_name: "Farhan Ali",
    employee_role: "EMPLOYEE",
    department: "Data",
    designation: "Data Analyst",
    organization: "Northstar Analytics",
    action_type: "PERMANENT_TERMINATION",
    reason: "Security Violation",
    remarks: "Termination reversed after appeal review.",
    start_date: "2026-10-15",
    end_date: null,
    effective_status: "REVERSED",
    cancellation_pending: false,
    created_by: "Ananya Rao",
    created_at: "2026-10-14T14:35:00"
  }
];

const INITIAL_ACCESS_REQUESTS = [
  {
    id: "REQ-6001",
    action_id: "ACT-6001",
    employee_id: "TM-1044",
    employee_name: "Priya Nair",
    department: "Human Resources",
    request_type: "CANCELLATION",
    action_type: "TEMPORARY_SUSPENSION",
    reason: "Investigation review is complete and access can be restored.",
    requested_by: "TM-1042",
    requested_by_name: "Ananya Rao",
    created_at: "2026-12-02T09:05:00",
    approval_status: "PENDING",
    review_reason: ""
  },
  {
    id: "REQ-6002",
    action_id: "ACT-6003",
    employee_id: "TM-1046",
    employee_name: "Kavya Iyer",
    department: "Product",
    request_type: "TERMINATION_REVERSAL",
    action_type: "PERMANENT_TERMINATION",
    reason: "A successful appeal requests reinstatement.",
    requested_by: "TM-1043",
    requested_by_name: "Rohan Mehta",
    created_at: "2026-12-01T13:45:00",
    approval_status: "PENDING",
    review_reason: ""
  },
  {
    id: "REQ-6003",
    action_id: "ACT-6005",
    employee_id: "TM-1048",
    employee_name: "Nisha Kulkarni",
    department: "Customer Support",
    request_type: "CANCELLATION",
    action_type: "TEMPORARY_SUSPENSION",
    reason: "Corrective review completed.",
    requested_by: "TM-1042",
    requested_by_name: "Ananya Rao",
    created_at: "2026-11-03T10:20:00",
    approval_status: "APPROVED",
    review_reason: "Approved after HR review."
  },
  {
    id: "REQ-6004",
    action_id: "ACT-6004",
    employee_id: "TM-1047",
    employee_name: "Arjun Kapoor",
    department: "Sales",
    request_type: "CANCELLATION",
    action_type: "TEMPORARY_SUSPENSION",
    reason: "Request to close the suspension record.",
    requested_by: "TM-1043",
    requested_by_name: "Rohan Mehta",
    created_at: "2026-09-12T15:10:00",
    approval_status: "REJECTED",
    review_reason: "The action had already expired."
  }
];

const REASONS = [
  "Policy Violation",
  "Disciplinary Action",
  "Security Violation",
  "Unauthorized Absence",
  "Pending Investigation",
  "Management Decision",
  "Other"
];

// ============================================================
// UPDATED: CUSTOM REASON CONFIGURATION
// ============================================================

const CUSTOM_REASON_MAX_LENGTH = 500;

const EMPTY_ACCESS_FORM = {
  employeeId: "",
  confirmEmployeeId: "",
  actionType: "TEMPORARY_SUSPENSION",
  startDate: "",
  endDate: "",
  reason: "",
  customReason: "",
  remarks: ""
};

const textareaStyle = {
  width: "100%",
  minHeight: "90px",
  padding: "12px",
  resize: "vertical",
  border: "1px solid var(--line)",
  borderRadius: "9px",
  background: "var(--input-bg)",
  color: "var(--ink)",
  font: "inherit"
};

// ============================================================
// HELPERS
// ============================================================

function readStorage(key, fallback) {
  try {
    const saved = localStorage.getItem(key);

    if (!saved) return fallback;

    const parsed = JSON.parse(saved);

    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function readInitialRecords(key, fallback) {
  const saved = readStorage(key, null);

  if (saved === null || saved.length > 0) return saved || fallback;

  try {
    if (localStorage.getItem(`${key}.initialized`) === "true") {
      return saved;
    }

    localStorage.setItem(`${key}.initialized`, "true");
  } catch {
    return fallback;
  }

  return fallback;
}

function omitSeedRecords(records, seeds, signatureFields) {
  return records.filter((record) =>
    !seeds.some((seed) =>
      String(record.id) === String(seed.id) &&
      signatureFields.every((field) => record[field] === seed[field])
    )
  );
}

function normalizeUser(user, tenantRecords = []) {
  const safe = user && typeof user === "object" ? user : {};
  const tenantId = safe.tenantId ||
    resolveTenantId(safe.organization || safe.tenant, tenantRecords) ||
    "";
  const linkedTenant = tenantRecords.find((tenant) => tenant.id === tenantId);

  return {
    ...EMPTY_FORM,
    ...safe,
    id: safe.id ?? Date.now(),
    name: String(safe.name || "Unnamed User"),
    email: String(safe.email || ""),
    mobile: String(safe.mobile || ""),
    role: String(safe.role || "Support"),
    organization: String(linkedTenant?.name || safe.organization || "Platform"),
    tenantId,
    department: String(safe.department || ""),
    tenant: String(linkedTenant?.name || safe.tenant || "All Tenants"),
    status: STATUS_OPTIONS.includes(safe.status)
      ? safe.status
      : "Inactive",
    createdAt: safe.createdAt || null,
    lastLogin: safe.lastLogin || null,
    permissions: Array.isArray(safe.permissions)
      ? safe.permissions
      : null
  };
}

function readRoles() {
  const records = readStorage(ROLES_KEY, DEFAULT_ROLES);

  const valid = records
    .filter(role => role && typeof role.name === "string")
    .map(role => ({
      ...role,
      description: String(role.description || ""),
      permissions: Array.isArray(role.permissions)
        ? role.permissions
        : []
    }));

  return valid.length ? valid : DEFAULT_ROLES;
}

function readHistory() {
  const records = readInitialRecords(
    HISTORY_KEY,
    readInitialRecords(LEGACY_HISTORY_KEY, [])
  ).filter((item) => !String(item.id || "").startsWith("PU-DEMO-"));

  return omitSeedRecords(records, INITIAL_HISTORY, ["action", "userName"])
    .map(item => ({
    ...item,
    ipAddress: item.ipAddress || "127.0.0.1",
    status: item.status || "Completed",
    performedBy: item.performedBy || "Super Admin"
  }));
}

function mergeRecords(localRecords, remoteRecords) {
  const merged = new Map(
    localRecords.map(record => [
      String(record.backend_id || record.id),
      record
    ])
  );

  remoteRecords.forEach(record => {
    const id = String(record.id);
    const saved = merged.get(id);
    merged.set(id, saved?._localUpdatedAt
      ? { ...record, ...saved, backend_id: id }
      : { ...saved, ...record, backend_id: id });
  });

  return [...merged.values()];
}

function getEmployeeAccessState(employee, records) {
  const actions = records
    .filter(record => String(record.employee_id) === String(employee.id))
    .sort((left, right) =>
      new Date(right.created_at) - new Date(left.created_at)
    );
  const isActive = Number(employee.is_active) === 1 ||
    employee.is_active === true;
  const terminated = actions.find(
    action => action.effective_status === "TERMINATED"
  );
  const suspended = actions.find(
    action => action.effective_status === "SUSPENDED"
  );
  const scheduled = actions
    .filter(action => action.effective_status === "SCHEDULED")
    .sort((left, right) =>
      String(left.start_date).localeCompare(String(right.start_date))
    )[0];
  const currentAction = terminated ||
    (isActive ? suspended || scheduled : null);
  const accessStatus = terminated
    ? "TERMINATED"
    : !isActive
      ? "INACTIVE"
      : suspended
        ? "SUSPENDED"
        : scheduled
          ? "SCHEDULED"
          : "ACTIVE";

  return {
    currentAction,
    accessStatus,
    accountStatus: terminated
      ? "Terminated"
      : isActive
        ? "Active"
        : employee.accountStatus || "Inactive",
    suspensionDate: currentAction?.action_type === "TEMPORARY_SUSPENSION"
      ? currentAction.start_date
      : ""
  };
}

function formatDate(value) {
  if (!value) return "Not recorded";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not recorded";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatDateOnly(value) {
  if (!value) return "—";

  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });
}

function today() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map(part => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function displayLabel(value) {
  return String(value || "Unknown")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, letter => letter.toUpperCase());
}

function getApiRecords(response, resourceName) {
  if (!Array.isArray(response?.data)) {
    throw new Error(`The HRMS service returned an invalid ${resourceName} response.`);
  }

  return response.data;
}

function exportCSV(filename, headers, rows) {
  const csv = [headers, ...rows]
    .map(row =>
      row.map(value => {
        let text = String(value ?? "");

        // Prevent spreadsheet formula injection.
        if (/^[\s]*[=+\-@]/.test(text)) {
          text = "'" + text;
        }

        return `"${text.replace(/"/g, '""')}"`;
      }).join(",")
    ).join("\r\n");

  return downloadAuthorizedCsv(filename, csv);
}

// ============================================================
// REUSABLE COMPONENTS
// ============================================================

function StatusBadge({ status }) {
  const value = String(status || "Inactive").toUpperCase();

  let type = "inactive";

  if ([
    "ACTIVE",
    "APPROVED",
    "CANCELLED",
    "REINSTATED",
    "REVERSED",
    "EXPIRED"
  ].includes(value)) {
    type = "active";
  }

  if ([
    "SUSPENDED",
    "SCHEDULED",
    "PENDING"
  ].includes(value)) {
    type = "suspended";
  }

  return (
    <span className={`pu-status ${type}`}>
      <span className="pu-status-dot" />
      {displayLabel(status)}
    </span>
  );
}

function IconButton({
  icon: Icon,
  title,
  onClick,
  danger = false,
  disabled = false
}) {
  return (
    <button
      type="button"
      className={`pu-icon ${danger ? "danger" : ""}`}
      title={title}
      aria-label={title}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon size={16} />
    </button>
  );
}

function ActionDropdown({ actions, label = "Row actions" }) {
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const visibleActions = actions.filter(Boolean);

  function openMenu() {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const width = Math.min(224, window.innerWidth - 16);
    const height = visibleActions.length * 40 + 12;
    const below = rect.bottom + height + 8 <= window.innerHeight;
    const top = below
      ? rect.bottom + 5
      : Math.max(8, rect.top - height - 5);
    const left = Math.max(
      8,
      Math.min(rect.right - width, window.innerWidth - width - 8)
    );

    setPosition({ top, left, width });
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return undefined;

    const closeOnOutsideClick = event => {
      if (
        triggerRef.current?.contains(event.target) ||
        menuRef.current?.contains(event.target)
      ) {
        return;
      }

      setOpen(false);
    };

    const closeOnEscape = event => {
      if (event.key === "Escape") setOpen(false);
    };

    const closeOnViewportChange = () => setOpen(false);

    document.addEventListener("pointerdown", closeOnOutsideClick);
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeOnViewportChange);
    window.addEventListener("scroll", closeOnViewportChange, true);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeOnViewportChange);
      window.removeEventListener("scroll", closeOnViewportChange, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="pu-action-menu-trigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={event => {
          event.stopPropagation();
          if (open) setOpen(false);
          else openMenu();
        }}
      >
        <MoreVertical size={18} />
      </button>

      {open && position && createPortal(
        <div
          ref={menuRef}
          className="pu-action-menu"
          role="menu"
          aria-label={label}
          style={position}
          onClick={event => event.stopPropagation()}
        >
          {visibleActions.map(action => {
            const Icon = action.icon;

            return (
              <button
                key={action.label}
                type="button"
                role="menuitem"
                className={`pu-action-menu-item ${action.danger ? "danger" : ""}`}
                onClick={event => {
                  event.stopPropagation();
                  setOpen(false);
                  action.onSelect();
                }}
              >
                {Icon && <Icon size={15} />}
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
  type = "",
  subtitle,
  onClick
}) {
  const Tag = onClick ? "button" : "div";

  return (
    <Tag
      {...(onClick ? { type: "button", onClick } : {})}
      className={`pu-stat-card ${type}`}
    >
      <div className="sa-kpi-heading">
        <span>{title}</span>
        <div className="pu-stat-icon">
          <Icon size={18} />
        </div>
      </div>
      <strong>{value}</strong>
      <small>{subtitle}</small>
    </Tag>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
  wide = false
}) {
  useEffect(() => {
    const handler = event => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handler);

    return () => {
      window.removeEventListener("keydown", handler);
    };
  }, [onClose]);

  return (
    <div
      className="pu-overlay"
      onMouseDown={event => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`pu-modal ${wide ? "pu-modal-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="pu-modal-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>

          <IconButton
            icon={X}
            title="Close"
            onClick={onClose}
          />
        </div>

        {children}
      </div>
    </div>
  );
}

function EmptyState({ icon: Icon, title, description }) {
  return (
    <div className="pu-empty-state">
      <Icon size={28} />
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  );
}

function Pagination({ page, totalPages, setPage }) {
  return (
    <div className="pu-pagination">
      <span>Page {page} of {totalPages}</span>

      <div>
        <button
          type="button"
          disabled={page <= 1}
          aria-label="Previous page"
          onClick={() => setPage(Math.max(1, page - 1))}
        >
          <ChevronLeft size={17} />
        </button>

        <button
          type="button"
          disabled={page >= totalPages}
          aria-label="Next page"
          onClick={() =>
            setPage(Math.min(totalPages, page + 1))
          }
        >
          <ChevronRight size={17} />
        </button>
      </div>
    </div>
  );
}

// ============================================================
// EMPLOYEE SUSPENSION & APPROVAL MANAGEMENT
// Uses records returned by the HRMS backend.
// ============================================================

function EmployeeAccessManagement({ tab, onActivity, onViewHistory }) {
  const { user } = useAuth();

  const actorId = String(
    user?.employee_id ||
    user?.employeeId ||
    user?.id ||
    ""
  );

  const [records, setRecords] = useState(() =>
    omitSeedRecords(
      readInitialRecords(ACCESS_RECORDS_KEY, []),
      INITIAL_ACCESS_RECORDS,
      ["employee_id", "action_type"]
    )
  );
  const [requests, setRequests] = useState(() =>
    omitSeedRecords(
      readInitialRecords(ACCESS_REQUESTS_KEY, []),
      INITIAL_ACCESS_REQUESTS,
      ["action_id", "employee_id"]
    )
  );
  const [employees, setEmployees] = useState(() =>
    omitSeedRecords(
      readInitialRecords(EMPLOYEES_KEY, []),
      INITIAL_EMPLOYEES,
      ["work_email"]
    )
  );

  const [loading, setLoading] = useState(false);
  const [syncNotice, setSyncNotice] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [departmentFilter, setDepartmentFilter] = useState("ALL");
  const [organizationFilter, setOrganizationFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    ...EMPTY_ACCESS_FORM,
    startDate: today()
  });

  const [verified, setVerified] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  const [viewRecord, setViewRecord] = useState(null);
  const [viewRecordMode, setViewRecordMode] = useState("access");
  const [requestRecord, setRequestRecord] = useState(null);
  const [reviewRecord, setReviewRecord] = useState(null);

  const [requestReason, setRequestReason] = useState("");
  const [requestRemarks, setRequestRemarks] = useState("");
  const [reviewReason, setReviewReason] = useState("");
  const [decision, setDecision] = useState("APPROVED");

  const refresh = () => setRefreshKey(value => value + 1);

  useEffect(() => {
    try {
      localStorage.setItem(ACCESS_RECORDS_KEY, JSON.stringify(records));
      localStorage.setItem(ACCESS_REQUESTS_KEY, JSON.stringify(requests));
      localStorage.setItem(EMPLOYEES_KEY, JSON.stringify(employees));
      localStorage.setItem(`${ACCESS_RECORDS_KEY}.initialized`, "true");
      localStorage.setItem(`${ACCESS_REQUESTS_KEY}.initialized`, "true");
      localStorage.setItem(`${EMPLOYEES_KEY}.initialized`, "true");
    } catch (error) {
      console.warn("Could not save employee access records.", error);
      setSyncNotice("Browser storage is full; some recent changes may not persist.");
    }
  }, [records, requests, employees]);

  useEffect(() => {
    setSearch("");
    setRoleFilter("ALL");
    setStatusFilter("ALL");
    setTypeFilter("ALL");
    setDepartmentFilter("ALL");
    setOrganizationFilter("ALL");
    setPage(1);
  }, [tab]);

  // ----------------------------------------------------------
  // LOAD REAL BACKEND DATA
  // ----------------------------------------------------------

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoading(true);
      setSyncNotice("");

      try {
        const options = {
          signal: controller.signal
        };

        const [accessResult, employeesResult] = await Promise.allSettled([
          tab === "approvals"
            ? employeeAccessApi.getApprovalRequests({}, options)
            : employeeAccessApi.getSuspensions({}, options),
          employeeAccessApi.getEmployees(options)
        ]);

        if (!active) return;

        const syncIssues = [];

        if (accessResult.status === "fulfilled") {
          try {
            const accessRecords = getApiRecords(
              accessResult.value,
              tab === "approvals" ? "approval requests" : "employee access records"
            );

            if (accessRecords.length) {
              if (tab === "approvals") {
                setRequests(previous => mergeRecords(previous, accessRecords));
              } else {
                setRecords(previous => mergeRecords(previous, accessRecords));
              }
            }
          } catch (error) {
            syncIssues.push(error.message);
          }
        } else if (accessResult.reason?.name !== "AbortError") {
          syncIssues.push(accessResult.reason?.message);
        }

        if (employeesResult.status === "fulfilled") {
          try {
            const employeeRecords = getApiRecords(
              employeesResult.value,
              "employee directory"
            );

            if (employeeRecords.length) {
              setEmployees(previous => mergeRecords(previous, employeeRecords));
            }
          } catch (error) {
            syncIssues.push(error.message);
          }
        } else if (employeesResult.reason?.name !== "AbortError") {
          syncIssues.push(employeesResult.reason?.message);
        }

        if (active && syncIssues.length) {
          setSyncNotice("Saved records remain visible; live HRMS updates could not be loaded.");
        }
      } catch (error) {
        if (active && error.name !== "AbortError") {
          setSyncNotice("Saved records remain visible; live HRMS updates could not be loaded.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [refreshKey, tab]);

  const isApprovalTab = tab === "approvals";
  const isOverviewTab = tab === "overview";
  const employeeById = useMemo(
    () => new Map(employees.map(employee => [String(employee.id), employee])),
    [employees]
  );

  const getEmployeeDetails = record => {
    const employee = employeeById.get(
      String(record.employee_id ?? record.id)
    ) || record;
    return {
      name: record.employee_name || employee.name,
      email: record.employee_email || record.work_email || employee.work_email || employee.email,
      department: record.department || employee.department,
      designation: record.designation || employee.designation,
      organization: record.organization || record.organization_name ||
        employee.organization || employee.organization_name ||
        employee.company
    };
  };

  const filtered = useMemo(() => {
    const source = isOverviewTab
      ? employees
      : isApprovalTab
        ? requests
        : records;
    const term = search.trim().toLowerCase();

    if (isOverviewTab) {
      return employees
        .map(employee => {
          const accessState = getEmployeeAccessState(employee, records);
          const organization = getEmployeeDetails(employee).organization ||
            "Not provided";

          return {
            ...employee,
            accessStatus: accessState.accessStatus,
            accountStatus: accessState.accountStatus,
            accessRecord: accessState.currentAction,
            organizationName: organization,
            suspensionDate: accessState.suspensionDate
          };
        })
        .filter(employee => {
            const text = [
              employee.id,
              employee.name,
              employee.work_email,
              employee.department,
              employee.designation,
              employee.organizationName
            ].join(" ").toLowerCase();

          return (
              text.includes(term) &&
            (statusFilter === "ALL" ||
                employee.accessStatus === statusFilter ||
                employee.accountStatus?.toUpperCase() === statusFilter) &&
            (departmentFilter === "ALL" ||
              employee.department === departmentFilter) &&
            (organizationFilter === "ALL" ||
                employee.organizationName === organizationFilter)
          );
        });
    }

    return source.filter(item => {
      const status = isApprovalTab
        ? item.approval_status
        : item.effective_status;
      const employeeDetails = getEmployeeDetails(item);
      const text = [
        item.id,
        item.employee_id,
        item.employee_name,
        item.employee_role,
        item.department,
        item.designation,
        item.reason,
        item.request_type,
        item.action_type,
        item.organization,
        item.organization_name,
        item.employee_email,
        item.work_email,
        item.requested_by,
        employeeDetails.name,
        employeeDetails.email,
        employeeDetails.department,
        employeeDetails.designation,
        employeeDetails.organization
      ].join(" ").toLowerCase();

      return (
        text.includes(term) &&
        (statusFilter === "ALL" || status === statusFilter) &&
        (roleFilter === "ALL" ||
          item.employee_role === roleFilter) &&
        (typeFilter === "ALL" ||
          (isApprovalTab ? item.request_type : item.action_type) === typeFilter)
      );
    });
  }, [
    records,
    requests,
    employees,
    isApprovalTab,
    isOverviewTab,
    search,
    roleFilter,
    statusFilter,
    typeFilter,
    departmentFilter,
    organizationFilter
  ]);

  const departmentOptions = useMemo(
    () => [...new Set(employees.map(employee => employee.department).filter(Boolean))].sort(),
    [employees]
  );
  const organizationOptions = useMemo(
    () => [...new Set(employees.map(employee =>
      getEmployeeDetails(employee).organization || "Not provided"
    ))].sort(),
    [employees]
  );

  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE)
  );

  const currentPage = Math.min(page, totalPages);

  const paginated = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  // ----------------------------------------------------------
  // CREATE SUSPENSION / TERMINATION
  // ----------------------------------------------------------

  function openForm(employee = null) {
    setForm({
      ...EMPTY_ACCESS_FORM,
      employeeId: employee?.id ? String(employee.id) : "",
      startDate: today()
    });

    setVerified(null);
    setFormError("");
    setShowForm(true);
  }

  function closeForm() {
    if (busy) return;

    setShowForm(false);
    setFormError("");
    setVerified(null);
  }

  useEffect(() => {
    if (!showForm) {
      setVerifying(false);
      return;
    }

    const employeeId = form.employeeId.trim();

    setVerified(null);
    setFormError("");

    if (!employeeId) {
      setVerifying(false);
      return;
    }

    const savedEmployee = employees.find(
      employee => String(employee.id) === employeeId
    );

    if (savedEmployee) {
      const accessState = getEmployeeAccessState(savedEmployee, records);
      setVerified({
        employee: {
          id: String(savedEmployee.id),
          name: savedEmployee.name,
          role: savedEmployee.role || "EMPLOYEE",
          department: savedEmployee.department,
          designation: savedEmployee.designation
        },
        access: {
          status: accessState.accessStatus
        }
      });
      setVerifying(false);
      return;
    }

    const controller = new AbortController();

    setVerifying(true);

    const timer = setTimeout(async () => {
      try {
        const result =
          await employeeAccessApi.verifyEmployee(
            employeeId,
            { signal: controller.signal }
          );

        if (controller.signal.aborted) return;

        if (!result.employee?.id) {
          throw new Error("Employee ID not found.");
        }

        if (result.employee.id !== employeeId) {
          setForm(previous => ({
            ...previous,
            employeeId: result.employee.id,
            confirmEmployeeId: ""
          }));
          return;
        }

        setVerified(result);
        setFormError("");

      } catch (error) {
        if (controller.signal.aborted) return;

        setVerified(null);
        setFormError(
          error.message || "Unable to verify employee."
        );

      } finally {
        if (!controller.signal.aborted) {
          setVerifying(false);
        }
      }
    }, 500);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [showForm, form.employeeId, actorId, employees, records]);

  // ----------------------------------------------------------
  // UPDATED: REASON SELECTION
  // ----------------------------------------------------------

  function handleReasonChange(event) {
    const selectedReason = event.target.value;

    setForm(previous => ({
      ...previous,
      reason: selectedReason,
      customReason: ""
    }));

    setFormError("");
  }

  // ----------------------------------------------------------
  // UPDATED: CUSTOM REASON VALIDATION AND API SUBMISSION
  // ----------------------------------------------------------

  async function saveRestriction(event) {
    event.preventDefault();

    if (busy || verifying) return;

    setFormError("");

    if (
      !verified ||
      verified.employee.id !== form.employeeId.trim()
    ) {
      setFormError("Verify the Employee ID before proceeding.");
      return;
    }

    if (
      form.confirmEmployeeId.trim() !== verified.employee.id
    ) {
      setFormError("Employee ID confirmation does not match.");
      return;
    }

    if (
      !form.reason.trim() ||
      !REASONS.includes(form.reason)
    ) {
      setFormError("Select a valid reason.");
      return;
    }

    const isCustomReason = form.reason === "Other";
    const customReason = form.customReason.trim();

    if (isCustomReason && !customReason) {
      setFormError("Please specify the reason for this action.");
      return;
    }

    if (
      isCustomReason &&
      customReason.length > CUSTOM_REASON_MAX_LENGTH
    ) {
      setFormError(
        `Reason cannot exceed ${CUSTOM_REASON_MAX_LENGTH} characters.`
      );
      return;
    }

    if (!form.startDate || form.startDate < today()) {
      setFormError("Select today or a future start date.");
      return;
    }

    const permanent =
      form.actionType === "PERMANENT_TERMINATION";

    if (
      !permanent &&
      (!form.endDate || form.endDate < form.startDate)
    ) {
      setFormError("End date must be on or after start date.");
      return;
    }

    // Send the actual typed reason instead of the word "Other".
    const finalReason = isCustomReason
      ? customReason
      : form.reason.trim();

    const {
      customReason: ignoredCustomReason,
      ...accessForm
    } = form;

    const payload = {
      ...accessForm,
      reason: finalReason,
      remarks: form.remarks.trim()
    };

    const confirmed = window.confirm(
      `${permanent ? "Terminate" : "Suspend"} ` +
      `${verified.employee.name} (${verified.employee.id})?\n` +
      `Effective from: ${form.startDate}\n` +
      `${permanent ? "" : `End date: ${form.endDate}\n`}` +
      `Reason: ${finalReason}`
    );

    if (!confirmed) return;

    const activeRecordExists = records.some(record =>
      String(record.employee_id) === verified.employee.id &&
      ["SCHEDULED", "SUSPENDED", "TERMINATED"].includes(
        record.effective_status
      )
    );

    if (activeRecordExists) {
      setFormError("This employee already has an active or scheduled access action.");
      return;
    }

    const savedEmployee = employees.find(
      employee => String(employee.id) === verified.employee.id
    ) || {
      ...verified.employee,
      work_email: verified.employee.work_email || "",
      department: verified.employee.department || "",
      designation: verified.employee.designation || "",
      organization: verified.employee.organization || "Not provided",
      is_active: 1,
      accountStatus: "Active",
      joiningDate: ""
    };
    const startsLater = form.startDate > today();
    const savedAt = new Date().toISOString();
    const effectiveStatus = startsLater
      ? "SCHEDULED"
      : permanent
        ? "TERMINATED"
        : "SUSPENDED";
    const savedRecord = {
      id: `ACT-${Date.now()}`,
      employee_id: verified.employee.id,
      employee_name: verified.employee.name,
      employee_role: verified.employee.role,
      department: verified.employee.department,
      designation: verified.employee.designation,
      organization: savedEmployee.organization,
      action_type: permanent
        ? "PERMANENT_TERMINATION"
        : "TEMPORARY_SUSPENSION",
      reason: finalReason,
      remarks: form.remarks.trim(),
      start_date: form.startDate,
      end_date: permanent ? null : form.endDate,
      effective_status: effectiveStatus,
      cancellation_pending: false,
      created_by: user?.name || "Super Admin",
      created_at: savedAt,
      _localUpdatedAt: savedAt
    };

    setRecords(previous => [savedRecord, ...previous]);
    setEmployees(previous => mergeRecords(
      previous,
      [{
        ...savedEmployee,
        is_active: effectiveStatus === "TERMINATED" ? 0 : savedEmployee.is_active,
        accountStatus: effectiveStatus === "TERMINATED"
          ? "Terminated"
          : savedEmployee.accountStatus || "Active",
        _localUpdatedAt: savedAt
      }]
    ));
    onActivity?.(
      permanent ? "Employee Terminated" : "Employee Suspended",
      verified.employee.name,
      `${permanent ? "Termination" : "Suspension"} recorded for ${form.startDate}.`,
      "Completed",
      false
    );
    setShowForm(false);
    setVerified(null);
    setForm({ ...EMPTY_ACCESS_FORM, startDate: today() });
    notifySaveSuccess("Employee access action saved.");

    Promise.resolve()
      .then(() => permanent
        ? employeeAccessApi.terminateEmployee(payload)
        : employeeAccessApi.suspendEmployee(payload)
      )
      .then(result => {
        if (result?.data?.id) {
          setRecords(previous => previous.map(record =>
            record.id === savedRecord.id
                ? {
                    ...record,
                    ...result.data,
                    id: record.id,
                    backend_id: result.data.id,
                    _localUpdatedAt: savedAt
                  }
              : record
          ));
        }
        setSyncNotice("");
      })
      .catch(() => {
        setSyncNotice("Changes remain saved here; live HRMS synchronization could not be completed.");
      });
  }

  // ----------------------------------------------------------
  // CANCELLATION REQUEST
  // ----------------------------------------------------------

  function openCancellation(record) {
    if (requests.some(request =>
      String(request.action_id) === String(record.id) &&
      request.approval_status === "PENDING"
    )) {
      setSyncNotice("A pending change request already exists for this action.");
      return;
    }

    setRequestRecord(record);
    setRequestReason("");
    setRequestRemarks("");
    setFormError("");
  }

  async function submitCancellation(event) {
    event.preventDefault();

    if (busy || !requestRecord) return;

    if (!requestReason.trim()) {
      setFormError("Cancellation reason is required.");
      return;
    }

    const confirmed = window.confirm(
      `Submit a ${requestRecord.action_type === "PERMANENT_TERMINATION"
        ? "termination reversal"
        : "suspension cancellation"} request for ` +
      `${requestRecord.employee_name}? The existing restriction remains ` +
      "active until an authorized approver approves the request."
    );

    if (!confirmed) return;

    const savedAt = new Date().toISOString();
    const savedRequest = {
      id: `REQ-${Date.now()}`,
      action_id: requestRecord.id,
      employee_id: requestRecord.employee_id,
      employee_name: requestRecord.employee_name,
      department: requestRecord.department,
      request_type: requestRecord.action_type === "PERMANENT_TERMINATION"
        ? "TERMINATION_REVERSAL"
        : "CANCELLATION",
      action_type: requestRecord.action_type,
      reason: requestReason.trim(),
      remarks: requestRemarks.trim(),
      requested_by: actorId || "LOCAL-ADMIN",
      requested_by_name: user?.name || "Super Admin",
      created_at: savedAt,
      approval_status: "PENDING",
      review_reason: "",
      _localUpdatedAt: savedAt
    };

    setRequests(previous => [savedRequest, ...previous]);
    setRecords(previous => previous.map(record =>
      record.id === requestRecord.id
        ? {
            ...record,
            cancellation_pending: true,
            _localUpdatedAt: savedAt
          }
        : record
    ));
    onActivity?.(
      "Access Change Requested",
      requestRecord.employee_name,
      `${displayLabel(savedRequest.request_type)} request submitted.`,
      "Pending",
      false
    );
    setRequestRecord(null);
    setFormError("");
    notifySaveSuccess("Request saved.");

    Promise.resolve()
      .then(() => employeeAccessApi.requestCancellation(
        requestRecord.backend_id || requestRecord.id,
        {
          reason: requestReason.trim(),
          remarks: requestRemarks.trim()
        }
      ))
      .then(result => {
        if (result?.id) {
          setRequests(previous => previous.map(request =>
            request.id === savedRequest.id
              ? { ...request, backend_id: result.id }
              : request
          ));
        }
        setSyncNotice("");
      })
      .catch(() => {
        setSyncNotice("The request is saved here; live HRMS synchronization could not be completed.");
      });
  }

  function changeAccessStatus(record, nextStatus) {
    if (!record || record.cancellation_pending) return;

    const validTransition =
      (record.action_type === "TEMPORARY_SUSPENSION" &&
        ["SCHEDULED", "SUSPENDED"].includes(record.effective_status) &&
        nextStatus === "CANCELLED") ||
      (record.action_type === "PERMANENT_TERMINATION" &&
        record.effective_status === "TERMINATED" &&
        nextStatus === "REVERSED");

    if (!validTransition) return;

    const actionLabel = nextStatus === "CANCELLED"
      ? "Cancel this suspension"
      : "Reverse this termination";

    if (!window.confirm(
      `${actionLabel} for ${record.employee_name}?`
    )) return;

    setRecords(previous => previous.map(item =>
      item.id === record.id
        ? {
            ...item,
            effective_status: nextStatus,
            cancellation_pending: false,
            updated_at: new Date().toISOString(),
            _localUpdatedAt: new Date().toISOString()
          }
        : item
    ));

    setEmployees(previous => previous.map(employee =>
      String(employee.id) === String(record.employee_id)
        ? {
            ...employee,
            is_active: 1,
            accountStatus: "Active",
            _localUpdatedAt: new Date().toISOString()
          }
        : employee
    ));
    onActivity?.(
      nextStatus === "CANCELLED" ? "Suspension Cancelled" : "Termination Reversed",
      record.employee_name,
      `${actionLabel} and restored employee access.`,
      "Completed",
      false
    );
    notifySaveSuccess(
      nextStatus === "CANCELLED"
        ? "Suspension cancelled."
        : "Termination reversed."
    );
  }

  // ----------------------------------------------------------
  // APPROVE / REJECT REQUEST
  // ----------------------------------------------------------

  function openReview(record, nextDecision) {
    setReviewRecord(record);
    setDecision(nextDecision);
    setReviewReason("");
    setFormError("");
  }

  async function submitReview(event) {
    event.preventDefault();

    if (busy || !reviewRecord) return;

    if (reviewRecord.approval_status !== "PENDING") {
      setFormError("This request has already been processed.");
      return;
    }

    if (!reviewReason.trim()) {
      setFormError("Review reason is required.");
      return;
    }

    if (
      String(reviewRecord.requested_by) === actorId
    ) {
      setFormError("You cannot review your own request.");
      return;
    }

    const confirmed = window.confirm(
      `${decision === "APPROVED" ? "Approve" : "Reject"} ` +
      `the request for ${reviewRecord.employee_name}?`
    );

    if (!confirmed) return;

    const approvalStatus = decision;
    const reviewedAt = new Date().toISOString();
    const reviewPayload = {
      approval_status: approvalStatus,
      review_reason: reviewReason.trim(),
      reviewed_by: user?.name || "Super Admin",
      reviewed_at: reviewedAt,
      _localUpdatedAt: reviewedAt
    };

    setRequests(previous => previous.map(request =>
      request.id === reviewRecord.id &&
      request.approval_status === "PENDING"
        ? { ...request, ...reviewPayload }
        : request
    ));

    if (approvalStatus === "APPROVED") {
      const newActionStatus =
        reviewRecord.request_type === "TERMINATION_REVERSAL"
          ? "REVERSED"
          : "CANCELLED";

      setRecords(previous => previous.map(record =>
        String(record.id) === String(reviewRecord.action_id) ||
        String(record.backend_id) === String(reviewRecord.action_id)
          ? {
              ...record,
              effective_status: newActionStatus,
              cancellation_pending: false,
              updated_at: reviewedAt,
              _localUpdatedAt: reviewedAt
            }
          : record
      ));
      setEmployees(previous => previous.map(employee =>
        String(employee.id) === String(reviewRecord.employee_id)
          ? {
              ...employee,
              is_active: 1,
              accountStatus: "Active",
              _localUpdatedAt: reviewedAt
            }
          : employee
      ));
    } else {
      setRecords(previous => previous.map(record =>
        String(record.id) === String(reviewRecord.action_id) ||
        String(record.backend_id) === String(reviewRecord.action_id)
          ? {
              ...record,
              cancellation_pending: false,
              _localUpdatedAt: reviewedAt
            }
          : record
      ));
    }

    onActivity?.(
      approvalStatus === "APPROVED" ? "Request Approved" : "Request Rejected",
      reviewRecord.employee_name,
      `${reviewRecord.id} ${approvalStatus.toLowerCase()}: ${reviewReason.trim()}`,
      approvalStatus,
      false
    );
    setReviewRecord(null);
    setFormError("");
    notifySaveSuccess(`Request ${approvalStatus.toLowerCase()}.`);

    const apiAction = approvalStatus === "APPROVED"
      ? () => employeeAccessApi.approveRequest(
          reviewRecord.backend_id || reviewRecord.id,
          reviewReason.trim()
        )
      : () => employeeAccessApi.rejectRequest(
          reviewRecord.backend_id || reviewRecord.id,
          reviewReason.trim()
        );

    Promise.resolve()
      .then(apiAction)
      .then(() => setSyncNotice(""))
      .catch(() => {
        setSyncNotice("The decision is saved here; live HRMS synchronization could not be completed.");
      });
  }

  async function withdrawRequest(record) {
    if (busy) return;

    if (!window.confirm("Withdraw this pending request?")) {
      return;
    }

      if (record.approval_status !== "PENDING") return;

      const withdrawnAt = new Date().toISOString();
      setRequests(previous => previous.map(request =>
        request.id === record.id
          ? {
              ...request,
              approval_status: "WITHDRAWN",
              reviewed_at: withdrawnAt,
              _localUpdatedAt: withdrawnAt
            }
          : request
      ));
      setRecords(previous => previous.map(action =>
        String(action.id) === String(record.action_id) ||
        String(action.backend_id) === String(record.action_id)
          ? {
              ...action,
              cancellation_pending: false,
              _localUpdatedAt: withdrawnAt
            }
          : action
      ));
      onActivity?.(
        "Request Withdrawn",
        record.employee_name,
        `${record.id} was withdrawn by its requester.`,
        "Withdrawn",
        false
      );
      notifySaveSuccess("Request withdrawn.");

      Promise.resolve()
        .then(() => employeeAccessApi.withdrawRequest(
          record.backend_id || record.id
        ))
        .then(() => setSyncNotice(""))
        .catch(() => {
          setSyncNotice("The withdrawal is saved here; live HRMS synchronization could not be completed.");
        });
  }

  function exportRecords() {
    if (isApprovalTab) {
      exportCSV(
        "employee-access-requests.csv",
        [
          "Request ID",
          "Employee ID",
          "Employee Name",
          "Department",
          "Organization",
          "Request Type",
          "Original Action",
          "Request Reason",
          "Request Date",
          "Requested By",
          "Status",
          "Review Reason"
        ],
        filtered.map(item => [
          item.id,
          item.employee_id,
          getEmployeeDetails(item).name || "Not provided",
          getEmployeeDetails(item).department || "Not provided",
          getEmployeeDetails(item).organization || "Not provided",
          item.request_type,
          item.action_type,
          item.reason,
          item.created_at,
          item.requested_by,
          item.approval_status,
          item.review_reason
        ])
      );
    } else {
      exportCSV(
        "employee-access-actions.csv",
        [
          "Employee ID",
          "Employee Name",
          "Department",
          "Designation",
          "Action Type",
          "Reason",
          "Effective Date",
          "End Date",
          "Status",
          "Created By",
          "Email",
          "Organization"
        ],
        filtered.map(item => [
          item.employee_id,
          getEmployeeDetails(item).name || "Not provided",
          getEmployeeDetails(item).department || "Not provided",
          getEmployeeDetails(item).designation || "Not provided",
          item.action_type,
          item.reason,
          item.start_date,
          item.end_date,
          item.effective_status,
          item.created_by,
          getEmployeeDetails(item).email || "Not provided",
          getEmployeeDetails(item).organization || "Not provided"
        ])
      );
    }
  }

  function filterKpi(status) {
    setSearch("");
    setRoleFilter("ALL");
    setTypeFilter("ALL");
    setStatusFilter(status);
    setPage(1);
  }

  const count = status =>
    records.filter(item => item.effective_status === status).length;

  const approvalCount = status =>
    requests.filter(item => item.approval_status === status).length;

  return (
    <>
      <div className="pu-overview-heading">
        <div>
          <h2>
            {isOverviewTab
              ? "Employee Access Management"
              : isApprovalTab
                ? "Approval Requests"
                : "Suspension & Termination"}
          </h2>

          <p>
            {isOverviewTab
              ? "Employee records and their current access status from HRMS."
              : isApprovalTab
                ? "Review cancellation and termination reversal requests."
                : "Manage employee and HR attendance and account restrictions."}
          </p>
        </div>

        <button
          className="pu-secondary"
          type="button"
          onClick={refresh}
          disabled={busy}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      {!isApprovalTab && !isOverviewTab ? (
        <div className="pu-stats">
          {[
            ["Active Suspensions", "SUSPENDED", Ban],
            ["Scheduled Actions", "SCHEDULED", CalendarDays],
            ["Terminated Users", "TERMINATED", UserX],
            ["Expired Suspensions", "EXPIRED", Clock3],
            ["Cancelled Suspensions", "CANCELLED", RotateCcw],
            ["Reversed Terminations", "REVERSED", UserCheck]
          ].map(([title, status, icon]) => (
            <StatCard
              key={status}
              title={title}
              value={count(status)}
              icon={icon}
              subtitle="View records"
              onClick={() => filterKpi(status)}
            />
          ))}
        </div>
      ) : isApprovalTab ? (
        <div className="pu-stats">
          {[
            ["Pending Requests", "PENDING", Clock3],
            ["Approved Requests", "APPROVED", Check],
            ["Rejected Requests", "REJECTED", X]
          ].map(([title, status, icon]) => (
            <StatCard
              key={status}
              title={title}
              value={approvalCount(status)}
              icon={icon}
              subtitle="View requests"
              onClick={() => filterKpi(status)}
            />
          ))}
        </div>
      ) : null}

      <section className="pu-panel">
        <div className="pu-panel-head">
          <div>
            <h3>
              {isApprovalTab
                ? "Cancellation & Reversal Requests"
                : "Employee Access Records"}
            </h3>

            <p>
              {isApprovalTab
                ? "Requests require an independent authorized approver."
                : isOverviewTab
                  ? "Employee details are loaded from the HRMS employee directory."
                  : "Verified employee accounts from the HRMS database."}
            </p>
          </div>

          {!isOverviewTab && (
            <div className="pu-table-actions">
              <button
                type="button"
                className="pu-secondary"
                onClick={exportRecords}
              >
                <Download size={16} />
                Export CSV
              </button>

              {!isApprovalTab && (
                <button
                  type="button"
                  className="pu-primary"
                  onClick={openForm}
                >
                  <Plus size={17} />
                  New Action
                </button>
              )}
            </div>
          )}
        </div>

        <div className="pu-toolbar">
          <div className="pu-search">
            <Search size={17} />

            <input
              placeholder="Search Employee ID or name..."
              value={search}
              onChange={event => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>

          {isOverviewTab ? (
            <>
              <select
                value={departmentFilter}
                aria-label="Department"
                onChange={event => {
                  setDepartmentFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="ALL">All Departments</option>
                {departmentOptions.map(department => (
                  <option key={department} value={department}>
                    {department}
                  </option>
                ))}
              </select>

              <select
                value={organizationFilter}
                aria-label="Organization"
                onChange={event => {
                  setOrganizationFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="ALL">All Organizations</option>
                {organizationOptions.map(organization => (
                  <option key={organization} value={organization}>
                    {organization}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <select
                value={roleFilter}
                aria-label="Employee role"
                onChange={event => {
                  setRoleFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="ALL">All Roles</option>
                <option value="EMPLOYEE">Employee</option>
                <option value="HR">HR</option>
                <option value="HR_ADMIN">HR Admin</option>
              </select>

              <select
                value={typeFilter}
                aria-label={isApprovalTab ? "Request type" : "Action type"}
                onChange={event => {
                  setTypeFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="ALL">
                  {isApprovalTab ? "All Request Types" : "All Action Types"}
                </option>
                {(isApprovalTab
                  ? ["CANCELLATION", "TERMINATION_REVERSAL"]
                  : ["TEMPORARY_SUSPENSION", "PERMANENT_TERMINATION"]
                ).map(type => (
                  <option key={type} value={type}>
                    {displayLabel(type)}
                  </option>
                ))}
              </select>
            </>
          )}

          <select
            value={statusFilter}
            aria-label="Record status"
            onChange={event => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="ALL">All Statuses</option>

            {(isOverviewTab
              ? ["ACTIVE", "INACTIVE", "SCHEDULED", "SUSPENDED", "TERMINATED"]
              : isApprovalTab
              ? ["PENDING", "APPROVED", "REJECTED", "WITHDRAWN"]
              : ACCESS_STATUSES
            ).map(status => (
              <option key={status} value={status}>
                {displayLabel(status)}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="pu-secondary"
            onClick={() => {
              setSearch("");
              setRoleFilter("ALL");
              setTypeFilter("ALL");
              setStatusFilter("ALL");
              setDepartmentFilter("ALL");
              setOrganizationFilter("ALL");
              setPage(1);
            }}
          >
            <RotateCcw size={16} />
            Reset
          </button>
        </div>

        <>
            {syncNotice && (
              <p className="pu-sync-status" role="status">
                {syncNotice}
              </p>
            )}
            {loading && (
              <p className="pu-sync-status" role="status">
                Refreshing saved records with HRMS data…
              </p>
            )}
            <p className="pu-count">
              Showing {filtered.length} matching records
            </p>

            <div className="pu-table-wrap">
              <table className={`pu-table ${
                isOverviewTab
                  ? "pu-employee-overview-table"
                  : isApprovalTab
                    ? "pu-approval-table"
                    : "pu-access-table"
              }`}>
                <thead>
                  {isOverviewTab ? (
                    <tr>
                      <th>Employee ID</th>
                      <th>Employee Name</th>
                      <th>Email</th>
                      <th>Department</th>
                      <th>Organization</th>
                      <th>Designation</th>
                      <th>Account Status</th>
                      <th>Access Status</th>
                      <th>Joining Date</th>
                      <th>Actions</th>
                    </tr>
                  ) : isApprovalTab ? (
                    <tr>
                      <th>Request ID</th>
                      <th>Employee ID</th>
                      <th>Employee Name</th>
                      <th>Department</th>
                      <th>Organization</th>
                      <th>Request Type</th>
                      <th>Original Action</th>
                      <th>Request Reason</th>
                      <th>Request Date</th>
                      <th>Requested By</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  ) : (
                    <tr>
                      <th>Employee ID</th>
                      <th>Employee Name</th>
                      <th>Department</th>
                      <th>Organization</th>
                      <th>Action Type</th>
                      <th>Reason</th>
                      <th>Effective Date</th>
                      <th>End Date</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  )}
                </thead>

                <tbody>
                  {paginated.map(record => (
                    <tr
                      key={record.id}
                      className={isOverviewTab ? "pu-clickable-row" : ""}
                      onClick={isOverviewTab
                        ? () => {
                            setViewRecord(record);
                            setViewRecordMode("employee");
                          }
                        : undefined}
                      onKeyDown={isOverviewTab
                        ? event => {
                            if (event.target.closest("button")) return;
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setViewRecord(record);
                              setViewRecordMode("employee");
                            }
                          }
                        : undefined}
                      role={isOverviewTab ? "button" : undefined}
                      tabIndex={isOverviewTab ? 0 : undefined}
                      aria-label={isOverviewTab
                        ? `View employee ${record.name}`
                        : undefined}
                    >
                      {isOverviewTab ? (
                        <>
                          <td>{record.id}</td>
                          <td>
                            <div className="pu-table-user">
                              <span className="pu-avatar">
                                {(record.name || "?").charAt(0).toUpperCase()}
                              </span>
                              <strong>{record.name || "Not provided"}</strong>
                            </div>
                          </td>
                          <td>{record.work_email || record.email || "Not provided"}</td>
                          <td>{record.department || "Not provided"}</td>
                          <td>{record.organizationName}</td>
                          <td>{record.designation || "Not provided"}</td>
                          <td><StatusBadge status={record.accountStatus} /></td>
                          <td>
                            <StatusBadge status={record.accessStatus} />
                            {record.accessRecord?.cancellation_pending && (
                              <div className="pu-count pu-inline-status">
                                Request Pending
                              </div>
                            )}
                          </td>
                          <td>{formatDateOnly(
                            record.joiningDate ||
                            record.joining_date ||
                            record.created_at
                          )}</td>
                        </>
                      ) : isApprovalTab ? (
                        <>
                          <td>{record.id}</td>
                          <td>{record.employee_id}</td>
                          <td>{getEmployeeDetails(record).name || "Not provided"}</td>
                          <td>{getEmployeeDetails(record).department || "Not provided"}</td>
                          <td>{getEmployeeDetails(record).organization || "Not provided"}</td>
                          <td>{displayLabel(record.request_type)}</td>
                          <td>{displayLabel(record.action_type)}</td>
                          <td>{record.reason || "Not provided"}</td>
                          <td>{formatDate(record.created_at)}</td>
                          <td>
                            {record.requested_by_name ||
                              employeeById.get(String(record.requested_by))?.name ||
                              record.requested_by ||
                              "Not provided"}
                          </td>
                          <td>
                            <StatusBadge
                              status={record.approval_status}
                            />
                          </td>
                        </>
                      ) : (
                        <>
                          <td>{record.employee_id}</td>
                          <td>
                            <div className="pu-table-user">
                              <span className="pu-avatar">
                                {(record.employee_name || "?")
                                  .charAt(0)
                                  .toUpperCase()}
                              </span>
                              <strong>{record.employee_name || "Not provided"}</strong>
                            </div>
                          </td>
                          <td>{getEmployeeDetails(record).department || "Not provided"}</td>
                          <td>{getEmployeeDetails(record).organization || "Not provided"}</td>
                          <td>
                            {displayLabel(record.action_type)}
                          </td>
                          <td>{record.reason || "Not provided"}</td>

                          <td>
                            {formatDateOnly(record.start_date)}
                          </td>

                          <td>
                            {record.action_type ===
                              "PERMANENT_TERMINATION"
                              ? "Permanent"
                              : formatDateOnly(record.end_date)}
                          </td>

                          <td>
                            <StatusBadge
                              status={record.effective_status}
                            />

                            {record.cancellation_pending && (
                              <div
                                className="pu-count"
                                style={{ margin: "6px 0 0" }}
                              >
                                Request Pending
                              </div>
                            )}
                          </td>
                        </>
                      )}

                      <td>
                        {isOverviewTab ? (
                          <ActionDropdown
                            label={`Actions for ${record.name}`}
                            actions={[
                              {
                                label: "View Details",
                                icon: Eye,
                                onSelect: () => {
                                  setViewRecord(record);
                                  setViewRecordMode("employee");
                                }
                              },
                              record.accessStatus === "ACTIVE" && {
                                label: "Suspend Access",
                                icon: Ban,
                                danger: true,
                                onSelect: () => openForm(record)
                              },
                              record.accessRecord &&
                                !record.accessRecord.cancellation_pending &&
                                (["SUSPENDED", "TERMINATED"].includes(record.accessStatus) ||
                                  (record.accessStatus === "SCHEDULED" &&
                                    record.accessRecord.action_type === "TEMPORARY_SUSPENSION")) && {
                                    label: record.accessStatus === "SCHEDULED"
                                      ? "Cancel Scheduled Suspension"
                                      : "Reactivate Access",
                                    icon: record.accessStatus === "TERMINATED"
                                      ? UserCheck
                                      : RotateCcw,
                                    onSelect: () =>
                                      changeAccessStatus(
                                        record.accessRecord,
                                        record.accessStatus === "TERMINATED"
                                          ? "REVERSED"
                                          : "CANCELLED"
                                      )
                                  },
                              {
                                label: "View History",
                                icon: History,
                                onSelect: () =>
                                  onViewHistory?.(record.name || record.id)
                              }
                            ]}
                          />
                        ) : isApprovalTab ? (
                          <ActionDropdown
                            label={`Actions for request ${record.id}`}
                            actions={[
                              {
                                label: "View Request Details",
                                icon: Eye,
                                onSelect: () => {
                                  setViewRecord(record);
                                  setViewRecordMode("request");
                                }
                              },
                              record.approval_status === "PENDING" &&
                                actorId &&
                                String(record.requested_by) === actorId
                                ? {
                                    label: "Withdraw Request",
                                    icon: RotateCcw,
                                    onSelect: () => withdrawRequest(record)
                                  }
                                : record.approval_status === "PENDING"
                                  ? {
                                      label: "Approve Request",
                                      icon: Check,
                                      onSelect: () =>
                                        openReview(record, "APPROVED")
                                    }
                                  : null,
                              record.approval_status === "PENDING" &&
                                !(actorId &&
                                  String(record.requested_by) === actorId) && {
                                    label: "Reject Request",
                                    icon: X,
                                    danger: true,
                                    onSelect: () =>
                                      openReview(record, "REJECTED")
                                  }
                            ]}
                          />
                        ) : (
                          <ActionDropdown
                            label={`Actions for ${record.employee_name}`}
                            actions={[
                              {
                                label: "View Details",
                                icon: Eye,
                                onSelect: () => {
                                  setViewRecord(record);
                                  setViewRecordMode("access");
                                }
                              },
                              record.effective_status === "SCHEDULED" &&
                                record.action_type === "TEMPORARY_SUSPENSION" &&
                                !record.cancellation_pending && {
                                  label: "Request Suspension Cancellation",
                                  icon: ClipboardCheck,
                                  onSelect: () => openCancellation(record)
                                },
                              record.effective_status === "SCHEDULED" &&
                                record.action_type === "TEMPORARY_SUSPENSION" &&
                                !record.cancellation_pending && {
                                  label: "Cancel Scheduled Suspension",
                                  icon: CalendarDays,
                                  danger: true,
                                  onSelect: () =>
                                    changeAccessStatus(record, "CANCELLED")
                                },
                              record.effective_status === "SUSPENDED" &&
                                !record.cancellation_pending && {
                                  label: "Request Suspension Cancellation",
                                  icon: ClipboardCheck,
                                  onSelect: () => openCancellation(record)
                                },
                              record.effective_status === "SUSPENDED" &&
                                !record.cancellation_pending && {
                                  label: "Cancel Suspension",
                                  icon: X,
                                  danger: true,
                                  onSelect: () =>
                                    changeAccessStatus(record, "CANCELLED")
                                },
                              record.effective_status === "TERMINATED" &&
                                !record.cancellation_pending && {
                                  label: "Request Termination Reversal",
                                  icon: ClipboardCheck,
                                  onSelect: () => openCancellation(record)
                                },
                              record.effective_status === "TERMINATED" &&
                                !record.cancellation_pending && {
                                  label: "Reverse Termination",
                                  icon: UserCheck,
                                  danger: true,
                                  onSelect: () =>
                                    changeAccessStatus(record, "REVERSED")
                                },
                              {
                                label: "View History",
                                icon: History,
                                onSelect: () =>
                                  onViewHistory?.(
                                    getEmployeeDetails(record).name ||
                                    record.employee_id
                                  )
                              }
                            ]}
                          />
                        )}
                      </td>
                    </tr>
                  ))}

                  {!paginated.length && (
                    <tr>
                      <td
                        colSpan={isOverviewTab ? 10 : isApprovalTab ? 12 : 10}
                        className="pu-empty-cell"
                      >
                        {isOverviewTab
                          ? "No employee records found."
                          : isApprovalTab
                            ? "No requests found."
                            : "No records found."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              page={currentPage}
              totalPages={totalPages}
              setPage={setPage}
            />
        </>
      </section>

      {/* NEW SUSPENSION / TERMINATION MODAL */}

      {showForm && (
        <Modal
          title="Employee Access Action"
          subtitle="Verify employee identity before confirming."
          onClose={closeForm}
          wide
        >
          <form onSubmit={saveRestriction}>
            <h3 className="pu-section-title">
              Employee Verification
            </h3>

            <div className="pu-form-grid">
              <label>
                Employee ID *

                <input
                  required
                  list="pu-employee-options"
                  value={form.employeeId}
                  disabled={busy}
                  placeholder="Search or select an employee"
                  onChange={event => {
                    setForm(previous => ({
                      ...previous,
                      employeeId: event.target.value,
                      confirmEmployeeId: ""
                    }));

                    setVerified(null);
                    setFormError("");
                  }}
                />
                <datalist id="pu-employee-options">
                  {employees.map(employee => (
                    <option
                      key={employee.id}
                      value={employee.id}
                      label={`${employee.name} — ${employee.work_email || ""}`}
                    />
                  ))}
                </datalist>
              </label>

              <label>
                Employee Name

                <input
                  type="text"
                  readOnly
                  value={verified?.employee?.name || ""}
                  placeholder={
                    verifying
                      ? "Fetching employee name..."
                      : "Employee name auto-filled"
                  }
                  aria-busy={verifying}
                />
              </label>
            </div>

            {verified && (
              <>
                <div className="pu-detail-grid">
                  {[
                    ["Employee ID", verified.employee.id],
                    ["Employee Name", verified.employee.name],
                    ["Role", displayLabel(verified.employee.role)],
                    ["Department", verified.employee.department],
                    ["Designation", verified.employee.designation],
                    ["Current Status", verified.access.status]
                  ].map(([label, value]) => (
                    <div className="pu-detail" key={label}>
                      <span>{label}</span>
                      <strong>{value || "—"}</strong>
                    </div>
                  ))}
                </div>

                <h3 className="pu-section-title">
                  Suspension & Termination Details
                </h3>

                <div className="pu-form-grid">
                  <label>
                    Action Type *

                    <select
                      value={form.actionType}
                      onChange={event =>
                        setForm(previous => ({
                          ...previous,
                          actionType: event.target.value,
                          endDate: ""
                        }))
                      }
                    >
                      <option value="TEMPORARY_SUSPENSION">
                        Temporary Suspension
                      </option>

                      <option value="PERMANENT_TERMINATION">
                        Permanent Termination
                      </option>
                    </select>
                  </label>

                  {/* UPDATED REASON DROPDOWN */}

                  <label>
                    Reason *

                    <select
                      required
                      value={form.reason}
                      disabled={busy}
                      onChange={handleReasonChange}
                    >
                      <option value="">Select reason</option>

                      {REASONS.map(reason => (
                        <option key={reason} value={reason}>
                          {reason}
                        </option>
                      ))}
                    </select>
                  </label>

                  {/* NEW: MANUAL REASON INPUT */}

                  {form.reason === "Other" && (
                    <label
                      style={{
                        gridColumn: "1 / -1"
                      }}
                    >
                      Specify Reason *

                      <textarea
                        required
                        autoFocus
                        disabled={busy}
                        style={{
                          ...textareaStyle,
                          minHeight: "95px"
                        }}
                        maxLength={CUSTOM_REASON_MAX_LENGTH}
                        value={form.customReason}
                        placeholder="Type your reason here..."
                        onChange={event => {
                          setForm(previous => ({
                            ...previous,
                            customReason: event.target.value
                          }));

                          setFormError("");
                        }}
                      />

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "12px",
                          marginTop: "6px",
                          flexWrap: "wrap",
                          fontSize: "12px"
                        }}
                      >
                        <span style={{ opacity: 0.8 }}>
                          Please specify the reason for this action.
                        </span>

                        <span style={{ opacity: 0.8 }}>
                          {form.customReason.length}/
                          {CUSTOM_REASON_MAX_LENGTH}
                        </span>
                      </div>
                    </label>
                  )}

                  <label>
                    {form.actionType === "PERMANENT_TERMINATION"
                      ? "Effective Date *"
                      : "Suspension Start Date *"}

                    <input
                      required
                      type="date"
                      min={today()}
                      value={form.startDate}
                      onChange={event =>
                        setForm(previous => ({
                          ...previous,
                          startDate: event.target.value,
                          endDate:
                            previous.endDate < event.target.value
                              ? ""
                              : previous.endDate
                        }))
                      }
                    />
                  </label>

                  {form.actionType ===
                    "TEMPORARY_SUSPENSION" && (
                    <label>
                      Suspension End Date *

                      <input
                        required
                        type="date"
                        min={form.startDate || today()}
                        value={form.endDate}
                        onChange={event =>
                          setForm(previous => ({
                            ...previous,
                            endDate: event.target.value
                          }))
                        }
                      />
                    </label>
                  )}

                  <label style={{ gridColumn: "1 / -1" }}>
                    Additional Remarks

                    <textarea
                      style={textareaStyle}
                      maxLength={2000}
                      value={form.remarks}
                      placeholder="Enter additional information..."
                      onChange={event =>
                        setForm(previous => ({
                          ...previous,
                          remarks: event.target.value
                        }))
                      }
                    />
                  </label>

                  <label style={{ gridColumn: "1 / -1" }}>
                    Confirm Employee ID *

                    <input
                      required
                      value={form.confirmEmployeeId}
                      placeholder="Re-enter Employee ID to confirm"
                      onChange={event =>
                        setForm(previous => ({
                          ...previous,
                          confirmEmployeeId: event.target.value
                        }))
                      }
                    />
                  </label>
                </div>

                <div className="pu-permission-info">
                  <AlertCircle size={20} />

                  <div>
                    <strong>
                      {form.actionType === "PERMANENT_TERMINATION"
                        ? "Permanent Access Restriction"
                        : "Temporary Attendance Restriction"}
                    </strong>

                    <p>
                      {form.actionType === "PERMANENT_TERMINATION"
                        ? "Records are retained. The account is marked as terminated from the effective date."
                        : "Attendance is restricted during the selected dates. Access status is restored after expiry if no other restrictions apply."}
                    </p>
                  </div>
                </div>
              </>
            )}

            {formError && (
              <p className="pu-error" role="alert">
                {formError}
              </p>
            )}

            <div className="pu-actions">
              <button
                type="button"
                className="pu-secondary"
                disabled={busy}
                onClick={closeForm}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="pu-primary"
                disabled={
                  !verified ||
                  busy ||
                  verifying ||
                  (
                    form.reason === "Other" &&
                    !form.customReason.trim()
                  )
                }
              >
                <ShieldCheck size={17} />

                {busy
                  ? "Processing..."
                  : form.actionType === "PERMANENT_TERMINATION"
                    ? "Confirm Termination"
                    : "Confirm Suspension"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* RECORD DETAILS MODAL */}

      {viewRecord && (
        <Modal
          title={viewRecordMode === "employee"
            ? "Employee Access Details"
            : viewRecordMode === "request"
              ? "Approval Request Details"
              : "Employee Access Action Details"}
          subtitle={viewRecordMode === "employee"
            ? "Employee directory information and current access status."
            : "Recorded action and request information."}
          onClose={() => setViewRecord(null)}
          wide
        >
          <div className="pu-detail-grid">
            {(viewRecordMode === "employee"
              ? [
                  ["Employee ID", viewRecord.id],
                  ["Employee Name", viewRecord.name],
                  ["Email", viewRecord.work_email || viewRecord.email],
                  ["Department", viewRecord.department],
                  ["Designation", viewRecord.designation],
                  ["Organization", viewRecord.organizationName],
                  ["Account Status", viewRecord.accountStatus],
                  ["Access Status", displayLabel(viewRecord.accessStatus)],
                  ["Joining Date", formatDateOnly(
                    viewRecord.joiningDate ||
                    viewRecord.joining_date ||
                    viewRecord.created_at
                  )],
                  ["Suspension Date", formatDateOnly(viewRecord.suspensionDate)],
                  ["Action Type", viewRecord.accessRecord
                    ? displayLabel(viewRecord.accessRecord.action_type)
                    : "None"],
                  ["Reason", viewRecord.accessRecord?.reason || "Not applicable"]
                ]
              : [
                  ["Record ID", viewRecord.id],
                  ["Employee ID", viewRecord.employee_id],
                  ["Employee Name", getEmployeeDetails(viewRecord).name],
                  ["Email", getEmployeeDetails(viewRecord).email || "Not provided"],
                  ["Department", getEmployeeDetails(viewRecord).department],
                  ["Designation", getEmployeeDetails(viewRecord).designation],
                  ["Organization", getEmployeeDetails(viewRecord).organization || "Not provided"],
                  ["Request Type", viewRecord.request_type
                    ? displayLabel(viewRecord.request_type)
                    : "Not applicable"],
                  ["Original Action", viewRecord.action_type
                    ? displayLabel(viewRecord.action_type)
                    : "Not applicable"],
                  ["Action Type", displayLabel(viewRecord.action_type)],
                  ["Effective Date", formatDateOnly(viewRecord.start_date)],
                  ["Requested Date", viewRecord.request_type
                    ? formatDate(viewRecord.created_at)
                    : "Not applicable"],
                  ["End Date", formatDateOnly(viewRecord.end_date)],
                  ["Request Reason", viewRecord.reason],
                  ["Remarks", viewRecord.remarks],
                  [
                    "Status",
                    displayLabel(viewRecord.approval_status || viewRecord.effective_status)
                  ],
                  [
                    "Created / Requested By",
                    viewRecord.requested_by_name ||
                      viewRecord.requested_by ||
                      viewRecord.created_by
                  ],
                  ["Created At", formatDate(viewRecord.created_at)],
                  ["Reviewed By", viewRecord.reviewed_by],
                  ["Review Reason", viewRecord.review_reason],
                  ["Reviewed At", formatDate(viewRecord.reviewed_at)]
                ]
            ).map(([label, value]) => (
              <div className="pu-detail" key={label}>
                <span>{label}</span>
                <strong>{value || "—"}</strong>
              </div>
            ))}
          </div>

          <div className="pu-actions">
            <button
              type="button"
              className="pu-secondary"
              onClick={() => setViewRecord(null)}
            >
              Close
            </button>
          </div>
        </Modal>
      )}

      {/* CANCELLATION REQUEST MODAL */}

      {requestRecord && (
        <Modal
          title={
            requestRecord.action_type === "PERMANENT_TERMINATION"
              ? "Request Termination Reversal"
              : "Request Suspension Cancellation"
          }
          subtitle="An authorized approver must review the request."
          onClose={() => {
            if (!busy) setRequestRecord(null);
          }}
          wide
        >
          <form onSubmit={submitCancellation}>
            <div className="pu-detail-grid">
              <div className="pu-detail">
                <span>Employee ID</span>
                <strong>{requestRecord.employee_id}</strong>
              </div>

              <div className="pu-detail">
                <span>Employee Name</span>
                <strong>{requestRecord.employee_name}</strong>
              </div>
            </div>

            <h3 className="pu-section-title">
              Cancellation Information
            </h3>

            <div className="pu-form-grid">
              <label style={{ gridColumn: "1 / -1" }}>
                Cancellation Reason *

                <textarea
                  required
                  style={textareaStyle}
                  maxLength={500}
                  value={requestReason}
                  placeholder="Example: Employee suspended by mistake"
                  onChange={event =>
                    setRequestReason(event.target.value)
                  }
                />
              </label>

              <label style={{ gridColumn: "1 / -1" }}>
                Additional Remarks

                <textarea
                  style={textareaStyle}
                  maxLength={2000}
                  value={requestRemarks}
                  onChange={event =>
                    setRequestRemarks(event.target.value)
                  }
                />
              </label>
            </div>

            <div className="pu-permission-info">
              <Clock3 size={18} />

              <p>
                The existing restriction remains effective until
                cancellation is approved or the suspension expires.
              </p>
            </div>

            {formError && (
              <p className="pu-error" role="alert">
                {formError}
              </p>
            )}

            <div className="pu-actions">
              <button
                type="button"
                className="pu-secondary"
                disabled={busy}
                onClick={() => setRequestRecord(null)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="pu-primary"
                disabled={busy || !requestReason.trim()}
              >
                <ClipboardCheck size={16} />
                {busy ? "Submitting..." : "Submit Request"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* APPROVAL / REJECTION MODAL */}

      {reviewRecord && (
        <Modal
          title={
            decision === "APPROVED"
              ? "Approve Request"
              : "Reject Request"
          }
          subtitle="Review the employee and reason before proceeding."
          onClose={() => {
            if (!busy) setReviewRecord(null);
          }}
        >
          <form onSubmit={submitReview}>
            <div className="pu-detail-grid">
              {[
                ["Employee ID", reviewRecord.employee_id],
                ["Employee", reviewRecord.employee_name],
                ["Requested By", reviewRecord.requested_by],
                ["Request Reason", reviewRecord.reason]
              ].map(([label, value]) => (
                <div className="pu-detail" key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>

            <h3 className="pu-section-title">
              Review Decision
            </h3>

            <div className="pu-form-grid">
              <label style={{ gridColumn: "1 / -1" }}>
                {decision === "REJECTED"
                  ? "Rejection Reason *"
                  : "Review Reason *"}

                <textarea
                  required
                  maxLength={500}
                  style={textareaStyle}
                  value={reviewReason}
                  onChange={event =>
                    setReviewReason(event.target.value)
                  }
                />
              </label>
            </div>

            {formError && (
              <p className="pu-error" role="alert">
                {formError}
              </p>
            )}

            <div className="pu-actions">
              <button
                type="button"
                className="pu-secondary"
                disabled={busy}
                onClick={() => setReviewRecord(null)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="pu-primary"
                disabled={busy || !reviewReason.trim()}
                style={
                  decision === "REJECTED"
                    ? {
                        background: "var(--bad)",
                        borderColor: "var(--bad)",
                        color: "#fff"
                      }
                    : {}
                }
              >
                {decision === "APPROVED"
                  ? <Check size={16} />
                  : <X size={16} />}

                {busy
                  ? "Processing..."
                  : decision === "APPROVED"
                    ? "Confirm Approval"
                    : "Confirm Rejection"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

// ============================================================
// MAIN PLATFORM USERS COMPONENT
// ============================================================

export default function PlatformUsers() {
  const [searchParams] = useSearchParams();
  const [tenantRecords, setTenantRecords] = useState(readTenantRecords);

  const [users, setUsers] = useState(() =>
    readPlatformUserRecords().map((user) => normalizeUser(user, tenantRecords))
  );

  const [roles] = useState(readRoles);
  const [history, setHistory] = useState(readHistory);

  const [tab, setTab] = useState("overview");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  const [organizationFilter, setOrganizationFilter] =
    useState("All");

  const [page, setPage] = useState(1);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [formError, setFormError] = useState("");

  const [viewId, setViewId] = useState(null);

  const [historySearch, setHistorySearch] = useState("");

  const [historyRoleFilter, setHistoryRoleFilter] =
    useState("All");

  const [historyTypeFilter, setHistoryTypeFilter] =
    useState("All");

  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");

  useEffect(() => {
    const requestedTab = searchParams.get("tab");

    const requestedStatus =
      searchParams.get("status")?.toLowerCase();

    const query = searchParams.get("search") || "";

    setTab(
      TABS.some(item => item.id === requestedTab)
        ? requestedTab
        : searchParams.has("status") || query
          ? "users"
          : "overview"
    );

    setSearch(query);

    setStatusFilter(
      ["active", "inactive", "pending", "suspended"]
        .includes(requestedStatus)
        ? displayLabel(requestedStatus)
        : "All"
    );

    setRoleFilter("All");
    setOrganizationFilter("All");
    setPage(1);
  }, [searchParams]);

  useEffect(() => {
    const refreshTenants = () => {
      const tenants = readTenantRecords();
      setTenantRecords(tenants);
      setUsers((previous) => previous.map((user) => normalizeUser(user, tenants)));
    };
    const handleStorage = (event) => {
      if (event.key === TENANT_STORAGE_KEY) refreshTenants();
    };
    window.addEventListener(TENANT_RECORDS_UPDATED_EVENT, refreshTenants);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(TENANT_RECORDS_UPDATED_EVENT, refreshTenants);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(users));
      localStorage.setItem(`${USERS_KEY}.initialized`, "true");
      window.dispatchEvent(new Event(PLATFORM_USERS_UPDATED_EVENT));
    } catch (error) {
      console.warn("Could not save platform users.", error);
    }
  }, [users]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
      localStorage.setItem(`${HISTORY_KEY}.initialized`, "true");
    } catch (error) {
      console.warn("Could not save platform user history.", error);
    }
  }, [history]);

  useEffect(() => {
    let active = true;
    const syncUsers = () => {
      const token = getStoredToken();
      if (!token || token.startsWith("hrms-test-only:")) {
        if (active) setUsers(readPlatformUserRecords());
        return Promise.resolve();
      }
      return Promise.all([
        apiClient.get("/v1/employees").catch(() => null),
        apiClient.get("/v1/audit-logs").catch(() => null),
      ]).then(([empRes, auditRes]) => {
        if (!active) return;
        if (Array.isArray(empRes?.data) && empRes.data.length) {
          setUsers(empRes.data.map((e) => normalizeUser({
            id: e.id,
            name: e.name,
            email: e.work_email,
            role: e.role || e.designation || "EMPLOYEE",
            organization: "Technomold IT Solutions",
            department: e.department,
            status: e.is_active ? "Active" : "Suspended",
            lastLogin: (e.created_at || "").slice(0, 10) || "Active",
          })));
        }
        if (Array.isArray(auditRes?.data) && auditRes.data.length) {
          setHistory(auditRes.data.slice(0, 100).map((ev) => ({
            id: ev.id,
            action: ev.action,
            userName: ev.actor || ev.actorId,
            details: ev.summary,
            timestamp: ev.createdAt,
            performedBy: ev.actor || "System",
          })));
        }
      });
    };

    syncUsers();
    const unsub = subscribeLiveSync(["employees", "users", "audit", "platform", "state"], syncUsers);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // ==========================================================
  // ACTIVITY LOGGING
  // ==========================================================

  function logActivity(
    action,
    userName,
    details,
    status = "Completed",
    announce = true
  ) {
    const entry = {
      id: `ACT-${Date.now()}-${Math.random()
        .toString(36).slice(2, 7)}`,
      action,
      userName,
      details,
      timestamp: new Date().toISOString(),
      performedBy: "Super Admin",
      ipAddress: "127.0.0.1",
      status
    };

    setHistory(previous => [entry, ...previous]);

    if (announce) notifySaveSuccess(`${action} completed successfully.`);
  }

  // ==========================================================
  // STATISTICS
  // ==========================================================

  const total = users.length;

  const active = users.filter(
    user => user.status === "Active"
  ).length;

  const inactive = users.filter(
    user => user.status === "Inactive"
  ).length;

  const suspended = users.filter(
    user => user.status === "Suspended"
  ).length;

  const roleCounts = roles.map(role => ({
    name: role.name,
    count: users.filter(
      user => user.role === role.name
    ).length
  }));

  const organizations = tenantRecords.map((tenant) => tenant.name);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();

    return users.filter(user => {
      const text = [
        `PU-${user.id}`,
        user.name,
        user.email,
        user.mobile,
        user.role,
        user.organization,
        user.department,
        user.tenant
      ].join(" ").toLowerCase();

      return (
        text.includes(term) &&
        (roleFilter === "All" || user.role === roleFilter) &&
        (
          statusFilter === "All" ||
          user.status === statusFilter ||
          (
            statusFilter === "Inactive or Suspended" &&
            ["Inactive", "Suspended"].includes(user.status)
          )
        ) &&
        (
          organizationFilter === "All" ||
          user.organization === organizationFilter
        )
      );
    });
  }, [
    users,
    search,
    roleFilter,
    statusFilter,
    organizationFilter
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE)
  );

  const currentPage = Math.min(page, totalPages);

  const paginated = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const selectedUser = users.find(user => user.id === viewId);

  const sortedHistory = useMemo(() =>
    [...history].sort(
      (a, b) => new Date(b.timestamp) - new Date(a.timestamp)
    ), [history]);

  const recentHistory = sortedHistory.slice(0, 5);

  const historyTypes = [
    ...new Set(history.map(item => item.action))
  ];

  const historyRoles = [
    ...new Set(history.map(item => item.role || item.userName))
  ];

  const filteredHistory = useMemo(() => {
    const term = historySearch.trim().toLowerCase();

    return sortedHistory.filter(item => {
      const date = new Date(item.timestamp);

      return (
        [
          item.id,
          item.action,
          item.userName,
          item.email,
          item.details,
          item.ipAddress,
          item.status,
          item.performedBy
        ].join(" ").toLowerCase().includes(term) &&
        (
          historyRoleFilter === "All" ||
          item.role === historyRoleFilter ||
          item.userName === historyRoleFilter
        ) &&
        (
          historyTypeFilter === "All" ||
          item.action === historyTypeFilter
        ) &&
        (
          !historyFrom ||
          date >= new Date(`${historyFrom}T00:00:00`)
        ) &&
        (
          !historyTo ||
          date <= new Date(`${historyTo}T23:59:59.999`)
        )
      );
    });
  }, [
    sortedHistory,
    historySearch,
    historyRoleFilter,
    historyTypeFilter,
    historyFrom,
    historyTo
  ]);

  // ==========================================================
  // NAVIGATION
  // ==========================================================

  function navigate(nextTab) {
    setTab(nextTab);

    window.requestAnimationFrame(() => {
      document.getElementById("pu-main-content")
        ?.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
    });
  }

  function viewActivityHistory(searchTerm) {
    setHistorySearch(searchTerm || "");
    setHistoryRoleFilter("All");
    setHistoryTypeFilter("All");
    setHistoryFrom("");
    setHistoryTo("");
    navigate("history");
  }

  function resetFilters() {
    setSearch("");
    setRoleFilter("All");
    setStatusFilter("All");
    setOrganizationFilter("All");
    setPage(1);
  }

  function filterStat(status) {
    resetFilters();
    setStatusFilter(status);
    navigate("users");
  }

  function filterDistribution({
    status = "All",
    role = "All"
  } = {}) {
    resetFilters();
    setStatusFilter(status);
    setRoleFilter(role);
    navigate("users");
  }

  // ==========================================================
  // ADD / EDIT PLATFORM USERS
  // ==========================================================

  function addUser() {
    setEditing(null);
    setForm({ ...EMPTY_FORM });
    setFormError("");
    setShowForm(true);
  }

  function editUser(user) {
    setEditing(user.id);

    setForm({
      ...EMPTY_FORM,
      name: user.name,
      email: user.email,
      mobile: user.mobile || "",
      role: user.role,
      status: user.status,
      organization: user.organization || "Platform",
      tenantId: user.tenantId || "",
      department: user.department || "",
      tenant: user.tenant || "All Tenants",
      permissions: user.permissions
    });

    setFormError("");
    setViewId(null);
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditing(null);
    setFormError("");
  }

  function saveUser(event) {
    event.preventDefault();
    setFormError("");

    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();

    if (name.length < 2) {
      setFormError("Enter a valid full name.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError("Enter a valid email address.");
      return;
    }

    if (users.some(user =>
      user.email.toLowerCase() === email &&
      user.id !== editing
    )) {
      setFormError("A user with this email already exists.");
      return;
    }

    const linkedTenantId = resolveTenantId(form.tenantId || form.organization, tenantRecords);
    const linkedTenant = tenantRecords.find((tenant) => tenant.id === linkedTenantId);
    const payload = {
      ...form,
      name,
      email,
      mobile: form.mobile.trim(),
      organization: linkedTenant?.name || form.organization.trim() || "Platform",
      tenantId: linkedTenant?.id || "",
      department: form.department.trim(),
      tenant: linkedTenant?.name || form.tenant.trim() || "All Tenants"
    };

    if (editing !== null) {
      setUsers(previous =>
        previous.map(user =>
          user.id === editing
            ? { ...user, ...payload }
            : user
        )
      );

      logActivity(
        "User Updated",
        name,
        "Updated user account details"
      );
    } else {
      setUsers(previous => [
        ...previous,
        {
          ...payload,
          id: Date.now(),
          createdAt: new Date().toISOString(),
          lastLogin: null
        }
      ]);

      logActivity(
        "User Created",
        name,
        `Assigned ${payload.role} role`
      );
    }

    closeForm();
  }

  function deleteUser(user) {
    if (!window.confirm(
      `Delete platform user "${user.name}"?`
    )) return;

    setUsers(previous =>
      previous.filter(item => item.id !== user.id)
    );

    setViewId(null);
    logActivity(
      "User Deleted",
      user.name,
      "Removed local platform user"
    );
  }

  function changeStatus(user, status) {
    if (user.status === status) return;

    if (!window.confirm(
      `Change "${user.name}" status to ${status}?`
    )) return;

    setUsers(previous =>
      previous.map(item =>
        item.id === user.id
          ? { ...item, status }
          : item
      )
    );

    logActivity(
      "Account Status Changed",
      user.name,
      `${user.status} → ${status}`
    );
  }

  function exportUsers() {
    exportCSV(
      "platform-users.csv",
      [
        "User ID", "Name", "Email", "Mobile", "Role",
        "Organization", "Department", "Tenant Access",
        "Status", "Created Date", "Last Login"
      ],
      filtered.map(user => [
        user.id,
        user.name,
        user.email,
        user.mobile,
        user.role,
        user.organization,
        user.department,
        user.tenant,
        user.status,
        user.createdAt,
        user.lastLogin
      ])
    );
  }

  function exportHistory() {
    exportCSV(
      "platform-user-activity.csv",
      [
        "Activity ID",
        "User",
        "Action",
        "Description",
        "Date and Time",
        "IP Address",
        "Status"
      ],
      filteredHistory.map(item => [
        item.id,
        item.userName,
        item.action,
        item.details,
        item.timestamp,
        item.ipAddress,
        item.status
      ])
    );
  }

  const isAccessTab = [
    "suspensions",
    "approvals"
  ].includes(tab);

  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <div className="pu-page">
      <div className="pu-header">
        <div>
          <p>
            Manage platform accounts and employee access restrictions.
          </p>
        </div>

        {!isAccessTab && (
          <button
            type="button"
            className="pu-primary"
            onClick={addUser}
          >
            <Plus size={18} />
            Add User
          </button>
        )}
      </div>

      <div className="pu-tabs" role="tablist">
        {TABS.map(item => {
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={
                tab === item.id
                  ? "sa-pill-kpi active"
                  : "sa-pill-kpi"
              }
              onClick={() => setTab(item.id)}
            >
              <Icon size={16} />
              {item.label}
            </button>
          );
        })}
      </div>

      <div
        id="pu-main-content"
        className={tab === "overview" ? "pu-overview-flow" : ""}
      >

        {/* OVERVIEW TAB */}

        {tab === "overview" && (
          <>
            <div className="pu-overview-heading">
              <div>
                <h2>Platform Users Overview</h2>

                <p>
                  Monitor user accounts, roles,
                  access and platform activity.
                </p>
              </div>

              <span className="pu-live-label">
                <Activity size={15} />
                User Summary
              </span>
            </div>

            <div className="pu-stats pu-stats-four">
              {[
                ["Total Users", total, Users, "All", "total"],
                ["Active Users", active, UserCheck, "Active", "active"],
                ["Inactive Users", inactive, UserX, "Inactive", "inactive"],
                ["Suspended Users", suspended, Ban, "Suspended", "suspended"]
              ].map(([title, value, icon, status, type]) => (
                <StatCard
                  key={title}
                  title={title}
                  value={value}
                  icon={icon}
                  type={type}
                  subtitle="View platform accounts"
                  onClick={() => filterStat(status)}
                />
              ))}
            </div>

            <EmployeeAccessManagement
              tab="overview"
              onActivity={logActivity}
              onViewHistory={viewActivityHistory}
            />

            <div className="pu-overview-grid">

              <section className="pu-panel">
                <div className="pu-panel-head">
                  <div>
                    <h3>User Status Distribution</h3>
                    <p>Active, inactive and suspended users</p>
                  </div>

                  <Users size={19} />
                </div>

                <div className="pu-distribution">
                  <div
                    className="pu-donut"
                    style={{
                      background: total
                        ? `conic-gradient(
                          #62ddc8 0% ${(active / total) * 100}%,
                          #9c8cff ${(active / total) * 100}%
                          ${((active + inactive) / total) * 100}%,
                          #ff9e80 ${((active + inactive) / total) * 100}%
                          100%
                        )`
                        : "conic-gradient(#39535c 0% 100%)"
                    }}
                  >
                    <div className="pu-donut-inner">
                      <strong>{total}</strong>
                      <span>Total Users</span>
                    </div>
                  </div>

                  <div className="pu-legend">
                    {[
                      ["Active", active],
                      ["Inactive", inactive],
                      ["Suspended", suspended]
                    ].map(([label, count]) => (
                      <button
                        type="button"
                        className="pu-legend-filter"
                        key={label}
                        onClick={() =>
                          filterDistribution({ status: label })
                        }
                      >
                        <span>
                          <i className={
                            `pu-legend-dot ${label.toLowerCase()}`
                          } />
                          {label}
                        </span>

                        <strong>{count}</strong>
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <section className="pu-panel">
                <div className="pu-panel-head">
                  <div>
                    <h3>Role Distribution</h3>
                    <p>Users grouped by assigned roles</p>
                  </div>

                  <ShieldCheck size={19} />
                </div>

                <div className="pu-role-bars">
                  {roleCounts.map(role => (
                    <button
                      type="button"
                      className="pu-role-row"
                      key={role.name}
                      onClick={() =>
                        filterDistribution({ role: role.name })
                      }
                    >
                      <div>
                        <span>{role.name}</span>
                        <strong>{role.count}</strong>
                      </div>

                      <div className="pu-progress">
                        <div style={{
                          width: `${
                            total ? role.count / total * 100 : 0
                          }%`
                        }} />
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            </div>

            <section className="pu-panel pu-overview-summary">
              <div className="pu-panel-head">
                <div>
                  <h3>Platform User Summary</h3>
                  <p>Account status and assigned access roles</p>
                </div>

                <button
                  type="button"
                  className="pu-text-button"
                  onClick={() => navigate("users")}
                >
                  View All Users
                  <ArrowRight size={16} />
                </button>
              </div>

              <div className="pu-summary-list">
                {users.slice(0, 6).map(user => (
                  <div className="pu-summary-row" key={user.id}>
                    <div className="pu-user-identity">
                      <div className="pu-avatar">
                        {user.name.charAt(0).toUpperCase()}
                      </div>

                      <div>
                        <strong>{user.name}</strong>
                        <small>{user.email}</small>
                      </div>
                    </div>

                    <span className="pu-summary-role">
                      {user.role}
                    </span>

                    <span className="pu-summary-org">
                      {user.organization}
                    </span>

                    <StatusBadge status={user.status} />

                    <IconButton
                      icon={Eye}
                      title={`View ${user.name}`}
                      onClick={() => setViewId(user.id)}
                    />
                  </div>
                ))}

                {!users.length && (
                  <EmptyState
                    icon={Users}
                    title="No platform users"
                    description="Add your first platform user."
                  />
                )}
              </div>
            </section>

            <div className="pu-overview-grid">
              <section className="pu-panel">
                <div className="pu-panel-head">
                  <div>
                    <h3>Quick Actions</h3>
                    <p>Frequently used platform operations</p>
                  </div>

                  <Settings2 size={19} />
                </div>

                <div className="pu-quick-grid">
                  {[
                    [
                      "Add New User", "Create platform account",
                      Plus, addUser
                    ],
                    [
                      "Manage Users", "Search and update accounts",
                      Users, () => navigate("users")
                    ],
                    [
                      "Activity History", "Review account changes",
                      History, () => navigate("history")
                    ],
                    [
                      "Suspension & Termination", "Manage employee access",
                      Ban, () => navigate("suspensions")
                    ],
                    [
                      "Approval Requests", "Review cancellation requests",
                      ClipboardCheck, () => navigate("approvals")
                    ]
                  ].map(([label, desc, Icon, action]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={action}
                    >
                      <span><Icon size={18} /></span>

                      <div>
                        <strong>{label}</strong>
                        <small>{desc}</small>
                      </div>

                      <ArrowRight size={15} />
                    </button>
                  ))}
                </div>
              </section>

              <section className="pu-panel">
                <div className="pu-panel-head">
                  <div>
                    <h3>Recent Activity</h3>
                    <p>Latest platform user changes</p>
                  </div>

                  <button
                    type="button"
                    className="pu-text-button"
                    onClick={() => navigate("history")}
                  >
                    View All
                    <ArrowRight size={16} />
                  </button>
                </div>

                <div className="pu-activity-list">
                  {recentHistory.map(item => (
                    <div
                      className="pu-activity-item"
                      key={item.id}
                    >
                      <span className="pu-activity-icon">
                        <Activity size={16} />
                      </span>

                      <div>
                        <strong>{item.action}</strong>

                        <p>
                          {item.userName} — {item.details}
                        </p>

                        <small>
                          <Clock3 size={12} />
                          {formatDate(item.timestamp)}
                        </small>
                      </div>
                    </div>
                  ))}

                  {!recentHistory.length && (
                    <EmptyState
                      icon={History}
                      title="No activity recorded"
                      description="User changes will appear here."
                    />
                  )}
                </div>
              </section>
            </div>
          </>
        )}

        {/* ALL PLATFORM USERS TAB */}

        {tab === "users" && (
          <>
            <div className="pu-stats">
              <StatCard
                title="Total Users"
                value={total}
                icon={Users}
                subtitle="All platform users"
                onClick={() => filterStat("All")}
              />

              <StatCard
                title="Active Users"
                value={active}
                icon={UserCheck}
                subtitle="Active accounts"
                onClick={() => filterStat("Active")}
              />

              <StatCard
                title="Inactive Users"
                value={inactive + suspended}
                icon={UserX}
                subtitle="Inactive and suspended"
                onClick={() =>
                  filterStat("Inactive or Suspended")
                }
              />
            </div>

            <section className="pu-panel">
              <div className="pu-panel-head">
                <div>
                  <h2>All Platform Users</h2>

                  <p>
                    Manage existing platform accounts.
                    Employee and HR restrictions are managed
                    in Suspension & Termination.
                  </p>
                </div>

                <button
                  type="button"
                  className="pu-secondary"
                  onClick={exportUsers}
                >
                  <Download size={16} />
                  Export CSV
                </button>
              </div>

              <div className="pu-toolbar">
                <div className="pu-search">
                  <Search size={17} />

                  <input
                    placeholder="Search users..."
                    value={search}
                    onChange={event => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                  />
                </div>

                <select
                  value={roleFilter}
                  aria-label="Filter by role"
                  onChange={event => {
                    setRoleFilter(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="All">All Roles</option>

                  {roles.map(role => (
                    <option key={role.name} value={role.name}>
                      {role.name}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  aria-label="Filter by status"
                  onChange={event => {
                    setStatusFilter(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="All">All Status</option>

                  {STATUS_OPTIONS.map(status => (
                    <option key={status}>{status}</option>
                  ))}

                  <option value="Inactive or Suspended">
                    Inactive or Suspended
                  </option>

                  {statusFilter === "Pending" && (
                    <option>Pending</option>
                  )}
                </select>

                <select
                  value={organizationFilter}
                  aria-label="Filter by organization"
                  onChange={event => {
                    setOrganizationFilter(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="All">All Organizations</option>

                  {organizations.map(organization => (
                    <option key={organization}>
                      {organization}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className="pu-secondary"
                  onClick={resetFilters}
                >
                  <RotateCcw size={16} />
                  Reset
                </button>
              </div>

              <p className="pu-count">
                Showing {filtered.length} of {users.length} users
              </p>

              <div className="pu-table-wrap">
                <table className="pu-table">
                  <thead>
                    <tr>
                      {[
                        "User ID", "Name", "Email", "Role",
                        "Organization", "Tenant Access", "Status",
                        "Created Date", "Last Login", "Actions"
                      ].map(label => (
                        <th key={label}>{label}</th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {paginated.map(user => (
                      <tr key={user.id}>
                        <td>{String(user.id).startsWith("PU-")
                          ? user.id
                          : `PU-${user.id}`}</td>

                        <td>
                          <div className="pu-table-user">
                            <span className="pu-avatar">
                              {user.name.charAt(0).toUpperCase()}
                            </span>

                            <strong>{user.name}</strong>
                          </div>
                        </td>

                        <td>{user.email}</td>
                        <td>{user.role}</td>
                        <td>{user.organization}</td>
                        <td>{user.tenant}</td>

                        <td>
                          <StatusBadge status={user.status} />
                        </td>
                        <td>{formatDate(user.createdAt)}</td>
                        <td>{formatDate(user.lastLogin)}</td>

                        <td>
                          <div className="pu-table-actions">
                            <IconButton
                              icon={Eye}
                              title={`View ${user.name}`}
                              onClick={() => setViewId(user.id)}
                            />

                            <IconButton
                              icon={Pencil}
                              title={`Edit ${user.name}`}
                              onClick={() => editUser(user)}
                            />

                            <IconButton
                              icon={Power}
                              title={
                                user.status === "Active"
                                  ? "Deactivate"
                                  : "Activate"
                              }
                              onClick={() =>
                                changeStatus(
                                  user,
                                  user.status === "Active"
                                    ? "Inactive"
                                    : "Active"
                                )
                              }
                            />

                            <IconButton
                              icon={Ban}
                              title={user.status === "Suspended"
                                ? "Reactivate platform account"
                                : "Suspend platform account"}
                              onClick={() =>
                                changeStatus(
                                  user,
                                  user.status === "Suspended"
                                    ? "Active"
                                    : "Suspended"
                                )
                              }
                            />

                            <IconButton
                              icon={Trash2}
                              title="Delete local platform account"
                              danger
                              onClick={() => deleteUser(user)}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}

                    {!paginated.length && (
                      <tr>
                        <td colSpan={10} className="pu-empty-cell">
                          No matching users found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <Pagination
                page={currentPage}
                totalPages={totalPages}
                setPage={setPage}
              />
            </section>
          </>
        )}

        {/* ACTIVITY HISTORY */}

        {tab === "history" && (
          <section className="pu-panel">
            <div className="pu-panel-head">
              <div>
                <h2>Activity History</h2>
                <p>Locally recorded platform user activities.</p>
              </div>

              <div className="pu-table-actions">
                <span className="pu-history-count">
                  <History size={15} />
                  {filteredHistory.length} of {history.length} activities
                </span>
                <button
                  type="button"
                  className="pu-secondary"
                  onClick={exportHistory}
                >
                  <Download size={16} />
                  Export CSV
                </button>
              </div>
            </div>

            <div className="pu-history-filters">
              <div className="pu-search">
                <Search size={16} />

                <input
                  value={historySearch}
                  onChange={event =>
                    setHistorySearch(event.target.value)
                  }
                  placeholder="Search activity, user, IP address or status..."
                />
              </div>

              <select
                value={historyRoleFilter}
                onChange={event =>
                  setHistoryRoleFilter(event.target.value)
                }
                aria-label="Filter activity by role"
              >
                <option value="All">All Roles</option>

                {historyRoles.map(role => (
                  <option key={role}>{role}</option>
                ))}
              </select>

              <select
                value={historyTypeFilter}
                onChange={event =>
                  setHistoryTypeFilter(event.target.value)
                }
                aria-label="Filter activity type"
              >
                <option value="All">All Activity Types</option>

                {historyTypes.map(type => (
                  <option key={type}>{type}</option>
                ))}
              </select>

              <label>
                From

                <input
                  type="date"
                  value={historyFrom}
                  onChange={event =>
                    setHistoryFrom(event.target.value)
                  }
                />
              </label>

              <label>
                To

                <input
                  type="date"
                  value={historyTo}
                  onChange={event =>
                    setHistoryTo(event.target.value)
                  }
                />
              </label>

              <button
                type="button"
                className="pu-secondary"
                onClick={() => {
                  setHistorySearch("");
                  setHistoryRoleFilter("All");
                  setHistoryTypeFilter("All");
                  setHistoryFrom("");
                  setHistoryTo("");
                }}
              >
                <RotateCcw size={15} />
                Reset
              </button>
            </div>

            <div className="pu-table-wrap">
              <table className="pu-table">
                <thead>
                  <tr>
                    <th>Activity ID</th>
                    <th>User</th>
                    <th>Action</th>
                    <th>Description</th>
                    <th>Date and Time</th>
                    <th>IP Address</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredHistory.map(item => (
                    <tr key={item.id}>
                      <td>{item.id}</td>
                      <td>{item.userName || "Not provided"}</td>
                      <td>
                        <span className="pu-history-action">
                          {item.action}
                        </span>
                      </td>
                      <td>{item.details}</td>
                      <td>
                        <span className="pu-date">
                          <CalendarDays size={15} />
                          {formatDate(item.timestamp)}
                        </span>
                      </td>
                      <td>{item.ipAddress || "127.0.0.1"}</td>
                      <td><StatusBadge status={item.status || "Completed"} /></td>
                    </tr>
                  ))}

                  {!filteredHistory.length && (
                    <tr>
                      <td colSpan={7} className="pu-empty-cell">
                        No activities recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* BACKEND-CONNECTED TABS */}

        {isAccessTab && (
          <EmployeeAccessManagement
            tab={tab}
            onActivity={logActivity}
            onViewHistory={viewActivityHistory}
          />
        )}
      </div>

      {/* ADD / EDIT PLATFORM USER MODAL */}

      {showForm && (
        <Modal
          title={
            editing !== null
              ? "Edit Platform User"
              : "Add Platform User"
          }
          subtitle="Configure account details and platform access."
          onClose={closeForm}
          wide
        >
          <form onSubmit={saveUser}>
            <h3 className="pu-section-title">
              Personal Information
            </h3>

            <div className="pu-form-grid">
              {[
                ["Full Name *", "name", "text", true],
                ["Email Address *", "email", "email", true],
                ["Mobile Number", "mobile", "tel", false],
                ["Department", "department", "text", false]
              ].map(([label, key, type, required]) => (
                <label key={key}>
                  {label}

                  <input
                    required={required}
                    type={type}
                    value={form[key]}
                    maxLength={key === "name" ? 100 : undefined}
                    onChange={event =>
                      setForm(previous => ({
                        ...previous,
                        [key]: event.target.value
                      }))
                    }
                  />
                </label>
              ))}
            </div>

            <h3 className="pu-section-title">
              Account & Access
            </h3>

            <div className="pu-form-grid">
              <label>
                Role *

                <select
                  value={form.role}
                  onChange={event =>
                    setForm(previous => ({
                      ...previous,
                      role: event.target.value,
                      permissions: null
                    }))
                  }
                >
                  {roles.map(role => (
                    <option key={role.name}>
                      {role.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Account Status

                <select
                  value={form.status}
                  onChange={event =>
                    setForm(previous => ({
                      ...previous,
                      status: event.target.value
                    }))
                  }
                >
                  {STATUS_OPTIONS.map(status => (
                    <option key={status}>{status}</option>
                  ))}
                </select>
              </label>

              <label>
                Organization

                <input
                  list="platform-user-organizations"
                  value={form.organization}
                  onChange={event =>
                    setForm(previous => ({
                      ...previous,
                      organization: event.target.value
                    }))
                  }
                />
                <datalist id="platform-user-organizations">
                  <option value="Platform" />
                  {tenantRecords.map((tenant) => (
                    <option key={tenant.id} value={tenant.name} />
                  ))}
                </datalist>
              </label>

              <label>
                Tenant Access

                <input
                  value={form.tenant}
                  onChange={event =>
                    setForm(previous => ({
                      ...previous,
                      tenant: event.target.value
                    }))
                  }
                />
              </label>
            </div>

            {formError && (
              <p className="pu-error">{formError}</p>
            )}

            <div className="pu-actions">
              <button
                type="button"
                className="pu-secondary"
                onClick={closeForm}
              >
                Cancel
              </button>

              <button type="submit" className="pu-primary">
                <Save size={16} />

                {editing !== null
                  ? "Update User"
                  : "Save User"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* VIEW USER MODAL */}

      {selectedUser && (
        <Modal
          title="Platform User Profile"
          subtitle="User account and access information."
          onClose={() => setViewId(null)}
          wide
        >
          <div className="pu-profile-top">
            <div className="pu-avatar pu-avatar-large">
              {selectedUser.name.charAt(0).toUpperCase()}
            </div>

            <div>
              <h3>{selectedUser.name}</h3>
              <p>{selectedUser.email}</p>

              <StatusBadge status={selectedUser.status} />
            </div>
          </div>

          <div className="pu-detail-grid">
            {[
              ["User ID", `PU-${selectedUser.id}`],
              ["Role", selectedUser.role],
              ["Mobile", selectedUser.mobile || "Not provided"],
              ["Department", selectedUser.department || "Not assigned"],
              ["Organization", selectedUser.organization],
              ["Tenant Access", selectedUser.tenant],
              ["Created At", formatDate(selectedUser.createdAt)],
              ["Last Login", formatDate(selectedUser.lastLogin)]
            ].map(([label, value]) => (
              <div className="pu-detail" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>

          <div className="pu-actions">
            <button
              type="button"
              className="pu-secondary"
              onClick={() => setViewId(null)}
            >
              Close
            </button>

            <button
              type="button"
              className="pu-primary"
              onClick={() => editUser(selectedUser)}
            >
              <Pencil size={16} />
              Edit User
            </button>
          </div>
        </Modal>
      )}

    </div>
  );
}

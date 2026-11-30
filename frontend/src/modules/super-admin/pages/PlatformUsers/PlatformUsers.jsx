import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { notifySaveSuccess } from "../../utils/saveNavigation";
import { employeeAccessApi } from "../../../../api/client.js";
import { useAuth } from "../../../../auth/AuthContext.jsx";

import {
  Plus, Search, Pencil, Trash2, Eye, Power,
  Users, UserCheck, UserX, ShieldCheck,
  LayoutDashboard, List, History, Settings2,
  ArrowRight, Activity, Clock3, CalendarDays,
  X, Check, RotateCcw, LockKeyhole,
  ChevronLeft, ChevronRight, Ban, Shield,
  Download, Save, ClipboardCheck, AlertCircle,
  RefreshCw
} from "lucide-react";

import "./PlatformUsers.css";

// ============================================================
// CONFIGURATION
// ============================================================

const USERS_KEY = "hrms.superadmin.platformusers.v2";
const HISTORY_KEY = "superAdminPlatformUserActivity";
const LEGACY_HISTORY_KEY =
  "hrms.superadmin.platformusers.history.v1";
const ROLES_KEY = "hrms.superadmin.platformusers.roles.v1";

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
  department: "",
  tenant: "All Tenants",
  permissions: null
};

const INITIAL_USERS = [
  {
    ...EMPTY_FORM,
    id: 1,
    name: "Admin One",
    email: "admin1@example.com",
    department: "Administration",
    createdAt: "2026-11-01T09:00:00",
    lastLogin: null
  },
  {
    ...EMPTY_FORM,
    id: 2,
    name: "Support User",
    email: "support@example.com",
    role: "Support",
    department: "Support",
    createdAt: "2026-11-02T09:00:00",
    lastLogin: null
  },
  {
    ...EMPTY_FORM,
    id: 3,
    name: "Manager One",
    email: "manager@example.com",
    role: "Manager",
    status: "Inactive",
    department: "Management",
    createdAt: "2026-11-03T09:00:00",
    lastLogin: null
  }
];

const INITIAL_HISTORY = [
  {
    id: "PU-DEMO-001",
    action: "User Created",
    userName: "Admin One",
    details: "Created a Platform Admin account",
    timestamp: "2026-11-24T10:30:00"
  },
  {
    id: "PU-DEMO-002",
    action: "Role Updated",
    userName: "Support User",
    details: "Updated Support role permissions",
    timestamp: "2026-11-24T09:45:00"
  },
  {
    id: "PU-DEMO-003",
    action: "User Activated",
    userName: "Manager One",
    details: "Activated platform user account",
    timestamp: "2026-11-23T16:20:00"
  },
  {
    id: "PU-DEMO-004",
    action: "User Deactivated",
    userName: "Manager Two",
    details: "Deactivated user account",
    timestamp: "2026-11-23T14:15:00"
  },
  {
    id: "PU-DEMO-005",
    action: "Permissions Updated",
    userName: "Admin One",
    details: "Updated module access permissions",
    timestamp: "2026-11-22T11:30:00"
  },
  {
    id: "PU-DEMO-006",
    action: "Password Reset",
    userName: "Support User",
    details: "Password reset initiated",
    timestamp: "2026-11-22T10:15:00"
  },
  {
    id: "PU-DEMO-007",
    action: "Role Assigned",
    userName: "Manager One",
    details: "Assigned Manager role",
    timestamp: "2026-11-21T15:40:00"
  },
  {
    id: "PU-DEMO-008",
    action: "User Updated",
    userName: "Admin One",
    details: "Updated user profile information",
    timestamp: "2026-11-20T12:10:00"
  }
].map(item => ({
  ...item,
  performedBy: "Super Admin"
}));

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "users", label: "All Users", icon: List },
  { id: "roles", label: "Roles & Permissions", icon: ShieldCheck },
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

function normalizeUser(user) {
  const safe = user && typeof user === "object" ? user : {};

  return {
    ...EMPTY_FORM,
    ...safe,
    id: safe.id ?? Date.now(),
    name: String(safe.name || "Unnamed User"),
    email: String(safe.email || ""),
    mobile: String(safe.mobile || ""),
    role: String(safe.role || "Support"),
    organization: String(safe.organization || "Platform"),
    department: String(safe.department || ""),
    tenant: String(safe.tenant || "All Tenants"),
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
  return readStorage(
    HISTORY_KEY,
    readStorage(LEGACY_HISTORY_KEY, INITIAL_HISTORY)
  ).map(item => ({
    ...item,
    performedBy: item.performedBy || "Super Admin"
  }));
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

  const blob = new Blob(
    ["\uFEFF", csv],
    { type: "text/csv;charset=utf-8" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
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
      <div>
        <span>{title}</span>
        <strong>{value}</strong>
        <small>{subtitle}</small>
      </div>

      <div className="pu-stat-icon">
        <Icon size={22} />
      </div>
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
// Uses actual backend records, not platform demo accounts.
// ============================================================

function EmployeeAccessManagement({ tab }) {
  const { user } = useAuth();

  const actorId = String(
    user?.employee_id ||
    user?.employeeId ||
    user?.id ||
    ""
  );

  const [records, setRecords] = useState([]);
  const [requests, setRequests] = useState([]);
  const [summary, setSummary] = useState(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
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
  const [requestRecord, setRequestRecord] = useState(null);
  const [reviewRecord, setReviewRecord] = useState(null);

  const [requestReason, setRequestReason] = useState("");
  const [requestRemarks, setRequestRemarks] = useState("");
  const [reviewReason, setReviewReason] = useState("");
  const [decision, setDecision] = useState("APPROVED");

  const refresh = () => setRefreshKey(value => value + 1);

  useEffect(() => {
    setSearch("");
    setRoleFilter("ALL");
    setStatusFilter("ALL");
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
      setLoadError("");

      try {
        const options = {
          signal: controller.signal
        };

        const [recordsResponse, requestsResponse, counts] =
          await Promise.all([
            employeeAccessApi.getSuspensions({}, options),
            employeeAccessApi.getApprovalRequests({}, options),
            employeeAccessApi.getSummary(options)
          ]);

        if (!active) return;

        setRecords(
          Array.isArray(recordsResponse.data)
            ? recordsResponse.data
            : []
        );

        setRequests(
          Array.isArray(requestsResponse.data)
            ? requestsResponse.data
            : []
        );

        setSummary(counts.counts || null);
      } catch (error) {
        if (!active || error.name === "AbortError") return;

        setLoadError(
          error.message || "Could not load employee access records."
        );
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

  const filtered = useMemo(() => {
    const source = isApprovalTab ? requests : records;
    const term = search.trim().toLowerCase();

    return source.filter(item => {
      const status = isApprovalTab
        ? item.approval_status
        : item.effective_status;

      const text = [
        item.id,
        item.employee_id,
        item.employee_name,
        item.employee_role,
        item.department,
        item.reason
      ].join(" ").toLowerCase();

      return (
        text.includes(term) &&
        (statusFilter === "ALL" || status === statusFilter) &&
        (roleFilter === "ALL" ||
          item.employee_role === roleFilter)
      );
    });
  }, [
    records,
    requests,
    isApprovalTab,
    search,
    roleFilter,
    statusFilter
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

  // ----------------------------------------------------------
  // CREATE SUSPENSION / TERMINATION
  // ----------------------------------------------------------

  function openForm() {
    setForm({
      ...EMPTY_ACCESS_FORM,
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
  }, [showForm, form.employeeId, actorId]);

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

    setBusy(true);

    try {
      const result = permanent
        ? await employeeAccessApi.terminateEmployee(payload)
        : await employeeAccessApi.suspendEmployee(payload);

      notifySaveSuccess(
        result.message || "Employee access action recorded."
      );

      setShowForm(false);
      setVerified(null);

      setForm({
        ...EMPTY_ACCESS_FORM,
        startDate: today()
      });

      refresh();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
  }

  // ----------------------------------------------------------
  // CANCELLATION REQUEST
  // ----------------------------------------------------------

  function openCancellation(record) {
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

    setBusy(true);
    setFormError("");

    try {
      const result =
        await employeeAccessApi.requestCancellation(
          requestRecord.id,
          {
            reason: requestReason,
            remarks: requestRemarks
          }
        );

      notifySaveSuccess(
        result.message || "Cancellation request submitted."
      );

      setRequestRecord(null);
      refresh();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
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

    setBusy(true);
    setFormError("");

    try {
      const result = decision === "APPROVED"
        ? await employeeAccessApi.approveRequest(
            reviewRecord.id,
            reviewReason
          )
        : await employeeAccessApi.rejectRequest(
            reviewRecord.id,
            reviewReason
          );

      notifySaveSuccess(result.message);

      setReviewRecord(null);
      refresh();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function withdrawRequest(record) {
    if (busy) return;

    if (!window.confirm("Withdraw this pending request?")) {
      return;
    }

    setBusy(true);

    try {
      await employeeAccessApi.withdrawRequest(record.id);

      notifySaveSuccess("Request withdrawn successfully.");

      refresh();
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setBusy(false);
    }
  }

  function exportRecords() {
    if (isApprovalTab) {
      exportCSV(
        "employee-access-requests.csv",
        [
          "Request ID",
          "Employee ID",
          "Employee Name",
          "Request Type",
          "Reason",
          "Status",
          "Requested By",
          "Reviewed By"
        ],
        filtered.map(item => [
          item.id,
          item.employee_id,
          item.employee_name,
          item.request_type,
          item.reason,
          item.approval_status,
          item.requested_by,
          item.reviewed_by
        ])
      );
    } else {
      exportCSV(
        "employee-access-actions.csv",
        [
          "Employee ID",
          "Employee Name",
          "Role",
          "Action",
          "Start Date",
          "End Date",
          "Reason",
          "Status",
          "Created By"
        ],
        filtered.map(item => [
          item.employee_id,
          item.employee_name,
          item.employee_role,
          item.action_type,
          item.start_date,
          item.end_date,
          item.reason,
          item.effective_status,
          item.created_by
        ])
      );
    }
  }

  function filterKpi(status) {
    setStatusFilter(status);
    setPage(1);
  }

  const count = key =>
    loading || loadError ? "—" : summary?.[key] ?? "—";

  const approvalCount = status =>
    loading || loadError
      ? "—"
      : requests.filter(
          item => item.approval_status === status
        ).length;

  return (
    <>
      <div className="pu-overview-heading">
        <div>
          <h2>
            {isApprovalTab
              ? "Approval Requests"
              : "Suspension & Termination"}
          </h2>

          <p>
            {isApprovalTab
              ? "Review cancellation and termination reversal requests."
              : "Manage employee and HR attendance and account restrictions."}
          </p>
        </div>

        <button
          className="pu-secondary"
          type="button"
          onClick={refresh}
          disabled={loading || busy}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      {!isApprovalTab ? (
        <div className="pu-stats">
          {[
            ["Active Suspensions", "activeSuspensions",
              Ban, "SUSPENDED"],
            ["Scheduled Actions", "scheduledActions",
              CalendarDays, "SCHEDULED"],
            ["Terminated Users", "terminatedUsers",
              UserX, "TERMINATED"],
            ["Expired Suspensions", "expiredSuspensions",
              Clock3, "EXPIRED"],
            ["Cancelled Suspensions", "cancelledSuspensions",
              RotateCcw, "CANCELLED"],
            ["Reversed Terminations", "reversedTerminations",
              UserCheck, "REVERSED"]
          ].map(([title, key, icon, status]) => (
            <StatCard
              key={key}
              title={title}
              value={count(key)}
              icon={icon}
              subtitle="View records"
              onClick={() => filterKpi(status)}
            />
          ))}
        </div>
      ) : (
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
      )}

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
                : "Verified employee accounts from the HRMS database."}
            </p>
          </div>

          <div className="pu-table-actions">
            <button
              type="button"
              className="pu-secondary"
              disabled={loading || !!loadError}
              onClick={exportRecords}
            >
              <Download size={16} />
              Export CSV
            </button>

            {!isApprovalTab && (
              <button
                type="button"
                className="pu-primary"
                disabled={loading || !!loadError}
                onClick={openForm}
              >
                <Plus size={17} />
                New Action
              </button>
            )}
          </div>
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
            value={statusFilter}
            aria-label="Record status"
            onChange={event => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="ALL">All Statuses</option>

            {(isApprovalTab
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
              setStatusFilter("ALL");
              setPage(1);
            }}
          >
            <RotateCcw size={16} />
            Reset
          </button>
        </div>

        {loadError && (
          <div className="pu-error" role="alert">
            <strong>Unable to load records</strong>
            <p>{loadError}</p>

            <button
              type="button"
              className="pu-secondary"
              onClick={refresh}
            >
              Try Again
            </button>
          </div>
        )}

        {loading ? (
          <EmptyState
            icon={RefreshCw}
            title="Loading records..."
            description="Connecting to the HRMS backend."
          />
        ) : !loadError && (
          <>
            <p className="pu-count">
              Showing {filtered.length} matching records
            </p>

            <div className="pu-table-wrap">
              <table className="pu-table">
                <thead>
                  {isApprovalTab ? (
                    <tr>
                      <th>Employee ID</th>
                      <th>Employee</th>
                      <th>Request Type</th>
                      <th>Reason</th>
                      <th>Requested By</th>
                      <th>Requested At</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  ) : (
                    <tr>
                      <th>Employee ID</th>
                      <th>Employee</th>
                      <th>Role</th>
                      <th>Action Type</th>
                      <th>Start Date</th>
                      <th>End Date</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  )}
                </thead>

                <tbody>
                  {paginated.map(record => (
                    <tr key={record.id}>
                      <td>{record.employee_id}</td>

                      <td>
                        <div className="pu-table-user">
                          <span className="pu-avatar">
                            {(record.employee_name || "?")
                              .charAt(0)
                              .toUpperCase()}
                          </span>

                          <strong>
                            {record.employee_name}
                          </strong>
                        </div>
                      </td>

                      {isApprovalTab ? (
                        <>
                          <td>
                            {displayLabel(record.request_type)}
                          </td>

                          <td>{record.reason}</td>
                          <td>{record.requested_by}</td>

                          <td>
                            {formatDate(record.created_at)}
                          </td>

                          <td>
                            <StatusBadge
                              status={record.approval_status}
                            />
                          </td>
                        </>
                      ) : (
                        <>
                          <td>
                            {displayLabel(record.employee_role)}
                          </td>

                          <td>
                            {displayLabel(record.action_type)}
                          </td>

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
                        <div className="pu-table-actions">
                          <IconButton
                            icon={Eye}
                            title="View details"
                            onClick={() => setViewRecord(record)}
                          />

                          {isApprovalTab ? (
                            record.approval_status === "PENDING" &&
                            (
                              actorId &&
                              String(record.requested_by) === actorId
                              ? (
                                <IconButton
                                  icon={RotateCcw}
                                  title="Withdraw request"
                                  disabled={busy}
                                  onClick={() =>
                                    withdrawRequest(record)
                                  }
                                />
                              ) : (
                                <>
                                  <IconButton
                                    icon={Check}
                                    title="Approve request"
                                    disabled={busy}
                                    onClick={() =>
                                      openReview(record, "APPROVED")
                                    }
                                  />

                                  <IconButton
                                    icon={X}
                                    title="Reject request"
                                    danger
                                    disabled={busy}
                                    onClick={() =>
                                      openReview(record, "REJECTED")
                                    }
                                  />
                                </>
                              )
                            )
                          ) : (
                            [
                              "SCHEDULED",
                              "SUSPENDED",
                              "TERMINATED"
                            ].includes(record.effective_status) &&
                            !record.cancellation_pending && (
                              <IconButton
                                icon={RotateCcw}
                                title={
                                  record.action_type ===
                                  "PERMANENT_TERMINATION"
                                    ? "Request termination reversal"
                                    : "Request suspension cancellation"
                                }
                                onClick={() =>
                                  openCancellation(record)
                                }
                              />
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {!paginated.length && (
                    <tr>
                      <td colSpan={8} className="pu-empty-cell">
                        No matching records found.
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
        )}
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
                  value={form.employeeId}
                  disabled={busy}
                  placeholder="Enter Employee ID"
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
          title="Employee Access Details"
          subtitle="Recorded action and request information."
          onClose={() => setViewRecord(null)}
          wide
        >
          <div className="pu-detail-grid">
            {[
              ["Record ID", viewRecord.id],
              ["Employee ID", viewRecord.employee_id],
              ["Employee Name", viewRecord.employee_name],
              ["Role", displayLabel(viewRecord.employee_role)],
              ["Department", viewRecord.department],
              ["Action Type", displayLabel(viewRecord.action_type)],
              ["Start Date", formatDateOnly(viewRecord.start_date)],
              ["End Date", formatDateOnly(viewRecord.end_date)],
              ["Reason", viewRecord.reason],
              ["Remarks", viewRecord.remarks],
              [
                "Status",
                displayLabel(
                  viewRecord.approval_status ||
                  viewRecord.effective_status
                )
              ],
              [
                "Created / Requested By",
                viewRecord.requested_by || viewRecord.created_by
              ],
              ["Created At", formatDate(viewRecord.created_at)],
              ["Reviewed By", viewRecord.reviewed_by],
              ["Review Reason", viewRecord.review_reason],
              ["Reviewed At", formatDate(viewRecord.reviewed_at)]
            ].map(([label, value]) => (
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
                Review Reason *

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

  const [users, setUsers] = useState(() =>
    readStorage(USERS_KEY, INITIAL_USERS).map(normalizeUser)
  );

  const [roles, setRoles] = useState(readRoles);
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

  const [permissionUserId, setPermissionUserId] =
    useState(null);

  const [editingRole, setEditingRole] = useState(null);

  const [rolePermissions, setRolePermissions] =
    useState([]);

  const [historySearch, setHistorySearch] = useState("");

  const [historyRoleFilter, setHistoryRoleFilter] =
    useState("All");

  const [historyTypeFilter, setHistoryTypeFilter] =
    useState("All");

  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");

  const [accessSummary, setAccessSummary] = useState(null);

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
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(users));
    } catch (error) {
      console.warn("Could not save platform users.", error);
    }
  }, [users]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch (error) {
      console.warn("Could not save platform user history.", error);
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(ROLES_KEY, JSON.stringify(roles));
    } catch (error) {
      console.warn("Could not save platform roles.", error);
    }
  }, [roles]);

  useEffect(() => {
    if (tab !== "overview") return;

    let active = true;
    const controller = new AbortController();

    setAccessSummary(null);

    employeeAccessApi.getSummary({
      signal: controller.signal
    }).then(result => {
      if (active) setAccessSummary(result.counts || null);
    }).catch(() => {
      if (active) setAccessSummary(null);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [tab]);

  // ==========================================================
  // ACTIVITY LOGGING
  // ==========================================================

  function logActivity(action, userName, details) {
    const entry = {
      id: `PU-${Date.now()}-${Math.random()
        .toString(36).slice(2, 7)}`,
      action,
      userName,
      details,
      timestamp: new Date().toISOString(),
      performedBy: "Super Admin"
    };

    setHistory(previous => [entry, ...previous]);

    notifySaveSuccess(`${action} completed successfully.`);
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

  const organizations = [
    ...new Set(users.map(user => user.organization).filter(Boolean))
  ];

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

  const permissionUser = users.find(
    user => user.id === permissionUserId
  );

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
          item.action,
          item.userName,
          item.email,
          item.details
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

    const payload = {
      ...form,
      name,
      email,
      mobile: form.mobile.trim(),
      organization: form.organization.trim() || "Platform",
      department: form.department.trim(),
      tenant: form.tenant.trim() || "All Tenants"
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
    setPermissionUserId(null);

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

  // ==========================================================
  // USER / ROLE PERMISSIONS
  // ==========================================================

  function getEffectivePermissions(user) {
    if (!user) return [];

    return Array.isArray(user.permissions)
      ? user.permissions
      : roles.find(role => role.name === user.role)
          ?.permissions || [];
  }

  function toggleUserPermission(module) {
    if (!permissionUser) return;

    const current = getEffectivePermissions(permissionUser);

    const next = current.includes(module)
      ? current.filter(item => item !== module)
      : [...current, module];

    setUsers(previous =>
      previous.map(user =>
        user.id === permissionUser.id
          ? { ...user, permissions: next }
          : user
      )
    );

    logActivity(
      "Permission Updated",
      permissionUser.name,
      `Changed access to ${module}`
    );
  }

  function resetUserPermissions() {
    if (!permissionUser) return;

    setUsers(previous =>
      previous.map(user =>
        user.id === permissionUser.id
          ? { ...user, permissions: null }
          : user
      )
    );

    logActivity(
      "Permissions Reset",
      permissionUser.name,
      "Restored role-based permissions"
    );
  }

  function editRolePermissions(role) {
    setEditingRole(role.name);
    setRolePermissions([...role.permissions]);
  }

  function toggleRolePermission(module) {
    setRolePermissions(previous =>
      previous.includes(module)
        ? previous.filter(item => item !== module)
        : [...previous, module]
    );
  }

  function saveRolePermissions() {
    if (!editingRole) return;

    setRoles(previous =>
      previous.map(role =>
        role.name === editingRole
          ? { ...role, permissions: [...rolePermissions] }
          : role
      )
    );

    logActivity(
      "Role Permissions Updated",
      editingRole,
      "Updated default module access for role"
    );

    setEditingRole(null);
  }

  function exportUsers() {
    exportCSV(
      "platform-users.csv",
      [
        "ID", "Name", "Email", "Mobile", "Role",
        "Organization", "Department", "Tenant",
        "Status", "Created At"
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
        user.createdAt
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
            Manage platform accounts, roles, permissions
            and employee access restrictions.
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

      <div id="pu-main-content">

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

            <section
              className="pu-panel"
              style={{ marginBottom: "20px" }}
            >
              <div className="pu-panel-head">
                <div>
                  <h3>Employee Access Management</h3>

                  <p>
                    Employee and HR restrictions from the backend.
                    Platform account counts are shown separately.
                  </p>
                </div>

                <ShieldCheck size={19} />
              </div>

              <div className="pu-stats" style={{ marginBottom: 0 }}>
                {[
                  [
                    "Active Employee Suspensions",
                    "activeSuspensions", Ban, "suspensions"
                  ],
                  [
                    "Terminated Employees",
                    "terminatedUsers", UserX, "suspensions"
                  ],
                  [
                    "Pending Approvals",
                    "pendingApprovals", ClipboardCheck, "approvals"
                  ]
                ].map(([title, key, icon, target]) => (
                  <StatCard
                    key={key}
                    title={title}
                    value={accessSummary?.[key] ?? "—"}
                    icon={icon}
                    subtitle="View employee access records"
                    onClick={() => navigate(target)}
                  />
                ))}
              </div>

              {!accessSummary && (
                <p
                  className="pu-count"
                  style={{ marginTop: "12px" }}
                >
                  Employee access counts are unavailable until
                  the backend responds successfully.
                </p>
              )}
            </section>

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
                      "Roles & Permissions", "Configure module access",
                      ShieldCheck, () => navigate("roles")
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
                        "ID", "Name", "Email", "Role",
                        "Organization", "Tenant Access",
                        "Status", "Actions"
                      ].map(label => (
                        <th key={label}>{label}</th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {paginated.map(user => (
                      <tr key={user.id}>
                        <td>PU-{user.id}</td>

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
                              icon={LockKeyhole}
                              title="Manage permissions"
                              onClick={() =>
                                setPermissionUserId(user.id)
                              }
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
                              title="Suspend local platform account"
                              onClick={() =>
                                changeStatus(user, "Suspended")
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
                        <td colSpan={8} className="pu-empty-cell">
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

        {/* ROLES AND PERMISSIONS */}

        {tab === "roles" && (
          <section className="pu-panel">
            <div className="pu-panel-head">
              <div>
                <h2>Roles & Permissions</h2>
                <p>Configure default platform module permissions.</p>
              </div>

              <ShieldCheck size={21} />
            </div>

            <div className="pu-role-cards">
              {roles.map(role => (
                <div className="pu-role-card" key={role.name}>
                  <div className="pu-role-card-top">
                    <span className="pu-role-icon">
                      <Shield size={20} />
                    </span>

                    <span className="pu-role-users">
                      {users.filter(
                        user => user.role === role.name
                      ).length} users
                    </span>
                  </div>

                  <h3>{role.name}</h3>
                  <p>{role.description}</p>

                  <div className="pu-role-info">
                    <span>Module Permissions</span>

                    <strong>
                      {role.permissions.length}/{MODULES.length}
                    </strong>
                  </div>

                  <div className="pu-role-module-list">
                    {MODULES.map(module => {
                      const allowed =
                        role.permissions.includes(module);

                      return (
                        <div
                          key={module}
                          className={allowed ? "allowed" : "denied"}
                        >
                          {allowed
                            ? <Check size={14} />
                            : <X size={14} />}
                          {module}
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    className="pu-secondary pu-full-width"
                    onClick={() => editRolePermissions(role)}
                  >
                    <Pencil size={15} />
                    Edit Role Permissions
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ACTIVITY HISTORY */}

        {tab === "history" && (
          <section className="pu-panel">
            <div className="pu-panel-head">
              <div>
                <h2>Activity History</h2>
                <p>Locally recorded platform user activities.</p>
              </div>

              <span className="pu-history-count">
                <History size={15} />
                {filteredHistory.length} of {history.length} activities
              </span>
            </div>

            <div className="pu-history-filters">
              <div className="pu-search">
                <Search size={16} />

                <input
                  value={historySearch}
                  onChange={event =>
                    setHistorySearch(event.target.value)
                  }
                  placeholder="Search user, email or activity..."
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
                    <th>Date & Time</th>
                    <th>Activity</th>
                    <th>User / Role</th>
                    <th>Description</th>
                    <th>Performed By</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredHistory.map(item => (
                    <tr key={item.id}>
                      <td>
                        <span className="pu-date">
                          <CalendarDays size={15} />
                          {formatDate(item.timestamp)}
                        </span>
                      </td>

                      <td>
                        <span className="pu-history-action">
                          {item.action}
                        </span>
                      </td>

                      <td>{item.userName}</td>
                      <td>{item.details}</td>
                      <td>{item.performedBy || "Super Admin"}</td>
                    </tr>
                  ))}

                  {!filteredHistory.length && (
                    <tr>
                      <td colSpan={5} className="pu-empty-cell">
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
          <EmployeeAccessManagement tab={tab} />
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
                  value={form.organization}
                  onChange={event =>
                    setForm(previous => ({
                      ...previous,
                      organization: event.target.value
                    }))
                  }
                />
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

          <h3 className="pu-section-title">
            Effective Module Permissions
          </h3>

          <div className="pu-permission-grid">
            {MODULES.map(module => {
              const allowed =
                getEffectivePermissions(selectedUser)
                  .includes(module);

              return (
                <div
                  key={module}
                  className={
                    `pu-permission-item ${allowed ? "allowed" : "denied"}`
                  }
                >
                  {allowed
                    ? <Check size={15} />
                    : <X size={15} />}
                  {module}
                </div>
              );
            })}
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

      {/* USER PERMISSIONS MODAL */}

      {permissionUser && (
        <Modal
          title={`Manage Permissions — ${permissionUser.name}`}
          subtitle="Override or restore role-based permissions."
          onClose={() => setPermissionUserId(null)}
          wide
        >
          <div className="pu-permission-info">
            <ShieldCheck size={18} />

            <div>
              <strong>{permissionUser.role}</strong>

              <p>
                {Array.isArray(permissionUser.permissions)
                  ? "Custom user permissions are enabled."
                  : "Permissions inherited from assigned role."}
              </p>
            </div>
          </div>

          <div className="pu-permission-grid">
            {MODULES.map(module => (
              <label
                key={module}
                className="pu-permission-choice"
              >
                <input
                  type="checkbox"
                  checked={
                    getEffectivePermissions(permissionUser)
                      .includes(module)
                  }
                  onChange={() => toggleUserPermission(module)}
                />

                {module}
              </label>
            ))}
          </div>

          <div className="pu-actions">
            <button
              type="button"
              className="pu-secondary"
              onClick={resetUserPermissions}
            >
              <RotateCcw size={16} />
              Reset to Role
            </button>

            <button
              type="button"
              className="pu-primary"
              onClick={() => setPermissionUserId(null)}
            >
              <Check size={16} />
              Done
            </button>
          </div>
        </Modal>
      )}

      {/* ROLE PERMISSIONS MODAL */}

      {editingRole && (
        <Modal
          title={`Edit ${editingRole} Permissions`}
          subtitle="Changes apply to users inheriting this role."
          onClose={() => setEditingRole(null)}
          wide
        >
          <div className="pu-permission-grid">
            {MODULES.map(module => (
              <label
                key={module}
                className="pu-permission-choice"
              >
                <input
                  type="checkbox"
                  checked={rolePermissions.includes(module)}
                  onChange={() => toggleRolePermission(module)}
                />

                {module}
              </label>
            ))}
          </div>

          <div className="pu-actions">
            <button
              type="button"
              className="pu-secondary"
              onClick={() => setEditingRole(null)}
            >
              Cancel
            </button>

            <button
              type="button"
              className="pu-primary"
              onClick={saveRolePermissions}
            >
              <Save size={16} />
              Save Permissions
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
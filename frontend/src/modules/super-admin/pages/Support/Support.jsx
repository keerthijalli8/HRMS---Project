
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { subscribeLiveSync } from "../../../../services/liveSync.js";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Clock3,
  Download,
  Edit3,
  Eye,
  FileText,
  Flag,
  Filter,
  Headphones,
  History,
  LayoutDashboard,
  MessageSquare,
  Plus,
  Search,
  ShieldAlert,
  Ticket,
  UserCheck,
  Users,
  X
} from "lucide-react";
import "./Support.css";
import { apiClient, getStoredToken, hasBackendSession } from "../../../../api/index.js";
import { downloadAuthorizedCsv } from "../../utils/digitalSignature";
import { notifySaveSuccess } from "../../utils/saveNavigation";


const CATEGORIES = [
  "Login & Authentication",
  "Technical Issue",
  "Login/Access",
  "Database",
  "Employee Management",
  "Billing",
  "Payroll",
  "Attendance",
  "Reports",
  "Module Access",
  "Subscription",
  "Technical",
  "Other"
];

const STATUSES = [
  "Open",
  "In Progress",
  "Pending",
  "Resolved",
  "Closed"
];

const PRIORITIES = [
  "Low",
  "Medium",
  "High",
  "Urgent",
  "Critical"
];

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "tickets", label: "Tickets", icon: Ticket },
  { id: "sla", label: "SLA & Escalations", icon: CalendarClock },
  { id: "history", label: "History & Reports", icon: History }
];

/* Legacy demo ticket records are intentionally not used for dashboard data.
const initialTickets = [
  {
    id: "TKT-001",
    subject: "Login issue",
    company: "ABC Technologies",
    category: "Login & Authentication",
    description: "Users are unable to sign in to their accounts.",
    priority: "High",
    status: "Open",
    assignedTo: "Unassigned",
    createdAt: "2026-11-23T09:30:00",
    updatedAt: "2026-11-23T09:30:00",
    escalationLevel: "None",
    escalationReason: "",
    history: [
      {
        date: "2026-11-23T09:30:00",
        action: "Ticket created",
        details: "Login issue reported"
      }
    ]
  },
  {
    id: "TKT-002",
    subject: "Billing clarification",
    company: "XYZ Solutions",
    category: "Billing",
    description: "Customer requested clarification on the monthly invoice.",
    priority: "Medium",
    status: "Pending",
    assignedTo: "Support Agent 1",
    createdAt: "2026-11-22T11:15:00",
    updatedAt: "2026-11-22T13:20:00",
    escalationLevel: "None",
    escalationReason: "",
    history: [
      {
        date: "2026-11-22T11:15:00",
        action: "Ticket created",
        details: "Billing clarification requested"
      },
      {
        date: "2026-11-22T13:20:00",
        action: "Status updated",
        details: "Ticket moved to Pending"
      }
    ]
  },
  {
    id: "TKT-003",
    subject: "Module access",
    company: "Global Systems",
    category: "Module Access",
    description: "Employee management module permissions need review.",
    priority: "Low",
    status: "Resolved",
    assignedTo: "Support Agent 2",
    createdAt: "2026-11-21T10:00:00",
    updatedAt: "2026-11-21T15:30:00",
    escalationLevel: "None",
    escalationReason: "",
    history: [
      {
        date: "2026-11-21T10:00:00",
        action: "Ticket created",
        details: "Module access issue reported"
      },
      {
        date: "2026-11-21T15:30:00",
        action: "Status updated",
        details: "Ticket resolved"
      }
    ]
  },
  {
    id: "TKT-004",
    subject: "Payroll calculation mismatch",
    company: "Bright Solutions",
    category: "Payroll",
    description: "Salary calculation does not match expected deductions.",
    priority: "Critical",
    status: "In Progress",
    assignedTo: "Support Lead",
    createdAt: "2026-11-23T08:00:00",
    updatedAt: "2026-11-23T09:00:00",
    escalationLevel: "Level 2",
    escalationReason: "Payroll processing is affected",
    history: [
      {
        date: "2026-11-23T08:00:00",
        action: "Ticket created",
        details: "Payroll calculation issue"
      },
      {
        date: "2026-11-23T09:00:00",
        action: "Escalation updated",
        details: "Escalated to Level 2"
      }
    ]
  }
];
*/

const emptyForm = {
  subject: "",
  company: "",
  tenantId: "",
  category: "Technical",
  description: "",
  priority: "Medium",
  assignedTo: "",
  assignedToId: ""
};

const normalizeSupportTicket = (ticket) => ({
  id: ticket.id,
  subject: ticket.subject,
  company: ticket.company || "Technomold IT Solutions",
  tenantId: ticket.tenantId || "",
  requesterId: ticket.employeeId,
  requesterName: ticket.employeeName || ticket.employeeId,
  category: ticket.category || "Technical",
  description: ticket.description || "",
  priority: ticket.priority || "Medium",
  status: ticket.status || "Open",
  assignedTo: ticket.assignedTo || "Unassigned",
  assignedToId: ticket.assignedToId || "",
  escalationLevel: ticket.escalationLevel || "None",
  escalationReason: ticket.escalationReason || "",
  createdAt: ticket.createdAt,
  updatedAt: ticket.updatedAt || ticket.createdAt,
  messages: Array.isArray(ticket.messages)
    ? ticket.messages.map((message) => ({
        senderName: message.sender,
        senderRole: message.role,
        body: message.text,
        createdAt: message.time,
      }))
    : [],
  history: Array.isArray(ticket.history) ? ticket.history : [],
});

const collectionFromResponse = (response) => {
  const body = response?.data ?? response;
  if (Array.isArray(body)) return body;
  if (Array.isArray(body?.data)) return body.data;
  if (Array.isArray(body?.items)) return body.items;
  if (Array.isArray(body?.results)) return body.results;
  return [];
};

const normalizeTenantOption = (tenant) => {
  const organization = tenant?.organization || {};
  return {
    id: String(tenant?.id ?? tenant?.tenantId ?? tenant?.tenant_id ?? "").trim(),
    name: String(
      tenant?.name ||
      organization.name ||
      tenant?.organizationName ||
      tenant?.organization_name ||
      "Unnamed tenant"
    ).trim(),
    organizationName: String(
      organization.name || tenant?.organizationName || tenant?.organization_name || ""
    ).trim(),
    status: tenant?.status || organization.status || ""
  };
};

const normalizeAgentOption = (employee) => ({
  id: String(employee?.id ?? employee?.employeeId ?? employee?.employee_id ?? "").trim(),
  name: String(employee?.name || employee?.employeeName || employee?.employee_name || "Unnamed support user").trim(),
  email: String(employee?.work_email || employee?.workEmail || employee?.email || "").trim(),
  role: String(employee?.role || "").trim(),
  designation: String(employee?.designation || "").trim(),
  active: employee?.is_active !== 0 && employee?.isActive !== 0
});

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
};

const isCompleted = (ticket) =>
  ["Resolved", "Closed"].includes(ticket.status);

function AutocompleteField({
  label,
  required = false,
  icon: Icon,
  query,
  setQuery,
  selected,
  options,
  loading,
  open,
  setOpen,
  onSelect,
  onClear,
  getLabel,
  getMeta,
  placeholder,
  emptyText,
  error = ""
}) {
  const [highlighted, setHighlighted] = useState(0);
  const wrapperRef = useRef(null);

  useEffect(() => {
    setHighlighted(0);
  }, [options]);

  useEffect(() => {
    const close = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [setOpen]);

  const choose = (option) => {
    onSelect(option);
    setOpen(false);
  };

  return (
    <div className="sup-autocomplete" ref={wrapperRef}>
      <label>
        <span className="sup-field-label"><Icon size={16} /> {label}{required && " *"}</span>
        <div className={`sup-autocomplete-input ${open ? "is-open" : ""}`}>
          <Search size={16} />
          <input
            required={required && !selected}
            value={selected && !open ? getLabel(selected) : query}
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              if (selected) onClear();
              setQuery(event.target.value);
              setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setOpen(true);
                setHighlighted((index) => Math.min(index + 1, Math.max(options.length - 1, 0)));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setHighlighted((index) => Math.max(index - 1, 0));
              } else if (event.key === "Enter" && open && options[highlighted]) {
                event.preventDefault();
                choose(options[highlighted]);
              } else if (event.key === "Escape") {
                setOpen(false);
              }
            }}
            placeholder={placeholder}
            autoComplete="off"
          />
          {(selected || query) && (
            <button type="button" className="sup-autocomplete-clear" onClick={onClear} aria-label={`Clear ${label}`}>
              <X size={15} />
            </button>
          )}
          <ChevronDown className="sup-autocomplete-arrow" size={17} aria-hidden="true" />
        </div>
      </label>
      {open && (
        <div className="sup-autocomplete-menu" role="listbox">
          {error ? (
            <div className="sup-autocomplete-state is-error" role="alert">{error}</div>
          ) : loading ? (
            <div className="sup-autocomplete-state">Loading...</div>
          ) : options.length ? (
            options.map((option, index) => (
              <button
                type="button"
                role="option"
                aria-selected={index === highlighted}
                className={`sup-autocomplete-option ${index === highlighted ? "is-highlighted" : ""}`}
                key={getLabel(option)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option)}
              >
                <span className="sup-autocomplete-icon"><Icon size={17} /></span>
                <span><strong>{getLabel(option)}</strong><small>{getMeta(option)}</small></span>
              </button>
            ))
          ) : (
            <div className="sup-autocomplete-state">{emptyText}</div>
          )}
        </div>
      )}
    </div>
  );
}

const getSLA = (ticket, now) => {
  const created = new Date(ticket.createdAt).getTime();

  if (!Number.isFinite(created)) {
    return { label: "Unavailable", breached: false, hours: 0, targetHours: 0 };
  }

  const targetHours = Number(ticket.slaTargetHours ?? ticket.slaHours);
  const configuredDeadline = new Date(ticket.slaDeadline || ticket.slaDueAt || "").getTime();
  if (!Number.isFinite(targetHours) && !Number.isFinite(configuredDeadline)) {
    return { label: "Unavailable", breached: false, hours: 0, targetHours: 0 };
  }

  const deadline = Number.isFinite(configuredDeadline)
    ? configuredDeadline
    : created + targetHours * 3600000;
  const updated = new Date(ticket.updatedAt).getTime();
  const end = isCompleted(ticket) && Number.isFinite(updated)
    ? updated
    : now;

  const breached = end > deadline;
  const hours = Math.max(0, (deadline - now) / 3600000);

  return {
    label: breached
      ? "Breached"
      : isCompleted(ticket)
      ? "Met"
      : hours <= 2
      ? "At Risk"
      : "Within SLA",
    breached,
    hours,
    targetHours: Number.isFinite(targetHours) ? targetHours : Math.max(0, (deadline - created) / 3600000),
    deadline
  };
};

function downloadCSV(filename, headers, rows) {
  const escapeCell = (value) => {
    let text = String(value ?? "");

    if (/^[=+\-@\t\r]/.test(text)) {
      text = "'" + text;
    }

    return `"${text.replace(/"/g, '""')}"`;
  };

  const csv = [headers, ...rows]
    .map((row) => row.map(escapeCell).join(","))
    .join("\r\n");

  return downloadAuthorizedCsv(filename, csv);
}

function StatCard({ title, value, subtitle, icon: Icon, tone = "", onClick }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      className={`sup-stat-card ${tone}`}
      onClick={onClick}
    >
      <div className="sup-stat-top">
        <span>{title}</span>
        <span className="sup-stat-icon">
          <Icon size={20} />
        </span>
      </div>
      <strong>{value}</strong>
      <small>{subtitle}</small>
    </Tag>
  );
}

function Panel({ title, subtitle, icon: Icon, action, children }) {
  return (
    <section className="sup-panel">
      <div className="sup-panel-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="sup-panel-actions">
          {action}
          {Icon && <Icon size={19} />}
        </div>
      </div>
      {children}
    </section>
  );
}

function StatusBadge({ status }) {
  return (
    <span className={`sup-status ${status.toLowerCase().replace(/\s+/g, "-")}`}>
      {status}
    </span>
  );
}

function PriorityBadge({ priority }) {
  return (
    <span className={`sup-priority ${priority.toLowerCase()}`}>
      {priority}
    </span>
  );
}

function TicketTable({
  rows,
  onView,
  onEdit,
  onStatus,
  onAssign,
  agents = [],
  showAssignment = false,
  showSLA = false,
  showCategory = false,
  showCreated = false,
  now
}) {
  return (
    <div className="sup-table-wrap">
      <table className="sup-table">
        <thead>
          <tr>
            <th>Ticket ID</th>
            <th>Subject</th>
            <th>Organization</th>
            {showCategory && <th>Category</th>}
            <th>Priority</th>
            <th>Status</th>
            {showAssignment && <th>Assigned To</th>}
            {showCreated && <th>Created On</th>}
            {showSLA && <th>SLA Status</th>}
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((ticket) => (
            <tr key={ticket.id}>
              <td><strong>{ticket.id}</strong></td>
              <td>{ticket.subject}</td>
              <td>{ticket.company}</td>
              {showCategory && <td>{ticket.category}</td>}
              <td><PriorityBadge priority={ticket.priority} /></td>
              <td>
                <select
                  value={ticket.status}
                  onChange={(e) => onStatus(ticket.id, e.target.value)}
                  aria-label={`Status for ${ticket.id}`}
                >
                  {STATUSES.map((status) => (
                    <option key={status}>{status}</option>
                  ))}
                </select>
              </td>
              {showAssignment && (
                <td>
                  <select
                    value={ticket.assignedTo}
                    onChange={(e) => onAssign(ticket.id, e.target.value)}
                    aria-label={`Assign ${ticket.id}`}
                  >
                    {[...new Map([
                      ...agents.map((agent) => [agent.id, agent.name]),
                      ...(ticket.assignedToId ? [[ticket.assignedToId, ticket.assignedTo]] : [])
                    ]).entries()].map(([id, name]) => (
                      <option key={id} value={id}>{name}</option>
                    ))}
                  </select>
                </td>
              )}
              {showCreated && <td>{formatDate(ticket.createdAt)}</td>}
              {showSLA && (
                <td>
                  <StatusBadge status={getSLA(ticket, now).label} />
                </td>
              )}
              <td>
                <div className="sup-row-actions">
                  <button
                    className="sup-view"
                    type="button"
                    onClick={() => onView(ticket)}
                  >
                    <Eye size={15} /> View
                  </button>
                  <button
                    className="sup-view"
                    type="button"
                    onClick={() => onEdit(ticket)}
                  >
                    <Edit3 size={15} /> Edit
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td
                className="sup-empty"
                colSpan={6 + Number(showAssignment) + Number(showSLA) + Number(showCategory) + Number(showCreated)}
              >
                No tickets found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default function Support() {
  const [searchParams] = useSearchParams();
  const requestedSearch = searchParams.get("search") || "";
  const requestedTab = searchParams.get("tab");
  const requestedStatus = searchParams.get("status");
  const [tickets, setTickets] = useState([]);

  const validTabs = new Set(TABS.map((item) => item.id));
  const initialTab = validTabs.has(requestedTab) ? requestedTab : (requestedSearch ? "tickets" : "overview");
  const [tab, setTab] = useState(initialTab);
  const [search, setSearch] = useState(requestedSearch);
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [tenantFilter, setTenantFilter] = useState("All");
  const [specialFilter, setSpecialFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [response, setResponse] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [isSavingTicket, setIsSavingTicket] = useState(false);
  const [ticketFormError, setTicketFormError] = useState("");
  const [tenantOptions, setTenantOptions] = useState([]);
  const [agentOptions, setAgentOptions] = useState([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState("");
  const [tenantQuery, setTenantQuery] = useState("");
  const [agentQuery, setAgentQuery] = useState("");
  const [tenantDropdownOpen, setTenantDropdownOpen] = useState(false);
  const [agentDropdownOpen, setAgentDropdownOpen] = useState(false);
  const [supportActionError, setSupportActionError] = useState("");
  const [showEscalation, setShowEscalation] = useState(null);
  const [escalationForm, setEscalationForm] = useState({
    level: "Level 1",
    reason: ""
  });
  const [now, setNow] = useState(() => Date.now());
  const [historySearch, setHistorySearch] = useState("");
  const [historyCompany, setHistoryCompany] = useState("All");
  const [historyAction, setHistoryAction] = useState("All");
  const [historyStart, setHistoryStart] = useState("");
  const [historyEnd, setHistoryEnd] = useState("");
  const [reportCategory, setReportCategory] = useState("Support Tickets");
  const [reportCompany, setReportCompany] = useState("All");
  const [reportStatus, setReportStatus] = useState("All");
  const [reportPriority, setReportPriority] = useState("All");
  const [reportTicketCategory, setReportTicketCategory] = useState("All");
  const [reportStart, setReportStart] = useState("");
  const [reportEnd, setReportEnd] = useState("");
  const [historyView, setHistoryView] = useState("history");

  useEffect(() => {
    const query = searchParams.get("search") || "";
    const requested = searchParams.get("tab");
    setTab(validTabs.has(requested) ? requested : (query ? "tickets" : "overview"));
    setSearch(query);
    setStatusFilter(["Open", "In Progress", "Pending", "Resolved", "Closed"].includes(requestedStatus) ? requestedStatus : "All");
    setPage(1);
  }, [searchParams, requestedStatus]);

  useEffect(() => {
    let active = true;
    const syncTickets = () => {
      if (!hasBackendSession()) return Promise.resolve();
      return apiClient
        .get("/v1/support/tickets")
        .then((res) => {
          if (!active) return;
          const records = Array.isArray(res?.data) ? res.data : res?.data?.data;
          if (!Array.isArray(records)) return;
          const mapped = records.map(normalizeSupportTicket);
          setTickets(mapped);
        })
        .catch(() => {});
    };

    syncTickets();
    const unsub = subscribeLiveSync(["tickets", "state"], syncTickets);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!showForm) return undefined;
    let active = true;
    const token = getStoredToken();
    setDirectoryError("");
    setTenantOptions([]);
    setAgentOptions([]);

    if (!token || token.startsWith("hrms-test-only:")) {
      setDirectoryLoading(false);
      setDirectoryError("A valid backend Super Admin session is required to load organizations and support users.");
      return () => {
        active = false;
      };
    }

    setDirectoryLoading(true);
    Promise.allSettled([
      apiClient.get("/v1/tenants"),
      apiClient.get("/v1/employees")
    ]).then(([tenantResult, employeeResult]) => {
      if (!active) return;
      const errors = [];

      if (tenantResult.status === "fulfilled") {
        const tenantOptionsFromApi = collectionFromResponse(tenantResult.value)
          .map(normalizeTenantOption)
          .filter((tenant) => tenant.id && tenant.name);
        setTenantOptions(tenantOptionsFromApi);
      } else {
        setTenantOptions([]);
        errors.push(tenantResult.reason?.message || "Unable to load registered organizations.");
      }

      if (employeeResult.status === "fulfilled") {
        const supportRoles = new Set(["SUPER_ADMIN", "ADMIN", "HR_ADMIN", "HR", "MANAGER", "IT_ADMIN"]);
        const agentOptionsFromApi = collectionFromResponse(employeeResult.value)
          .map(normalizeAgentOption)
          .filter((employee) => employee.id && employee.name)
          .filter((employee) => employee.active && supportRoles.has(employee.role.toUpperCase()));
        setAgentOptions(agentOptionsFromApi);
      } else {
        setAgentOptions([]);
        errors.push(employeeResult.reason?.message || "Unable to load eligible support users.");
      }

      setDirectoryError(errors.join(" "));
    }).finally(() => {
      if (active) setDirectoryLoading(false);
    });
    return () => {
      active = false;
    };
  }, [showForm]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  const selected = tickets.find((t) => t.id === selectedId) || null;
  const filteredTenantOptions = useMemo(() => {
    const query = tenantQuery.trim().toLowerCase();
    return tenantOptions.filter((tenant) => !query || `${tenant.name} ${tenant.organizationName} ${tenant.id}`.toLowerCase().includes(query));
  }, [tenantOptions, tenantQuery]);
  const filteredAgentOptions = useMemo(() => {
    const query = agentQuery.trim().toLowerCase();
    return agentOptions.filter((agent) => !query || `${agent.name} ${agent.email} ${agent.role} ${agent.designation}`.toLowerCase().includes(query));
  }, [agentOptions, agentQuery]);

  const metrics = useMemo(() => ({
    total: tickets.length,
    received: tickets.filter((t) => Boolean(t.requesterId)).length,
    open: tickets.filter((t) => t.status === "Open").length,
    progress: tickets.filter((t) => t.status === "In Progress").length,
    pending: tickets.filter((t) => t.status === "Pending").length,
    resolved: tickets.filter(isCompleted).length,
    critical: tickets.filter((t) => ["Critical", "Urgent"].includes(t.priority) && !isCompleted(t)).length,
    escalated: tickets.filter((t) => t.escalationLevel !== "None" && !isCompleted(t)).length,
    breached: tickets.filter((t) => getSLA(t, now).breached).length
  }), [tickets, now]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();

    return tickets.filter((ticket) =>
      `${ticket.id} ${ticket.subject} ${ticket.company} ${ticket.category}`
        .toLowerCase()
        .includes(query) &&
      (statusFilter === "All" ||
        (statusFilter === "Completed" ? isCompleted(ticket) : ticket.status === statusFilter)) &&
      (priorityFilter === "All" || ticket.priority === priorityFilter) &&
      (tenantFilter === "All" || ticket.company === tenantFilter) &&
      (specialFilter === "All" ||
        (specialFilter === "SLA Breaches" && getSLA(ticket, now).breached) ||
        (specialFilter === "Escalated" && ticket.escalationLevel !== "None" && !isCompleted(ticket)))
    );
  }, [tickets, search, statusFilter, priorityFilter, tenantFilter, specialFilter, now]);

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginated = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const historyEvents = useMemo(() => {
    return tickets.flatMap((ticket) =>
      (ticket.history || []).map((event) => ({
        ...event,
        ticketId: ticket.id,
        company: ticket.company
      }))
    ).sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [tickets]);

  const filteredHistoryEvents = useMemo(() => {
    const query = historySearch.trim().toLowerCase();
    return historyEvents.filter((event) => {
      const date = event.date.slice(0, 10);
      return (
        (!query ||
          `${event.ticketId} ${event.company} ${event.action} ${event.details}`.toLowerCase().includes(query)) &&
        (historyCompany === "All" || event.company === historyCompany) &&
        (historyAction === "All" || event.action === historyAction) &&
        (!historyStart || date >= historyStart) &&
        (!historyEnd || date <= historyEnd)
      );
    });
  }, [historyEvents, historySearch, historyCompany, historyAction, historyStart, historyEnd]);

  const reportTickets = useMemo(() => tickets.filter((ticket) => {
    const date = String(ticket.createdAt || "").slice(0, 10);
    return (
      (reportCompany === "All" || ticket.company === reportCompany) &&
      (reportStatus === "All" ||
        (reportStatus === "Completed" ? isCompleted(ticket) : ticket.status === reportStatus)) &&
      (reportPriority === "All" || ticket.priority === reportPriority) &&
      (reportTicketCategory === "All" || ticket.category === reportTicketCategory) &&
      (!reportStart || date >= reportStart) &&
      (!reportEnd || date <= reportEnd)
    );
  }), [tickets, reportCompany, reportStatus, reportPriority, reportTicketCategory, reportStart, reportEnd]);

  const reportHistory = useMemo(() => {
    const ids = new Set(reportTickets.map((ticket) => ticket.id));
    return historyEvents.filter((event) => {
      const date = String(event.date || "").slice(0, 10);
      return ids.has(event.ticketId) &&
        (!reportStart || date >= reportStart) &&
        (!reportEnd || date <= reportEnd);
    });
  }, [historyEvents, reportTickets, reportStart, reportEnd]);

  const openTab = (next) => {
    setTab(next);
    setPage(1);
  };

  const applyTicketFilter = ({
    status = "All",
    priority = "All",
    tenant = "All",
    special = "All"
  } = {}) => {
    setSearch("");
    setStatusFilter(status);
    setPriorityFilter(priority);
    setTenantFilter(tenant);
    setSpecialFilter(special);
    openTab("tickets");
  };

  const addHistory = (ticket, action, details) => {
    const date = new Date().toISOString();

    return {
      ...ticket,
      updatedAt: date,
      history: [
        ...(ticket.history || []),
        { date, action, details }
      ]
    };
  };

  const updateTicket = async (id, changes, action, details) => {
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:") && String(id).startsWith("TKT_")) {
      await apiClient.patch(`/v1/support/tickets/${encodeURIComponent(id)}`, {
        status: changes.status,
        priority: changes.priority,
        assignedTo: changes.assignedTo,
        subject: changes.subject,
        category: changes.category,
        description: changes.description,
        escalationLevel: changes.escalationLevel,
        escalationReason: changes.escalationReason,
      });
    }
    setTickets((previous) =>
      previous.map((ticket) =>
        ticket.id === id
          ? addHistory({ ...ticket, ...changes }, action, details)
          : ticket
      )
    );
    return true;
  };

  const updateStatus = async (id, status) => {
    try {
      setSupportActionError("");
      await updateTicket(id, { status }, "Status updated", `Status changed to ${status}`);
    } catch (error) {
      setSupportActionError(error?.message || "Unable to update ticket status.");
    }
  };

  const updateAssignment = async (id, assignedTo) => {
    try {
      setSupportActionError("");
      await updateTicket(id, { assignedTo }, "Ticket assigned", `Assigned to ${assignedTo}`);
    } catch (error) {
      setSupportActionError(error?.message || "Unable to assign the ticket.");
    }
  };

  const sendResponse = async (event) => {
    event.preventDefault();
    const body = response.trim();
    if (!selected || !body) return;
    const date = new Date().toISOString();
    const token = getStoredToken();
    try {
      setSupportActionError("");
      if (token && !token.startsWith("hrms-test-only:") && String(selected.id).startsWith("TKT_")) {
        await apiClient.patch(`/v1/support/tickets/${encodeURIComponent(selected.id)}`, { replyText: body });
      }
    } catch (error) {
      setSupportActionError(error?.message || "Unable to send the ticket reply.");
      return;
    }
    setTickets((previous) => previous.map((ticket) => ticket.id === selected.id
      ? {
          ...ticket,
          updatedAt: date,
          messages: [...(ticket.messages || []), {
            senderName: "Super Admin",
            senderRole: "SUPER_ADMIN",
            body,
            createdAt: date
          }],
          history: [
            ...(ticket.history || []),
            { date, action: "Super Admin replied", details: "A response was added to the ticket conversation." }
          ]
        }
      : ticket));
    setResponse("");
  };

  const startCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setTenantQuery("");
    setAgentQuery("");
    setTicketFormError("");
    setShowForm(true);
  };

  const startEdit = (ticket) => {
    setEditingId(ticket.id);
    setForm({
      subject: ticket.subject,
      company: ticket.company,
      tenantId: ticket.tenantId || "",
      category: ticket.category,
      description: ticket.description,
      priority: ticket.priority,
      assignedTo: ticket.assignedTo,
      assignedToId: ticket.assignedToId || ""
    });
    setTenantQuery(ticket.company || "");
    setAgentQuery(ticket.assignedTo || "");
    setTicketFormError("");
    setShowForm(true);
  };

  const saveTicket = async (event) => {
    event.preventDefault();
    if (isSavingTicket) return;
    if (!form.subject.trim()) {
      setTicketFormError("Subject is required.");
      return;
    }
    if (!editingId && (!form.tenantId || !selectedTenant)) {
      setTicketFormError("Select a registered organization from the tenant results.");
      return;
    }
    if (!editingId && (!form.assignedToId || !selectedAgent)) {
      setTicketFormError("Select an eligible support user from the assignment results.");
      return;
    }
    if (!form.description.trim()) {
      setTicketFormError("Description is required.");
      return;
    }
    if (form.description.trim().length > 1000) {
      setTicketFormError("Description cannot exceed 1,000 characters.");
      return;
    }
    setTicketFormError("");
    setIsSavingTicket(true);
    try {
      if (editingId) {
        await updateTicket(
          editingId,
          { ...form, subject: form.subject.trim(), company: form.company.trim() },
          "Ticket edited",
          "Ticket information updated"
        );
      } else {
        const token = getStoredToken();
        if (!token || token.startsWith("hrms-test-only:")) {
          throw new Error("A valid backend Super Admin session is required to create a support ticket.");
        }

        const res = await apiClient.post("/v1/support/tickets", {
          tenantId: form.tenantId,
          assignedToId: form.assignedToId,
          category: form.category || "Technical",
          subject: form.subject.trim(),
          description: form.description.trim(),
          priority: form.priority || "Medium",
        });
        const created = res?.data || res;
        if (!created?.id) throw new Error("The support API did not return a ticket ID.");
        const createdTicket = normalizeSupportTicket({
          ...created,
          company: selectedTenant?.name || form.company,
        });
        let refreshedTickets = null;
        try {
          const listResponse = await apiClient.get("/v1/support/tickets");
          const records = collectionFromResponse(listResponse);
          if (records.length) refreshedTickets = records.map(normalizeSupportTicket);
        } catch {
          // The create response remains the authoritative successful result.
        }
        setTickets((previous) => refreshedTickets || [createdTicket, ...previous.filter((item) => item.id !== createdTicket.id)]);
        notifySaveSuccess(`Support ticket ${createdTicket.id} created successfully.`);
      }
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm);
      openTab("tickets");
    } catch (error) {
      setTicketFormError(error?.message || "Unable to save the support ticket.");
    } finally {
      setIsSavingTicket(false);
    }
  };

  const saveEscalation = async (event) => {
    event.preventDefault();

    if (!showEscalation) return;

    try {
      setSupportActionError("");
      await updateTicket(
        showEscalation,
        {
          escalationLevel: escalationForm.level,
          escalationReason: escalationForm.reason
        },
        "Escalation updated",
        `${escalationForm.level}: ${escalationForm.reason || "No reason specified"}`
      );
    } catch (error) {
      setSupportActionError(error?.message || "Unable to save ticket escalation.");
      return;
    }

    setShowEscalation(null);
    notifySaveSuccess("Ticket escalation updated successfully.");
  };

  const exportTickets = (rows = filtered, filename = "support-tickets.csv") => {
    downloadCSV(
      filename,
      [
        "Ticket ID",
        "Subject",
        "Organization",
        "Category",
        "Priority",
        "Status",
        "Assigned To",
        "Escalation",
        "Created At",
        "Updated At"
      ],
      rows.map((ticket) => [
        ticket.id,
        ticket.subject,
        ticket.company,
        ticket.category,
        ticket.priority,
        ticket.status,
        ticket.assignedTo,
        ticket.escalationLevel,
        formatDate(ticket.createdAt),
        formatDate(ticket.updatedAt)
      ])
    );
  };

  const exportHistory = () => {
    downloadCSV(
      "support-history.csv",
      ["Date", "Ticket ID", "Organization", "Action", "Details"],
      filteredHistoryEvents.map((event) => [
        formatDate(event.date),
        event.ticketId,
        event.company,
        event.action,
        event.details
      ])
    );
  };

  const exportReport = () => {
    if (reportCategory === "Support History") {
      downloadCSV(
        "support-history-report.csv",
        ["Date", "Ticket ID", "Organization", "Action", "Details"],
        reportHistory.map((event) => [
          formatDate(event.date), event.ticketId, event.company, event.action, event.details
        ])
      );
      return;
    }

    const filename = reportCategory === "Tenant Issues"
      ? "tenant-issues-report.csv"
      : "support-tickets-report.csv";
    exportTickets(reportTickets, filename);
  };

  const filters = (
    <div className="sup-toolbar">
      <div className="sup-search">
        <Search size={17} />
        <input
          placeholder="Search tickets or tenants..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      <select
        value={statusFilter}
        onChange={(e) => {
          setStatusFilter(e.target.value);
          setPage(1);
        }}
      >
        <option value="All">All Statuses</option>
        {STATUSES.map((status) => (
          <option key={status}>{status}</option>
        ))}
        <option value="Completed">Resolved / Closed</option>
      </select>

      <select
        value={priorityFilter}
        onChange={(e) => {
          setPriorityFilter(e.target.value);
          setPage(1);
        }}
      >
        <option value="All">All Priorities</option>
        {PRIORITIES.map((priority) => (
          <option key={priority}>{priority}</option>
        ))}
      </select>

      <select
        value={tenantFilter}
        onChange={(e) => {
          setTenantFilter(e.target.value);
          setPage(1);
        }}
      >
        <option value="All">All Tenants</option>
        {[...new Set(tickets.map((t) => t.company))].map((company) => (
          <option key={company}>{company}</option>
        ))}
      </select>

      <select
        value={specialFilter}
        onChange={(e) => {
          setSpecialFilter(e.target.value);
          setPage(1);
        }}
        aria-label="Filter by special status"
      >
        <option value="All">All Ticket Types</option>
        <option value="SLA Breaches">SLA Breaches</option>
        <option value="Escalated">Escalated</option>
      </select>

      <button
        className="sup-secondary"
        type="button"
        onClick={() => {
          setSearch("");
          setStatusFilter("All");
          setPriorityFilter("All");
          setTenantFilter("All");
          setSpecialFilter("All");
          setPage(1);
        }}
      >
        Reset
      </button>
    </div>
  );

  const pagination = (
    <div className="sup-pagination">
      <span>Page {currentPage} of {totalPages}</span>
      <div>
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
        >
          <ChevronLeft size={17} />
        </button>
        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
        >
          <ChevronRight size={17} />
        </button>
      </div>
    </div>
  );

  const ticketList = (rows, options = {}) => (
    <TicketTable
      rows={rows}
      onView={(ticket) => setSelectedId(ticket.id)}
      onEdit={startEdit}
      onStatus={updateStatus}
      onAssign={updateAssignment}
      showAssignment={options.assignment}
      showSLA={options.sla}
      showCategory={options.category}
      showCreated={options.created}
      agents={agentOptions}
      now={now}
    />
  );

  const selectedTenant = tenantOptions.find((tenant) => tenant.id === form.tenantId) || null;
  const selectedAgent = agentOptions.find((agent) => agent.id === form.assignedToId) || null;

  return (
    <div className="sup-page">
      <div className="sup-header">
        <div>
          <p>Customer support cases and tenant issue tracking.</p>
        </div>

        <button className="sup-primary" type="button" onClick={startCreate}>
          <Plus size={17} /> Create Ticket
        </button>
      </div>
      {supportActionError && <p className="sup-form-error" role="alert">{supportActionError}</p>}

      <div className="sup-tabs" role="tablist" aria-label="Support sections">
        {TABS.map((item) => {
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`sa-pill-kpi ${tab === item.id ? "active" : ""}`}
              onClick={() => {
                if (item.id === "create") {
                  startCreate();
                } else {
                  openTab(item.id);
                }
              }}
            >
              <Icon size={16} />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "overview" && (
        <>
          <div className="sup-section-heading">
            <div>
              <h2>Support Overview</h2>
              <p>Support workload and the latest customer cases</p>
            </div>
          </div>

          <div className="sup-stats">
            <StatCard title="Tickets Received" value={metrics.received} subtitle="Tickets with a recorded requester" icon={Download} onClick={() => applyTicketFilter()} />
            <StatCard title="Tickets Created" value={metrics.total} subtitle="Persisted support ticket records" icon={Ticket} onClick={() => applyTicketFilter()} />
            <StatCard title="Open Tickets" value={metrics.open} subtitle="Awaiting action" icon={AlertCircle} tone="amber" onClick={() => applyTicketFilter({ status: "Open" })} />
            <StatCard title="Resolved Tickets" value={metrics.resolved} subtitle="Resolved and closed" icon={CheckCircle2} tone="green" onClick={() => applyTicketFilter({ status: "Completed" })} />
          </div>

          <Panel
            title="Recent Support Tickets"
            subtitle="Latest customer support requests"
            icon={Ticket}
            action={
              <button className="sup-link" onClick={() => openTab("tickets")}>
                View All <ArrowUpRight size={15} />
              </button>
            }
          >
            {ticketList(
              [...tickets].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5)
            )}
          </Panel>

            {/* Recent activity is available in History & Reports. */}
            {/*
                      <p>{event.ticketId} · {event.company}</p>
                      <small>{formatDate(event.date)}</small>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
            */}
        </>
      )}

      {tab === "tickets" && (
        <>
          <div className="sup-section-heading">
            <div>
              <h2>Support Tickets</h2>
              <p>Search, update and manage customer support cases</p>
            </div>
            <button className="sup-secondary" onClick={() => exportTickets()}>
              <Download size={16} /> Export CSV
            </button>
          </div>

          <Panel title="All Support Tickets" subtitle={`${filtered.length} matching tickets`} icon={Filter}>
            {filters}
            {ticketList(paginated, { assignment: true, category: true, created: true })}
            {pagination}
          </Panel>
        </>
      )}

      {tab === "tenants" && (
        <>
          <div className="sup-section-heading">
            <div>
              <h2>Tenant Issues</h2>
              <p>Organization-wise support cases and affected modules</p>
            </div>
          </div>

          <div className="sup-stats sup-stats-three">
            <StatCard title="Organizations" value={new Set(tickets.map((t) => t.company)).size} subtitle="Tenants with support cases" icon={Building2} />
            <StatCard title="Unresolved Issues" value={tickets.filter((t) => !isCompleted(t)).length} subtitle="Open, pending and in progress" icon={AlertCircle} />
            <StatCard title="Resolved Issues" value={metrics.resolved} subtitle="Completed cases" icon={CheckCircle2} tone="green" />
          </div>

          <Panel title="Tenant Issue Tracking" subtitle="Filter issues by organization" icon={Building2}>
            {filters}
            {ticketList(paginated, { assignment: true })}
            {pagination}
          </Panel>
        </>
      )}

      {tab === "assignment" && (
        <>
          <div className="sup-section-heading">
            <div>
              <h2>Ticket Assignment</h2>
              <p>Assign and reassign cases to support agents</p>
            </div>
          </div>

          <div className="sup-stats sup-stats-three">
            <StatCard title="Assigned Tickets" value={tickets.filter((t) => t.assignedTo !== "Unassigned").length} subtitle="Cases with assigned agents" icon={UserCheck} />
            <StatCard title="Unassigned Tickets" value={tickets.filter((t) => t.assignedTo === "Unassigned").length} subtitle="Require assignment" icon={Users} tone="amber" />
            <StatCard title="Support Agents" value={agentOptions.length} subtitle="Eligible support users" icon={Headphones} />
          </div>

          <Panel title="Manage Assignments" subtitle="Select an agent to update ownership" icon={UserCheck}>
            {filters}
            {ticketList(paginated, { assignment: true })}
            {pagination}
          </Panel>
        </>
      )}

      {tab === "escalations" && (
        <>
          <div className="sup-section-heading">
            <div>
              <h2>Escalations</h2>
              <p>Track critical issues and escalated support cases</p>
            </div>
          </div>

          <div className="sup-stats sup-stats-three">
            <StatCard title="Escalated Tickets" value={metrics.escalated} subtitle="Active escalations" icon={ShieldAlert} tone="red" />
            <StatCard title="Critical Issues" value={metrics.critical} subtitle="Unresolved critical tickets" icon={AlertTriangle} tone="amber" />
            <StatCard title="SLA Breaches" value={metrics.breached} subtitle="Cases outside configured deadlines" icon={Clock3} />
          </div>

          <Panel title="Escalation Queue" subtitle="Critical, high-priority and escalated cases" icon={ShieldAlert}>
            <div className="sup-table-wrap">
              <table className="sup-table">
                <thead>
                  <tr>
                    <th>Ticket</th>
                    <th>Organization</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Escalation</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.filter((t) =>
                    !isCompleted(t) &&
                    (["Critical", "High"].includes(t.priority) || t.escalationLevel !== "None")
                  ).map((ticket) => (
                    <tr key={ticket.id}>
                      <td><strong>{ticket.id}</strong><div className="sup-cell-sub">{ticket.subject}</div></td>
                      <td>{ticket.company}</td>
                      <td><PriorityBadge priority={ticket.priority} /></td>
                      <td><StatusBadge status={ticket.status} /></td>
                      <td>{ticket.escalationLevel}</td>
                      <td>
                        <button
                          className="sup-small-button"
                          onClick={() => {
                            setShowEscalation(ticket.id);
                            setEscalationForm({
                              level: ticket.escalationLevel === "None" ? "Level 1" : ticket.escalationLevel,
                              reason: ticket.escalationReason || ""
                            });
                          }}
                        >
                          Escalate
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      {tab === "sla" && (
        <>
          <div className="sup-section-heading">
            <div>
              <h2>SLA &amp; Escalations</h2>
              <p>Track service targets and escalated support cases</p>
            </div>
          </div>

          <div className="sup-stats sup-stats-four">
            <StatCard title="SLA Compliant" value={tickets.some((t) => getSLA(t, now).label !== "Unavailable") ? tickets.filter((t) => ["Met", "Within SLA"].includes(getSLA(t, now).label)).length : "—"} subtitle="Tickets within target" icon={CheckCircle2} tone="green" />
            <StatCard title="SLA Breached" value={tickets.some((t) => getSLA(t, now).label !== "Unavailable") ? metrics.breached : "—"} subtitle="Tickets past target" icon={AlertTriangle} tone="red" />
            <StatCard title="Escalated Tickets" value={metrics.escalated} subtitle="Active escalations" icon={ShieldAlert} tone="amber" />
            <StatCard title="Average Resolution Time" value="Unavailable" subtitle="Not supplied by the ticket API" icon={Clock3} />
          </div>

          <Panel title="SLA Tracking" subtitle="Calculated only from timestamps and supported ticket SLA data" icon={CalendarClock}>
            <div className="sup-table-wrap">
              <table className="sup-table">
                <thead><tr><th>Ticket ID</th><th>Subject</th><th>SLA Target</th><th>Response Time</th><th>Resolution Time</th><th>SLA Status</th></tr></thead>
                <tbody>
                  {tickets.map((ticket) => {
                    const sla = getSLA(ticket, now);
                    return <tr key={ticket.id}><td><strong>{ticket.id}</strong></td><td>{ticket.subject}</td><td>{sla.targetHours ? `${sla.targetHours}h` : "Unavailable"}</td><td>Unavailable</td><td>{isCompleted(ticket) ? formatDate(ticket.updatedAt) : "—"}</td><td><StatusBadge status={sla.label} /></td></tr>;
                  })}
                  {!tickets.length && <tr><td className="sup-empty" colSpan={6}>No SLA records available.</td></tr>}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Escalations" subtitle="Escalations persisted on support tickets" icon={ShieldAlert}>
            <div className="sup-table-wrap">
              <table className="sup-table">
                <thead><tr><th>Ticket ID</th><th>Subject</th><th>Organization</th><th>Priority</th><th>Escalation Level</th><th>Assigned To</th><th>Escalation Date</th><th>Escalation Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {tickets.filter((ticket) => ticket.escalationLevel !== "None").map((ticket) => (
                    <tr key={ticket.id}><td><strong>{ticket.id}</strong></td><td>{ticket.subject}</td><td>{ticket.company}</td><td><PriorityBadge priority={ticket.priority} /></td><td>{ticket.escalationLevel}</td><td>{ticket.assignedTo}</td><td>{formatDate(ticket.updatedAt)}</td><td><StatusBadge status={isCompleted(ticket) ? "Closed" : "Open"} /></td><td><button className="sup-view" type="button" onClick={() => setSelectedId(ticket.id)}><Eye size={15} /> View</button></td></tr>
                  ))}
                  {!tickets.some((ticket) => ticket.escalationLevel !== "None") && <tr><td className="sup-empty" colSpan={9}>No escalated tickets available.</td></tr>}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      {tab === "history" && historyView === "history" && (
        <>
          <div className="sup-tabs sup-inner-tabs" role="tablist" aria-label="History and report views">
            <button type="button" className="sa-pill-kpi active" onClick={() => setHistoryView("history")}>Support History</button>
            <button type="button" className="sa-pill-kpi" onClick={() => setHistoryView("reports")}>Reports</button>
          </div>
          <div className="sup-section-heading">
            <div>
              <h2>Support History</h2>
              <p>Ticket creation, status changes and assignment activity</p>
            </div>
            <button className="sup-secondary" onClick={exportHistory}>
              <Download size={16} /> Export History
            </button>
          </div>

          <Panel title="Ticket Activity History" subtitle={`${filteredHistoryEvents.length} matching events`} icon={History}>
            <div className="sup-toolbar sup-history-filters">
              <div className="sup-search">
                <Search size={17} />
                <input
                  aria-label="Search support history"
                  placeholder="Search events, tickets, or organizations..."
                  value={historySearch}
                  onChange={(event) => setHistorySearch(event.target.value)}
                />
              </div>
              <select
                value={historyCompany}
                aria-label="Filter support history by organization"
                onChange={(event) => setHistoryCompany(event.target.value)}
              >
                <option value="All">All Organizations</option>
                {[...new Set(tickets.map((ticket) => ticket.company))].map((company) => (
                  <option key={company} value={company}>{company}</option>
                ))}
              </select>
              <select
                value={historyAction}
                aria-label="Filter support history by action"
                onChange={(event) => setHistoryAction(event.target.value)}
              >
                <option value="All">All Activities</option>
                {[...new Set(historyEvents.map((event) => event.action))].map((action) => (
                  <option key={action} value={action}>{action}</option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Support history start date"
                value={historyStart}
                onChange={(event) => setHistoryStart(event.target.value)}
              />
              <input
                type="date"
                aria-label="Support history end date"
                value={historyEnd}
                onChange={(event) => setHistoryEnd(event.target.value)}
              />
              <button
                className="sup-secondary"
                type="button"
                onClick={() => {
                  setHistorySearch("");
                  setHistoryCompany("All");
                  setHistoryAction("All");
                  setHistoryStart("");
                  setHistoryEnd("");
                }}
              >
                Reset
              </button>
            </div>
            <div className="sup-table-wrap">
              <table className="sup-table">
                <thead>
                  <tr>
                    <th>Date & Time</th>
                    <th>Ticket ID</th>
                    <th>Organization</th>
                    <th>Activity</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistoryEvents.map((event, index) => (
                    <tr key={`${event.ticketId}-${index}`}>
                      <td>{formatDate(event.date)}</td>
                      <td>{event.ticketId}</td>
                      <td>{event.company}</td>
                      <td>{event.action}</td>
                      <td>{event.details}</td>
                    </tr>
                  ))}
                  {!filteredHistoryEvents.length && (
                    <tr>
                      <td className="sup-empty" colSpan={5}>No support history matches these filters.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      {tab === "history" && historyView === "reports" && (
        <>
          <div className="sup-tabs sup-inner-tabs" role="tablist" aria-label="History and report views">
            <button type="button" className="sa-pill-kpi" onClick={() => setHistoryView("history")}>Support History</button>
            <button type="button" className="sa-pill-kpi active" onClick={() => setHistoryView("reports")}>Reports</button>
          </div>
          <div className="sup-section-heading">
            <div>
              <h2>Support Reports</h2>
              <p>Support case summaries and downloadable records</p>
            </div>
          </div>

          <div className="sup-stats sup-stats-three">
            <StatCard title="Total Cases" value={metrics.total} subtitle="All support requests" icon={Ticket} />
            <StatCard title="Resolved Cases" value={metrics.resolved} subtitle="Resolved and closed" icon={CheckCircle2} tone="green" />
            <StatCard title="Resolution Rate" value={`${metrics.total ? ((metrics.resolved / metrics.total) * 100).toFixed(1) : 0}%`} subtitle="Completed ticket percentage" icon={BarChart3} />
          </div>

          <Panel title="Support Report Builder" subtitle="Choose the report, configure filters, preview the matching records, then export them." icon={FileText}>
            <div className="sup-report-filters">
              <label>
                Report
                <select aria-label="Support report category" value={reportCategory} onChange={(event) => setReportCategory(event.target.value)}>
                  <option>Support Tickets</option>
                  <option>Tenant Issues</option>
                  <option>Support History</option>
                </select>
              </label>
              <label>
                Organization
                <select aria-label="Support report organization" value={reportCompany} onChange={(event) => setReportCompany(event.target.value)}>
                  <option value="All">All Organizations</option>
                  {[...new Set(tickets.map((ticket) => ticket.company))].sort().map((company) => (
                    <option key={company} value={company}>{company}</option>
                  ))}
                </select>
              </label>
              <label>
                Ticket Category
                <select aria-label="Support report ticket category" value={reportTicketCategory} onChange={(event) => setReportTicketCategory(event.target.value)}>
                  <option value="All">All Categories</option>
                  {[...new Set(tickets.map((ticket) => ticket.category))].sort().map((category) => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </select>
              </label>
              <label>
                Status
                <select aria-label="Support report status" value={reportStatus} onChange={(event) => setReportStatus(event.target.value)}>
                  <option value="All">All Statuses</option>
                  <option value="Completed">Completed</option>
                  {STATUSES.filter((status) => !["Resolved", "Closed"].includes(status)).map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </label>
              <label>
                Priority
                <select aria-label="Support report priority" value={reportPriority} onChange={(event) => setReportPriority(event.target.value)}>
                  <option value="All">All Priorities</option>
                  {PRIORITIES.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
                </select>
              </label>
              <label>
                From
                <input aria-label="Support report start date" type="date" value={reportStart} max={reportEnd || undefined} onChange={(event) => setReportStart(event.target.value)} />
              </label>
              <label>
                To
                <input aria-label="Support report end date" type="date" value={reportEnd} min={reportStart || undefined} onChange={(event) => setReportEnd(event.target.value)} />
              </label>
              <button
                type="button"
                className="sup-secondary"
                onClick={() => {
                  setReportCompany("All");
                  setReportStatus("All");
                  setReportPriority("All");
                  setReportTicketCategory("All");
                  setReportStart("");
                  setReportEnd("");
                }}
              >
                Reset Filters
              </button>
              <button
                type="button"
                className="sup-secondary"
                disabled={reportCategory === "Support History" ? !reportHistory.length : !reportTickets.length}
                onClick={exportReport}
              >
                <Download size={16} /> Export Filtered CSV
              </button>
            </div>

            <p className="sup-report-count" aria-live="polite">
              Previewing {reportCategory === "Support History" ? reportHistory.length : reportTickets.length} records
            </p>
            <div className="sup-table-wrap">
              {reportCategory === "Support History" ? (
                <table className="sup-table">
                  <thead><tr><th>Date</th><th>Ticket</th><th>Organization</th><th>Action</th><th>Details</th></tr></thead>
                  <tbody>
                    {reportHistory.map((event) => (
                      <tr key={`${event.ticketId}-${event.date}-${event.action}`}>
                        <td>{formatDate(event.date)}</td><td>{event.ticketId}</td><td>{event.company}</td><td>{event.action}</td><td>{event.details}</td>
                      </tr>
                    ))}
                    {!reportHistory.length && <tr><td className="sup-empty" colSpan={5}>No support history matches these filters.</td></tr>}
                  </tbody>
                </table>
              ) : (
                <table className="sup-table">
                  <thead><tr><th>Ticket</th><th>Subject</th><th>Organization</th><th>Category</th><th>Priority</th><th>Status</th><th>Assigned To</th><th>Created</th></tr></thead>
                  <tbody>
                    {reportTickets.map((ticket) => (
                      <tr key={ticket.id}>
                        <td>{ticket.id}</td><td>{ticket.subject}</td><td>{ticket.company}</td><td>{ticket.category}</td><td>{ticket.priority}</td><td>{ticket.status}</td><td>{ticket.assignedTo}</td><td>{formatDate(ticket.createdAt)}</td>
                      </tr>
                    ))}
                    {!reportTickets.length && <tr><td className="sup-empty" colSpan={8}>No support tickets match these filters.</td></tr>}
                  </tbody>
                </table>
              )}
            </div>
          </Panel>
        </>
      )}

      {showForm && (
        <div className="sup-overlay" onMouseDown={(e) => {
          if (!isSavingTicket && e.target === e.currentTarget) setShowForm(false);
        }}>
          <form className="sup-modal sup-modal-wide" onSubmit={saveTicket}>
            <button className="sup-close" type="button" onClick={() => { if (!isSavingTicket) setShowForm(false); }} aria-label="Close" disabled={isSavingTicket}>
              <X size={20} />
            </button>
            <div className="sup-modal-title">
              <span className="sup-modal-title-icon"><Headphones size={26} /></span>
              <div>
                <h2>{editingId ? "Edit Support Ticket" : "Create Support Ticket"}</h2>
                <p className="sup-modal-subtitle">Enter support case information and tenant details.</p>
              </div>
            </div>
            {ticketFormError && <p className="sup-form-error sup-modal-alert" role="alert">{ticketFormError}</p>}

            <div className="sup-form-grid">
              <label>
                <span className="sup-field-label"><Edit3 size={16} /> Subject *</span>
                <input
                  required
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder="Enter ticket subject"
                />
              </label>

              <AutocompleteField
                label="Organization (Tenant)"
                required
                icon={Building2}
                query={tenantQuery}
                setQuery={setTenantQuery}
                selected={selectedTenant}
                options={filteredTenantOptions}
                loading={directoryLoading}
                open={tenantDropdownOpen}
                setOpen={setTenantDropdownOpen}
                onSelect={(tenant) => {
                  setForm((previous) => ({ ...previous, tenantId: tenant.id, company: tenant.name }));
                  setTenantQuery(tenant.name);
                }}
                onClear={() => {
                  setForm((previous) => ({ ...previous, tenantId: "", company: "" }));
                  setTenantQuery("");
                }}
                getLabel={(tenant) => tenant.name}
                getMeta={(tenant) => `${tenant.id} · ${tenant.organizationName && tenant.organizationName !== tenant.name ? `${tenant.organizationName} · ` : ""}${tenant.status || "Status unavailable"}`}
                placeholder="Search company name or Tenant ID"
                emptyText="No matching organizations found"
                error={directoryError}
              />

              <label>
                <span className="sup-field-label"><Ticket size={16} /> Category *</span>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {CATEGORIES.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              </label>

              <label>
                <span className="sup-field-label"><Flag size={16} /> Priority *</span>
                <select
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                >
                  {PRIORITIES.map((priority) => (
                    <option key={priority}>{priority}</option>
                  ))}
                </select>
              </label>

              <AutocompleteField
                label="Assigned To"
                required
                icon={Users}
                query={agentQuery}
                setQuery={setAgentQuery}
                selected={selectedAgent}
                options={filteredAgentOptions}
                loading={directoryLoading}
                open={agentDropdownOpen}
                setOpen={setAgentDropdownOpen}
                onSelect={(agent) => {
                  setForm((previous) => ({ ...previous, assignedToId: agent.id, assignedTo: agent.name }));
                  setAgentQuery(agent.name);
                }}
                onClear={() => {
                  setForm((previous) => ({ ...previous, assignedToId: "", assignedTo: "" }));
                  setAgentQuery("");
                }}
                getLabel={(agent) => agent.name}
                getMeta={(agent) => `${agent.email || "Email unavailable"} · ${agent.role || agent.designation || "Support"}`}
                placeholder="Search support agent or email"
                emptyText="No eligible support agents found"
                error={directoryError}
              />

              <label className="sup-full-field">
                <span className="sup-field-label"><FileText size={16} /> Description *</span>
                <textarea
                  rows={4}
                  required
                  maxLength={1000}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Describe the support issue..."
                />
                <span className="sup-character-count">{form.description.length} / 1000</span>
              </label>
            </div>

            <div className="sup-actions">
              <button type="button" className="sup-secondary" onClick={() => { if (!isSavingTicket) setShowForm(false); }} disabled={isSavingTicket}>
                Cancel
              </button>
              <button type="submit" className="sup-primary" disabled={isSavingTicket}>
                {isSavingTicket ? "Saving..." : editingId ? "Save Changes" : "Create Ticket"}
              </button>
            </div>
          </form>
        </div>
      )}

      {selected && (
        <div className="sup-overlay" onMouseDown={(e) => {
          if (e.target === e.currentTarget) setSelectedId(null);
        }}>
          <div className="sup-modal sup-modal-wide" role="dialog" aria-modal="true" aria-label="Ticket details">
            <button className="sup-close" onClick={() => setSelectedId(null)} aria-label="Close">
              <X size={20} />
            </button>

            <h2>Ticket Details</h2>
            <p className="sup-modal-subtitle">{selected.id} · {selected.company}</p>

            <div className="sup-detail-grid">
              {[
                ["Ticket ID", selected.id],
                ["Subject", selected.subject],
                ["Organization", selected.company],
                ...(selected.requesterName ? [["Submitted By", selected.requesterName]] : []),
                ["Category", selected.category],
                ["Priority", selected.priority],
                ["Status", selected.status],
                ["Assigned To", selected.assignedTo],
                ["Escalation", selected.escalationLevel],
                ["Created", formatDate(selected.createdAt)],
                ["Updated", formatDate(selected.updatedAt)]
              ].map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>

            <div className="sup-description">
              <strong>Issue Description</strong>
              <p>{selected.description || "No description provided."}</p>
            </div>

            {selected.stepsToReproduce && (
              <div className="sup-description">
                <strong>Steps to Reproduce</strong>
                <p>{selected.stepsToReproduce}</p>
              </div>
            )}

            <h3>Conversation</h3>
            <div className="sup-events sup-conversation">
              {(selected.messages || []).map((message, index) => (
                <div className="sup-event" key={`${message.createdAt}-${index}`}>
                  <span className="sup-event-icon"><MessageSquare size={16} /></span>
                  <div>
                    <strong>{message.senderName || (message.senderRole === "SUPER_ADMIN" ? "Super Admin" : "Admin")}</strong>
                    <p>{message.body}</p>
                    <small>{formatDate(message.createdAt)}</small>
                  </div>
                </div>
              ))}
              {!(selected.messages || []).length && (
                <p className="sup-conversation-empty">No messages in this ticket conversation yet.</p>
              )}
            </div>

            <form className="sup-response-form" onSubmit={sendResponse}>
              <label>
                Reply to ticket
                <textarea
                  rows={3}
                  maxLength={3000}
                  value={response}
                  onChange={(event) => setResponse(event.target.value)}
                  placeholder="Write a response for the requesting Admin..."
                  required
                />
              </label>
              <button className="sup-primary" type="submit">
                <MessageSquare size={15} /> Send Response
              </button>
            </form>

            <h3>Ticket Activity</h3>
            <div className="sup-events">
              {[...(selected.history || [])].reverse().map((event, index) => (
                <div className="sup-event" key={index}>
                  <span className="sup-event-icon"><Activity size={16} /></span>
                  <div>
                    <strong>{event.action}</strong>
                    <p>{event.details}</p>
                    <small>{formatDate(event.date)}</small>
                  </div>
                </div>
              ))}
            </div>

            <div className="sup-actions">
              <button className="sup-primary" onClick={() => {
                setSelectedId(null);
                startEdit(selected);
              }}>
                <Edit3 size={16} /> Edit Ticket
              </button>
            </div>
          </div>
        </div>
      )}

      {showEscalation && (
        <div className="sup-overlay" onMouseDown={(e) => {
          if (e.target === e.currentTarget) setShowEscalation(null);
        }}>
          <form className="sup-modal" onSubmit={saveEscalation}>
            <button className="sup-close" type="button" onClick={() => setShowEscalation(null)}>
              <X size={20} />
            </button>
            <h2>Escalate Ticket</h2>
            <p className="sup-modal-subtitle">{showEscalation}</p>

            <label>
              Escalation Level
              <select
                value={escalationForm.level}
                onChange={(e) => setEscalationForm({ ...escalationForm, level: e.target.value })}
              >
                <option>None</option>
                <option>Level 1</option>
                <option>Level 2</option>
                <option>Level 3</option>
              </select>
            </label>

            <label>
              Escalation Reason
              <textarea
                rows={4}
                value={escalationForm.reason}
                onChange={(e) => setEscalationForm({ ...escalationForm, reason: e.target.value })}
                placeholder="Enter escalation reason..."
              />
            </label>

            <div className="sup-actions">
              <button className="sup-secondary" type="button" onClick={() => setShowEscalation(null)}>
                Cancel
              </button>
              <button className="sup-primary" type="submit">
                Save Escalation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

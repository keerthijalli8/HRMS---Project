import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, LifeBuoy, MessageSquare, Plus, Search, Send, X } from "lucide-react";
import { apiClient, getStoredToken } from "../../../api/index.js";
import { subscribeLiveSync } from "../../../services/liveSync.js";
import { useAuth } from "../../../auth/AuthContext.jsx";
import { useToast } from "../../../context/ToastContext.jsx";
import { useCompanyTheme } from "../context/CompanyThemeContext";
import "../style/Modules.css";
import "./HelpSupport.css";

const STORAGE_KEY = "hrms_super_admin_support_v2";
const CATEGORIES = [
  "Technical Issue",
  "Login/Access",
  "Database",
  "Employee Management",
  "Attendance",
  "Payroll",
  "Reports",
  "Other",
];
const PRIORITIES = ["Low", "Medium", "High", "Urgent"];
const STATUSES = ["Open", "In Progress", "Pending", "Resolved", "Closed"];
const EMPTY_FORM = {
  subject: "",
  category: CATEGORIES[0],
  priority: "Medium",
  description: "",
  stepsToReproduce: "",
};

function readTickets() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error("The shared support-ticket data is not in the expected format.");
  }
  return parsed;
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

function getTicketNumber(existingTickets) {
  const existingIds = new Set(existingTickets.map((ticket) => String(ticket.id)));
  let ticketNumber;
  do {
    const suffix = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8).toUpperCase()
      : `${Date.now()}-${Math.floor(Math.random() * 100000).toString().padStart(5, "0")}`;
    ticketNumber = `TKT-SUP-${suffix}`;
  } while (existingIds.has(ticketNumber));
  return ticketNumber;
}

export default function HelpSupport() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { branding, tenantId } = useCompanyTheme() || {};
  const isAdmin = (user?.roles || [user?.role]).some((role) => role === "ADMIN");
  const requesterId = String(user?.id || user?.employee_id || "");
  const organizationId = String(tenantId || user?.app_metadata?.tenant_id || "org-001");
  const organizationName = branding?.companyName || user?.companyName || user?.organizationName || "Organization";
  const [tickets, setTickets] = useState([]);
  const [storageError, setStorageError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [reply, setReply] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [priorityFilter, setPriorityFilter] = useState("All priorities");
  const [categoryFilter, setCategoryFilter] = useState("All categories");

  const load = async () => {
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        const res = await apiClient.get("/v1/support/tickets");
        const rows = Array.isArray(res?.data) ? res.data : [];
        const mapped = rows.map((t) => ({
          id: t.id,
          subject: t.subject,
          company: organizationName,
          organizationId,
          requesterId: t.employeeId,
          requesterName: t.employeeName || t.employeeId,
          requesterRole: "ADMIN",
          category: t.category || "Technical Issue",
          description: t.description || "",
          stepsToReproduce: "",
          priority: t.priority || "Medium",
          status: t.status || "Open",
          assignedTo: t.assignedTo || "Unassigned",
          source: "postgresql",
          createdAt: t.createdAt,
          updatedAt: t.updatedAt || t.createdAt,
          messages: Array.isArray(t.messages)
            ? t.messages.map((m) => ({
                senderName: m.sender,
                senderRole: m.role,
                senderId: m.sender,
                body: m.text,
                createdAt: m.time,
              }))
            : [],
          history: [],
        }));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(mapped));
        setTickets(mapped);
        setStorageError("");
        return;
      } catch (err) {
        console.warn("Unable to load Admin support tickets from API:", err);
      }
    }
    try {
      const existingRaw = localStorage.getItem(STORAGE_KEY);
      const existingTickets = readTickets();
      if (!existingRaw || existingTickets.every((ticket) => !String(ticket.id).startsWith("TKT-SUP-"))) {
        const now = "2026-12-02T10:15:00.000Z";
        const sampleTickets = [
          {
            id: "TKT-SUP-101",
            subject: "Unable to approve pending leave requests",
            company: organizationName,
            organizationId,
            requesterId,
            requesterName: user?.name || user?.email || "Admin",
            requesterRole: "ADMIN",
            category: "Technical Issue",
            description: "The leave approval page loads, but the Approve and Reject actions remain disabled for two pending requests.",
            stepsToReproduce: "1. Open Leave Requests.\n2. Select a pending employee request.\n3. Choose Approve or Reject.",
            priority: "High",
            status: "In Progress",
            assignedTo: "Support Agent 1",
            source: "help-support",
            createdAt: now,
            updatedAt: "2026-12-02T11:05:00.000Z",
            escalationLevel: "None",
            escalationReason: "",
            messages: [
              {
                senderName: "Super Admin",
                senderRole: "SUPER_ADMIN",
                body: "We are reviewing the leave workflow configuration and will update you shortly.",
                createdAt: "2026-12-02T11:05:00.000Z",
              },
            ],
            history: [
              { date: now, action: "Ticket created", details: "Support request submitted." },
              { date: "2026-12-02T11:05:00.000Z", action: "Super Admin replied", details: "Response added to the ticket conversation." },
            ],
          },
          {
            id: "TKT-SUP-102",
            subject: "Payroll report export is incomplete",
            company: organizationName,
            organizationId,
            requesterId,
            requesterName: user?.name || user?.email || "Admin",
            requesterRole: "ADMIN",
            category: "Payroll",
            description: "The monthly payroll export contains the first 100 employees but omits remaining department records.",
            stepsToReproduce: "Open Reports, select Payroll Summary, choose December 2026, and export to CSV.",
            priority: "Urgent",
            status: "Open",
            assignedTo: "Unassigned",
            source: "help-support",
            createdAt: "2026-12-02T09:40:00.000Z",
            updatedAt: "2026-12-02T09:40:00.000Z",
            escalationLevel: "Level 1",
            escalationReason: "Payroll reporting is affected.",
            messages: [],
            history: [
              { date: "2026-12-02T09:40:00.000Z", action: "Ticket created", details: "Payroll issue reported." },
            ],
          },
          {
            id: "TKT-SUP-103",
            subject: "Attendance biometric sync delay",
            company: organizationName,
            organizationId,
            requesterId,
            requesterName: user?.name || user?.email || "Admin",
            requesterRole: "ADMIN",
            category: "Attendance",
            description: "Biometric attendance records from the main entrance are delayed when viewed on the attendance dashboard.",
            stepsToReproduce: "Open Attendance, select today's date, and review records from the main entrance device.",
            priority: "Medium",
            status: "Resolved",
            assignedTo: "Support Agent 2",
            source: "help-support",
            createdAt: "2026-12-01T14:20:00.000Z",
            updatedAt: "2026-12-02T08:30:00.000Z",
            escalationLevel: "None",
            escalationReason: "",
            messages: [
              {
                senderName: "Super Admin",
                senderRole: "SUPER_ADMIN",
                body: "The sync issue is resolved. Please verify the latest attendance records.",
                createdAt: "2026-12-02T08:30:00.000Z",
              },
            ],
            history: [
              { date: "2026-12-01T14:20:00.000Z", action: "Ticket created", details: "Attendance sync issue reported." },
              { date: "2026-12-02T08:30:00.000Z", action: "Status updated", details: "Ticket moved to Resolved." },
            ],
          },
        ];
        const existingSampleIds = new Set(existingTickets.map((ticket) => String(ticket.id)));
        const missingSampleTickets = sampleTickets.filter((ticket) => !existingSampleIds.has(ticket.id));
        const mergedTickets = [...missingSampleTickets, ...existingTickets];
        localStorage.setItem(STORAGE_KEY, JSON.stringify(mergedTickets));
        setTickets(mergedTickets);
      } else {
        setTickets(existingTickets);
      }
      setStorageError("");
    } catch (error) {
      setStorageError(error.message || "Unable to read support-ticket data.");
    }
  };

  useEffect(() => {
    load();
    const unsub = subscribeLiveSync(["tickets", "state"], () => load());
    const handleStorage = (event) => {
      if (event.key === STORAGE_KEY) load();
    };
    window.addEventListener("storage", handleStorage);
    return () => {
      unsub();
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const myTickets = useMemo(() => tickets.filter((ticket) => (
    ticket.source === "postgresql"
      ? true
      : (String(ticket.requesterId || "") === requesterId &&
         String(ticket.organizationId || "") === organizationId)
  )), [tickets, requesterId, organizationId]);

  const filteredTickets = useMemo(() => {
    const search = query.trim().toLowerCase();
    return myTickets.filter((ticket) => (
      (!search || `${ticket.id} ${ticket.subject}`.toLowerCase().includes(search)) &&
      (statusFilter === "All statuses" || ticket.status === statusFilter) &&
      (priorityFilter === "All priorities" || ticket.priority === priorityFilter) &&
      (categoryFilter === "All categories" || ticket.category === categoryFilter)
    ));
  }, [myTickets, query, statusFilter, priorityFilter, categoryFilter]);

  const selectedTicket = myTickets.find((ticket) => ticket.id === selectedId) || null;

  const persistTickets = (nextTickets) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTickets));
      setTickets(nextTickets);
      setStorageError("");
      return true;
    } catch (error) {
      setStorageError(error.message || "Unable to save the support ticket in this browser.");
      showToast("The support ticket could not be saved in this browser.", "error");
      return false;
    }
  };

  const submitTicket = async (event) => {
    event.preventDefault();
    if (!form.subject.trim() || !form.description.trim()) {
      showToast("Enter a subject and issue description before submitting.", "error");
      return;
    }
    if (!requesterId) {
      showToast("Your signed-in Admin account could not be identified.", "error");
      return;
    }

    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        const res = await apiClient.post("/v1/support/tickets", {
          category: form.category,
          subject: form.subject.trim(),
          description: form.stepsToReproduce.trim()
            ? `${form.description.trim()}\n\nSteps to reproduce:\n${form.stepsToReproduce.trim()}`
            : form.description.trim(),
          priority: form.priority,
        });
        await load();
        setForm(EMPTY_FORM);
        setShowForm(false);
        showToast(`${res?.id || "Ticket"} created and saved to PostgreSQL.`, "success");
        return;
      } catch (err) {
        showToast(err?.message || "Failed to create support ticket.", "error");
        return;
      }
    }

    let currentTickets;
    try {
      currentTickets = readTickets();
    } catch (error) {
      setStorageError(error.message || "Unable to read support-ticket data.");
      showToast("Unable to submit because the shared ticket data could not be read.", "error");
      return;
    }

    const now = new Date().toISOString();
    const ticket = {
      id: getTicketNumber(currentTickets),
      subject: form.subject.trim(),
      company: organizationName,
      organizationId,
      requesterId,
      requesterName: user?.name || user?.email || "Admin",
      requesterRole: "ADMIN",
      category: form.category,
      description: form.description.trim(),
      stepsToReproduce: form.stepsToReproduce.trim(),
      priority: form.priority,
      status: "Open",
      assignedTo: "Unassigned",
      source: "admin-help-support",
      createdAt: now,
      updatedAt: now,
      escalationLevel: "None",
      escalationReason: "",
      messages: [],
      history: [{
        date: now,
        action: "Ticket created",
        details: "Support request submitted by the organization Admin.",
      }],
    };

    if (!persistTickets([ticket, ...currentTickets])) return;
    setForm(EMPTY_FORM);
    setShowForm(false);
    showToast(`${ticket.id} was added to the Support Tickets list.`, "success");
  };

  const sendReply = async (event) => {
    event.preventDefault();
    if (!selectedTicket || !reply.trim()) return;

    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:") && String(selectedTicket.id).startsWith("TKT_")) {
      try {
        await apiClient.patch(`/v1/support/tickets/${encodeURIComponent(selectedTicket.id)}`, {
          replyText: reply.trim(),
        });
        await load();
        setReply("");
        showToast("Your reply was saved to PostgreSQL.", "success");
        return;
      } catch (err) {
        showToast(err?.message || "Unable to send reply.", "error");
        return;
      }
    }

    let currentTickets;
    try {
      currentTickets = readTickets();
    } catch (error) {
      setStorageError(error.message || "Unable to read support-ticket data.");
      showToast("Unable to reply because the shared ticket data could not be read.", "error");
      return;
    }

    const now = new Date().toISOString();
    const message = {
      senderName: user?.name || user?.email || "Admin",
      senderRole: "ADMIN",
      senderId: requesterId,
      body: reply.trim(),
      createdAt: now,
    };
    const nextTickets = currentTickets.map((ticket) => ticket.id === selectedTicket.id
      ? {
          ...ticket,
          updatedAt: now,
          messages: [...(ticket.messages || []), message],
          history: [...(ticket.history || []), {
            date: now,
            action: "Admin replied",
            details: "Additional information added to the ticket conversation.",
          }],
        }
      : ticket);

    if (persistTickets(nextTickets)) {
      setReply("");
      showToast("Your reply was added to the ticket conversation.", "success");
    }
  };

  if (!isAdmin) {
    return <main className="module-page admin-help-page">
      <section className="module-card help-access-denied" role="alert">
        <AlertTriangle size={20} />
        <p>Help &amp; Support is available to authenticated Admin accounts.</p>
      </section>
    </main>;
  }

  return <main className="module-page admin-help-page">
    <header className="module-page-header">
      <div>
        <span className="module-eyebrow">Admin services</span>
        <p>Raise an issue for the Super Admin and follow the conversation here.</p>
      </div>
      <button type="button" className="module-button" onClick={() => setShowForm(true)}>
        <Plus size={16} /> Raise a Ticket
      </button>
    </header>

    {storageError && <p className="help-error" role="alert">{storageError}</p>}

    <section className="module-card help-ticket-section">
      <div className="module-card-heading">
        <div>
          <h2><LifeBuoy size={18} /> My Support Tickets</h2>
        </div>
        <span className="help-ticket-count">{myTickets.length} tickets</span>
      </div>

      <div className="support-ticket-filters help-ticket-filters">
        <label className="support-ticket-search">
          <Search size={16} />
          <input aria-label="Search by ticket number or subject" placeholder="Search ticket number or subject" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <select className="module-select" aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option>All statuses</option>
          {STATUSES.map((status) => <option key={status}>{status}</option>)}
        </select>
        <select className="module-select" aria-label="Filter by priority" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}>
          <option>All priorities</option>
          {PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}
        </select>
        <select className="module-select" aria-label="Filter by category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
          <option>All categories</option>
          {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
        </select>
      </div>

      <div className="module-table-wrap help-ticket-table-wrap">
        <table className="module-table help-ticket-table">
          <thead><tr><th>Ticket Number</th><th>Subject</th><th>Category</th><th>Priority</th><th>Status</th><th>Date Created</th><th>Last Updated</th><th>Details</th></tr></thead>
          <tbody>
            {filteredTickets.map((ticket) => <tr key={ticket.id}>
              <td><strong>{ticket.id}</strong></td>
              <td>{ticket.subject}</td>
              <td>{ticket.category}</td>
              <td><span className={`help-ticket-badge priority-${ticket.priority.toLowerCase()}`}>{ticket.priority}</span></td>
              <td><span className={`help-ticket-badge status-${ticket.status.toLowerCase().replace(/\s+/g, "-")}`}>{ticket.status}</span></td>
              <td>{formatDate(ticket.createdAt)}</td>
              <td>{formatDate(ticket.updatedAt)}</td>
              <td><button type="button" className="module-button secondary help-view-button" onClick={() => setSelectedId(ticket.id)}>View details</button></td>
            </tr>)}
            {!filteredTickets.length && <tr><td className="help-empty" colSpan={8}>{myTickets.length ? "No tickets match your filters." : "No support tickets raised yet."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>

    {showForm && <div className="help-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) setShowForm(false);
    }}>
      <form className="module-card help-modal" onSubmit={submitTicket}>
        <div className="module-card-heading">
          <div><h2><LifeBuoy size={18} /> Raise a Ticket</h2><p>Create a support request for the Super Admin team.</p></div>
          <button type="button" className="help-close-button" onClick={() => setShowForm(false)} aria-label="Close form"><X size={18} /></button>
        </div>
        <div className="module-form-grid">
          <label className="module-form-field">
            <span>Ticket Subject <b aria-hidden="true">*</b></span>
            <input className="module-input" required maxLength={160} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} />
          </label>
          <label className="module-form-field">
            <span>Issue Category <b aria-hidden="true">*</b></span>
            <select className="module-select" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select>
          </label>
          <label className="module-form-field">
            <span>Priority <b aria-hidden="true">*</b></span>
            <select className="module-select" value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}</select>
          </label>
          <label className="module-form-field help-form-full">
            <span>Description of the issue <b aria-hidden="true">*</b></span>
            <textarea className="module-textarea" required maxLength={5000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </label>
          <label className="module-form-field help-form-full">
            <span>Steps to reproduce <small>(optional)</small></span>
            <textarea className="module-textarea help-steps-textarea" maxLength={3000} value={form.stepsToReproduce} onChange={(event) => setForm({ ...form, stepsToReproduce: event.target.value })} />
          </label>
        </div>
        <p className="help-attachment-note">Attachments and screenshots are not available for this ticket.</p>
        <div className="help-modal-actions">
          <button type="button" className="module-button secondary" onClick={() => setShowForm(false)}>Cancel</button>
          <button type="submit" className="module-button"><Send size={15} /> Submit Ticket</button>
        </div>
      </form>
    </div>}

    {selectedTicket && <div className="help-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) setSelectedId("");
    }}>
      <section className="module-card help-modal help-detail-modal" role="dialog" aria-modal="true" aria-labelledby="help-detail-title">
        <div className="module-card-heading">
          <div><h2 id="help-detail-title">Ticket Details</h2><p>{selectedTicket.id} · {selectedTicket.company}</p></div>
          <button type="button" className="help-close-button" onClick={() => setSelectedId("")} aria-label="Close ticket details"><X size={18} /></button>
        </div>
        <div className="help-detail-grid">
          <div><span>Subject</span><strong>{selectedTicket.subject}</strong></div>
          <div><span>Category</span><strong>{selectedTicket.category}</strong></div>
          <div><span>Priority</span><strong>{selectedTicket.priority}</strong></div>
          <div><span>Status</span><strong>{selectedTicket.status}</strong></div>
          <div><span>Created</span><strong>{formatDate(selectedTicket.createdAt)}</strong></div>
          <div><span>Last updated</span><strong>{formatDate(selectedTicket.updatedAt)}</strong></div>
        </div>
        <div className="help-detail-copy"><h3>Issue Description</h3><p>{selectedTicket.description}</p></div>
        {selectedTicket.stepsToReproduce && <div className="help-detail-copy"><h3>Steps to Reproduce</h3><p>{selectedTicket.stepsToReproduce}</p></div>}
        <div className="help-conversation">
          <h3><MessageSquare size={16} /> Conversation</h3>
          {(selectedTicket.messages || []).map((message, index) => <article className={`help-message ${message.senderRole === "ADMIN" ? "from-admin" : ""}`} key={`${message.createdAt}-${index}`}>
            <div><strong>{message.senderName || (message.senderRole === "SUPER_ADMIN" ? "Super Admin" : "Admin")}</strong><time>{formatDate(message.createdAt)}</time></div>
            <p>{message.body}</p>
          </article>)}
          {!(selectedTicket.messages || []).length && <p className="help-no-messages">No Super Admin response yet.</p>}
        </div>
        {!["Resolved", "Closed"].includes(selectedTicket.status) && <form className="help-reply-form" onSubmit={sendReply}>
          <label className="module-form-field"><span>Reply / Additional Information</span><textarea className="module-textarea" required maxLength={3000} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Add information to this ticket conversation..." /></label>
          <button type="submit" className="module-button"><Send size={15} /> Add Reply</button>
        </form>}
        <div className="help-history">
          <h3>Ticket History</h3>
          {[...(selectedTicket.history || [])].reverse().map((entry, index) => <div className="help-history-entry" key={`${entry.date}-${index}`}><span>{entry.action}</span><p>{entry.details}</p><time>{formatDate(entry.date)}</time></div>)}
        </div>
      </section>
    </div>}
  </main>;
}

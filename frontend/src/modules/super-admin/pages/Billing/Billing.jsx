import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Search, Download, Eye, Plus, Pencil, Trash2, X, Receipt,
  CheckCircle2, Clock3, Wallet, History, RotateCcw, CreditCard,
  Filter, ArrowUpRight, ArrowDownRight, FileText, Check,
  AlertCircle, LayoutDashboard, ArrowRight, BarChart3, Building2,
  TrendingUp, CalendarDays, MoreVertical
} from "lucide-react";
import { downloadPdf } from "../../utils/pdfDownload";
import { downloadAuthorizedCsv } from "../../utils/digitalSignature";
import "./Billing.css";
import { apiClient, getStoredToken, hasBackendSession } from "../../../../api/index.js";
import { subscribeLiveSync } from "../../../../services/liveSync.js";
import { notifySaveSuccess } from "../../utils/saveNavigation";
import {
  readTenantRecords,
  resolveTenantId,
  TENANT_RECORDS_UPDATED_EVENT,
  TENANT_STORAGE_KEY,
} from "../../utils/licenseKeys";

const INVOICE_KEY = "hrms.superadmin.billing.invoices.v1";
const CREDIT_KEY = "hrms.superadmin.billing.credits.v1";
const HISTORY_KEY = "superAdminBillingActivity";
const LEGACY_HISTORY_KEY = "hrms.superadmin.billing.history.v1";

const initialInvoices = [
  { id: "INV-001", company: "ABC Technologies", plan: "Professional", amount: 7999, tax: 0, date: "2026-11-20", dueDate: "2026-11-20", status: "Paid", paymentMethod: "Bank Transfer", notes: "November subscription invoice.", paidAmount: 7999, outstandingAmount: 0 },
  { id: "INV-002", company: "XYZ Solutions", plan: "Enterprise", amount: 14999, tax: 0, date: "2026-11-21", dueDate: "2026-11-30", status: "Pending", paymentMethod: "", notes: "Payment pending from finance team." },
  { id: "INV-003", company: "Global Systems", plan: "Starter", amount: 2999, tax: 0, date: "2026-11-22", dueDate: "2026-11-22", status: "Overdue", paymentMethod: "", notes: "Invoice is past its due date." }
];

const initialCredits = [
  { id: "CR-001", company: "ABC Technologies", type: "Add", amount: 12000, reason: "Annual loyalty credit", date: "2026-11-18T10:15:00", performedBy: "Super Admin" },
  { id: "CR-002", company: "ABC Technologies", type: "Deduct", amount: 2500, reason: "Applied to INV-001", date: "2026-11-20T12:30:00", performedBy: "Super Admin" },
  { id: "CR-003", company: "XYZ Solutions", type: "Add", amount: 7500, reason: "Enterprise onboarding credit", date: "2026-11-19T09:45:00", performedBy: "Super Admin" },
  { id: "CR-004", company: "Global Systems", type: "Add", amount: 3000, reason: "Service recovery credit", date: "2026-11-17T15:20:00", performedBy: "Super Admin" },
  { id: "CR-005", company: "Global Systems", type: "Deduct", amount: 1000, reason: "Used for add-on services", date: "2026-11-22T11:05:00", performedBy: "Super Admin" }
];

const initialHistory = [
  { id: "BILL-DEMO-001", type: "Invoice Created", company: "ABC Technologies", description: "INV-001 created for Professional subscription.", amount: 7999, timestamp: "2026-11-20T10:00:00", performedBy: "Super Admin" },
  { id: "BILL-DEMO-002", type: "Invoice Paid", company: "ABC Technologies", description: "INV-001 marked as paid by bank transfer.", amount: 7999, timestamp: "2026-11-20T13:10:00", performedBy: "Super Admin" },
  { id: "BILL-DEMO-003", type: "Invoice Overdue", company: "Global Systems", description: "INV-003 passed its payment due date.", amount: 2999, timestamp: "2026-11-23T09:00:00", performedBy: "Super Admin" },
  { id: "BILL-DEMO-004", type: "Credit Added", company: "XYZ Solutions", description: "Enterprise onboarding credit added.", amount: 7500, timestamp: "2026-11-19T09:45:00", performedBy: "Super Admin" },
  { id: "BILL-DEMO-005", type: "Credit Used", company: "ABC Technologies", description: "Credits applied against INV-001.", amount: 2500, timestamp: "2026-11-20T12:30:00", performedBy: "Super Admin" },
  { id: "BILL-DEMO-006", type: "Credit Adjusted", company: "Global Systems", description: "Credit balance adjusted for add-on services.", amount: 1000, timestamp: "2026-11-22T11:05:00", performedBy: "Super Admin" },
  { id: "BILL-DEMO-007", type: "Invoice Created", company: "XYZ Solutions", description: "INV-002 created for Enterprise subscription.", amount: 14999, timestamp: "2026-11-21T10:00:00", performedBy: "Super Admin" },
  { id: "BILL-DEMO-008", type: "Invoice Edited", company: "XYZ Solutions", description: "INV-002 due date updated by Super Admin.", amount: 14999, timestamp: "2026-11-21T15:40:00", performedBy: "Super Admin" }
];

const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const today = () => { const date = new Date(); const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000); return local.toISOString().slice(0, 10); };
const formatDate = (value) => { if (!value) return "—"; const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value); return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); };
const formatDateTime = (value) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
const readStorage = (key, fallback) => { try { const saved = localStorage.getItem(key); if (!saved) return fallback; const parsed = JSON.parse(saved); return Array.isArray(parsed) ? parsed : fallback; } catch { return fallback; } };
const omitSeedRecords = (records, seeds) =>
  records.filter((record) =>
    !seeds.some((seed) => record.id === seed.id && record.company === seed.company)
  );
const readHistory = () => omitSeedRecords(
  readStorage(HISTORY_KEY, readStorage(LEGACY_HISTORY_KEY, [])),
  initialHistory
).filter((record) => !String(record.id || "").startsWith("BILL-DEMO-"));
const invoiceTotal = (invoice) => Number(invoice.amount || 0) + Number(invoice.tax || 0);
const normalizedInvoice = (invoice) => { const total = invoiceTotal(invoice); const paidAmount = invoice.paidAmount ?? (invoice.status === "Paid" ? total : 0); return { ...invoice, paidAmount, outstandingAmount: invoice.outstandingAmount ?? Math.max(total - paidAmount, 0) }; };
const csvCell = (value) => { const text = String(value ?? ""); const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text; return `"${safe.replace(/"/g, '""')}"`; };
const downloadCSV = (filename, rows) => {
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  return downloadAuthorizedCsv(filename, csv);
};
const downloadInvoice = (invoice) => downloadPdf(`${invoice.id}.pdf`, `Invoice ${invoice.id}`, [
  { heading: "Invoice details", rows: [
    { label: "Invoice number", value: invoice.id },
    { label: "Organization", value: invoice.company },
    { label: "Subscription plan", value: invoice.plan || "—" },
    { label: "Invoice date", value: invoice.date },
    { label: "Due date", value: invoice.dueDate },
    { label: "Payment status", value: invoice.status },
    { label: "Payment method", value: invoice.paymentMethod || "Not specified" },
  ] },
  { heading: "Amount summary", rows: [
    { label: "Amount", value: money(invoice.amount) },
    { label: "Tax", value: money(invoice.tax) },
    { label: "Total", value: money(invoiceTotal(invoice)) },
    { label: "Paid amount", value: money(invoice.paidAmount) },
    { label: "Outstanding amount", value: money(invoice.outstandingAmount) },
  ] },
  ...(invoice.notes ? [{ heading: "Notes", rows: [invoice.notes] }] : []),
], { reportTitle: `INVOICE ${invoice.id}`, subtitle: `${invoice.company} | Subscription billing` });

function StatusBadge({ status }) { return <span className={`bill-status ${String(status).toLowerCase()}`}><span className="bill-status-dot" />{status}</span>; }
function StatCard({ label, value, subtitle, icon: Icon, active, onClick, tone = "" }) { return <button type="button" className={`bill-stat-card sa-main-kpi-card ${active ? "selected" : ""} ${tone}`} onClick={onClick} aria-pressed={active}><div className="bill-stat-top"><span>{label}</span><span className="bill-stat-icon"><Icon size={20} /></span></div><strong>{value}</strong><small>{subtitle}</small></button>; }
function Modal({ title, subtitle, onClose, children, wide = false }) { return <div className="bill-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className={`bill-modal ${wide ? "bill-modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}><div className="bill-modal-header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button type="button" className="bill-close" onClick={onClose} aria-label="Close"><X size={19} /></button></div>{children}</div></div>; }

function InvoiceForm({ form, setForm, editing, onSave, onClose, error, tenants, saving }) {
  const change = (field, value) =>
    setForm((previous) => ({ ...previous, [field]: value }));
  const amount = Number(form.amount) || 0;
  const tax = Number(form.tax) || 0;

  return (
    <Modal
      title={editing ? "Edit Invoice" : "Create New Invoice"}
      subtitle="Configure organization, plan, amount and payment details."
      onClose={onClose}
      wide
    >
      <form onSubmit={onSave}>
        <div className="bill-form-grid">
          <label>
            Organization *
            <select
              required
              value={form.tenantId || ""}
              onChange={(event) => {
                const tenant = tenants.find((item) => item.id === event.target.value);
                setForm((previous) => ({
                  ...previous,
                  tenantId: tenant?.id || "",
                  company: tenant?.name || "",
                }));
              }}
            >
              <option value="">Select organization</option>
              {tenants.map((tenant) => (
                <option key={tenant.id} value={tenant.id}>{tenant.name}</option>
              ))}
            </select>
          </label>
          <label>Subscription Plan<select value={form.plan} onChange={(event) => change("plan", event.target.value)}><option>Starter</option><option>Professional</option><option>Enterprise</option><option>Custom</option></select></label>
          <label>Base Amount (₹) *<input required type="number" min="0.01" step="0.01" value={form.amount} onChange={(event) => change("amount", event.target.value)} /></label>
          <label>Tax Amount (₹)<input required type="number" min="0" step="0.01" value={form.tax} onChange={(event) => change("tax", event.target.value)} /></label>
          <label>Invoice Date *<input required type="date" value={form.date} onChange={(event) => change("date", event.target.value)} /></label>
          <label>Due Date *<input required type="date" value={form.dueDate} onChange={(event) => change("dueDate", event.target.value)} /></label>
          <label>Payment Status<select value={form.status} onChange={(event) => change("status", event.target.value)}><option>Pending</option><option>Paid</option><option>Overdue</option><option>Failed</option></select></label>
          <label>Payment Method<select value={form.paymentMethod} onChange={(event) => change("paymentMethod", event.target.value)}><option value="">Not specified</option><option>Bank Transfer</option><option>UPI</option><option>Credit Card</option><option>Debit Card</option><option>Cash</option><option>Other</option></select></label>
          <label className="bill-full">Notes<textarea rows={3} value={form.notes} onChange={(event) => change("notes", event.target.value)} placeholder="Additional invoice notes..." /></label>
        </div>
        <div className="bill-total-preview"><span>Invoice Total (Base + Tax)</span><strong>{money(amount + tax)}</strong></div>
        {error && <div className="bill-error">{error}</div>}
        <div className="bill-modal-actions">
          <button type="button" className="bill-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="bill-button" disabled={saving}><Check size={16} />{saving ? "Saving..." : editing ? "Update Invoice" : "Create Invoice"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Billing() {
  const [searchParams] = useSearchParams();
  const [tenantRecords, setTenantRecords] = useState(readTenantRecords);
  const requestedTab = searchParams.get("tab");
  const requestedStatus = searchParams.get("status")?.toLowerCase();
  const requestedSearch = searchParams.get("search") || "";
  const initialStatus = ["paid", "pending", "overdue", "failed"].includes(requestedStatus) ? requestedStatus[0].toUpperCase() + requestedStatus.slice(1) : "All";
  const [invoices, setInvoices] = useState(() =>
    hasBackendSession()
      ? []
      : omitSeedRecords(readStorage(INVOICE_KEY, []), initialInvoices).map((invoice) => ({
          ...normalizedInvoice(invoice),
          tenantId: invoice.tenantId || resolveTenantId(invoice.company, tenantRecords) || "",
        }))
  );
  const [credits, setCredits] = useState(() =>
    hasBackendSession()
      ? []
      : omitSeedRecords(readStorage(CREDIT_KEY, []), initialCredits).map((credit) => ({
          ...credit,
          tenantId: credit.tenantId || resolveTenantId(credit.company, tenantRecords) || "",
        }))
  );
  const [history, setHistory] = useState(() =>
    readHistory().map((entry) => ({
      ...entry,
      tenantId: entry.tenantId || resolveTenantId(entry.company, tenantRecords) || "",
    }))
  );
  const [tab, setTab] = useState(
    ["overview", "invoices", "credits", "history"].includes(requestedTab)
      ? requestedTab
      : requestedStatus ? "invoices" : "overview"
  );
  const [search, setSearch] = useState(requestedSearch); const [statusFilter, setStatusFilter] = useState(initialStatus); const [companyFilter, setCompanyFilter] = useState("All"); const [kpiFilter, setKpiFilter] = useState(requestedStatus === "paid" ? "paid" : "all");
  const [selected, setSelected] = useState(null); const [showForm, setShowForm] = useState(false); const [editing, setEditing] = useState(null); const [form, setForm] = useState({}); const [formError, setFormError] = useState(""); const [isSavingInvoice, setIsSavingInvoice] = useState(false); const [menuId, setMenuId] = useState(null); const menuRef = useRef(null);
  const [creditFormOpen, setCreditFormOpen] = useState(false); const [creditForm, setCreditForm] = useState({ tenantId: "", company: "", type: "Add", amount: "", reason: "" }); const [creditError, setCreditError] = useState(""); const [creditFocus, setCreditFocus] = useState("all");
  const [historySearch, setHistorySearch] = useState(""); const [historyCompany, setHistoryCompany] = useState("All"); const [historyType, setHistoryType] = useState("All"); const [historyFrom, setHistoryFrom] = useState(""); const [historyTo, setHistoryTo] = useState("");

  useEffect(() => {
    let active = true;
    const syncBilling = () => {
      if (!hasBackendSession()) return Promise.resolve();
      return Promise.all([
        apiClient.get("/v1/billing/invoices").catch(() => null),
        apiClient.get("/v1/billing/credits").catch(() => null),
        apiClient.get("/v1/tenants").catch(() => null),
      ]).then(([invRes, crRes, tenRes]) => {
        if (!active) return;
        const tenants = Array.isArray(tenRes?.data)
          ? tenRes.data.map((t) => ({ id: t.id, name: t.name, plan: t.planName, status: t.status }))
          : readTenantRecords();
        if (Array.isArray(tenRes?.data)) {
          setTenantRecords(tenants);
        }
        const invoiceRecords = Array.isArray(invRes?.data) ? invRes.data : invRes?.data?.data;
        const creditRecords = Array.isArray(crRes?.data) ? crRes.data : crRes?.data?.data;
        if (Array.isArray(invoiceRecords)) {
          setInvoices(invoiceRecords.map((inv) => ({
            ...normalizedInvoice(inv),
            tenantId: inv.tenantId || resolveTenantId(inv.company, tenants) || "",
          })));
        }
        if (Array.isArray(creditRecords)) {
          setCredits(creditRecords.map((cr) => ({
            ...cr,
            tenantId: cr.tenantId || resolveTenantId(cr.company, tenants) || "",
          })));
        }
      });
    };

    syncBilling();
    const unsub = subscribeLiveSync(["billing", "tenants", "payroll", "state"], syncBilling);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => { localStorage.setItem(INVOICE_KEY, JSON.stringify(invoices)); }, [invoices]);
  useEffect(() => { localStorage.setItem(CREDIT_KEY, JSON.stringify(credits)); }, [credits]);
  useEffect(() => { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); }, [history]);
  useEffect(() => {
    const refreshTenants = () => {
      const tenants = readTenantRecords();
      const tenantsById = new Map(tenants.map((tenant) => [tenant.id, tenant]));
      setTenantRecords(tenants);
      setInvoices((previous) => previous.map((invoice) => {
        const tenant = tenantsById.get(invoice.tenantId);
        return tenant ? { ...invoice, company: tenant.name } : invoice;
      }));
      setCredits((previous) => previous.map((credit) => {
        const tenant = tenantsById.get(credit.tenantId);
        return tenant ? { ...credit, company: tenant.name } : credit;
      }));
      setHistory((previous) => previous.map((entry) => {
        const tenant = tenantsById.get(entry.tenantId);
        return tenant ? { ...entry, company: tenant.name } : entry;
      }));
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
    const status = searchParams.get("status")?.toLowerCase();
    const nextTab = searchParams.get("tab");
    setTab(
      ["overview", "invoices", "credits", "history"].includes(nextTab)
        ? nextTab
        : status ? "invoices" : "overview"
    );
    setSearch(searchParams.get("search") || "");
    setStatusFilter(["paid", "pending", "overdue", "failed"].includes(status) ? `${status[0].toUpperCase()}${status.slice(1)}` : "All");
    setKpiFilter(status === "paid" ? "paid" : "all");
  }, [searchParams]);
  useEffect(() => { const closeMenu = (event) => { if (menuRef.current && !menuRef.current.contains(event.target)) setMenuId(null); }; document.addEventListener("mousedown", closeMenu); return () => document.removeEventListener("mousedown", closeMenu); }, []);

  const addHistory = (type, company, description, amount = 0) => { const tenantId = resolveTenantId(company, tenantRecords) || ""; setHistory((previous) => [{ id: `H-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, tenantId, type, company, description, amount: Number(amount || 0), timestamp: new Date().toISOString(), performedBy: "Super Admin" }, ...previous]); notifySaveSuccess(`${type} completed successfully.`); };
  const total = invoices.reduce((sum, invoice) => sum + invoiceTotal(invoice), 0); const paid = invoices.filter((invoice) => invoice.status === "Paid").reduce((sum, invoice) => sum + invoiceTotal(invoice), 0); const outstanding = total - paid; const paidCount = invoices.filter((invoice) => invoice.status === "Paid").length; const outstandingCount = invoices.filter((invoice) => invoice.status !== "Paid").length;
  const companies = useMemo(() => [...new Set([...invoices.map((item) => item.company), ...credits.map((item) => item.company)])].sort(), [invoices, credits]);
  const creditBalances = useMemo(() => {
    const balances = {};
    credits.forEach((item) => {
      const key = item.tenantId || `legacy:${item.company}`;
      balances[key] = (balances[key] || 0) +
        (item.type === "Add" ? Number(item.amount) : -Number(item.amount));
    });
    return balances;
  }, [credits]);
  const creditStats = useMemo(() =>
    Object.entries(creditBalances).map(([tenantId, balance]) => {
      const records = credits.filter((item) =>
        (item.tenantId || `legacy:${item.company}`) === tenantId
      );
      return {
        tenantId: tenantId.startsWith("legacy:") ? "" : tenantId,
        company: records[0]?.company || "Unknown organization",
        balance,
        added: records.filter((item) => item.type === "Add")
          .reduce((sum, item) => sum + Number(item.amount), 0),
        used: records.filter((item) => item.type !== "Add")
          .reduce((sum, item) => sum + Number(item.amount), 0),
        lastUpdated: records.sort((a, b) =>
          String(b.date).localeCompare(String(a.date))
        )[0]?.date,
      };
    }), [creditBalances, credits]);
  const totalCredits = creditStats.reduce((sum, item) => sum + item.balance, 0); const organizationsWithCredits = creditStats.filter((item) => item.balance > 0).length;
  const sortedHistory = useMemo(() => [...history].sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp))), [history]); const recentHistory = sortedHistory.slice(0, 5);
  const activityTypes = [...new Set(history.map((item) => item.type))];
  const filteredHistory = useMemo(() => sortedHistory.filter((item) => { const term = historySearch.toLowerCase().trim(); const matchesSearch = [item.type, item.company, item.description].join(" ").toLowerCase().includes(term); const date = new Date(item.timestamp); return matchesSearch && (historyCompany === "All" || item.company === historyCompany) && (historyType === "All" || item.type === historyType) && (!historyFrom || date >= new Date(`${historyFrom}T00:00:00`)) && (!historyTo || date <= new Date(`${historyTo}T23:59:59`)); }), [sortedHistory, historySearch, historyCompany, historyType, historyFrom, historyTo]);
  const filtered = useMemo(() => { const term = search.trim().toLowerCase(); return invoices.filter((item) => [item.id, item.company, item.plan, item.status].some((value) => String(value ?? "").toLowerCase().includes(term)) && (statusFilter === "All" || item.status === statusFilter) && (companyFilter === "All" || item.company === companyFilter) && (kpiFilter === "all" || (kpiFilter === "paid" && item.status === "Paid") || (kpiFilter === "outstanding" && item.status !== "Paid"))); }, [invoices, search, statusFilter, companyFilter, kpiFilter]);
  const statusSummary = useMemo(() => ["Paid", "Pending", "Overdue", "Failed"].map((status) => ({ status, count: invoices.filter((item) => item.status === status).length, amount: invoices.filter((item) => item.status === status).reduce((sum, item) => sum + invoiceTotal(item), 0) })), [invoices]);
  const recentInvoices = useMemo(() => [...invoices].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5), [invoices]);

  const resetInvoiceFilters = () => { setSearch(""); setStatusFilter("All"); setCompanyFilter("All"); setKpiFilter("all"); };
  const navigate = (nextTab) => { setTab(nextTab); if (nextTab === "invoices") resetInvoiceFilters(); };
  const selectKpi = (key) => { setTab("invoices"); setKpiFilter(key); setSearch(""); setStatusFilter("All"); setCompanyFilter("All"); };
  const selectStatus = (status) => { setTab("invoices"); resetInvoiceFilters(); setStatusFilter(status); };
  const openCreate = () => { setEditing(null); setForm({ tenantId: "", company: "", plan: "Starter", amount: "", tax: "0", date: today(), dueDate: today(), status: "Pending", paymentMethod: "", notes: "" }); setFormError(""); setShowForm(true); };
  const openEdit = (invoice) => { setMenuId(null); setEditing(invoice.id); setForm({ tenantId: invoice.tenantId || resolveTenantId(invoice.company, tenantRecords) || "", company: invoice.company, plan: invoice.plan || "Starter", amount: String(invoice.amount), tax: String(invoice.tax || 0), date: invoice.date, dueDate: invoice.dueDate || invoice.date, status: invoice.status, paymentMethod: invoice.paymentMethod || "", notes: invoice.notes || "" }); setFormError(""); setShowForm(true); };

  const saveInvoice = async (event) => {
    event.preventDefault();
    if (isSavingInvoice) return;
    const tenantId = resolveTenantId(form.tenantId || form.company, tenantRecords);
    const tenant = tenantRecords.find((record) => record.id === tenantId);
    const amount = Number(form.amount);
    const tax = Number(form.tax);
    if (!tenant) return setFormError("Select an organization from the tenant list.");
    if (!Number.isFinite(amount) || amount <= 0) return setFormError("Enter a valid amount greater than zero.");
    if (!Number.isFinite(tax) || tax < 0) return setFormError("Tax amount cannot be negative.");
    if (!form.date || !form.dueDate || form.dueDate < form.date) return setFormError("Due date cannot be before invoice date.");
    const company = tenant.name;
    const totalAmount = amount + tax;
    const payload = { ...form, tenantId: tenant.id, company, amount, tax, paidAmount: form.status === "Paid" ? totalAmount : 0, outstandingAmount: form.status === "Paid" ? 0 : totalAmount };
    const token = getStoredToken();
    const hasSession = Boolean(token && !token.startsWith("hrms-test-only:"));
    setIsSavingInvoice(true);
    try {
      if (editing) {
        if (hasSession) {
          try {
            await apiClient.patch(`/v1/billing/invoices/${encodeURIComponent(editing)}`, payload);
          } catch (error) {
            return setFormError(error?.message || "Failed to update invoice.");
          }
        }
        setInvoices((previous) => previous.map((item) =>
          item.id === editing ? normalizedInvoice({ ...item, ...payload }) : item
        ));
        addHistory("Invoice Edited", company, `${editing} invoice details were updated.`, totalAmount);
      } else {
        const maxId = invoices.reduce((max, item) => {
          const match = /^INV-(\d+)$/.exec(item.id);
          return match ? Math.max(max, Number(match[1])) : max;
        }, 0);
        let savedInvoice = null;
        let id = `INV-${String(maxId + 1).padStart(3, "0")}`;
        if (hasSession) {
          try {
            const res = await apiClient.post("/v1/billing/invoices", payload);
            savedInvoice = { ...(res?.data || res), tenantId: tenant.id, company };
            if (savedInvoice?.id) id = savedInvoice.id;
          } catch (err) {
            return setFormError(err?.message || "Failed to save invoice to PostgreSQL.");
          }
        }
        setInvoices((previous) => [...previous, normalizedInvoice(savedInvoice || { id, ...payload })]);
        addHistory("Invoice Created", company, `${id} created for ${form.plan} subscription.`, totalAmount);
      }
      setShowForm(false);
      setEditing(null);
      setForm({});
      setFormError("");
    } finally {
      setIsSavingInvoice(false);
    }
  };
  const markPaid = async (invoice) => {
    setMenuId(null);
    if (invoice.status === "Paid") return;
    const totalAmount = invoiceTotal(invoice);
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        await apiClient.patch(`/v1/billing/invoices/${encodeURIComponent(invoice.id)}`, { status: "Paid", paidAmount: totalAmount, outstandingAmount: 0, paymentMethod: invoice.paymentMethod || "Manual payment" });
      } catch (error) {
        setFormError(error?.message || "Failed to mark invoice as paid.");
        return;
      }
    }
    setInvoices((previous) => previous.map((item) => item.id === invoice.id ? { ...item, status: "Paid", paidAmount: totalAmount, outstandingAmount: 0, paymentMethod: item.paymentMethod || "Manual payment" } : item));
    addHistory("Invoice Paid", invoice.company, `${invoice.id} marked as paid; outstanding amount cleared.`, totalAmount);
  };
  const deleteInvoice = async (invoice) => {
    setMenuId(null);
    if (!window.confirm(`Delete invoice ${invoice.id} for ${invoice.company}?`)) return;
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        await apiClient.delete(`/v1/billing/invoices/${encodeURIComponent(invoice.id)}`);
      } catch (error) {
        setFormError(error?.message || "Failed to delete invoice.");
        return;
      }
    }
    setInvoices((previous) => previous.filter((item) => item.id !== invoice.id));
    setSelected(null);
    addHistory("Invoice Deleted", invoice.company, `${invoice.id} deleted from billing records.`, invoiceTotal(invoice));
  };

  const saveCredit = async (event) => {
    event.preventDefault();
    const tenantId = resolveTenantId(creditForm.tenantId || creditForm.company, tenantRecords);
    const tenant = tenantRecords.find((record) => record.id === tenantId);
    const amount = Number(creditForm.amount);
    const reason = creditForm.reason.trim();
    if (!tenant) return setCreditError("Select an organization from the tenant list.");
    if (!Number.isFinite(amount) || amount <= 0) return setCreditError("Enter a valid credit amount greater than zero.");
    if (!reason) return setCreditError("Enter a reason for this adjustment.");
    if (creditForm.type === "Deduct" && amount > (creditBalances[tenant.id] || 0)) return setCreditError("Deduction cannot exceed the available credit balance.");
    const company = tenant.name;
    let entry = { id: `CR-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, tenantId: tenant.id, company, type: creditForm.type, amount, reason, date: new Date().toISOString(), performedBy: "Super Admin" };
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        const res = await apiClient.post("/v1/billing/credits", { company, type: creditForm.type, amount, reason });
        if (res?.data) entry = { ...res.data, tenantId: tenant.id };
      } catch (err) {
        return setCreditError(err?.message || "Failed to save credit to PostgreSQL.");
      }
    }
    setCredits((previous) => [entry, ...previous]);
    addHistory(creditForm.type === "Add" ? "Credit Added" : "Credit Deducted", company, reason, amount);
    setCreditFormOpen(false);
    setCreditForm({ tenantId: "", company: "", type: "Add", amount: "", reason: "" });
    setCreditError("");
  };
  const exportInvoices = () => downloadCSV("billing-invoices.csv", [["Invoice ID", "Organization", "Plan", "Base Amount", "Tax", "Total", "Invoice Date", "Due Date", "Status", "Paid Amount", "Outstanding Amount"], ...filtered.map((item) => [item.id, item.company, item.plan, item.amount, item.tax, invoiceTotal(item), item.date, item.dueDate, item.status, item.paidAmount, item.outstandingAmount])]);
  const exportHistory = () => downloadCSV("billing-history.csv", [["Date & Time", "Activity", "Organization", "Description", "Amount"], ...filteredHistory.map((item) => [item.timestamp, item.type, item.company, item.description, item.amount])]);
  const clearHistoryFilters = () => { setHistorySearch(""); setHistoryCompany("All"); setHistoryType("All"); setHistoryFrom(""); setHistoryTo(""); };
  const currentSelected = selected ? invoices.find((item) => item.id === selected.id) : null;

  return <div className="bill-page"><div className="bill-heading"><div><p>Manage invoices, payment status, credits and billing history.</p></div><div className="bill-heading-actions"><button type="button" className="bill-button" onClick={openCreate}><Plus size={17} /> Create Invoice</button><button type="button" className="bill-secondary" onClick={() => exportInvoices()}><Download size={16} /> Export</button></div></div>
    <div className="bill-tabs" role="tablist">{[{ id: "overview", label: "Overview", icon: LayoutDashboard }, { id: "invoices", label: "Invoices", icon: FileText }, { id: "credits", label: "Credits", icon: Wallet }, { id: "history", label: "Billing History", icon: History }].map((item) => { const Icon = item.icon; return <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={`sa-pill-kpi ${tab === item.id ? "is-active" : ""}`} onClick={() => navigate(item.id)}><Icon size={16} />{item.label}</button>; })}</div>
    {tab === "overview" && <><div className="bill-overview-stats"><StatCard label="Total Billing" value={money(total)} subtitle={`${invoices.length} invoices · View all`} icon={Receipt} active={false} onClick={() => selectKpi("all")} /><StatCard label="Paid Amount" value={money(paid)} subtitle={`${paidCount} paid invoices · View paid`} icon={CheckCircle2} tone="bill-stat-success" onClick={() => selectKpi("paid")} /><StatCard label="Outstanding" value={money(outstanding)} subtitle={`${outstandingCount} unpaid invoices · View outstanding`} icon={Clock3} tone="bill-stat-warning" onClick={() => selectKpi("outstanding")} /><StatCard label="Available Credits" value={money(totalCredits)} subtitle="Open Credits Management" icon={Wallet} onClick={() => { setCreditFocus("all"); setTab("credits"); }} /></div><div className="bill-overview-grid"><section className="bill-panel"><div className="bill-panel-top"><div><h2>Billing Overview</h2><p>Invoice counts and collection status across organizations.</p></div><button type="button" className="bill-secondary" onClick={() => navigate("invoices")}>View All Invoices <ArrowRight size={15} /></button></div><div className="bill-status-breakdown">{statusSummary.map((item) => <button type="button" className="bill-status-summary" key={item.status} onClick={() => selectStatus(item.status)}><span><StatusBadge status={item.status} /></span><strong>{item.count}</strong><small>{money(item.amount)}</small></button>)}</div><div className="bill-revenue-list"><button type="button" onClick={() => selectKpi("paid")}><span><TrendingUp size={16} />Collected</span><strong>{money(paid)}</strong></button><button type="button" onClick={() => selectKpi("outstanding")}><span><BarChart3 size={16} />Outstanding</span><strong>{money(outstanding)}</strong></button></div></section><section className="bill-panel"><div className="bill-panel-top"><div><h2>Recent Invoices</h2><p>Latest invoices by invoice date.</p></div><button type="button" className="bill-text-action" onClick={() => navigate("invoices")}>View All <ArrowRight size={15} /></button></div><div className="bill-recent-invoices">{recentInvoices.map((invoice) => <div className="bill-recent-invoice" key={invoice.id}><span className="bill-recent-avatar"><Receipt size={18} /></span><div className="bill-recent-info"><strong>{invoice.id}</strong><span>{invoice.company}</span><small>{formatDate(invoice.date)}</small></div><div className="bill-recent-right"><strong>{money(invoiceTotal(invoice))}</strong><StatusBadge status={invoice.status} /></div><button type="button" className="bill-icon" title="View Invoice" onClick={() => setSelected(invoice)}><Eye size={16} /></button></div>)}</div></section></div><div className="bill-overview-grid"><section className="bill-panel"><div className="bill-panel-top"><div><h2>Recent Billing Activity</h2><p>Latest invoice and credit operations.</p></div><button type="button" className="bill-text-action" onClick={() => navigate("history")}>View History <ArrowRight size={15} /></button></div>{recentHistory.length ? <div className="bill-activity-list">{recentHistory.map((item) => <div className="bill-activity-item" key={item.id}><span className="bill-activity-icon"><History size={18} /></span><div className="bill-activity-info"><strong>{item.type}</strong><p>{item.company} · {item.description}</p><small><Clock3 size={12} /> {formatDateTime(item.timestamp)}</small></div><div className="bill-activity-right"><strong>{item.amount ? money(item.amount) : "—"}</strong><span>Super Admin</span></div></div>)}</div> : <div className="bill-overview-empty"><History size={27} /><p>No recent billing activity yet.</p></div>}</section><section className="bill-panel"><div className="bill-panel-top"><div><h2>Quick Actions</h2><p>Frequently used billing operations.</p></div><CreditCard size={20} /></div><div className="bill-quick-grid"><button type="button" className="bill-quick-action" onClick={openCreate}><span className="bill-quick-icon"><Plus size={19} /></span><strong>Create Invoice</strong><small>Generate a new invoice.</small><ArrowRight className="bill-quick-arrow" size={16} /></button><button type="button" className="bill-quick-action" onClick={() => navigate("credits")}><span className="bill-quick-icon"><Wallet size={19} /></span><strong>Manage Credits</strong><small>Adjust organization balances.</small><ArrowRight className="bill-quick-arrow" size={16} /></button></div></section></div></>}
    {tab === "invoices" && <><div className="bill-stats"><StatCard label="Total Billing" value={money(total)} subtitle={`${invoices.length} total invoices · View all`} icon={Receipt} active={kpiFilter === "all"} onClick={() => selectKpi("all")} /><StatCard label="Paid Amount" value={money(paid)} subtitle={`${paidCount} paid invoices · View paid`} icon={CheckCircle2} tone="bill-stat-success" active={kpiFilter === "paid"} onClick={() => selectKpi("paid")} /><StatCard label="Outstanding" value={money(outstanding)} subtitle={`${outstandingCount} unpaid invoices · View outstanding`} icon={Clock3} tone="bill-stat-warning" active={kpiFilter === "outstanding"} onClick={() => selectKpi("outstanding")} /></div><section className="bill-panel" id="bill-content"><div className="bill-panel-top"><div><h2>Invoice Management</h2><p>Track invoices, payment collection and outstanding dues.</p></div></div><div className="bill-toolbar"><div className="bill-search"><Search size={17} /><input placeholder="Search invoices or organizations..." value={search} onChange={(e) => setSearch(e.target.value)} /></div><div className="bill-filter-group"><Filter size={16} className="bill-filter-icon" /><select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setKpiFilter("all"); }} aria-label="Filter by payment status"><option>All</option><option>Paid</option><option>Pending</option><option>Overdue</option><option>Failed</option></select><select value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)} aria-label="Filter by organization"><option>All</option>{companies.map((company) => <option key={company}>{company}</option>)}</select><button type="button" className="bill-secondary bill-reset" onClick={resetInvoiceFilters}><RotateCcw size={15} /> Reset</button></div></div><div className="bill-results">Showing {filtered.length} of {invoices.length} invoices</div><div className="bill-table-wrap"><table className="bill-table"><thead><tr><th>Invoice ID</th><th>Organization</th><th>Plan</th><th>Amount</th><th>Invoice Date</th><th>Due Date</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filtered.map((invoice) => <tr key={invoice.id}><td className="bill-id">{invoice.id}</td><td><div className="bill-org"><span className="bill-org-avatar">{invoice.company.charAt(0).toUpperCase()}</span><span>{invoice.company}</span></div></td><td>{invoice.plan || "—"}</td><td className="bill-amount">{money(invoiceTotal(invoice))}</td><td>{formatDate(invoice.date)}</td><td>{formatDate(invoice.dueDate)}</td><td><StatusBadge status={invoice.status} /></td><td><div className="bill-actions bill-menu-wrap" ref={menuId === invoice.id ? menuRef : null}><button type="button" className="bill-icon" aria-label={`Actions for ${invoice.id}`} aria-expanded={menuId === invoice.id} onClick={() => setMenuId(menuId === invoice.id ? null : invoice.id)}><MoreVertical size={18} /></button>{menuId === invoice.id && <div className="bill-action-menu"><button type="button" onClick={() => { setSelected(invoice); setMenuId(null); }}><Eye size={15} /> View Invoice</button><button type="button" onClick={() => openEdit(invoice)}><Pencil size={15} /> Edit Invoice</button><button type="button" onClick={() => { downloadInvoice(invoice); setMenuId(null); }}><Download size={15} /> Download Invoice</button>{invoice.status !== "Paid" && <button type="button" onClick={() => markPaid(invoice)}><CheckCircle2 size={15} /> Mark as Paid</button>}<button type="button" className="is-danger" onClick={() => deleteInvoice(invoice)}><Trash2 size={15} /> Delete Invoice</button></div>}</div></td></tr>)}{!filtered.length && <tr><td colSpan={8} className="bill-empty"><FileText size={25} /><strong>No invoices found</strong><span>Try changing your filters or create a new invoice.</span></td></tr>}</tbody></table></div></section></>}
    {tab === "credits" && <section className="bill-panel" id="bill-content"><div className="bill-panel-top"><div><h2>Credits Management</h2><p>Manage organization credit balances and adjustments.</p></div><button type="button" className="bill-button" onClick={() => { setCreditError(""); setCreditFormOpen(true); }}><Plus size={16} /> Adjust Credits</button></div><div className="bill-credit-summary"><button type="button" className={creditFocus === "balances" ? "selected" : ""} onClick={() => setCreditFocus("balances")}><span>Total Available Credits</span><strong>{money(totalCredits)}</strong></button><button type="button" className={creditFocus === "organizations" ? "selected" : ""} onClick={() => setCreditFocus("organizations")}><span>Organizations with Credits</span><strong>{organizationsWithCredits}</strong></button><button type="button" className={creditFocus === "transactions" ? "selected" : ""} onClick={() => setCreditFocus("transactions")}><span>Credit Transactions</span><strong>{credits.length}</strong></button></div>{creditFocus !== "transactions" && <><h3 className="bill-subheading">Organization Credit Balances</h3><div className="bill-table-wrap"><table className="bill-table"><thead><tr><th>Organization</th><th>Available Balance</th><th>Total Added</th><th>Credits Used</th><th>Last Updated</th><th>Status</th><th>Actions</th></tr></thead><tbody>{creditStats.filter((item) => creditFocus === "balances" ? item.balance > 0 : true).map((item) => <tr key={item.company}><td>{item.company}</td><td className="bill-amount">{money(item.balance)}</td><td>{money(item.added)}</td><td>{money(item.used)}</td><td>{formatDateTime(item.lastUpdated)}</td><td><span className="bill-credit-label">{item.balance > 0 ? "Available" : "Zero Balance"}</span></td><td><button type="button" className="bill-secondary bill-table-action" onClick={() => { setCreditForm({ company: item.company, type: "Add", amount: "", reason: "" }); setCreditError(""); setCreditFormOpen(true); }}>Adjust</button></td></tr>)}{!creditStats.length && <tr><td colSpan={7} className="bill-empty">No credit balances yet.</td></tr>}</tbody></table></div></>}{creditFocus !== "balances" && <><h3 className="bill-subheading">Credit Transactions</h3><div className="bill-table-wrap"><table className="bill-table"><thead><tr><th>Date</th><th>Organization</th><th>Transaction Type</th><th>Amount</th><th>Reason</th><th>Performed By</th></tr></thead><tbody>{credits.map((item) => <tr key={item.id}><td>{formatDateTime(item.date)}</td><td>{item.company}</td><td><span className={item.type === "Add" ? "bill-credit-add" : "bill-credit-deduct"}>{item.type === "Add" ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}{item.type}</span></td><td>{money(item.amount)}</td><td>{item.reason || "—"}</td><td>{item.performedBy || "Super Admin"}</td></tr>)}{!credits.length && <tr><td colSpan={6} className="bill-empty">No credit transactions yet.</td></tr>}</tbody></table></div></>}</section>}
    {tab === "history" && <section className="bill-panel" id="bill-content"><div className="bill-panel-top"><div><h2>Billing History</h2><p>Review recorded billing activities and transactions.</p></div><div className="bill-heading-actions"><span className="bill-history-count">{filteredHistory.length} of {history.length} records</span><button type="button" className="bill-secondary" onClick={exportHistory}><Download size={15} /> Export CSV</button></div></div><div className="bill-toolbar bill-history-toolbar"><div className="bill-search"><Search size={17} /><input placeholder="Search activity or organization..." value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} /></div><div className="bill-filter-group"><select value={historyCompany} onChange={(e) => setHistoryCompany(e.target.value)} aria-label="Filter history by organization"><option value="All">All Organizations</option>{companies.map((company) => <option key={company}>{company}</option>)}</select><select value={historyType} onChange={(e) => setHistoryType(e.target.value)} aria-label="Filter history by activity"><option value="All">All Activity Types</option>{activityTypes.map((type) => <option key={type}>{type}</option>)}</select><label className="bill-date-filter">From <input type="date" value={historyFrom} onChange={(e) => setHistoryFrom(e.target.value)} /></label><label className="bill-date-filter">To <input type="date" value={historyTo} onChange={(e) => setHistoryTo(e.target.value)} /></label><button type="button" className="bill-secondary bill-reset" onClick={clearHistoryFilters}><RotateCcw size={15} /> Clear Filters</button></div></div><div className="bill-table-wrap"><table className="bill-table"><thead><tr><th>Date & Time</th><th>Activity</th><th>Organization</th><th>Description</th><th>Amount</th></tr></thead><tbody>{filteredHistory.map((item) => <tr key={item.id}><td>{formatDateTime(item.timestamp)}</td><td><span className="bill-history-type">{item.type}</span></td><td>{item.company || "—"}</td><td>{item.description}</td><td>{money(item.amount)}</td></tr>)}{!filteredHistory.length && <tr><td colSpan={5} className="bill-empty"><History size={25} /><strong>No billing activity found</strong><span>Try changing your filters.</span></td></tr>}</tbody></table></div></section>}
    {showForm && <InvoiceForm form={form} setForm={setForm} editing={editing} onSave={saveInvoice} onClose={() => { if (!isSavingInvoice) { setShowForm(false); setEditing(null); } }} error={formError} tenants={tenantRecords} saving={isSavingInvoice} />}
    {currentSelected && <Modal title="Invoice Details" subtitle={`Invoice reference: ${currentSelected.id}`} onClose={() => setSelected(null)} wide><div className="bill-detail-heading"><div><span>INVOICE</span><h3>{currentSelected.id}</h3></div><StatusBadge status={currentSelected.status} /></div><div className="bill-detail-grid"><div><span>Organization</span><strong>{currentSelected.company}</strong></div><div><span>Subscription Plan</span><strong>{currentSelected.plan || "—"}</strong></div><div><span>Invoice Date</span><strong>{formatDate(currentSelected.date)}</strong></div><div><span>Due Date</span><strong>{formatDate(currentSelected.dueDate)}</strong></div><div><span>Payment Method</span><strong>{currentSelected.paymentMethod || "Not specified"}</strong></div><div><span>Payment Status</span><strong>{currentSelected.status}</strong></div></div><div className="bill-amount-breakdown"><div><span>Base Amount</span><strong>{money(currentSelected.amount)}</strong></div><div><span>Tax</span><strong>{money(currentSelected.tax)}</strong></div><div><span>Paid Amount</span><strong>{money(currentSelected.paidAmount)}</strong></div><div><span>Outstanding Amount</span><strong>{money(currentSelected.outstandingAmount)}</strong></div><div className="bill-breakdown-total"><span>Total Amount</span><strong>{money(invoiceTotal(currentSelected))}</strong></div></div>{currentSelected.notes && <div className="bill-detail-notes"><strong>Notes</strong><p>{currentSelected.notes}</p></div>}<div className="bill-modal-actions"><button type="button" className="bill-secondary" onClick={() => downloadInvoice(currentSelected)}><Download size={16} /> Download</button><button type="button" className="bill-button" onClick={() => { setSelected(null); openEdit(currentSelected); }}><Pencil size={16} /> Edit Invoice</button></div></Modal>}
    {creditFormOpen && (
      <Modal title="Adjust Credits" subtitle="Add or deduct credits from an existing organization." onClose={() => setCreditFormOpen(false)}>
        <form onSubmit={saveCredit}>
          <div className="bill-form-grid bill-credit-form">
            <label className="bill-full">
              Organization *
              <select
                required
                value={creditForm.tenantId || resolveTenantId(creditForm.company, tenantRecords) || ""}
                onChange={(event) => {
                  const tenant = tenantRecords.find((item) => item.id === event.target.value);
                  setCreditForm({ ...creditForm, tenantId: tenant?.id || "", company: tenant?.name || "" });
                }}
              >
                <option value="">Select organization</option>
                {tenantRecords.map((tenant) => (
                  <option key={tenant.id} value={tenant.id}>{tenant.name}</option>
                ))}
              </select>
            </label>
            <label>Adjustment Type<select value={creditForm.type} onChange={(event) => setCreditForm({ ...creditForm, type: event.target.value })}><option value="Add">Add Credits</option><option value="Deduct">Deduct Credits</option></select></label>
            <label>Amount (₹) *<input required type="number" min="0.01" step="0.01" value={creditForm.amount} onChange={(event) => setCreditForm({ ...creditForm, amount: event.target.value })} /></label>
            <label className="bill-full">Reason *<textarea required rows={3} value={creditForm.reason} onChange={(event) => setCreditForm({ ...creditForm, reason: event.target.value })} placeholder="Reason for credit adjustment..." /></label>
          </div>
          <div className="bill-credit-notice"><AlertCircle size={17} />Credit adjustments are recorded locally and immediately update the organization balance.</div>
          {creditError && <div className="bill-error">{creditError}</div>}
          <div className="bill-modal-actions">
            <button type="button" className="bill-secondary" onClick={() => setCreditFormOpen(false)}>Cancel</button>
            <button type="submit" className="bill-button"><CreditCard size={16} /> Save Adjustment</button>
          </div>
        </form>
      </Modal>
    )}
  </div>;
}

import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  listReimbursements,
  createReimbursement,
  updateReimbursementStatus,
} from "../services/payrollApi.js";

const fmt = (n) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function ReimbursementsView({ onTriggerToast }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    category: "Travel",
    title: "",
    description: "",
    expenseDate: new Date().toISOString().slice(0, 10),
    payPeriod: "",
    amount: "",
    includeInPayroll: true,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await listReimbursements();
      setRows(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      setError(err?.message || "Failed to load reimbursements.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(r.title || "").toLowerCase().includes(q) ||
        String(r.employeeName || "").toLowerCase().includes(q) ||
        String(r.category || "").toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await createReimbursement({
        ...form,
        amount: Number(form.amount),
        payPeriod: form.payPeriod || null,
      });
      onTriggerToast?.("Reimbursement submitted successfully.", "success");
      setShowForm(false);
      setForm({
        category: "Travel",
        title: "",
        description: "",
        expenseDate: new Date().toISOString().slice(0, 10),
        payPeriod: "",
        amount: "",
        includeInPayroll: true,
      });
      await loadData();
    } catch (err) {
      setError(err?.message || "Failed to submit reimbursement.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatus = async (rec, nextStatus) => {
    setError("");
    let extra = {};
    if (nextStatus === "Rejected") {
      const reason = window.prompt("Enter rejection reason:");
      if (!reason || !reason.trim()) return;
      extra = { reason: reason.trim() };
    }
    try {
      await updateReimbursementStatus(rec.id, nextStatus, extra);
      onTriggerToast?.(`Reimbursement marked ${nextStatus}.`, "success");
      await loadData();
    } catch (err) {
      setError(err?.message || "Failed to update reimbursement status.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
        <div>
          <h1 className="text-lg font-bold text-ink">Reimbursements</h1>
          <p className="text-xs text-muted">
            Employee expense claims with review, approval, payroll integration, and payment tracking.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-on-accent"
        >
          {showForm ? "Close Form" : "+ Submit Claim"}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface p-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
            >
              <option>Travel</option>
              <option>Medical</option>
              <option>Internet & Phone</option>
              <option>Meals</option>
              <option>Equipment</option>
              <option>General</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Title</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Amount (INR)</label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Expense Date</label>
            <input
              type="date"
              value={form.expenseDate}
              onChange={(e) => setForm((f) => ({ ...f, expenseDate: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Pay Period (optional)</label>
            <input
              type="text"
              placeholder="e.g. November 2026"
              value={form.payPeriod}
              onChange={(e) => setForm((f) => ({ ...f, payPeriod: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
            />
          </div>
          <div className="flex items-end pb-2 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.includeInPayroll}
                onChange={(e) => setForm((f) => ({ ...f, includeInPayroll: e.target.checked }))}
              />
              Include in Payroll
            </label>
          </div>
          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-semibold text-muted">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
            />
          </div>
          <div className="flex justify-end gap-2 md:col-span-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-on-accent disabled:opacity-50"
            >
              {saving ? "Submitting..." : "Submit Reimbursement"}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          placeholder="Search employee, title, or category..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-w-[240px] flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink"
        >
          <option value="ALL">All Statuses</option>
          <option value="Pending Manager">Pending Manager</option>
          <option value="Pending HR">Pending HR</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
          <option value="Paid">Paid</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-line bg-surface2 text-muted">
            <tr>
              <th className="px-4 py-2.5">Claim</th>
              <th className="px-4 py-2.5">Employee</th>
              <th className="px-4 py-2.5">Category</th>
              <th className="px-4 py-2.5">Date</th>
              <th className="px-4 py-2.5">Amount</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-muted">Loading reimbursements...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-muted">No reimbursement claims found.</td></tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-medium text-ink">{r.title}</td>
                  <td className="px-4 py-2.5 text-muted">{r.employeeName} ({r.employeeId})</td>
                  <td className="px-4 py-2.5">{r.category}</td>
                  <td className="px-4 py-2.5 text-muted">{r.expenseDate}</td>
                  <td className="px-4 py-2.5 font-semibold text-ink">{fmt(r.amount)}</td>
                  <td className="px-4 py-2.5">{r.status}</td>
                  <td className="px-4 py-2.5 text-right space-x-2">
                    {(r.status === "Pending Manager" || r.status === "Pending HR") && (
                      <>
                        <button type="button" onClick={() => handleStatus(r, "Approved")} className="text-emerald-600 font-semibold">Approve</button>
                        <button type="button" onClick={() => handleStatus(r, "Rejected")} className="text-red-600 font-semibold">Reject</button>
                      </>
                    )}
                    {r.status === "Approved" && (
                      <button type="button" onClick={() => handleStatus(r, "Paid")} className="text-accent font-semibold">Mark Paid</button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
export default ReimbursementsView;

import React, { useEffect, useMemo, useState, useCallback } from "react";
import { apiClient } from "../../../api/index.js";
import {
  listSalaryStructures,
  createSalaryStructure,
  updateSalaryStructure,
  updateSalaryStructureStatus,
} from "../services/payrollApi.js";

const EMPTY_FORM = {
  employeeId: "",
  grade: "L2",
  location: "Hyderabad",
  effectiveFrom: new Date().toISOString().slice(0, 10),
  effectiveTo: "",
  annualCtc: "",
  da: "0",
  medicalAllowance: "0",
  otherAllowances: "0",
  otherDeductions: "0",
  pfApplicable: true,
  ptApplicable: true,
  pfOnActual: false,
  notes: "",
};

const fmt = (n) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function SalaryStructuresView({ onTriggerToast }) {
  const [rows, setRows] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [salRes, empRes] = await Promise.all([
        listSalaryStructures(),
        apiClient.get("/v1/employees").catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(salRes?.data) ? salRes.data : []);
      setEmployees(Array.isArray(empRes?.data) ? empRes.data : []);
    } catch (err) {
      setError(err?.message || "Failed to load salary structures.");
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
        String(r.employeeName || "").toLowerCase().includes(q) ||
        String(r.employeeId || "").toLowerCase().includes(q) ||
        String(r.department || "").toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (rec) => {
    setEditingId(rec.id);
    setForm({
      employeeId: rec.employeeId,
      grade: rec.grade || "L2",
      location: rec.location || "",
      effectiveFrom: rec.effectiveFrom || "",
      effectiveTo: rec.effectiveTo || "",
      annualCtc: String(rec.annualCtc || ""),
      da: String(rec.da || 0),
      medicalAllowance: String(rec.medicalAllowance || 0),
      otherAllowances: String(rec.otherAllowances || 0),
      otherDeductions: String(rec.otherDeductions || 0),
      pfApplicable: Boolean(rec.pfApplicable),
      ptApplicable: Boolean(rec.ptApplicable),
      pfOnActual: Boolean(rec.pfOnActual),
      notes: rec.notes || "",
    });
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.employeeId || !form.annualCtc || Number(form.annualCtc) <= 0) {
      setError("Please select an employee and enter a valid positive Annual CTC.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload = {
        employeeId: form.employeeId,
        grade: form.grade,
        location: form.location,
        effectiveFrom: form.effectiveFrom,
        effectiveTo: form.effectiveTo || null,
        annualCtc: Number(form.annualCtc),
        da: Number(form.da || 0),
        medicalAllowance: Number(form.medicalAllowance || 0),
        otherAllowances: Number(form.otherAllowances || 0),
        otherDeductions: Number(form.otherDeductions || 0),
        pfApplicable: Boolean(form.pfApplicable),
        ptApplicable: Boolean(form.ptApplicable),
        pfOnActual: Boolean(form.pfOnActual),
        notes: form.notes || null,
      };
      if (editingId) {
        await updateSalaryStructure(editingId, payload);
        onTriggerToast?.("Salary structure updated successfully.", "success");
      } else {
        await createSalaryStructure(payload);
        onTriggerToast?.("Salary structure created successfully.", "success");
      }
      setShowForm(false);
      await loadData();
    } catch (err) {
      setError(err?.message || "Failed to save salary structure.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (rec, nextStatus) => {
    setError("");
    try {
      await updateSalaryStructureStatus(rec.id, nextStatus);
      onTriggerToast?.(`Salary structure marked ${nextStatus}.`, "success");
      await loadData();
    } catch (err) {
      setError(err?.message || "Failed to update status.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
        <div>
          <h1 className="text-lg font-bold text-ink">Salary Structures</h1>
          <p className="text-xs text-muted">
            Authoritative employee compensation structures stored in PostgreSQL with Decimal precision.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-on-accent"
        >
          + Add Salary Structure
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface p-4 md:grid-cols-4">
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-muted">Employee</label>
            <select
              value={form.employeeId}
              disabled={Boolean(editingId)}
              onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
              required
            >
              <option value="">Select Employee</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.id}) — {emp.department || "General"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Annual CTC (INR)</label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={form.annualCtc}
              onChange={(e) => setForm((f) => ({ ...f, annualCtc: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Grade</label>
            <input
              type="text"
              value={form.grade}
              onChange={(e) => setForm((f) => ({ ...f, grade: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Effective From</label>
            <input
              type="date"
              value={form.effectiveFrom}
              onChange={(e) => setForm((f) => ({ ...f, effectiveFrom: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Effective To (optional)</label>
            <input
              type="date"
              value={form.effectiveTo}
              onChange={(e) => setForm((f) => ({ ...f, effectiveTo: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Location</label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Other Deductions</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.otherDeductions}
              onChange={(e) => setForm((f) => ({ ...f, otherDeductions: e.target.value }))}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
            />
          </div>
          <div className="flex flex-wrap items-center gap-4 md:col-span-4 text-xs">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={form.pfApplicable}
                onChange={(e) => setForm((f) => ({ ...f, pfApplicable: e.target.checked }))}
              />
              PF Applicable
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={form.ptApplicable}
                onChange={(e) => setForm((f) => ({ ...f, ptApplicable: e.target.checked }))}
              />
              PT Applicable
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={form.pfOnActual}
                onChange={(e) => setForm((f) => ({ ...f, pfOnActual: e.target.checked }))}
              />
              PF on Actual Basic
            </label>
          </div>
          <div className="flex items-center justify-end gap-2 md:col-span-4">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-on-accent disabled:opacity-50"
            >
              {saving ? "Saving..." : editingId ? "Update Structure" : "Create Structure"}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          placeholder="Search employee name, ID, or department..."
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
          <option value="Active">Active</option>
          <option value="Draft">Draft</option>
          <option value="Inactive">Inactive</option>
          <option value="Archived">Archived</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-line bg-surface2 text-muted">
            <tr>
              <th className="px-4 py-2.5">Employee</th>
              <th className="px-4 py-2.5">Effective</th>
              <th className="px-4 py-2.5">Annual CTC</th>
              <th className="px-4 py-2.5">Basic</th>
              <th className="px-4 py-2.5">Gross</th>
              <th className="px-4 py-2.5">Net</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-muted">Loading salary structures...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-muted">No salary structures found.</td></tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-medium text-ink">
                    {r.employeeName} <span className="text-muted">({r.employeeId})</span>
                  </td>
                  <td className="px-4 py-2.5 text-muted">
                    {r.effectiveFrom} {r.effectiveTo ? `→ ${r.effectiveTo}` : ""}
                  </td>
                  <td className="px-4 py-2.5">{fmt(r.annualCtc)}</td>
                  <td className="px-4 py-2.5">{fmt(r.basicSalary)}</td>
                  <td className="px-4 py-2.5">{fmt(r.grossSalary)}</td>
                  <td className="px-4 py-2.5 font-semibold text-ink">{fmt(r.netSalary)}</td>
                  <td className="px-4 py-2.5">{r.status}</td>
                  <td className="px-4 py-2.5 text-right space-x-2">
                    <button type="button" onClick={() => openEdit(r)} className="text-accent font-semibold">Edit</button>
                    {r.status === "Active" ? (
                      <button type="button" onClick={() => handleToggleStatus(r, "Inactive")} className="text-amber-600 font-semibold">Deactivate</button>
                    ) : (
                      <button type="button" onClick={() => handleToggleStatus(r, "Active")} className="text-emerald-600 font-semibold">Activate</button>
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
export default SalaryStructuresView;

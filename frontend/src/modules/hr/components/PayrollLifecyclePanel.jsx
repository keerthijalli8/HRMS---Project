import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../../../auth/AuthContext.jsx";
import {
  listPayrollRuns,
  getPayrollRunDetail,
  calculatePayrollRun,
  updatePayrollRunStatus,
  listPayslips,
} from "../services/payrollApi.js";

const fmt = (n) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_BADGE = {
  Draft: "bg-slate-100 text-slate-700 border-slate-200",
  Calculated: "bg-sky-50 text-sky-700 border-sky-200",
  "Pending Approval": "bg-amber-50 text-amber-700 border-amber-200",
  Approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Locked: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Paid: "bg-teal-50 text-teal-800 border-teal-200",
  Rejected: "bg-red-50 text-red-700 border-red-200",
};

const MONTHS = [
  "January", "February", "March",
  "April", "May", "June",
  "July", "August", "September",
  "October", "November", "December",
];
const YEARS = ["2024", "2025", "2026", "2027", "2028", "2029", "2030"];
const STATUS_FILTER_OPTIONS = [
  "ALL",
  "Draft",
  "Calculated",
  "Pending Approval",
  "Approved",
  "Locked",
  "Paid",
  "Rejected",
];

function suggestNextPeriod(runs = [], fallbackPeriod = "November 2026") {
  let maxVal = -1;
  for (const r of runs) {
    const parts = String(r.payPeriod || "").trim().split(/\s+/);
    if (parts.length !== 2) continue;
    const mIdx = MONTHS.findIndex((m) => m.toLowerCase() === parts[0].toLowerCase());
    const yr = Number(parts[1]);
    if (mIdx >= 0 && Number.isFinite(yr)) {
      const val = yr * 12 + mIdx;
      if (val > maxVal) maxVal = val;
    }
  }
  if (maxVal >= 0) {
    const nextVal = maxVal + 1;
    const yr = Math.floor(nextVal / 12);
    const mIdx = nextVal % 12;
    return { month: MONTHS[mIdx], year: String(yr) };
  }
  const fp = String(fallbackPeriod || "").trim().split(/\s+/);
  if (fp.length === 2 && MONTHS.includes(fp[0])) {
    return { month: fp[0], year: fp[1] };
  }
  return { month: "January", year: "2027" };
}

export function PayrollLifecyclePanel({
  selectedCycle,
  availableCycles = [],
  onCycleChange,
  currentUser,
  onTriggerToast,
  onRunUpdated,
  onRunDataChange,
  onViewPayslips,
}) {
  const [runs, setRuns] = useState([]);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [runDetail, setRunDetail] = useState(null);
  const [payslips, setPayslips] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [error, setError] = useState("");
  const [actionModal, setActionModal] = useState(null); // { nextStatus, title, requireComment, minLength }
  const [comment, setComment] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newMonth, setNewMonth] = useState("December");
  const [newYear, setNewYear] = useState("2026");
  const [createError, setCreateError] = useState("");
  const [warningsExpanded, setWarningsExpanded] = useState(false);

  const { user: authUser } = useAuth() || {};
  const effectiveUser = authUser || currentUser || null;
  const rawRole = String(authUser?.rawRole || authUser?.role || effectiveUser?.rawRole || effectiveUser?.role || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  const isAdminOrSuper = ["ADMIN", "ORG_ADMIN", "ORGANIZATION_ADMIN", "SUPER_ADMIN", "SUPERADMIN"].includes(rawRole);
  const isHrOrAdmin =
    isAdminOrSuper ||
    ["HR", "HR_ADMIN", "HR_MANAGER", "HR_LEAD", "HUMAN_RESOURCES"].includes(rawRole);

  const loadRuns = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [runsRes, slipsRes] = await Promise.all([
        listPayrollRuns(),
        listPayslips().catch(() => ({ data: [] })),
      ]);
      const nextRuns = Array.isArray(runsRes?.data) ? runsRes.data : [];
      setRuns(nextRuns);
      setPayslips(Array.isArray(slipsRes?.data) ? slipsRes.data : []);
      const targetPeriod = String(selectedCycle || "").trim().toLowerCase();
      const match =
        nextRuns.find((r) => String(r.payPeriod || "").trim().toLowerCase() === targetPeriod) ||
        nextRuns[0];
      if (match?.id) {
        setSelectedRunId(match.id);
      } else {
        setSelectedRunId("");
        setRunDetail(null);
      }
    } catch (err) {
      setRuns([]);
      setSelectedRunId("");
      setRunDetail(null);
      setError(err?.message || "Failed to load payroll runs from backend.");
    } finally {
      setLoading(false);
    }
  }, [selectedCycle]);

  const loadRunDetail = useCallback(async (runId) => {
    if (!runId || !isHrOrAdmin) {
      setRunDetail(null);
      return;
    }
    try {
      const res = await getPayrollRunDetail(runId);
      setRunDetail(res?.data || null);
    } catch (err) {
      setError(err?.message || "Failed to load payroll run details.");
    }
  }, [isHrOrAdmin]);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  useEffect(() => {
    loadRunDetail(selectedRunId);
  }, [selectedRunId, loadRunDetail]);

  const activeRun = useMemo(
    () => runDetail || runs.find((r) => r.id === selectedRunId) || null,
    [runDetail, runs, selectedRunId]
  );

  useEffect(() => {
    onRunDataChange?.({
      runs,
      activeRun,
      payslips,
      loading,
      error,
    });
  }, [runs, activeRun, payslips, loading, error, onRunDataChange]);

  const filteredRuns = useMemo(() => {
    if (statusFilter === "ALL") return runs;
    return runs.filter(
      (r) => String(r.status || "").trim().toLowerCase() === statusFilter.toLowerCase()
    );
  }, [runs, statusFilter]);

  const openCreateRunModal = () => {
    const next = suggestNextPeriod(runs, selectedCycle);
    setNewMonth(next.month);
    setNewYear(YEARS.includes(next.year) ? next.year : "2027");
    setCreateError("");
    setCreateModalOpen(true);
  };

  const handleCreatePayrollRun = async () => {
    const targetPeriod = `${newMonth} ${newYear}`.trim();
    const dup = runs.find(
      (r) => String(r.payPeriod || "").trim().toLowerCase() === targetPeriod.toLowerCase()
    );
    if (dup) {
      setCreateError(
        `A payroll run already exists for ${targetPeriod} (${dup.id}, ${dup.status}). Duplicate runs are not allowed.`
      );
      return;
    }
    setCalculating(true);
    setCreateError("");
    setError("");
    setWarnings([]);
    try {
      const res = await calculatePayrollRun({
        payPeriod: targetPeriod,
        generatePayslips: true,
        allowRecalculate: false,
      });
      setWarnings(Array.isArray(res?.warnings) ? res.warnings : []);
      if (res?.data) {
        setRunDetail(res.data);
        setSelectedRunId(res.data.id);
      }
      setStatusFilter("ALL");
      setCreateModalOpen(false);
      onCycleChange?.(targetPeriod);
      onTriggerToast?.(`Payroll run created for ${targetPeriod}.`, "success");
      await loadRuns();
      onRunUpdated?.(res?.data);
    } catch (err) {
      setCreateError(err?.message || `Failed to create payroll run for ${targetPeriod}.`);
    } finally {
      setCalculating(false);
    }
  };

  const handleCalculate = async () => {
    if (!selectedCycle) return;
    setCalculating(true);
    setError("");
    setWarnings([]);
    try {
      const res = await calculatePayrollRun({
        payPeriod: selectedCycle,
        generatePayslips: true,
        allowRecalculate: true,
      });
      setWarnings(Array.isArray(res?.warnings) ? res.warnings : []);
      if (res?.data) {
        setRunDetail(res.data);
        setSelectedRunId(res.data.id);
      }
      onTriggerToast?.(`Server-side payroll calculated for ${selectedCycle}.`, "success");
      await loadRuns();
      onRunUpdated?.(res?.data);
    } catch (err) {
      setError(err?.message || "Failed to calculate payroll on backend.");
    } finally {
      setCalculating(false);
    }
  };

  const executeTransition = async (nextStatus, reasonText = "") => {
    if (!activeRun?.id) return;
    setTransitioning(true);
    setError("");
    try {
      const res = await updatePayrollRunStatus(activeRun.id, nextStatus, reasonText);
      onTriggerToast?.(`Payroll run status updated to ${nextStatus}.`, "success");
      setActionModal(null);
      setComment("");
      await loadRuns();
      await loadRunDetail(activeRun.id);
      onRunUpdated?.(res?.data);
    } catch (err) {
      setError(err?.message || `Failed to transition payroll run to ${nextStatus}.`);
    } finally {
      setTransitioning(false);
    }
  };

  const openModal = (nextStatus, title, requireComment = false, minLength = 3) => {
    setComment("");
    setActionModal({ nextStatus, title, requireComment, minLength });
  };

  const cycleRun = useMemo(
    () =>
      runs.find(
        (r) => String(r.payPeriod || "").trim().toLowerCase() === String(selectedCycle || "").trim().toLowerCase()
      ) || null,
    [runs, selectedCycle]
  );

  const status = activeRun?.status || "";
  const cycleStatus = cycleRun?.status || "";

  const missingAttendanceEmployees = useMemo(
    () => (Array.isArray(activeRun?.missingAttendanceEmployees) ? activeRun.missingAttendanceEmployees : []),
    [activeRun]
  );
  const validationStatus =
    activeRun?.validationStatus || (missingAttendanceEmployees.length > 0 ? "Attendance Validation Pending" : "");
  const hasAttendanceBlocker =
    activeRun?.totalsAreProvisional === true ||
    (activeRun?.canConfirm === false && (status === "Draft" || status === "Calculated")) ||
    (missingAttendanceEmployees.length > 0 &&
      activeRun?.policy?.requireAttendanceForConfirmation !== false &&
      !["Approved", "Locked", "Paid"].includes(status));
  const showPendingTotals = activeRun?.totalsAreProvisional === true;
  const combinedWarnings = useMemo(() => {
    if (warnings.length > 0) return warnings;
    return missingAttendanceEmployees.map((e) => ({
      employeeId: e.employeeId,
      employeeName: e.employeeName,
      warning: `No attendance records found for cutoff period ${activeRun?.cutoffLabel || activeRun?.payPeriod || selectedCycle}.`,
    }));
  }, [warnings, missingAttendanceEmployees, activeRun, selectedCycle]);

  const canSubmit = isHrOrAdmin && (status === "Draft" || status === "Calculated");
  const canApprove = isHrOrAdmin && status === "Pending Approval";
  const canReject = isHrOrAdmin && (status === "Calculated" || status === "Pending Approval" || status === "Approved");
  const canLock = isHrOrAdmin && status === "Approved";
  const canUnlock = isAdminOrSuper && status === "Locked";
  const canMarkPaid = isHrOrAdmin && status === "Locked";
  const canCalculate = isHrOrAdmin && (!cycleRun || !["Pending Approval", "Approved", "Locked", "Paid"].includes(cycleStatus));

  const badgeClass = STATUS_BADGE[status] || "bg-slate-100 text-slate-700 border-slate-200";

  return (
    <div className="mb-4 rounded-2xl border border-line bg-surface p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-ink">Server-Side Payroll Run & Lifecycle</h2>
            {status && (
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
                {status}
              </span>
            )}
            {validationStatus === "Attendance Validation Pending" && (
              <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                Attendance Validation Pending
              </span>
            )}
          </div>
          <p className="text-xs text-muted">
            Authoritative Decimal calculation, approval workflow & lock/unlock controls ({selectedCycle}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-line bg-surface2 px-3 py-1.5 text-xs text-ink"
            aria-label="Filter payroll runs by status"
          >
            {STATUS_FILTER_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st === "ALL" ? "All Statuses" : st}
              </option>
            ))}
          </select>

          {filteredRuns.length > 0 && (
            <select
              value={selectedRunId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedRunId(nextId);
                const chosen = runs.find((r) => r.id === nextId);
                if (chosen?.payPeriod) onCycleChange?.(chosen.payPeriod);
              }}
              className="rounded-lg border border-line bg-surface2 px-3 py-1.5 text-xs text-ink"
              aria-label="Select payroll run"
            >
              {filteredRuns.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.payPeriod} — {r.status} ({r.employeeCount || 0} emp)
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={loadRuns}
            disabled={loading}
            className="rounded-lg border border-line bg-surface2 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface disabled:opacity-50"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>

          {isHrOrAdmin && (
            <button
              type="button"
              disabled={calculating}
              onClick={openCreateRunModal}
              className="rounded-lg border border-accent bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/20 disabled:opacity-50"
            >
              + Create Payroll Run
            </button>
          )}

          {isHrOrAdmin && (
            <button
              type="button"
              disabled={calculating || !canCalculate}
              title={
                !canCalculate
                  ? `Payroll for ${selectedCycle} is already ${cycleStatus} and cannot be recalculated.`
                  : `Calculate payroll for ${selectedCycle} on backend`
              }
              onClick={handleCalculate}
              className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-on-accent disabled:opacity-50"
            >
              {calculating ? "Calculating..." : "Calculate Payroll"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadRuns}
            disabled={loading}
            className="rounded border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      )}

      {combinedWarnings.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <button
            type="button"
            onClick={() => setWarningsExpanded((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 text-left font-semibold"
            aria-expanded={warningsExpanded}
          >
            <span>
              ⚠ Calculation Warnings ({combinedWarnings.length}) —{" "}
              {missingAttendanceEmployees.length > 0
                ? `${missingAttendanceEmployees.length} employee(s) missing attendance records`
                : "Review required before confirming payroll"}
            </span>
            <span className="shrink-0 text-[11px] underline">
              {warningsExpanded ? "Hide details" : "Show details"}
            </span>
          </button>
          {warningsExpanded && (
            <ul className="mt-2 max-h-40 list-disc space-y-0.5 overflow-y-auto border-t border-amber-200/70 pt-2 pl-4 text-[11px]">
              {combinedWarnings.map((w, i) => (
                <li key={`${w.employeeId || i}-${i}`}>
                  <strong>{w.employeeName || w.employeeId}:</strong> {w.warning}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {activeRun && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="rounded-xl border border-line bg-surface2 p-3">
              <div className="text-[11px] font-medium text-muted">Employees</div>
              <div className="text-base font-bold text-ink">{activeRun.employeeCount || 0}</div>
            </div>
            <div className={`rounded-xl border p-3 ${showPendingTotals ? "border-amber-200 bg-amber-50/50" : "border-line bg-surface2"}`}>
              <div className="text-[11px] font-medium text-muted">Gross</div>
              <div className={`font-bold ${showPendingTotals ? "text-xs text-amber-800 pt-1" : "text-base text-ink"}`}>
                {showPendingTotals ? "Pending Validation" : fmt(activeRun.validatedGross ?? activeRun.totalGross)}
              </div>
            </div>
            <div className={`rounded-xl border p-3 ${showPendingTotals ? "border-amber-200 bg-amber-50/50" : "border-line bg-surface2"}`}>
              <div className="text-[11px] font-medium text-muted">LOP Deduction</div>
              <div className={`font-bold ${showPendingTotals ? "text-xs text-amber-800 pt-1" : "text-base text-amber-700"}`}>
                {showPendingTotals ? "Pending Validation" : fmt(activeRun.validatedLopDeduction ?? activeRun.totalLopDeduction ?? 0)}
              </div>
            </div>
            <div className={`rounded-xl border p-3 ${showPendingTotals ? "border-amber-200 bg-amber-50/50" : "border-line bg-surface2"}`}>
              <div className="text-[11px] font-medium text-muted">Total Deductions</div>
              <div className={`font-bold ${showPendingTotals ? "text-xs text-amber-800 pt-1" : "text-base text-red-600"}`}>
                {showPendingTotals ? "Pending Validation" : fmt(activeRun.validatedDeductions ?? activeRun.totalDeductions)}
              </div>
            </div>
            <div className={`rounded-xl border p-3 ${showPendingTotals ? "border-amber-200 bg-amber-50/50" : "border-line bg-surface2"}`}>
              <div className="text-[11px] font-medium text-muted">Net Payable</div>
              <div className={`font-bold ${showPendingTotals ? "text-xs text-amber-800 pt-1" : "text-base text-emerald-700"}`}>
                {showPendingTotals ? "Pending Validation" : fmt(activeRun.validatedNet ?? activeRun.totalNet)}
              </div>
            </div>
          </div>

          {showPendingTotals && (
            <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] font-medium text-amber-900">
              Salary totals are provisional. Attendance data is incomplete. Final payroll amounts will be available after attendance validation.
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
            {[
              { key: "Calculated", label: "1. Calculated" },
              { key: "Pending Approval", label: "2. HR Review & Confirmation" },
              { key: "Approved", label: "3. Admin Approved" },
              { key: "Locked", label: "4. Locked" },
              { key: "Paid", label: "5. Paid" },
            ].map((step, idx, arr) => {
              const order = ["Calculated", "Pending Approval", "Approved", "Locked", "Paid"];
              const curIdx = order.indexOf(status);
              const isActive = status === step.key;
              const isDone = curIdx > idx;
              return (
                <React.Fragment key={step.key}>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-semibold ${
                      isActive
                        ? "border-accent bg-accent/10 text-accent"
                        : isDone
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-line bg-surface2 text-muted"
                    }`}
                  >
                    {isDone ? "✓ " : ""}
                    {step.label}
                  </span>
                  {idx < arr.length - 1 && <span className="text-muted">→</span>}
                </React.Fragment>
              );
            })}
            {status === "Rejected" && (
              <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 font-semibold text-red-700">
                Rejected
              </span>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {canSubmit && (
              <button
                type="button"
                disabled={transitioning || hasAttendanceBlocker}
                title={
                  hasAttendanceBlocker
                    ? `Attendance records are missing for ${missingAttendanceEmployees.length} employee(s). Record attendance and recalculate before confirming.`
                    : "Confirm salary and submit payroll run for Admin approval"
                }
                onClick={() => executeTransition("Pending Approval")}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Confirm Salary & Submit for Approval
              </button>
            )}
            {canApprove && (
              <button
                type="button"
                disabled={transitioning}
                onClick={() => openModal("Approved", "Approve Payroll Run", false, 0)}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Approve Payroll
              </button>
            )}
            {canReject && (
              <button
                type="button"
                disabled={transitioning}
                onClick={() => openModal("Rejected", "Reject Payroll Run", true, 3)}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Reject Payroll
              </button>
            )}
            {canLock && (
              <button
                type="button"
                disabled={transitioning}
                onClick={() => executeTransition("Locked")}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Lock Payroll
              </button>
            )}
            {canUnlock && (
              <button
                type="button"
                disabled={transitioning}
                onClick={() => openModal("Approved", "Unlock Locked Payroll (Admin Only)", true, 5)}
                className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 disabled:opacity-50"
              >
                Unlock Payroll
              </button>
            )}
            {canMarkPaid && (
              <button
                type="button"
                disabled={transitioning}
                onClick={() => executeTransition("Paid")}
                className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Mark as Paid
              </button>
            )}
            {activeRun.rejectionReason && status === "Rejected" && (
              <span className="text-xs text-red-600">Rejection reason: {activeRun.rejectionReason}</span>
            )}
            {activeRun.unlockReason && status === "Approved" && (
              <span className="text-xs text-indigo-700">Last unlock reason: {activeRun.unlockReason}</span>
            )}
            {onViewPayslips && (
              <button
                type="button"
                onClick={onViewPayslips}
                className="ml-auto rounded-lg border border-line bg-surface2 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-surface"
              >
                View Employee Payslips →
              </button>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line/50 pt-2.5 text-[11px] text-muted">
            <span>
              Run ID: <strong className="font-mono text-ink">{activeRun.id}</strong>
            </span>
            <span>
              Period: <strong className="text-ink">{activeRun.payPeriod}</strong>
            </span>
            {activeRun.cutoffLabel && (
              <span>
                Cutoff: <strong className="text-ink">{activeRun.cutoffLabel}</strong>
              </span>
            )}
            {activeRun.paidAt && (
              <span>
                Paid: <strong className="text-ink">{new Date(activeRun.paidAt).toLocaleDateString("en-IN")}</strong>
              </span>
            )}
            {activeRun.lockedAt && !activeRun.paidAt && (
              <span>
                Locked: <strong className="text-ink">{new Date(activeRun.lockedAt).toLocaleDateString("en-IN")}</strong>
              </span>
            )}
            <span className="text-muted">
              Download official PDF payslips from the <strong>Payslips</strong> tab.
            </span>
          </div>

          {Array.isArray(activeRun.items) && activeRun.items.length > 0 && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-line">
              <div className="border-b border-line bg-surface2 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                Employee-Wise Salary Breakdown ({activeRun.items.length} Employees)
              </div>
              <table className="w-full min-w-[1280px] text-left text-xs">
                <thead className="border-b border-line bg-surface2/60 text-muted">
                  <tr>
                    <th className="px-3 py-2">Employee Name</th>
                    <th className="px-3 py-2">Employee ID</th>
                    <th className="px-3 py-2 text-right">Basic</th>
                    <th className="px-3 py-2 text-right">Present</th>
                    <th className="px-3 py-2 text-right">Absent</th>
                    <th className="px-3 py-2 text-right">Paid Leave</th>
                    <th className="px-3 py-2 text-right">Unpaid Leave</th>
                    <th className="px-3 py-2 text-right">LOP Days</th>
                    <th className="px-3 py-2 text-right">LOP Deduction</th>
                    <th className="px-3 py-2 text-right">Allowances</th>
                    <th className="px-3 py-2 text-right">Gross</th>
                    <th className="px-3 py-2 text-right">Total Deductions</th>
                    <th className="px-3 py-2 text-right">Net Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {activeRun.items.map((it) => {
                    const att = it.attendance || it.breakdown?.attendance || {};
                    const allowances =
                      Number(it.hra || 0) +
                      Number(it.da || 0) +
                      Number(it.conveyanceAllowance || 0) +
                      Number(it.medicalAllowance || 0) +
                      Number(it.specialAllowance || 0) +
                      Number(it.otherAllowances || 0);
                    return (
                      <tr key={it.id} className="hover:bg-surface2/40">
                        <td className="px-3 py-2 font-medium text-ink whitespace-nowrap">{it.employeeName}</td>
                        <td className="px-3 py-2 font-mono text-accent whitespace-nowrap">{it.employeeId}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{fmt(it.basicSalary)}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{att.presentDays ?? "—"}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{att.absentDays ?? "—"}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{att.paidLeaveDays ?? "—"}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{att.unpaidLeaveDays ?? "—"}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{it.lopDays ?? 0}</td>
                        <td className="px-3 py-2 text-right text-amber-700 whitespace-nowrap">{fmt(it.lopDeduction)}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{fmt(allowances)}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{fmt(it.grossSalary)}</td>
                        <td className="px-3 py-2 text-right text-red-600 whitespace-nowrap">{fmt(it.totalDeductions)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-emerald-700 whitespace-nowrap">{fmt(it.netSalary)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {loading && !activeRun && (
        <div className="mt-3 rounded-lg border border-line bg-surface2 px-4 py-4 text-center text-xs text-muted">
          Loading backend payroll runs for <strong>{selectedCycle}</strong>...
        </div>
      )}

      {!loading && !error && !activeRun && (
        <div className="mt-3 rounded-lg border border-dashed border-line bg-surface2 px-4 py-4 text-center text-xs text-muted">
          No backend payroll runs found yet for <strong>{selectedCycle}</strong>. Click <strong>Calculate Payroll</strong> to compute server-side from persisted salary structures, approved LOP, bonuses, benefits, and reimbursements.
        </div>
      )}

      {actionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-xl">
            <h3 className="text-sm font-bold text-ink">{actionModal.title}</h3>
            <p className="mt-1 text-xs text-muted">
              {actionModal.requireComment
                ? `Please provide a reason (minimum ${actionModal.minLength} characters).`
                : "Optionally include an approval comment."}
            </p>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Enter comment or reason..."
              className="mt-3 w-full rounded-lg border border-line bg-surface2 p-2.5 text-xs text-ink"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={transitioning || (actionModal.requireComment && comment.trim().length < actionModal.minLength)}
                onClick={() => executeTransition(actionModal.nextStatus, comment.trim())}
                className="rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-on-accent disabled:opacity-50"
              >
                {transitioning ? "Updating..." : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}

      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-xl">
            <h3 className="text-sm font-bold text-ink">Create Monthly Payroll Run</h3>
            <p className="mt-1 text-xs text-muted">
              Select the payroll month and year. Previous months&apos; payroll runs, totals, approvals, and payslips will remain untouched.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs font-medium text-muted">
                Month
                <select
                  value={newMonth}
                  onChange={(e) => {
                    setNewMonth(e.target.value);
                    setCreateError("");
                  }}
                  aria-label="New payroll run month"
                  className="rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
                >
                  {MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-muted">
                Year
                <select
                  value={newYear}
                  onChange={(e) => {
                    setNewYear(e.target.value);
                    setCreateError("");
                  }}
                  aria-label="New payroll run year"
                  className="rounded-lg border border-line bg-surface2 px-3 py-2 text-xs text-ink"
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {createError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {createError}
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={calculating}
                onClick={handleCreatePayrollRun}
                className="rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-on-accent disabled:opacity-50"
              >
                {calculating ? "Creating..." : `Create ${newMonth} ${newYear}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default PayrollLifecyclePanel;

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../../../auth/AuthContext.jsx";
import {
  listPayrollRuns,
  getPayrollRunDetail,
  calculatePayrollRun,
  updatePayrollRunStatus,
  listPayslips,
  downloadPayslipPdf,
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

export function PayrollLifecyclePanel({ selectedCycle, currentUser, onTriggerToast, onRunUpdated }) {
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

  const { user: authUser } = useAuth() || {};
  const effectiveUser = currentUser || authUser || null;
  const rawRole = String(effectiveUser?.rawRole || effectiveUser?.role || authUser?.role || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  const isAdminOrSuper = ["ADMIN", "ORG_ADMIN", "ORGANIZATION_ADMIN", "SUPER_ADMIN", "SUPERADMIN"].includes(rawRole);
  const isHrOrAdmin = isAdminOrSuper || ["HR", "HR_ADMIN", "HR_MANAGER"].includes(rawRole);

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
      const match =
        nextRuns.find((r) => String(r.payPeriod || "").toLowerCase() === String(selectedCycle || "").toLowerCase()) ||
        nextRuns[0];
      if (match?.id) {
        setSelectedRunId(match.id);
      } else {
        setSelectedRunId("");
        setRunDetail(null);
      }
    } catch (err) {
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

  const slipIdByEmpAndPeriod = useMemo(() => {
    const map = {};
    for (const s of payslips) {
      const key = `${s.employeeId}::${String(s.payPeriod || "").toLowerCase()}`;
      map[key] = s.id;
    }
    return map;
  }, [payslips]);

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
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-ink">Server-Side Payroll Run & Lifecycle</h2>
            {status && (
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
                {status}
              </span>
            )}
          </div>
          <p className="text-xs text-muted">
            Authoritative Decimal calculation, approval workflow, lock/unlock controls & PDF payslips ({selectedCycle}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {runs.length > 0 && (
            <select
              value={selectedRunId}
              onChange={(e) => setSelectedRunId(e.target.value)}
              className="rounded-lg border border-line bg-surface2 px-3 py-1.5 text-xs text-ink"
              aria-label="Select payroll run"
            >
              {runs.map((r) => (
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
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <strong>Configuration Warnings:</strong> {warnings.length} active employee(s) skipped due to missing active salary structure.
          {" "}Add them in <strong>Salary Structures</strong> and recalculate.
        </div>
      )}

      {activeRun && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-xl border border-line bg-surface2 p-3">
              <div className="text-[11px] font-medium text-muted">Employees</div>
              <div className="text-base font-bold text-ink">{activeRun.employeeCount || 0}</div>
            </div>
            <div className="rounded-xl border border-line bg-surface2 p-3">
              <div className="text-[11px] font-medium text-muted">Total Gross</div>
              <div className="text-base font-bold text-ink">{fmt(activeRun.totalGross)}</div>
            </div>
            <div className="rounded-xl border border-line bg-surface2 p-3">
              <div className="text-[11px] font-medium text-muted">Total Deductions</div>
              <div className="text-base font-bold text-red-600">{fmt(activeRun.totalDeductions)}</div>
            </div>
            <div className="rounded-xl border border-line bg-surface2 p-3">
              <div className="text-[11px] font-medium text-muted">Total Net Payable</div>
              <div className="text-base font-bold text-emerald-700">{fmt(activeRun.totalNet)}</div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {canSubmit && (
              <button
                type="button"
                disabled={transitioning}
                onClick={() => executeTransition("Pending Approval")}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Submit for Approval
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
          </div>

          {Array.isArray(activeRun.items) && activeRun.items.length > 0 && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line bg-surface2 text-muted">
                  <tr>
                    <th className="px-3 py-2">Employee</th>
                    <th className="px-3 py-2">Basic</th>
                    <th className="px-3 py-2">LOP</th>
                    <th className="px-3 py-2">Bonus</th>
                    <th className="px-3 py-2">Benefits/Reimb</th>
                    <th className="px-3 py-2">Gross</th>
                    <th className="px-3 py-2">Deductions</th>
                    <th className="px-3 py-2">Net</th>
                    <th className="px-3 py-2 text-right">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {activeRun.items.map((it) => {
                    const slipId = slipIdByEmpAndPeriod[`${it.employeeId}::${String(activeRun.payPeriod || "").toLowerCase()}`];
                    return (
                      <tr key={it.id}>
                        <td className="px-3 py-2 font-medium text-ink">
                          {it.employeeName} <span className="text-muted">({it.employeeId})</span>
                        </td>
                        <td className="px-3 py-2">{fmt(it.basicSalary)}</td>
                        <td className="px-3 py-2">{it.lopDays > 0 ? `${it.lopDays}d (${fmt(it.lopDeduction)})` : "—"}</td>
                        <td className="px-3 py-2">{fmt(it.bonusAmount)}</td>
                        <td className="px-3 py-2">{fmt(Number(it.benefitAmount || 0) + Number(it.reimbursementAmount || 0))}</td>
                        <td className="px-3 py-2">{fmt(it.grossSalary)}</td>
                        <td className="px-3 py-2 text-red-600">{fmt(it.totalDeductions)}</td>
                        <td className="px-3 py-2 font-semibold text-ink">{fmt(it.netSalary)}</td>
                        <td className="px-3 py-2 text-right">
                          {slipId ? (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await downloadPayslipPdf(slipId, `Payslip_${it.employeeId}_${activeRun.payPeriod}.pdf`);
                                  onTriggerToast?.("Payslip PDF downloaded.", "success");
                                } catch (e) {
                                  onTriggerToast?.(e?.message || "Failed to download PDF.", "error");
                                }
                              }}
                              className="font-semibold text-accent hover:underline"
                            >
                              Download PDF
                            </button>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {!loading && !activeRun && (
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
    </div>
  );
}
export default PayrollLifecyclePanel;

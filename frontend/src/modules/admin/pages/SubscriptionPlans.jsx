import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  CreditCard,
  Download,
  History,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { apiClient, hasBackendSession } from "../../../api/index.js";
import { subscribeLiveSync } from "../../../services/liveSync.js";

const formatCurrency = (amount) =>
  `₹${Number(amount || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const getPlanFeatures = (plan) =>
  [
    ...(Array.isArray(plan?.features)
      ? plan.features.map((f) => (typeof f === "string" ? f : f?.name))
      : []),
    ...(Array.isArray(plan?.customFeatures)
      ? plan.customFeatures.filter((f) => f && f.enabled !== false).map((f) => f.name)
      : []),
  ].filter((item, idx, arr) => item && arr.indexOf(item) === idx);

export default function SubscriptionPlans() {
  const navigate = useNavigate();
  const [billingPeriod, setBillingPeriod] = useState("Monthly");
  const [plans, setPlans] = useState([]);
  const [currentSub, setCurrentSub] = useState(null);
  const [subHistory, setSubHistory] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showSubModal, setShowSubModal] = useState(false);
  const [showPaymentHistory, setShowPaymentHistory] = useState(false);

  const loadData = useCallback(async () => {
    if (!hasBackendSession()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [planRes, currentRes, historyRes, payRes] = await Promise.all([
        apiClient.get("/v1/admin/subscription-plans"),
        apiClient.get("/v1/admin/subscriptions/current"),
        apiClient.get("/v1/admin/subscriptions/history"),
        apiClient.get("/v1/admin/payments/history"),
      ]);
      setPlans(Array.isArray(planRes?.data) ? planRes.data : []);
      setCurrentSub(currentRes?.hasActiveSubscription ? currentRes.data : null);
      setSubHistory(Array.isArray(historyRes?.data) ? historyRes.data : []);
      setPayments(Array.isArray(payRes?.data) ? payRes.data : []);
    } catch (err) {
      setError(err?.message || "Failed to load subscription plans.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const unsub = subscribeLiveSync(["platform", "billing", "organization", "all"], () => {
      loadData();
    });
    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, [loadData]);

  const handleDownloadInvoice = async (invoiceId) => {
    if (!invoiceId) return;
    try {
      const res = await apiClient.get(`/v1/admin/invoices/${encodeURIComponent(invoiceId)}`);
      const inv = res?.data;
      if (!inv) return;
      const receiptText = [
        "TECHNOMOLD HRMS - SUBSCRIPTION INVOICE",
        "========================================",
        `Invoice ID      : ${inv.id}`,
        `Company         : ${inv.company}`,
        `Plan            : ${inv.plan} (${inv.billingCycle})`,
        `Subscription ID : ${inv.subscriptionId || "-"}`,
        `License ID      : ${inv.licenseId || "-"}`,
        `Invoice Date    : ${inv.invoiceDate}`,
        `Subtotal        : ${formatCurrency(inv.amount)}`,
        `Tax (GST)       : ${formatCurrency(inv.tax)}`,
        `Total Paid      : ${formatCurrency(inv.paidAmount)}`,
        `Status          : ${inv.status}`,
        `Payment Method  : ${inv.paymentMethod || "-"}`,
        "========================================",
      ].join("\n");
      const blob = new Blob([receiptText], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${inv.id}.txt`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err?.message || "Unable to download invoice.");
    }
  };

  const activePlanId = currentSub?.planId;
  const upgradePlans = useMemo(
    () => plans.filter((p) => !activePlanId || p.id !== activePlanId),
    [plans, activePlanId]
  );

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold m-0" style={{ color: "var(--text-primary)" }}>
            Subscription &amp; Plans
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPaymentHistory((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
              color: "var(--text-primary)",
            }}
          >
            <History size={14} />
            Payment History ({payments.length})
          </button>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
              color: "var(--text-primary)",
            }}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div
          className="rounded-xl border px-4 py-3 text-xs font-medium"
          style={{
            backgroundColor: "rgba(220, 38, 38, 0.1)",
            borderColor: "var(--bad, #dc2626)",
            color: "var(--bad, #dc2626)",
          }}
        >
          {error}
        </div>
      )}

      {/* Active Subscription Dashboard */}
      {currentSub && (
        <div
          className="rounded-2xl border p-5 space-y-4"
          style={{
            backgroundColor: "var(--card-bg)",
            borderColor: "var(--border-color)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck size={18} style={{ color: "var(--accent-color)" }} />
              <div>
                <h2 className="text-base font-bold m-0" style={{ color: "var(--text-primary)" }}>
                  Active Subscription — {currentSub.planName}
                </h2>
                <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Subscription ID: {currentSub.id} · License: {currentSub.licenseId} ({currentSub.maskedLicenseKey})
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowSubModal(true)}
                className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{ borderColor: "var(--border-color)", color: "var(--text-primary)" }}
              >
                View Subscription
              </button>
              {currentSub.invoiceId && (
                <button
                  type="button"
                  onClick={() => handleDownloadInvoice(currentSub.invoiceId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                  style={{ borderColor: "var(--border-color)", color: "var(--accent-color)" }}
                >
                  <Download size={13} />
                  Download Invoice
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  navigate(`/admin/subscription/checkout/${currentSub.planId}?billing=${currentSub.billingCycle}`)
                }
                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: "var(--accent-color)", color: "#ffffff" }}
              >
                Renew Subscription
              </button>
              {upgradePlans.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/admin/subscription/checkout/${upgradePlans[0].id}?billing=${billingPeriod}`)
                  }
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                  style={{ borderColor: "var(--accent-color)", color: "var(--accent-color)" }}
                >
                  Upgrade Plan
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
            {[
              ["Status", `${currentSub.status} (${currentSub.paymentStatus})`],
              ["Billing Cycle", currentSub.billingCycle],
              ["Payment Amount", formatCurrency(currentSub.totalAmount)],
              ["Start Date", currentSub.startDate || "—"],
              ["Expiry / Renewal", currentSub.expiryDate || "—"],
              [
                "Employee Seats",
                `${currentSub.usedEmployeeSeats} used / ${currentSub.remainingEmployeeSeats} left (${currentSub.employeeLimit} max)`,
              ],
            ].map(([label, val]) => (
              <div
                key={label}
                className="rounded-lg border p-3"
                style={{ backgroundColor: "var(--surface-bg)", borderColor: "var(--border-color)" }}
              >
                <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                  {label}
                </div>
                <div className="font-semibold mt-0.5" style={{ color: "var(--text-primary)" }}>
                  {val}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payment & Subscription History Drawer/Card */}
      {showPaymentHistory && (
        <div
          className="rounded-2xl border p-5 space-y-3"
          style={{ backgroundColor: "var(--card-bg)", borderColor: "var(--border-color)" }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold m-0" style={{ color: "var(--text-primary)" }}>
              Payment &amp; Invoice History
            </h2>
            <button type="button" onClick={() => setShowPaymentHistory(false)} className="cursor-pointer">
              <X size={16} />
            </button>
          </div>
          {payments.length === 0 ? (
            <p className="text-xs m-0" style={{ color: "var(--text-secondary)" }}>
              No payment transactions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--border-color)", backgroundColor: "var(--surface-bg)" }}>
                    <th className="p-2.5">Payment ID</th>
                    <th className="p-2.5">Plan</th>
                    <th className="p-2.5">Amount</th>
                    <th className="p-2.5">Gateway</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5 text-right">Invoice</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} className="border-b" style={{ borderColor: "var(--border-color)" }}>
                      <td className="p-2.5 font-mono">{p.id}</td>
                      <td className="p-2.5">{p.planName} ({p.billingCycle})</td>
                      <td className="p-2.5 font-semibold">{formatCurrency(p.amount)}</td>
                      <td className="p-2.5 capitalize">{p.gateway}</td>
                      <td className="p-2.5">{p.status}</td>
                      <td className="p-2.5 text-right">
                        {p.invoiceId ? (
                          <button
                            type="button"
                            onClick={() => handleDownloadInvoice(p.invoiceId)}
                            className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
                            style={{ color: "var(--accent-color)" }}
                          >
                            <Download size={12} />
                            {p.invoiceId}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Available Subscription Plans from Super Admin */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold m-0" style={{ color: "var(--text-primary)" }}>
            Available Subscription Plans
          </h2>
          <div
            className="inline-flex rounded-lg border p-1 gap-1"
            style={{ backgroundColor: "var(--surface-bg)", borderColor: "var(--border-color)" }}
          >
            {["Monthly", "Yearly"].map((cycle) => (
              <button
                key={cycle}
                type="button"
                onClick={() => setBillingPeriod(cycle)}
                className="px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: billingPeriod === cycle ? "var(--card-bg)" : "transparent",
                  color: billingPeriod === cycle ? "var(--accent-color)" : "var(--text-secondary)",
                }}
              >
                {cycle} Billing
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Loading plans from Super Admin catalog...
          </div>
        ) : plans.length === 0 ? (
          <div
            className="rounded-xl border p-6 text-center text-xs"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
              color: "var(--text-secondary)",
            }}
          >
            No active subscription plans are currently published by Super Admin.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {plans.map((plan) => {
              const displayPrice = billingPeriod === "Yearly" ? plan.annualPrice : plan.price;
              const features = getPlanFeatures(plan);
              const modules = Array.isArray(plan.includedModules) ? plan.includedModules : [];
              const isCurrent = currentSub?.planId === plan.id;

              return (
                <div
                  key={plan.id}
                  className="rounded-2xl border p-5 flex flex-col justify-between gap-4"
                  style={{
                    backgroundColor: "var(--card-bg)",
                    borderColor: isCurrent ? "var(--accent-color)" : "var(--border-color)",
                  }}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold m-0" style={{ color: "var(--text-primary)" }}>
                          {plan.name}
                        </h3>
                        <p className="text-xs mt-1 mb-0" style={{ color: "var(--text-secondary)" }}>
                          {plan.description || "Enterprise HRMS subscription plan."}
                        </p>
                      </div>
                      {plan.trialDays > 0 && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                          style={{
                            backgroundColor: "var(--accent-soft)",
                            color: "var(--accent-color)",
                          }}
                        >
                          <Sparkles size={10} />
                          {plan.trialDays}-Day Trial
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>
                        {formatCurrency(displayPrice)}
                        <span className="text-xs font-normal ml-1" style={{ color: "var(--text-secondary)" }}>
                          / {billingPeriod === "Yearly" ? "year" : "month"}
                        </span>
                      </div>
                      <div className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                        Monthly: {formatCurrency(plan.price)} · Yearly: {formatCurrency(plan.annualPrice)} · Up to{" "}
                        {plan.employeeLimit} Employees
                      </div>
                    </div>

                    {modules.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {modules.slice(0, 6).map((mod) => (
                          <span
                            key={mod}
                            className="px-2 py-0.5 rounded-full text-[11px] font-medium"
                            style={{
                              backgroundColor: "var(--surface-bg)",
                              border: "1px solid var(--border-color)",
                              color: "var(--text-primary)",
                            }}
                          >
                            {mod}
                          </span>
                        ))}
                      </div>
                    )}

                    {features.length > 0 && (
                      <ul className="space-y-1.5 m-0 p-0 list-none text-xs">
                        {features.slice(0, 6).map((feat) => (
                          <li key={feat} className="flex items-center gap-2" style={{ color: "var(--text-secondary)" }}>
                            <Check size={13} style={{ color: "var(--accent-color)" }} />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/admin/subscription/checkout/${plan.id}?billing=${billingPeriod}`)
                    }
                    className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: "var(--accent-color)",
                      color: "#ffffff",
                    }}
                  >
                    <CreditCard size={14} />
                    {isCurrent ? "Renew / Change Billing" : "Subscribe Now"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* View Subscription Details Modal */}
      {showSubModal && currentSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            className="w-full max-w-lg rounded-2xl border p-5 space-y-4 text-xs"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
              color: "var(--text-primary)",
            }}
          >
            <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: "var(--border-color)" }}>
              <h3 className="text-base font-bold m-0">Subscription Details — {currentSub.id}</h3>
              <button type="button" onClick={() => setShowSubModal(false)} className="cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-2">
              <div><strong>Plan:</strong> {currentSub.planName} ({currentSub.billingCycle})</div>
              <div><strong>Company:</strong> {currentSub.company}</div>
              <div><strong>License:</strong> {currentSub.licenseId} ({currentSub.maskedLicenseKey})</div>
              <div><strong>Period:</strong> {currentSub.startDate} to {currentSub.expiryDate}</div>
              <div><strong>Next Renewal:</strong> {currentSub.nextRenewalDate}</div>
              <div><strong>Employee Seats:</strong> {currentSub.usedEmployeeSeats} used / {currentSub.employeeLimit} limit ({currentSub.remainingEmployeeSeats} remaining)</div>
              <div><strong>Included Modules:</strong> {(currentSub.includedModules || []).join(", ") || "All core modules"}</div>
            </div>
            <div className="flex justify-end pt-3 border-t" style={{ borderColor: "var(--border-color)" }}>
              <button
                type="button"
                onClick={() => setShowSubModal(false)}
                className="px-4 py-2 rounded-lg font-semibold cursor-pointer"
                style={{ backgroundColor: "var(--accent-color)", color: "#ffffff" }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

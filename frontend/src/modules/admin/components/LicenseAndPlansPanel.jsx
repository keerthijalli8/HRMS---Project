import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { apiClient, hasBackendSession } from "../../../api/index.js";

function formatCurrency(amount, currency = "INR") {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return "—";
  }
  const num = Number(amount);
  const symbol = currency === "USD" ? "$" : "₹";
  return `${symbol}${num.toLocaleString("en-IN", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function getStatusBadgeStyle(status) {
  const s = String(status || "").trim().toLowerCase();
  if (s === "active") {
    return { backgroundColor: "#ecfdf5", color: "#047857", borderColor: "#a7f3d0" };
  }
  if (s === "expired" || s === "revoked" || s === "cancelled") {
    return { backgroundColor: "#fef2f2", color: "#b91c1c", borderColor: "#fecaca" };
  }
  if (s === "suspended" || s === "inactive") {
    return { backgroundColor: "#fffbeb", color: "#b45309", borderColor: "#fde68a" };
  }
  return { backgroundColor: "#f8fafc", color: "#475569", borderColor: "#cbd5e1" };
}

export function LicenseAndPlansPanel() {
  const navigate = useNavigate();
  const [license, setLicense] = useState(null);
  const [usedSeats, setUsedSeats] = useState(0);
  const [subscription, setSubscription] = useState(null);
  const [plans, setPlans] = useState([]);
  const [billingView, setBillingView] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadData = useCallback(async () => {
    if (!hasBackendSession()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [licRes, subRes, plansRes] = await Promise.all([
        apiClient.get("/v1/admin/license"),
        apiClient.get("/v1/admin/subscriptions/current").catch(() => null),
        apiClient.get("/v1/admin/subscription-plans"),
      ]);
      let resolvedLicense = licRes?.assigned ? licRes.data : null;
      if (!resolvedLicense) {
        const fallbackLicRes = await apiClient.get("/v1/platform/licenses").catch(() => null);
        const list = Array.isArray(fallbackLicRes?.data) ? fallbackLicRes.data : [];
        if (list.length > 0) {
          resolvedLicense = list[0];
        }
      }
      setLicense(resolvedLicense);
      setUsedSeats(Number(licRes?.usedEmployeeSeats ?? subRes?.data?.usedEmployeeSeats ?? 0));
      setSubscription(subRes?.data || null);
      setPlans(Array.isArray(plansRes?.data) ? plansRes.data : []);
    } catch (err) {
      setError(err?.message || "Unable to load license and subscription details.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCopyKey = () => {
    const keyToCopy = license?.licenseKey || license?.maskedKey;
    if (!keyToCopy) return;
    navigator.clipboard?.writeText(keyToCopy);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const effectiveStatus = subscription?.status || license?.status || "Pending";
  const effectivePlan = subscription?.planName || license?.planName || "Not Subscribed";
  const effectiveLimit = subscription?.employeeLimit ?? license?.allowedEmployeeCount ?? 0;
  const effectiveBillingCycle = subscription?.billingCycle || license?.billingCycle || "—";
  const rawFee =
    subscription?.totalAmount !== undefined && subscription?.totalAmount !== null
      ? subscription.totalAmount
      : subscription?.unitPrice !== undefined && subscription?.unitPrice !== null
        ? subscription.unitPrice
        : license?.licenseFee;
  const effectiveFee =
    rawFee !== undefined && rawFee !== null
      ? formatCurrency(rawFee, subscription?.currency || license?.currency || "INR")
      : "—";

  const selectedDashboards = Array.isArray(license?.selectedDashboards)
    ? license.selectedDashboards
    : [];

  const licenseSummaryItems = license
    ? [
        ["License ID", license.id || license.licenseId || "—"],
        ["Organization / Company", license.company || subscription?.company || "—"],
        ["License Start Date", subscription?.startDate || license.startDate || license.issuedAt || "—"],
        ["License Expiry Date", subscription?.expiryDate || license.expiryDate || license.expiresAt || "No Expiry"],
        ["License Status", license.status || effectiveStatus],
        ["License Fee", effectiveFee],
        ["Subscription Plan", effectivePlan],
        ["Billing Cycle", effectiveBillingCycle],
        ["Renewal Date", subscription?.nextRenewalDate || license.renewalDate || subscription?.expiryDate || license.expiresAt || "—"],
        ["Registered Date", license.registeredDate || license.createdAt || "—"],
        ["User Limit", effectiveLimit ? `${usedSeats} / ${effectiveLimit} Users` : `${usedSeats} Active`],
        ["Subscription Status", subscription?.status || license.subscriptionStatus || "Pending"],
      ]
    : [];

  return (
    <div className="space-y-5 mt-5">
      {/* LICENSE & SUBSCRIPTION DETAILS CARD */}
      <section
        className="rounded-2xl border bg-white p-5 shadow-sm"
        style={{ borderColor: "#e2e8f0" }}
        aria-labelledby="org-license-heading"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b" style={{ borderColor: "#e2e8f0" }}>
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck size={18} className="text-[#0f766e]" />
              <h2 id="org-license-heading" className="text-base font-bold text-slate-900 m-0">
                Organization License &amp; Subscription
              </h2>
              {license && (
                <span
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border"
                  style={getStatusBadgeStyle(effectiveStatus)}
                >
                  {effectiveStatus}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1 mb-0">
              Official license, billing cycle, and renewal status assigned to your organization.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => navigate("/admin/organization/subscription-plans")}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0f766e] hover:bg-[#0d655e] cursor-pointer"
            >
              <CreditCard size={13} />
              Manage Subscription
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Loading organization license and subscription details...
          </div>
        ) : error ? (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-rose-700">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : !license ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            No license has been assigned to your organization yet. Please contact your administrator or select a subscription plan below.
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* License Key Row */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <KeyRound size={16} className="text-[#0f766e] shrink-0" />
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    License Key
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-900 mt-0.5">
                    {showKey && license.licenseKey ? license.licenseKey : license.maskedKey || "—"}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {license.licenseKey && (
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                    {showKey ? "Hide Key" : "Show Key"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyKey}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0f766e] hover:bg-slate-100 cursor-pointer"
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? "Copied" : "Copy Key"}
                </button>
              </div>
            </div>

            {/* Key-Value Details Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {licenseSummaryItems.map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-xl border border-slate-200 bg-white p-3"
                >
                  <div className="text-[11px] font-medium text-slate-500">{label}</div>
                  <div className="text-xs font-semibold text-slate-900 mt-1 break-words">{val}</div>
                </div>
              ))}
            </div>

            {selectedDashboards.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Selected Dashboards
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDashboards.map((dash) => (
                    <span
                      key={dash}
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border border-[#b7e4d7] bg-[#f0fdfa] text-[#0f766e]"
                    >
                      {dash}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Subscription Renewal Information Banner */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-slate-700">
                <CalendarClock size={16} className="text-[#0f766e] shrink-0" />
                <span>
                  <strong>Renewal Info:</strong>{" "}
                  {subscription?.nextRenewalDate || subscription?.expiryDate || license.expiresAt
                    ? `Your ${effectivePlan} (${subscription?.billingCycle || "Standard"}) subscription renews on ${subscription?.nextRenewalDate || subscription?.expiryDate || license.expiresAt}.`
                    : `Your ${effectivePlan} license is active with no fixed expiration date.`}
                </span>
              </div>
              <span className="text-xs font-semibold text-slate-600">
                {license.remainingDays !== null && license.remainingDays !== undefined
                  ? `${license.remainingDays} days remaining`
                  : "Active"}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* MONTHLY & YEARLY SUBSCRIPTION PLANS */}
      <section
        className="rounded-2xl border bg-white p-5 shadow-sm"
        style={{ borderColor: "#e2e8f0" }}
        aria-labelledby="org-plans-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b" style={{ borderColor: "#e2e8f0" }}>
          <div>
            <h2 id="org-plans-heading" className="text-base font-bold text-slate-900 m-0">
              Available Subscription Plans
            </h2>
            <p className="text-xs text-slate-500 mt-1 mb-0">
              Live Monthly and Yearly plans, user limits, and features configured for your organization.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
            {[
              ["all", "All Cycles"],
              ["monthly", "Monthly Plan"],
              ["yearly", "Yearly Plan"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBillingView(key)}
                className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                  billingView === key
                    ? "bg-white text-[#0f766e] shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Loading subscription plans...
          </div>
        ) : error ? (
          <div className="mt-4 text-xs text-rose-700">{error}</div>
        ) : plans.length === 0 ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            No active subscription plans are currently available.
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {plans.map((plan) => {
              const isCurrentPlan =
                subscription?.planId === plan.id ||
                String(subscription?.planName || "").toLowerCase() === String(plan.name || "").toLowerCase();
              const monthlyPrice = plan.monthlyPrice ?? plan.price ?? 0;
              const yearlyPrice = plan.yearlyPrice ?? plan.annualPrice ?? 0;
              const planFeatures = Array.isArray(plan.features) ? plan.features : [];

              return (
                <div
                  key={plan.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between bg-white ${
                    isCurrentPlan ? "border-[#0f766e] ring-1 ring-[#0f766e]/20" : "border-slate-200"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 m-0">{plan.name}</h3>
                        {plan.description && (
                          <p className="text-xs text-slate-500 mt-1 mb-0">{plan.description}</p>
                        )}
                      </div>
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0"
                        style={getStatusBadgeStyle(isCurrentPlan ? subscription?.status || "Active" : plan.status)}
                      >
                        {isCurrentPlan ? `Current · ${subscription?.status || "Active"}` : plan.status || "Active"}
                      </span>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
                      {(billingView === "all" || billingView === "monthly") && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-600">Monthly Plan (30 days)</span>
                          <strong className="text-slate-900">{formatCurrency(monthlyPrice)} / mo</strong>
                        </div>
                      )}
                      {(billingView === "all" || billingView === "yearly") && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-600">Yearly Plan (365 days)</span>
                          <strong className="text-slate-900">{formatCurrency(yearlyPrice)} / yr</strong>
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-1 border-t border-slate-200">
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <Users size={12} />
                          User Limit
                        </span>
                        <strong className="text-slate-900">
                          {plan.employeeLimit ? `Up to ${plan.employeeLimit} users` : "Unlimited"}
                        </strong>
                      </div>
                      {Number(plan.trialDays || 0) > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-600">Trial Duration</span>
                          <strong className="text-slate-900">{plan.trialDays} days</strong>
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                        Plan Features
                      </div>
                      {planFeatures.length > 0 ? (
                        <ul className="space-y-1 m-0 p-0 list-none">
                          {planFeatures.map((feat) => (
                            <li key={feat} className="flex items-center gap-1.5 text-xs text-slate-700">
                              <CheckCircle2 size={13} className="text-[#0f766e] shrink-0" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-500 m-0">Standard HRMS features included.</p>
                      )}
                    </div>
                  </div>

                  <div className="pt-4 mt-4 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => navigate("/admin/organization/subscription-plans")}
                      className={`w-full py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        isCurrentPlan
                          ? "border border-[#0f766e] bg-[#f0fdfa] text-[#0f766e] hover:bg-[#e8f8f2]"
                          : "bg-[#0f766e] text-white hover:bg-[#0d655e]"
                      }`}
                    >
                      {isCurrentPlan ? "View / Renew Plan" : "Select Plan"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default LicenseAndPlansPanel;

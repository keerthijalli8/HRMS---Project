import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Copy, Eye, EyeOff, KeyRound, LifeBuoy, ShieldCheck, X } from "lucide-react";
import { apiClient, hasBackendSession } from "../../../api/index.js";

export function OrganizationLicenseCard() {
  const navigate = useNavigate();
  const [license, setLicense] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [usedSeats, setUsedSeats] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);

  const loadLicense = useCallback(async () => {
    if (!hasBackendSession()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [res, subRes] = await Promise.all([
        apiClient.get("/v1/admin/license"),
        apiClient.get("/v1/admin/subscriptions/current").catch(() => null),
      ]);
      setLicense(res?.assigned ? res.data : null);
      setUsedSeats(Number(res?.usedEmployeeSeats || 0));
      setSubscription(subRes?.data || null);
    } catch (err) {
      setError(err?.message || "Unable to load organization license details.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLicense();
  }, [loadLicense]);

  const handleCopy = () => {
    if (!license?.licenseKey) return;
    navigator.clipboard?.writeText(license.licenseKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="module-card" style={{ marginTop: "16px" }}>
      <div className="module-card-heading">
        <div>
          <h2>License Information</h2>
          <p>Official license assigned to your organization by Super Admin.</p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {license && (
            <button
              type="button"
              className="module-button secondary"
              onClick={() => setShowDetailsModal(true)}
            >
              <ShieldCheck size={15} />
              View License Details
            </button>
          )}
          <button
            type="button"
            className="module-button"
            onClick={() => navigate("/admin/organization/subscription-plans")}
          >
            Enterprise Plan
          </button>
          <button
            type="button"
            className="module-button secondary"
            onClick={() => navigate("/admin/help-support")}
          >
            <LifeBuoy size={15} />
            License Support
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Loading license information...
        </p>
      ) : error ? (
        <p className="text-xs" style={{ color: "var(--bad, #dc2626)" }}>
          {error}
        </p>
      ) : !license ? (
        <div
          className="rounded-xl border p-4 text-xs"
          style={{
            backgroundColor: "var(--surface-bg)",
            borderColor: "var(--border-color)",
            color: "var(--text-secondary)",
          }}
        >
          No license has been assigned to your organization yet.
        </div>
      ) : (
        <div className="space-y-4">
          <div
            className="rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3"
            style={{
              backgroundColor: "var(--surface-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <div>
              <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--text-secondary)" }}>
                License Key
              </div>
              <div className="font-mono text-sm font-bold mt-0.5" style={{ color: "var(--text-primary)" }}>
                {showKey ? license.licenseKey : license.maskedKey}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: "var(--card-bg)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }}
              >
                {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                {showKey ? "Hide Key" : "Show Key"}
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: "var(--card-bg)",
                  borderColor: "var(--border-color)",
                  color: "var(--accent-color)",
                }}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? "Copied" : "Copy Key"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            {[
              ["License ID", license.id],
              ["License Type", license.licenseType],
              ["Assigned Company", license.company],
              ["License Status", license.status],
              ["Employee Limit", `${usedSeats} / ${license.allowedEmployeeCount}`],
              ["Issue Date", license.issuedAt],
              ["Subscription Plan", subscription?.planName || license.planName || "Not Subscribed"],
              ["Subscription Status", subscription?.status || license.subscriptionStatus || "Pending"],
              ["Subscription Expiry", subscription?.expiryDate || license.expiresAt || "No Expiry"],
              [
                "Remaining Validity",
                license.remainingDays !== null && license.remainingDays !== undefined
                  ? `${license.remainingDays} days`
                  : "Unlimited",
              ],
              ["Subscription Status", license.subscriptionStatus],
              ["Payment Status", license.paymentStatus],
              ["Modules Included", `${(license.allowedModules || []).length} modules`],
            ].map(([label, val]) => (
              <div
                key={label}
                className="rounded-lg border p-3"
                style={{
                  backgroundColor: "var(--card-bg)",
                  borderColor: "var(--border-color)",
                }}
              >
                <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                  {label}
                </div>
                <div className="font-semibold mt-0.5" style={{ color: "var(--text-primary)" }}>
                  {val || "—"}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showDetailsModal && license && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            className="w-full max-w-lg rounded-2xl border p-5 space-y-4"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
              color: "var(--text-primary)",
            }}
          >
            <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: "var(--border-color)" }}>
              <div className="flex items-center gap-2">
                <KeyRound size={16} style={{ color: "var(--accent-color)" }} />
                <h3 className="text-base font-bold m-0">License Details — {license.id}</h3>
              </div>
              <button type="button" onClick={() => setShowDetailsModal(false)} className="cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="text-xs space-y-2">
              <div><strong>Assigned Company:</strong> {license.company}</div>
              <div><strong>Assigned Admin:</strong> {license.assignedAdminName || license.assignedAdminEmail || "Organization Admin"}</div>
              <div><strong>License Type:</strong> {license.licenseType}</div>
              <div><strong>Status:</strong> {license.status} ({license.assignmentStatus})</div>
              <div><strong>Employee Limit:</strong> {license.allowedEmployeeCount} (Active: {usedSeats})</div>
              <div><strong>Validity:</strong> {license.issuedAt} to {license.expiresAt || "No Expiry"}</div>
              <div>
                <strong>Modules Included:</strong>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {(license.allowedModules || []).length > 0 ? (
                    license.allowedModules.map((mod) => (
                      <span
                        key={mod}
                        className="px-2 py-0.5 rounded-full text-[11px] font-medium"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent-color)",
                        }}
                      >
                        {mod}
                      </span>
                    ))
                  ) : (
                    <span style={{ color: "var(--text-secondary)" }}>All plan-included modules</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: "var(--border-color)" }}>
              <button
                type="button"
                onClick={() => setShowDetailsModal(false)}
                className="px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{ borderColor: "var(--border-color)" }}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDetailsModal(false);
                  navigate("/admin/organization/subscription-plans");
                }}
                className="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: "var(--accent-color)", color: "#ffffff" }}
              >
                Select Subscription Plan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

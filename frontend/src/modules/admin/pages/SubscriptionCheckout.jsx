import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CreditCard,
  KeyRound,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { apiClient } from "../../../api/index.js";

const GST_RATE = 0.18;

const formatCurrency = (amount) =>
  `₹${Number(amount || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function loadRazorpayScript() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function SubscriptionCheckout() {
  const { planId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialBilling =
    String(searchParams.get("billing") || "").toLowerCase() === "yearly" ? "Yearly" : "Monthly";
  const [billingCycle, setBillingCycle] = useState(initialBilling);
  const [plan, setPlan] = useState(null);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [loadError, setLoadError] = useState("");

  // License verification state
  const [licenseKey, setLicenseKey] = useState("");
  const [verifyingLicense, setVerifyingLicense] = useState(false);
  const [verifiedData, setVerifiedData] = useState(null);
  const [licenseError, setLicenseError] = useState("");

  // Checkout / payment state
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [gatewayNotice, setGatewayNotice] = useState(null);

  const fetchPlan = useCallback(async () => {
    setLoadingPlan(true);
    setLoadError("");
    try {
      const res = await apiClient.get("/v1/admin/subscription-plans");
      const list = Array.isArray(res?.data) ? res.data : [];
      const found = list.find((item) => String(item.id) === String(planId));
      if (!found) {
        setLoadError("Selected subscription plan is not available or has been archived.");
        setPlan(null);
      } else {
        setPlan(found);
      }
    } catch (err) {
      setLoadError(err?.message || "Unable to load subscription plan.");
    } finally {
      setLoadingPlan(false);
    }
  }, [planId]);

  useEffect(() => {
    fetchPlan();
  }, [fetchPlan]);

  const pricing = useMemo(() => {
    if (!plan) return { subtotal: 0, tax: 0, total: 0 };
    const subtotal = Number(billingCycle === "Yearly" ? plan.annualPrice : plan.price) || 0;
    const tax = subtotal > 0 ? Number((subtotal * GST_RATE).toFixed(2)) : 0;
    const total = Number((subtotal + tax).toFixed(2));
    return { subtotal, tax, total };
  }, [plan, billingCycle]);

  const handleBillingChange = (nextCycle) => {
    setBillingCycle(nextCycle);
    const next = new URLSearchParams(searchParams);
    next.set("billing", nextCycle);
    setSearchParams(next, { replace: true });
  };

  const handleVerifyLicense = async (e) => {
    e.preventDefault();
    setLicenseError("");
    setVerifiedData(null);
    setPaymentError("");
    setPaymentMessage("");
    setGatewayNotice(null);

    const trimmed = licenseKey.trim().toUpperCase();
    if (!trimmed) {
      setLicenseError("Please enter your assigned license key.");
      return;
    }
    setVerifyingLicense(true);
    try {
      const res = await apiClient.post("/v1/admin/license/verify", {
        licenseKey: trimmed,
        planId,
      });
      setVerifiedData(res);
    } catch (err) {
      setLicenseError(err?.message || "License verification failed.");
    } finally {
      setVerifyingLicense(false);
    }
  };

  const handleClearLicense = () => {
    setLicenseKey("");
    setVerifiedData(null);
    setLicenseError("");
    setPaymentError("");
    setPaymentMessage("");
    setGatewayNotice(null);
  };

  const handleProceedToPayment = async () => {
    if (!verifiedData?.valid || !plan) return;
    setProcessingPayment(true);
    setPaymentError("");
    setPaymentMessage("");
    setGatewayNotice(null);

    try {
      const checkout = await apiClient.post("/v1/admin/subscriptions/checkout", {
        planId: plan.id,
        billingCycle,
        licenseKey: licenseKey.trim().toUpperCase(),
      });

      // Case 1: Configured Free / Trial plan activated immediately by backend
      if (checkout?.activated) {
        setPaymentMessage(checkout.message || "Subscription activated successfully.");
        setTimeout(() => navigate("/admin/organization/subscription-plans"), 1200);
        return;
      }

      // Case 2: Live Razorpay Gateway configured
      if (checkout?.gateway === "razorpay" && checkout?.gatewayConfigured) {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          setPaymentError("Unable to load payment gateway script. Check network connectivity.");
          return;
        }
        const rzp = new window.Razorpay({
          key: checkout.keyId,
          amount: checkout.amountPaise,
          currency: checkout.currency || "INR",
          name: "Technomold HRMS",
          description: `${plan.name} (${billingCycle})`,
          order_id: checkout.orderId,
          handler: async (response) => {
            try {
              const verified = await apiClient.post("/v1/admin/payments/verify", {
                subscriptionId: checkout.subscription.id,
                paymentId: checkout.payment.id,
                gatewayOrderId: response.razorpay_order_id,
                gatewayPaymentId: response.razorpay_payment_id,
                gatewaySignature: response.razorpay_signature,
              });
              setPaymentMessage(verified?.message || "Payment verified and subscription activated.");
              setTimeout(() => navigate("/admin/organization/subscription-plans"), 1200);
            } catch (verifyErr) {
              setPaymentError(verifyErr?.message || "Payment verification failed on server.");
            }
          },
          modal: {
            ondismiss: async () => {
              await apiClient
                .post("/v1/admin/payments/cancel", {
                  subscriptionId: checkout.subscription.id,
                  paymentId: checkout.payment.id,
                  reason: "Checkout closed before completing payment",
                  status: "Cancelled",
                })
                .catch(() => {});
              setPaymentError("Payment was cancelled. Your subscription remains inactive.");
            },
          },
        });
        rzp.on("payment.failed", async (resp) => {
          await apiClient
            .post("/v1/admin/payments/cancel", {
              subscriptionId: checkout.subscription.id,
              paymentId: checkout.payment.id,
              reason: resp?.error?.description || "Payment failed at gateway",
              status: "Failed",
            })
            .catch(() => {});
          setPaymentError(resp?.error?.description || "Payment failed. Please try again.");
        });
        rzp.open();
        return;
      }

      // Case 3: No payment gateway configured on backend (pending order created, never faked!)
      if (checkout?.requiresGatewayConfig) {
        setGatewayNotice(checkout);
      }
    } catch (err) {
      setPaymentError(err?.message || "Unable to initiate subscription checkout.");
    } finally {
      setProcessingPayment(false);
    }
  };

  if (loadingPlan) {
    return (
      <div className="p-6 text-xs" style={{ color: "var(--text-secondary)" }}>
        Loading subscription checkout...
      </div>
    );
  }

  if (loadError || !plan) {
    return (
      <div className="p-6 space-y-4">
        <div
          className="rounded-xl border p-4 text-xs"
          style={{
            backgroundColor: "var(--card-bg)",
            borderColor: "var(--bad, #dc2626)",
            color: "var(--bad, #dc2626)",
          }}
        >
          {loadError || "Plan not found."}
        </div>
        <button
          type="button"
          onClick={() => navigate("/admin/organization/subscription-plans")}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
          style={{ borderColor: "var(--border-color)", color: "var(--text-primary)" }}
        >
          <ArrowLeft size={14} />
          Back to Subscription Plans
        </button>
      </div>
    );
  }

  const modules = Array.isArray(plan.includedModules) ? plan.includedModules : [];

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <button
            type="button"
            onClick={() => navigate("/admin/organization/subscription-plans")}
            className="inline-flex items-center gap-1.5 text-xs font-semibold mb-2 cursor-pointer"
            style={{ color: "var(--accent-color)" }}
          >
            <ArrowLeft size={14} />
            Back to Subscription Plans
          </button>
          <h1 className="text-xl font-bold m-0" style={{ color: "var(--text-primary)" }}>
            Subscription Checkout
          </h1>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left: License Verification & Payment */}
        <div className="lg:col-span-2 space-y-5">
          {/* Step 1: License Verification */}
          <div
            className="rounded-xl border p-5 space-y-4"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <div className="flex items-center gap-2">
              <KeyRound size={17} style={{ color: "var(--accent-color)" }} />
              <h2 className="text-base font-bold m-0" style={{ color: "var(--text-primary)" }}>
                1. Enter Your License Key
              </h2>
            </div>

            <form onSubmit={handleVerifyLicense} className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={licenseKey}
                  onChange={(e) => {
                    setLicenseKey(e.target.value.toUpperCase());
                    setLicenseError("");
                  }}
                  placeholder="TMHR-XXXX-XXXX-XXXX-XXXX"
                  className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-lg border font-mono text-xs"
                  style={{
                    backgroundColor: "var(--input-bg)",
                    borderColor: "var(--border-color)",
                    color: "var(--text-primary)",
                  }}
                />
                <button
                  type="submit"
                  disabled={verifyingLicense}
                  className="px-4 py-2.5 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: "var(--accent-color)",
                    color: "#ffffff",
                  }}
                >
                  {verifyingLicense ? "Verifying..." : "Verify License"}
                </button>
                <button
                  type="button"
                  onClick={handleClearLicense}
                  className="px-3.5 py-2.5 rounded-lg border text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: "var(--surface-bg)",
                    borderColor: "var(--border-color)",
                    color: "var(--text-primary)",
                  }}
                >
                  Clear
                </button>
              </div>
            </form>

            {licenseError && (
              <div
                role="alert"
                className="rounded-lg border px-3.5 py-2.5 text-xs font-medium flex items-center gap-2"
                style={{
                  backgroundColor: "rgba(220, 38, 38, 0.1)",
                  borderColor: "var(--bad, #dc2626)",
                  color: "var(--bad, #dc2626)",
                }}
              >
                <AlertTriangle size={14} />
                <span>{licenseError}</span>
              </div>
            )}

            {verifiedData?.valid && (
              <div
                className="rounded-lg border px-3.5 py-3 text-xs space-y-1.5"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  borderColor: "var(--accent-color)",
                  color: "var(--text-primary)",
                }}
              >
                <div className="flex items-center gap-2 font-semibold" style={{ color: "var(--accent-color)" }}>
                  <ShieldCheck size={15} />
                  <span>{verifiedData.message}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div><strong>License ID:</strong> {verifiedData.license?.id}</div>
                  <div><strong>Organization:</strong> {verifiedData.license?.company}</div>
                  <div><strong>Employee Limit:</strong> {verifiedData.license?.allowedEmployeeCount} (Active: {verifiedData.usedEmployeeSeats})</div>
                  <div><strong>Expires:</strong> {verifiedData.license?.expiresAt || "No Expiry"}</div>
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Payment Summary & Checkout */}
          <div
            className="rounded-xl border p-5 space-y-4"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CreditCard size={17} style={{ color: "var(--accent-color)" }} />
                <h2 className="text-base font-bold m-0" style={{ color: "var(--text-primary)" }}>
                  2. Subscription Payment
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: "var(--text-secondary)" }}>
                <Lock size={12} />
                Server-verified checkout
              </span>
            </div>

            {!verifiedData?.valid ? (
              <p className="text-xs m-0" style={{ color: "var(--text-secondary)" }}>
                Verify your organization&apos;s assigned license key above to unlock payment.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs p-3 rounded-lg border" style={{ borderColor: "var(--border-color)", backgroundColor: "var(--surface-bg)" }}>
                  <span>
                    Verified License: <strong>{verifiedData.license?.id}</strong> ({verifiedData.license?.maskedKey})
                  </span>
                  <span className="font-bold" style={{ color: "var(--text-primary)" }}>
                    Payable: {formatCurrency(pricing.total)}
                  </span>
                </div>

                {paymentMessage && (
                  <div
                    className="rounded-lg border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2"
                    style={{
                      backgroundColor: "var(--accent-soft)",
                      borderColor: "var(--accent-color)",
                      color: "var(--accent-color)",
                    }}
                  >
                    <Check size={14} />
                    <span>{paymentMessage}</span>
                  </div>
                )}

                {paymentError && (
                  <div
                    className="rounded-lg border px-3.5 py-2.5 text-xs font-medium"
                    style={{
                      backgroundColor: "rgba(220, 38, 38, 0.1)",
                      borderColor: "var(--bad, #dc2626)",
                      color: "var(--bad, #dc2626)",
                    }}
                  >
                    {paymentError}
                  </div>
                )}

                {gatewayNotice && (
                  <div
                    className="rounded-lg border p-3.5 text-xs space-y-2"
                    style={{
                      backgroundColor: "var(--surface-bg)",
                      borderColor: "var(--warn, #d97706)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <div className="font-semibold" style={{ color: "var(--warn, #d97706)" }}>
                      Pending Order Created ({gatewayNotice.subscription?.id}) — Payment Gateway Configuration Required
                    </div>
                    <p className="m-0" style={{ color: "var(--text-secondary)" }}>
                      {gatewayNotice.message}
                    </p>
                    <div className="font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      Required environment variables: {(gatewayNotice.requiredConfig || []).join(", ")}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={processingPayment}
                  onClick={handleProceedToPayment}
                  className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: "var(--accent-color)",
                    color: "#ffffff",
                  }}
                >
                  {processingPayment
                    ? "Processing Checkout..."
                    : pricing.total === 0
                      ? "Activate Free / Trial Subscription"
                      : `Proceed to Pay ${formatCurrency(pricing.total)}`}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Selected Plan Summary */}
        <div
          className="rounded-xl border p-5 space-y-4 h-fit"
          style={{
            backgroundColor: "var(--card-bg)",
            borderColor: "var(--border-color)",
          }}
        >
          <h2 className="text-base font-bold m-0" style={{ color: "var(--text-primary)" }}>
            Selected Plan Summary
          </h2>

          <div className="flex rounded-lg border p-1 gap-1" style={{ borderColor: "var(--border-color)", backgroundColor: "var(--surface-bg)" }}>
            {["Monthly", "Yearly"].map((cycle) => (
              <button
                key={cycle}
                type="button"
                onClick={() => handleBillingChange(cycle)}
                className="flex-1 py-1.5 rounded-md text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: billingCycle === cycle ? "var(--card-bg)" : "transparent",
                  color: billingCycle === cycle ? "var(--accent-color)" : "var(--text-secondary)",
                }}
              >
                {cycle}
              </button>
            ))}
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span style={{ color: "var(--text-secondary)" }}>Plan Name</span>
              <strong style={{ color: "var(--text-primary)" }}>{plan.name}</strong>
            </div>
            <div className="flex justify-between">
              <span style={{ color: "var(--text-secondary)" }}>Billing Period</span>
              <strong style={{ color: "var(--text-primary)" }}>{billingCycle}</strong>
            </div>
            <div className="flex justify-between">
              <span style={{ color: "var(--text-secondary)" }}>Employee Limit</span>
              <strong style={{ color: "var(--text-primary)" }}>{plan.employeeLimit} Employees</strong>
            </div>
            <div className="flex justify-between">
              <span style={{ color: "var(--text-secondary)" }}>Plan Price</span>
              <span style={{ color: "var(--text-primary)" }}>{formatCurrency(pricing.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: "var(--text-secondary)" }}>GST (18%)</span>
              <span style={{ color: "var(--text-primary)" }}>{formatCurrency(pricing.tax)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t text-sm font-bold" style={{ borderColor: "var(--border-color)", color: "var(--text-primary)" }}>
              <span>Final Amount Payable</span>
              <span style={{ color: "var(--accent-color)" }}>{formatCurrency(pricing.total)}</span>
            </div>
          </div>

          <div className="pt-3 border-t space-y-2" style={{ borderColor: "var(--border-color)" }}>
            <div className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
              Included Modules
            </div>
            <div className="flex flex-wrap gap-1.5">
              {modules.length > 0 ? (
                modules.map((mod) => (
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
                <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Core HRMS Modules
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

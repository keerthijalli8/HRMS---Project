import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  CircleAlert,
  CreditCard,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { apiClient, getStoredToken } from "../../../api/index.js";
import { getOrganizationAdminTenant } from "./OrganizationAdmin";
import {
  PLAN_CATALOG_UPDATED_EVENT,
  PLAN_STORAGE_KEY,
  readPlanRecords,
} from "../../super-admin/utils/planCatalog";
import { PLAN_DASHBOARDS } from "../../super-admin/utils/planModuleInventory";
import {
  TENANT_STORAGE_KEY,
} from "../../super-admin/utils/licenseKeys";
import {
  createPendingSubscriptionRecord,
  readSubscriptionRecords,
  SUBSCRIPTION_RECORDS_UPDATED_EVENT,
  SUBSCRIPTION_STORAGE_KEY,
} from "../../super-admin/utils/subscriptionRecords";
import "../style/SubscriptionFlow.css";

const ORGANIZATION_STORAGE_KEY = "hrms-organization-admin";
const ACTIVE_TENANT_STORAGE_KEY = "hrms-active-tenant-id";

const formatCurrency = (amount) =>
  `₹${Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const getConfiguredPrice = (plan, period) => {
  const value = period === "Yearly" ? plan?.annualPrice : plan?.price;
  return value !== null && value !== undefined && value !== "" &&
    Number.isFinite(Number(value)) && Number(value) >= 0
    ? Number(value)
    : NaN;
};

const isAvailablePlan = (plan) =>
  String(plan?.status || "").trim().toLowerCase() === "active" &&
  plan.archived !== true &&
  plan.isArchived !== true &&
  !plan.archivedAt;

const readCurrentTenant = () => getOrganizationAdminTenant();

const readStoredSubscriptions = () => {
  try {
    return { records: readSubscriptionRecords(), error: "" };
  } catch (error) {
    console.error("Unable to load subscription records.", error);
    return { records: [], error: "Saved subscription information could not be loaded." };
  }
};

const getPlanFeatures = (plan) => [
  ...(Array.isArray(plan.features)
    ? plan.features.map((feature) =>
        typeof feature === "string" ? feature : feature?.name
      )
    : []),
  ...(Array.isArray(plan.customFeatures)
    ? plan.customFeatures
        .filter((feature) => feature && feature.enabled !== false)
        .map((feature) => feature.name)
    : []),
].filter((feature, index, features) => feature && features.indexOf(feature) === index);

const getEmployeeLimit = (plan) => {
  const limitKeys = ["employeeLimit", "maxEmployees", "employeesLimit", "maxEmployeeCount"];
  const key = limitKeys.find((field) => plan[field] !== undefined && plan[field] !== null && plan[field] !== "");
  return key ? plan[key] : null;
};

const getDashboardSubmodules = (plan, dashboardId) => {
  const configured = plan.dashboardSubmodules?.[dashboardId] || plan.submodules?.[dashboardId];
  const values = Array.isArray(configured)
    ? configured
    : configured && typeof configured === "object"
      ? Object.values(configured).flatMap((items) => Array.isArray(items) ? items : [])
      : [];
  return values.map((item) => typeof item === "string" ? item : item?.name).filter(Boolean);
};

const getSubscriptionPaymentLabel = (record) =>
  record.payment === "Paid" || record.paymentVerification
    ? "Payment Verified"
    : record.payment || "Pending";

const getRecordDate = (record) =>
  record.startDate || record.history?.[0]?.date || "";

export default function SubscriptionPlans() {
  const navigate = useNavigate();
  const [plans, setPlans] = useState(readPlanRecords);
  const [tenant, setTenant] = useState(readCurrentTenant);
  const [subscriptionState, setSubscriptionState] = useState(readStoredSubscriptions);
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [billingPeriod, setBillingPeriod] = useState("Monthly");
  const [employeeCount, setEmployeeCount] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState("");
  const [successRecord, setSuccessRecord] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);

  const availablePlans = useMemo(() => plans.filter(isAvailablePlan), [plans]);
  const selectedPlan = availablePlans.find((plan) => String(plan.id) === String(selectedPlanId)) || null;
  const rate = getConfiguredPrice(selectedPlan, billingPeriod);
  const parsedEmployeeCount = Number(employeeCount);
  const validEmployeeCount = Number.isInteger(parsedEmployeeCount) && parsedEmployeeCount > 0;
  const employeeLimit = selectedPlan ? getEmployeeLimit(selectedPlan) : null;
  const validRate = Number.isFinite(rate) && rate >= 0;
  const total = validEmployeeCount && validRate ? parsedEmployeeCount * rate : null;
  const currentSubscriptions = useMemo(() => {
    if (!tenant) return [];
    return subscriptionState.records
      .filter((record) => record.tenantId === tenant.id || record.orgId === tenant.id)
      .sort((left, right) => getRecordDate(right).localeCompare(getRecordDate(left)));
  }, [subscriptionState.records, tenant]);

  useEffect(() => {
    const refresh = () => {
      setPlans(readPlanRecords());
      setTenant(readCurrentTenant());
      setSubscriptionState(readStoredSubscriptions());
    };
    const refreshPlans = () => setPlans(readPlanRecords());
    const refreshSubscriptions = () => setSubscriptionState(readStoredSubscriptions());
    const onStorage = (event) => {
      if (!event.key || [
        PLAN_STORAGE_KEY,
        SUBSCRIPTION_STORAGE_KEY,
        TENANT_STORAGE_KEY,
        ORGANIZATION_STORAGE_KEY,
        ACTIVE_TENANT_STORAGE_KEY,
      ].includes(event.key)) refresh();
    };

    window.addEventListener(PLAN_CATALOG_UPDATED_EVENT, refreshPlans);
    window.addEventListener(SUBSCRIPTION_RECORDS_UPDATED_EVENT, refreshSubscriptions);
    window.addEventListener("hrms:tenant-updated", refresh);
    window.addEventListener("storage", onStorage);

    const token = getStoredToken();
    let active = true;
    if (token && !token.startsWith("hrms-test-only:")) {
      apiClient
        .get("/v1/platform/plans")
        .then((res) => {
          if (!active || !Array.isArray(res?.data) || !res.data.length) return;
          localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(res.data));
          setPlans(readPlanRecords());
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      window.removeEventListener(PLAN_CATALOG_UPDATED_EVENT, refreshPlans);
      window.removeEventListener(SUBSCRIPTION_RECORDS_UPDATED_EVENT, refreshSubscriptions);
      window.removeEventListener("hrms:tenant-updated", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const openPlan = (plan) => {
    setSelectedPlanId(String(plan.id));
    setBillingPeriod("Monthly");
    setEmployeeCount("");
    setReviewing(false);
    setError("");
    setSuccessRecord(null);
  };

  const reviewSelection = (event) => {
    event.preventDefault();
    setError("");
    if (!selectedPlan || !isAvailablePlan(selectedPlan)) {
      setError("This plan is no longer available. Choose an active plan.");
      return;
    }
    if (!validEmployeeCount) {
      setError("Enter a positive whole number of employees.");
      return;
    }
    if (employeeLimit !== null && Number.isFinite(Number(employeeLimit)) &&
        parsedEmployeeCount > Number(employeeLimit)) {
      setError(`This plan supports up to ${Number(employeeLimit).toLocaleString("en-IN")} employees.`);
      return;
    }
    if (!validRate) {
      setError(`A valid ${billingPeriod.toLowerCase()} per-employee price is not configured for this plan.`);
      return;
    }
    if (!tenant) {
      setError("This Admin account is not linked to a saved organization. Complete the existing company license flow first.");
      return;
    }
    setReviewing(true);
  };

  const confirmSelection = async () => {
    if (submitLock.current) return;
    submitLock.current = true;
    setIsSubmitting(true);
    setError("");
    try {
      const currentPlan = readPlanRecords().find(
        (plan) => String(plan.id) === String(selectedPlanId)
      );
      const currentTenant = readCurrentTenant();
      if (!currentPlan || !isAvailablePlan(currentPlan)) {
        throw new Error("This plan is no longer available. Choose an active plan.");
      }
      if (!currentTenant) {
        throw new Error("This Admin account is not linked to a saved organization.");
      }
      if (!Number.isInteger(parsedEmployeeCount) || parsedEmployeeCount < 1) {
        throw new Error("Enter a positive whole number of employees.");
      }
      const currentRate = getConfiguredPrice(currentPlan, billingPeriod);
      if (!Number.isFinite(currentRate)) {
        throw new Error(`A valid ${billingPeriod.toLowerCase()} per-employee price is not configured for this plan.`);
      }
      const currentLimit = getEmployeeLimit(currentPlan);
      if (currentLimit !== null && Number.isFinite(Number(currentLimit)) &&
          parsedEmployeeCount > Number(currentLimit)) {
        throw new Error(`This plan supports up to ${Number(currentLimit).toLocaleString("en-IN")} employees.`);
      }

      const sourceRequestId = `admin-selection:${currentTenant.id}:${String(currentPlan.id)}:${Date.now()}`;
      const record = createPendingSubscriptionRecord({
        tenantId: currentTenant.id,
        planId: currentPlan.id,
        planName: currentPlan.name,
        billing: billingPeriod === "Yearly" ? "Annual" : "Monthly",
        employeeCount: parsedEmployeeCount,
        sourceRequestId,
      });
      const token = getStoredToken();
      if (token && !token.startsWith("hrms-test-only:")) {
        await apiClient.post("/v1/platform/subscription-requests", {
          company: currentTenant.name || "Organization",
          contactPerson: currentTenant.contact || "Admin",
          email: currentTenant.email || "admin@technomold.com",
          phone: currentTenant.phone || "0000000000",
          address: currentTenant.address || "India",
          employees: parsedEmployeeCount,
          plan: currentPlan.name,
          billing: billingPeriod === "Yearly" ? "Annual" : "Monthly",
          perEmployeeRate: currentRate,
          amount: parsedEmployeeCount * currentRate,
          licenseKey: currentTenant.licenseKey || null,
          licenseTenantId: currentTenant.id || null,
        }).catch(() => {});
      }
      setTenant(currentTenant);
      setSubscriptionState(readStoredSubscriptions());
      setSuccessRecord(record);
      setReviewing(false);
    } catch (submissionError) {
      console.error("Unable to confirm the subscription selection.", submissionError);
      setError(submissionError.message || "Unable to save the subscription selection.");
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <main className="module-page subscription-flow-page">
      <button type="button" className="flow-back" onClick={() => navigate("/admin/organization")}>
        <ArrowLeft size={15} /> Back to Organization Profile
      </button>
      <header className="flow-page-heading">
        <div>
          <span className="flow-eyebrow">Organization management</span>
          <h1>Subscription Plans</h1>
          <p>Review plans configured by Super Admin, including their saved pricing and dashboard access.</p>
        </div>
        <span className="flow-heading-icon"><CreditCard size={22} /></span>
      </header>

      {tenant && (
        <section className="subscription-org-context" aria-label="Organization">
          <strong>{tenant.name}</strong>
          <span>Plan selection is saved as pending until payment is verified.</span>
        </section>
      )}

      {subscriptionState.error && (
        <div className="subscription-plan-alert" role="alert">
          <CircleAlert size={16} /> {subscriptionState.error}
        </div>
      )}

      {!!currentSubscriptions.length && (
        <section className="subscription-records-panel">
          <div className="subscription-records-heading">
            <div>
              <h2>Organization Subscription</h2>
              <p>Saved subscription records retain their selected price and dashboard configuration.</p>
            </div>
          </div>
          <div className="subscription-record-list">
            {currentSubscriptions.map((record) => (
              <article className="subscription-record-row" key={record.id}>
                <div>
                  <strong>{record.plan || "Plan unavailable"}</strong>
                  <span>{record.employeeCount} employees · {record.billing === "Annual" ? "Yearly" : record.billing}</span>
                </div>
                <div className="subscription-record-amount">
                  <strong>{formatCurrency(Number(record.amount) || 0)}</strong>
                  <span>{formatCurrency(Number(record.perEmployeeRate) || 0)} / employee</span>
                </div>
                <div className="subscription-record-status">
                  <span className={`subscription-state-badge ${record.status === "Active" ? "is-active" : "is-pending"}`}>
                    {record.status || "Pending"}
                  </span>
                  <span className={`subscription-state-badge ${record.payment === "Paid" || record.paymentVerification ? "is-verified" : "is-pending"}`}>
                    {getSubscriptionPaymentLabel(record)}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {availablePlans.length ? (
        <section className="plan-grid" aria-label="Available subscription plans">
          {availablePlans.map((plan) => (
            <article className="plan-card" key={String(plan.id)}>
              <div className="plan-card-heading">
                <h2>{plan.name}</h2>
                <span className="subscription-plan-status">{plan.status}</span>
              </div>
              {plan.description && <p className="subscription-plan-description">{plan.description}</p>}
              <div className="plan-price">
                <strong>{Number.isFinite(getConfiguredPrice(plan, "Monthly")) ? formatCurrency(getConfiguredPrice(plan, "Monthly")) : "Not configured"}</strong>
                <span>/ employee / month</span>
              </div>
              <p className="plan-annual">
                {Number.isFinite(getConfiguredPrice(plan, "Yearly")) ? formatCurrency(getConfiguredPrice(plan, "Yearly")) : "Not configured"} / employee / year
              </p>
              <div className="plan-divider" />
              <div className="subscription-plan-limits">
                <span>Employee limit</span>
                <strong>{getEmployeeLimit(plan) ?? "Not configured"}</strong>
              </div>
              <button
                type="button"
                className="plan-select"
                onClick={() => openPlan(plan)}
              >
                View details and select <ArrowUpRight size={15} />
              </button>
            </article>
          ))}
        </section>
      ) : (
        <div className="subscription-plan-empty">
          <CircleAlert size={20} />
          <div>
            <strong>No active subscription plans are available</strong>
            <span>Plans become available here when Super Admin publishes an active plan.</span>
          </div>
        </div>
      )}

      {selectedPlan && (
        <section className="subscription-plan-details" aria-labelledby="selected-plan-title">
          <header className="subscription-plan-details-heading">
            <div>
              <span className="flow-eyebrow">Plan details</span>
              <h2 id="selected-plan-title">{selectedPlan.name}</h2>
              {selectedPlan.description && <p>{selectedPlan.description}</p>}
            </div>
            <button type="button" className="subscription-plan-close" onClick={() => {
              setSelectedPlanId("");
              setReviewing(false);
              setError("");
            }} aria-label="Close plan details">
              <X size={18} />
            </button>
          </header>

          <div className="subscription-plan-detail-meta">
            <div><span>Status</span><strong>{selectedPlan.status}</strong></div>
            <div><span>Monthly / employee</span><strong>{Number.isFinite(getConfiguredPrice(selectedPlan, "Monthly")) ? formatCurrency(getConfiguredPrice(selectedPlan, "Monthly")) : "Not configured"}</strong></div>
            <div><span>Yearly / employee</span><strong>{Number.isFinite(getConfiguredPrice(selectedPlan, "Yearly")) ? formatCurrency(getConfiguredPrice(selectedPlan, "Yearly")) : "Not configured"}</strong></div>
            <div><span>Employee limit</span><strong>{employeeLimit ?? "Not configured"}</strong></div>
            {selectedPlan.branches !== null && selectedPlan.branches !== undefined && (
              <div><span>Branch limit</span><strong>{selectedPlan.branches}</strong></div>
            )}
            {selectedPlan.storage !== null && selectedPlan.storage !== undefined && (
              <div><span>Storage limit</span><strong>{selectedPlan.storage}</strong></div>
            )}
          </div>

          <div className="subscription-dashboard-grid">
            {PLAN_DASHBOARDS.map((dashboard) => {
              const isIncluded = Array.isArray(selectedPlan.selectedDashboardIds) &&
                selectedPlan.selectedDashboardIds.includes(dashboard.id);
              const selectedModules = isIncluded && Array.isArray(selectedPlan.dashboardModules?.[dashboard.id])
                ? selectedPlan.dashboardModules[dashboard.id]
                : [];
              const submodules = isIncluded
                ? getDashboardSubmodules(selectedPlan, dashboard.id)
                : [];
              return (
                <article className={`subscription-dashboard-card${isIncluded ? " is-included" : " is-disabled"}`} key={dashboard.id}>
                  <header>
                    <strong>{dashboard.label}</strong>
                    <span>{isIncluded ? "Included" : "Not included"}</span>
                  </header>
                  {isIncluded ? (
                    selectedModules.length ? (
                      <ul className="subscription-included-modules">
                        {selectedModules.map((moduleKey) => {
                          const module = dashboard.modules.find((item) =>
                            item.route === moduleKey || item.label === moduleKey
                          );
                          return (
                            <li key={moduleKey}>
                              <Check size={14} />
                              <span>{module?.label || moduleKey}</span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : <p className="subscription-no-modules">No modules selected.</p>
                  ) : <p className="subscription-no-modules">Dashboard access is disabled for this plan.</p>}
                  {!!submodules.length && (
                    <p className="subscription-no-modules">
                      Submodules: {submodules.join(", ")}
                    </p>
                  )}
                </article>
              );
            })}
          </div>

          <section className="subscription-plan-feature-list">
            <h3>Included features</h3>
            {getPlanFeatures(selectedPlan).length ? (
              <ul>
                {getPlanFeatures(selectedPlan).map((feature) => <li key={feature}><Check size={14} />{feature}</li>)}
              </ul>
            ) : <p>No additional plan features are configured.</p>}
            {Array.isArray(selectedPlan.customFeatures) && selectedPlan.customFeatures.some((feature) => feature.enabled !== false && feature.description) && (
              <div className="subscription-custom-feature-descriptions">
                {selectedPlan.customFeatures
                  .filter((feature) => feature.enabled !== false && feature.description)
                  .map((feature) => <p key={feature.id || feature.name}><strong>{feature.name}:</strong> {feature.description}</p>)}
              </div>
            )}
          </section>

          {successRecord ? (
            <div className="subscription-selection-success" role="status">
              <CheckCircle2 size={22} />
              <div>
                <strong>Subscription selection confirmed</strong>
                <span>{successRecord.plan} · {successRecord.employeeCount} employees · {formatCurrency(successRecord.amount)} · Pending payment verification.</span>
                <small>No payment was processed and access remains inactive until payment is verified.</small>
              </div>
            </div>
          ) : (
            <form className="subscription-selection-form" onSubmit={reviewSelection}>
              <h3>Select billing and employee count</h3>
              {error && <div className="subscription-plan-alert" role="alert"><CircleAlert size={16} />{error}</div>}
              <div className="subscription-selection-controls">
                <label className="flow-field">
                  Billing period
                  <select value={billingPeriod} onChange={(event) => {
                    setBillingPeriod(event.target.value);
                    setReviewing(false);
                    setError("");
                  }}>
                    <option value="Monthly">Monthly</option>
                    <option value="Yearly">Yearly</option>
                  </select>
                </label>
                <label className="flow-field">
                  Employee count
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={employeeCount}
                    onChange={(event) => {
                      setEmployeeCount(event.target.value);
                      setReviewing(false);
                      setError("");
                    }}
                    placeholder="Enter organization employee count"
                  />
                </label>
              </div>
              <div className="subscription-selection-total">
                <span>
                  {billingPeriod} subscription
                  <small>
                    {validEmployeeCount && validRate
                      ? `${parsedEmployeeCount.toLocaleString("en-IN")} employees × ${formatCurrency(rate)} per employee`
                      : `Per employee: ${validRate ? formatCurrency(rate) : "price not configured"}`}
                  </small>
                </span>
                <strong>{total === null ? "—" : formatCurrency(total)}</strong>
              </div>
              {reviewing ? (
                <div className="subscription-selection-review">
                  <div>
                    <strong>Review before confirming</strong>
                    <span>{tenant?.name || "Organization"} · {selectedPlan.name} · {billingPeriod} · {parsedEmployeeCount} employees</span>
                    <span>{formatCurrency(rate)} / employee · Total {formatCurrency(total)}</span>
                    <span>{selectedPlan.selectedDashboardIds?.length || 0} dashboards and their saved modules will be requested.</span>
                  </div>
                  <div className="subscription-review-actions">
                    <button type="button" className="module-button secondary" onClick={() => setReviewing(false)}>Edit selection</button>
                    <button type="button" className="flow-primary" onClick={confirmSelection} disabled={isSubmitting}>
                      {isSubmitting ? "Saving…" : "Confirm selection"}
                    </button>
                  </div>
                  <p className="flow-disclaimer">Confirmation creates a pending subscription record only. Payment must be verified separately before access is activated.</p>
                </div>
              ) : (
                <button type="submit" className="flow-primary">Review subscription selection</button>
              )}
            </form>
          )}
        </section>
      )}

      {!tenant && (
        <div className="subscription-tenant-notice">
          <CircleAlert size={15} />
          <span>
            This Admin account is not linked to a saved organization. You can review plans, but confirming a selection requires the existing company license flow.
          </span>
          <button
            type="button"
            className="plan-select"
            onClick={() => navigate(`/admin/organization/company-license${selectedPlan ? `?plan=${encodeURIComponent(selectedPlan.name)}` : ""}`)}
          >
            Continue with company license <ArrowUpRight size={14} />
          </button>
        </div>
      )}
    </main>
  );
}

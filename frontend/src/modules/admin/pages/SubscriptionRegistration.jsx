import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Building2, CheckCircle2 } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { apiClient, getStoredToken } from "../../../api/index.js";
import { PLAN_STORAGE_KEY, readPlanRecords } from "../../super-admin/utils/planCatalog";
import { createPendingSubscriptionRecord } from "../../super-admin/utils/subscriptionRecords";
import { FLOW_KEY } from "./CompanyLicense";
import "../style/SubscriptionFlow.css";

const formatCurrency = (amount) => `₹${Number(amount || 0).toLocaleString("en-IN")}`;
const initialForm = { company: "", contactPerson: "", email: "", phone: "", address: "", employees: "", plan: "Starter", billing: "Annual" };

function readFlow() { try { return JSON.parse(sessionStorage.getItem(FLOW_KEY) || "{}"); } catch { return {}; } }

export default function SubscriptionRegistration() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const availablePlans = readPlanRecords().filter((plan) => plan.status === "Active");
  const plans = availablePlans.map((plan) => plan.name);
  const saved = readFlow();
  const flow = location.state || saved;
  const requestedPlan = flow.plan || searchParams.get("plan");
  const initialPlan = plans.includes(requestedPlan) ? requestedPlan : plans[0] || "";
  const [form, setForm] = useState({ ...initialForm, plan: initialPlan, company: flow.validatedLicense?.license?.company || "" });
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [submissionError, setSubmissionError] = useState("");
  const employeeCount = Math.max(0, Number(form.employees) || 0);
  const selectedPlan = availablePlans.find((plan) => plan.name === form.plan);
  const rate = selectedPlan
    ? Number(form.billing === "Annual" ? selectedPlan.annualPrice : selectedPlan.price) || 0
    : 0;
  const amount = useMemo(() => employeeCount * rate, [employeeCount, rate]);

  useEffect(() => {
    if (!flow.validatedLicense) {
      navigate(`/admin/organization/company-license?plan=${encodeURIComponent(initialPlan)}`, { replace: true });
    }
  }, [flow.validatedLicense, initialPlan, navigate]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token || token.startsWith("hrms-test-only:")) return undefined;
    apiClient.get("/v1/platform/plans").then((res) => {
      if (Array.isArray(res?.data) && res.data.length) {
        localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(res.data));
      }
    }).catch(() => {});
    return undefined;
  }, []);

  const update = (event) => setForm((previous) => ({ ...previous, [event.target.name]: event.target.value }));
  const validate = () => {
    const next = {};
    if (!form.company.trim()) next.company = "Company / Organization Name is required.";
    if (!form.contactPerson.trim()) next.contactPerson = "Contact Person Name is required.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = "Enter a valid business email.";
    if (!/^[0-9+()\-\s]{10,15}$/.test(form.phone.trim())) next.phone = "Enter a valid mobile number.";
    if (!form.address.trim()) next.address = "Company Address is required.";
    if (!Number.isInteger(Number(form.employees)) || Number(form.employees) < 1) next.employees = "Enter a positive whole number of employees.";
    if (!plans.includes(form.plan)) next.plan = "Select a valid subscription plan.";
    if (!["Annual", "Monthly"].includes(form.billing)) next.billing = "Select a billing cycle.";
    return next;
  };
  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSubmissionError("");
    const sourceRequestId = `REQ-${Date.now()}`;
    try {
      const token = getStoredToken();
      if (token && !token.startsWith("hrms-test-only:")) {
        await apiClient.post("/v1/platform/subscription-requests", {
          company: form.company.trim(),
          contactPerson: form.contactPerson.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
          employees: employeeCount,
          plan: form.plan,
          billing: form.billing,
          perEmployeeRate: rate,
          amount,
          licenseKey: flow.licenseKey || null,
          licenseTenantId: flow.validatedLicense?.license?.tenantId || null,
        });
      }
      createPendingSubscriptionRecord({
        tenantId: flow.validatedLicense?.license?.tenantId,
        planId: selectedPlan?.id,
        planName: form.plan,
        billing: form.billing,
        employeeCount,
        sourceRequestId,
        requestDetails: {
          contactPerson: form.contactPerson,
          email: form.email,
          phone: form.phone,
          address: form.address,
        },
      });
      setSubmitted(true);
    } catch (error) {
      console.error("Unable to create the pending subscription record.", error);
      setSubmissionError(error.message || "Unable to submit the subscription request.");
    }
  };

  if (submitted) return <main className="module-page subscription-flow-page"><section className="license-card success-flow-card"><CheckCircle2 size={54} /><h1>Request submitted</h1><p>A pending subscription record for the {form.plan} plan has been created.</p><div className="success-summary"><span>Organization</span><strong>{form.company}</strong><span>Subscription amount</span><strong>{formatCurrency(amount)}</strong><span>Billing cycle</span><strong>{form.billing}</strong></div><p className="flow-disclaimer">Paid access remains disabled until an administrator verifies payment. This form does not process a payment.</p><button type="button" className="flow-primary" onClick={() => navigate("/admin/organization")}>Return to Organization Profile</button></section></main>;
  if (!flow.validatedLicense) return null;

  return <main className="module-page subscription-flow-page registration-flow-page"><section className="registration-card">
    <button type="button" className="flow-back" onClick={() => navigate(`/admin/organization/company-license?plan=${encodeURIComponent(form.plan)}`, { state: { plan: form.plan } })}><ArrowLeft size={14} /> Back to license</button>
    <div className="registration-heading"><span className="flow-heading-icon"><Building2 size={21} /></span><span className="flow-eyebrow">HRMS subscription registration</span><h1>Get Started With HRMS</h1><p>Enter your organization details to request a subscription.</p></div>
    <div className="validated-license"><CheckCircle2 size={15} /> License validated for <strong>{flow.validatedLicense.license.company}</strong></div>
    <div className="selected-plan"><div><span>Selected Subscription Plan</span><strong>{form.plan}</strong><small>{formatCurrency(rate)} per employee / {form.billing.toLowerCase()}</small></div><strong>{formatCurrency(amount)}<small> / {form.billing.toLowerCase()}</small></strong></div>
    <form onSubmit={submit} noValidate>{submissionError && <p className="field-error" role="alert">{submissionError}</p>}<div className="registration-grid">
      <Field name="company" label="Company / Organization Name" value={form.company} onChange={update} error={errors.company} />
      <Field name="contactPerson" label="Contact Person Name" value={form.contactPerson} onChange={update} error={errors.contactPerson} />
      <Field name="email" label="Business Email" type="email" value={form.email} onChange={update} error={errors.email} />
      <Field name="phone" label="Mobile Number" type="tel" value={form.phone} onChange={update} error={errors.phone} />
      <Field name="address" label="Company Address" value={form.address} onChange={update} error={errors.address} textarea full />
      <Field name="employees" label="Number of Employees" type="number" min="1" value={form.employees} onChange={update} error={errors.employees} />
      <Field name="plan" label="Subscription Plan" value={form.plan} onChange={update} error={errors.plan} select options={plans} />
      <Field name="billing" label="Billing Cycle" value={form.billing} onChange={update} error={errors.billing} select options={["Annual", "Monthly"]} full />
    </div><div className="registration-total"><span>Subscription Amount<small>{employeeCount > 0 ? `${employeeCount.toLocaleString("en-IN")} employees × ${formatCurrency(rate)} per employee` : "Enter employee count to calculate"}</small></span><strong>{formatCurrency(amount)}</strong></div><button type="submit" className="flow-primary">Submit Subscription Request</button>    <p className="flow-disclaimer">Submitting creates a pending subscription record. It does not activate paid access or process a payment.</p></form>
  </section></main>;
}

function Field({ name, label, value, onChange, error, type = "text", min, textarea, select, options = [], full }) { return <label className={`flow-field${full ? " field-full" : ""}`}>{label} *{textarea ? <textarea name={name} value={value} onChange={onChange} placeholder={`Enter ${label.toLowerCase()}`} rows="3" /> : select ? <select name={name} value={value} onChange={onChange}>{options.map((option) => <option key={option}>{option}</option>)}</select> : <input name={name} type={type} min={min} value={value} onChange={onChange} placeholder={`Enter ${label.toLowerCase()}`} />}{error && <small className="field-error">{error}</small>}</label>; }

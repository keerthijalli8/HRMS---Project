import { useState } from "react";
import { ArrowLeft, Building2 } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { apiClient, getStoredToken } from "../../../api/index.js";
import { readLicenseRecords, readTenantRecords, validateLicenseKey } from "../../super-admin/utils/licenseKeys";
import "../style/SubscriptionFlow.css";

const FLOW_KEY = "hrms.admin.subscription-flow";

function readFlow() {
  try { return JSON.parse(sessionStorage.getItem(FLOW_KEY) || "{}"); } catch { return {}; }
}

export default function CompanyLicense() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const saved = readFlow();
  const plan = location.state?.plan || searchParams.get("plan") || saved.plan || "Starter";
  const [licenseInput, setLicenseInput] = useState(saved.licenseKey || "");
  const [error, setError] = useState("");

  const validate = async (event) => {
    event.preventDefault();
    const token = getStoredToken();
    let result;
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        result = await apiClient.post("/v1/platform/validate-license", {
          licenseKey: licenseInput.trim().toUpperCase(),
        });
      } catch (err) {
        result = { valid: false, message: err?.message || "License validation failed." };
      }
    } else {
      result = validateLicenseKey(licenseInput, readLicenseRecords(), readTenantRecords());
    }
    if (!result?.valid) {
      setError(result?.message || "Invalid license key.");
      return;
    }
    const flow = { plan, licenseKey: licenseInput.trim().toUpperCase(), validatedLicense: result };
    sessionStorage.setItem(FLOW_KEY, JSON.stringify(flow));
    navigate(`/admin/organization/subscription-registration?plan=${encodeURIComponent(plan)}`, {
      state: flow,
    });
  };

  return (
    <main className="module-page subscription-flow-page license-flow-page">
      <section className="license-card">
        <button type="button" className="flow-back" onClick={() => navigate("/admin/organization/subscription-plans")}>
          <ArrowLeft size={15} /> Back
        </button>
        <div className="license-heading">
          <span className="flow-heading-icon"><Building2 size={25} /></span>
          <span className="flow-eyebrow">Company registration</span>
          <h1>Enter your company license</h1>
          <p>A valid company license is required to continue registration.</p>
        </div>
        <form onSubmit={validate}>
          <label className="flow-field">
            Company license key
            <input autoComplete="off" value={licenseInput} onChange={(event) => { setLicenseInput(event.target.value); setError(""); }} placeholder="TMHR-XXXX-XXXX-XXXX" required />
          </label>
          {error && <p className="flow-error" role="alert">{error}</p>}
          <button type="submit" className="flow-primary">Validate license</button>
        </form>
        <p className="flow-disclaimer">This demo validates licenses in browser storage only. Production access must be validated by a secure backend.</p>
      </section>
    </main>
  );
}

export { FLOW_KEY };

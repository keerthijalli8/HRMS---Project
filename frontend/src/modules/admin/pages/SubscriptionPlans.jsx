import { ArrowLeft, ArrowUpRight, Check, CreditCard } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { readPlanRecords } from "../../super-admin/utils/planCatalog";
import { PLAN_PRICING } from "../../super-admin/utils/planPricing";
import "../style/SubscriptionFlow.css";

const formatCurrency = (amount) => `₹${Number(amount || 0).toLocaleString("en-IN")}`;

export default function SubscriptionPlans() {
  const navigate = useNavigate();
  const plans = readPlanRecords().filter((plan) => PLAN_PRICING[plan.name]);

  const selectPlan = (plan) => {
    navigate(`/admin/organization/company-license?plan=${encodeURIComponent(plan.name)}`, {
      state: { plan: plan.name },
    });
  };

  return (
    <main className="module-page subscription-flow-page">
      <button type="button" className="flow-back" onClick={() => navigate("/admin/organization")}>
        <ArrowLeft size={15} /> Back to Organization Profile
      </button>
      <header className="flow-page-heading">
        <div>
          <span className="flow-eyebrow">Organization management</span>
          <h1>Available Subscription Plans</h1>
          <p>Per-employee pricing. Total cost depends on the organization’s employee count.</p>
        </div>
        <span className="flow-heading-icon"><CreditCard size={22} /></span>
      </header>

      <section className="plan-grid" aria-label="Available subscription plans">
        {plans.map((plan) => {
          const pricing = PLAN_PRICING[plan.name];
          return (
            <article className={`plan-card plan-${plan.name.toLowerCase()}`} key={plan.name}>
              <div className="plan-card-heading"><h2>{plan.name}</h2><span>Per employee</span></div>
              <div className="plan-price"><strong>{formatCurrency(pricing.monthly)}</strong><span>/ employee / month</span></div>
              <p className="plan-annual">{formatCurrency(pricing.annual)} / employee / year</p>
              <div className="plan-divider" />
              <ul className="plan-features">
                {plan.features.map((feature) => <li key={feature}><Check size={15} />{feature}</li>)}
              </ul>
              <div className="plan-divider" />
              <p className="plan-assigned">Available for your organization</p>
              <button type="button" className="plan-select" onClick={() => selectPlan(plan)}>
                Select plan <ArrowUpRight size={15} />
              </button>
            </article>
          );
        })}
      </section>
    </main>
  );
}

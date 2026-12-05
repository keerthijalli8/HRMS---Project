import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  PLAN_CATALOG_UPDATED_EVENT,
  PLAN_STORAGE_KEY,
  readPlanRecords,
} from "../../utils/planCatalog";
import {
  activateSubscriptionAfterVerifiedPayment,
  getSubscriptionKpiCounts,
  readSubscriptionRecords,
  saveSubscriptionRecords,
  SUBSCRIPTION_RECORDS_UPDATED_EVENT,
  SUBSCRIPTION_STORAGE_KEY,
} from "../../utils/subscriptionRecords";
import {
  CreditCard,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Search,
  Filter,
  Eye,
  Pencil,
  RefreshCw,
  X,
  History,
  Ban,
  CalendarDays,
  Download,
  Users,
  Building2,
} from "lucide-react";
import { notifySaveSuccess } from "../../utils/saveNavigation";
import "./SubscriptionDetails.css";
import { downloadAuthorizedCsv } from "../../utils/digitalSignature";

const EXPIRING_DAYS = 7;

const getAmount = (planName, billing, employeeCount, availablePlans, planId) => {
  const plan = availablePlans.find((item) =>
    (planId != null && String(item.id) === String(planId)) || item.name === planName
  );
  if (!plan) return 0;

  const rate = billing === "Annual" ? plan.annualPrice : plan.price;

  return rate * Math.max(0, Number(employeeCount) || 0);
};

const getToday = () => {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

const addDays = (dateString, days) => {
  const date = new Date(`${dateString}T12:00:00`);
  date.setDate(date.getDate() + days);

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

const formatCurrency = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);

const formatDate = (date) => {
  if (!date) return "-";

  return new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const csvEscape = (value) => {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
};

const readInitialSubscriptionState = () => {
  try {
    return { records: readSubscriptionRecords(), error: "" };
  } catch (error) {
    console.error("Unable to load subscription records.", error);
    return {
      records: [],
      error: "Subscription records could not be loaded from browser storage.",
    };
  }
};

export default function SubscriptionDetails() {
  const [searchParams] = useSearchParams();
  const requestedStatus = searchParams.get("status");
  const requestedPlan = searchParams.get("plan");
  const requestedBilling = searchParams.get("billing");
  const requestedSearch = searchParams.get("search") || "";
  const requestedFocus = searchParams.get("focus");
  const [plans, setPlans] = useState(readPlanRecords);
  const initialStatus = ["active", "pending", "trial", "expired", "cancelled", "suspended"].includes(
    requestedStatus?.toLowerCase()
  )
    ? requestedStatus[0].toUpperCase() + requestedStatus.slice(1)
    : "All";
  const initialPlan = plans.some((plan) => plan.name === requestedPlan)
    ? requestedPlan
    : "All";
  const initialBilling = ["Monthly", "Annual"].find(
    (billing) => billing.toLowerCase() === requestedBilling?.toLowerCase()
  ) || "All";
  const [initialSubscriptionState] = useState(readInitialSubscriptionState);
  const [subscriptions, setSubscriptions] = useState(initialSubscriptionState.records);
  const [storageError, setStorageError] = useState(initialSubscriptionState.error);

  const [search, setSearch] = useState(requestedSearch);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [planFilter, setPlanFilter] = useState(initialPlan);
  const [billingFilter, setBillingFilter] = useState(initialBilling);
  const [activeTab, setActiveTab] = useState(requestedFocus === "expiring" ? "Expiring" : "Overview");

  const [selected, setSelected] = useState(null);
  const [modal, setModal] = useState("");
  const [form, setForm] = useState({});
  const [cancelReason, setCancelReason] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentVerified, setPaymentVerified] = useState(false);

  const persistSubscriptions = (nextSubscriptions) => {
    try {
      saveSubscriptionRecords(nextSubscriptions);
      setSubscriptions(nextSubscriptions);
      setStorageError("");
      return true;
    } catch (error) {
      console.error("Unable to save subscription records.", error);
      setStorageError(error.message || "Subscription records could not be saved.");
      return false;
    }
  };

  useEffect(() => {
    const refreshPlans = () => setPlans(readPlanRecords());
    const refreshStoredPlans = (event) => {
      if (event.key === PLAN_STORAGE_KEY) refreshPlans();
    };

    const refreshSubscriptions = () => {
      try {
        setSubscriptions(readSubscriptionRecords());
        setStorageError("");
      } catch (error) {
        console.error("Unable to refresh subscription records.", error);
        setStorageError("Subscription records could not be loaded from browser storage.");
      }
    };
    const refreshStoredSubscriptions = (event) => {
      if (event.key === SUBSCRIPTION_STORAGE_KEY) refreshSubscriptions();
    };

    window.addEventListener(PLAN_CATALOG_UPDATED_EVENT, refreshPlans);
    window.addEventListener("storage", refreshStoredPlans);
    window.addEventListener(SUBSCRIPTION_RECORDS_UPDATED_EVENT, refreshSubscriptions);
    window.addEventListener("storage", refreshStoredSubscriptions);
    return () => {
      window.removeEventListener(PLAN_CATALOG_UPDATED_EVENT, refreshPlans);
      window.removeEventListener("storage", refreshStoredPlans);
      window.removeEventListener(SUBSCRIPTION_RECORDS_UPDATED_EVENT, refreshSubscriptions);
      window.removeEventListener("storage", refreshStoredSubscriptions);
    };
  }, []);

  useEffect(() => {
    setSubscriptions((previous) =>
      previous.map((item) => ({
        ...item,
        amount: getAmount(item.plan, item.billing, item.employeeCount, plans, item.planId),
      }))
    );
  }, [plans]);

  useEffect(() => {
    const status = searchParams.get("status")?.toLowerCase();
    const plan = searchParams.get("plan");
    const billing = searchParams.get("billing");

    setStatusFilter(
      ["active", "pending", "trial", "expired", "cancelled", "suspended"].includes(status)
        ? status[0].toUpperCase() + status.slice(1)
        : "All"
    );
    setPlanFilter(plans.some((item) => item.name === plan) ? plan : "All");
    setBillingFilter(
      ["Monthly", "Annual"].find(
        (item) => item.toLowerCase() === billing?.toLowerCase()
      ) || "All"
    );
    setActiveTab(requestedFocus === "expiring" ? "Expiring" : "Overview");
    setSearch(searchParams.get("search") || "");
  }, [searchParams, requestedFocus, plans]);

  const today = getToday();
  const expiringLimit = addDays(today, EXPIRING_DAYS);
  const subscriptionCounts = getSubscriptionKpiCounts(
    subscriptions,
    today,
    expiringLimit
  );

  const stats = [
    {
      label: "Total Subscriptions",
      value: subscriptionCounts.total,
      icon: CreditCard,
      color: "purple",
      filter: "All",
    },
    {
      label: "Active Subscriptions",
      value: subscriptionCounts.active,
      icon: CheckCircle2,
      color: "mint",
      filter: "Active",
    },
    {
      label: "Expiring Soon",
      value: subscriptionCounts.expiringSoon,
      icon: Clock,
      color: "orange",
      filter: "Expiring",
    },
    {
      label: "Pending Payments",
      value: subscriptionCounts.pendingPayments,
      icon: AlertTriangle,
      color: "red",
      filter: "Pending",
    },
    {
      label: "Cancelled",
      value: subscriptionCounts.cancelled,
      icon: XCircle,
      color: "red",
      filter: "Cancelled",
    },
  ];

  const pillItems = [
    {
      label: "Overview",
      value: "Overview",
      count: subscriptions.length,
      icon: Building2,
    },
    {
      label: "Monthly Billing",
      value: "Monthly Billing",
      count: subscriptions.filter((item) => item.billing === "Monthly").length,
      icon: CalendarDays,
    },
    {
      label: "Annual Billing",
      value: "Annual Billing",
      count: subscriptions.filter((item) => item.billing === "Annual").length,
      icon: CalendarDays,
    },
  ];

  const filteredSubscriptions = useMemo(() => {
    return subscriptions.filter((subscription) => {
      const query = search.toLowerCase().trim();

      const matchesSearch = [
        subscription.id,
        subscription.organization,
        subscription.orgId,
        subscription.plan,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query);

      const matchesStatus =
        statusFilter === "All" || subscription.status === statusFilter;

      const matchesPlan =
        planFilter === "All" || subscription.plan === planFilter;
      const matchesBilling =
        billingFilter === "All" || subscription.billing === billingFilter;

      let matchesPill = true;

      switch (activeTab) {
        case "Monthly Billing":
          matchesPill = subscription.billing === "Monthly";
          break;
        case "Annual Billing":
          matchesPill = subscription.billing === "Annual";
          break;
        case "Overview":
        default:
          matchesPill = true;
      }

      let matchesKpi = true;

      switch (activeTab) {
        case "Active":
          matchesKpi = subscription.status === "Active";
          break;
        case "Expiring":
          matchesKpi =
            subscription.status === "Active" &&
            subscription.renewalDate >= today &&
            subscription.renewalDate <= expiringLimit;
          break;
        case "Pending":
          matchesKpi =
            subscription.payment === "Pending" ||
            subscription.payment === "Overdue";
          break;
        case "Cancelled":
          matchesKpi = subscription.status === "Cancelled";
          break;
        default:
          matchesKpi = true;
      }

      return (
        matchesSearch &&
        matchesStatus &&
        matchesPlan &&
        matchesBilling &&
        matchesPill &&
        matchesKpi
      );
    });
  }, [
    subscriptions,
    search,
    statusFilter,
    planFilter,
    billingFilter,
    activeTab,
    today,
    expiringLimit,
  ]);

  const selectPill = (value) => {
    setActiveTab(value);
    setStatusFilter("All");
    setPlanFilter("All");
    setBillingFilter("All");
    setSearch("");
  };

  const selectKpi = (filter) => {
    setActiveTab(filter);
    setStatusFilter("All");
    setPlanFilter("All");
    setBillingFilter("All");
    setSearch("");
  };

  const resetFilters = () => {
    setActiveTab("Overview");
    setStatusFilter("All");
    setPlanFilter("All");
    setBillingFilter("All");
    setSearch("");
  };

  const openEdit = (subscription) => {
    setSelected(subscription);
    setForm({
      billing: subscription.billing,
      employeeCount: subscription.employeeCount,
      renewalDate: subscription.renewalDate,
      payment: subscription.payment,
    });
    setModal("edit");
  };

  const updateForm = (name, value) => {
    setForm((previous) => ({ ...previous, [name]: value }));
  };

  const formAmount = getAmount(
    selected?.plan,
    form.billing,
    form.employeeCount,
    plans,
    selected?.planId
  );

  const saveEdit = (event) => {
    event.preventDefault();

    const updated = {
      ...selected,
      ...form,
      employeeCount: Number(form.employeeCount),
      amount: getAmount(selected.plan, form.billing, form.employeeCount, plans, selected.planId),
      history: [
        ...(selected.history || []),
        {
          date: today,
          action: "Subscription details updated",
          details: `Billing: ${form.billing}, Employees: ${form.employeeCount}`,
        },
      ],
    };

    const nextSubscriptions = subscriptions.map((item) =>
      item.id === selected.id ? updated : item
    );
    if (!persistSubscriptions(nextSubscriptions)) return;
    setSelected(updated);
    setModal("details");
    notifySaveSuccess("Subscription details updated successfully.");
  };

  const renewSubscription = (subscription) => {
    const updated = {
      ...subscription,
      payment: "Pending",
      renewalRequestedAt: today,
      amount: getAmount(
        subscription.plan,
        subscription.billing,
        subscription.employeeCount,
        plans,
        subscription.planId
      ),
      history: [
        ...(subscription.history || []),
        {
          date: today,
          action: "Subscription renewal requested",
          details: "Awaiting verified payment before extending the subscription.",
        },
      ],
    };

    const nextSubscriptions = subscriptions.map((item) =>
      item.id === subscription.id ? updated : item
    );
    if (!persistSubscriptions(nextSubscriptions)) return;
    setSelected(updated);
    setModal("details");
  };

  const cancelSubscription = (event) => {
    event.preventDefault();
    if (!cancelReason.trim()) return;

    const updated = {
      ...selected,
      status: "Cancelled",
      cancellationDate: today,
      cancellationReason: cancelReason.trim(),
      history: [
        ...(selected.history || []),
        {
          date: today,
          action: "Subscription cancelled",
          details: cancelReason.trim(),
        },
      ],
    };

    const nextSubscriptions = subscriptions.map((item) =>
      item.id === selected.id ? updated : item
    );
    if (!persistSubscriptions(nextSubscriptions)) return;
    setSelected(updated);
    setCancelReason("");
    setModal("details");
  };

  const verifyPaymentAndActivate = (event) => {
    event.preventDefault();
    if (!paymentVerified || !paymentReference.trim()) {
      setStorageError("Confirm independently verified payment and enter its reference.");
      return;
    }

    try {
      const updated = activateSubscriptionAfterVerifiedPayment(selected.id, {
        verified: true,
        transactionId: paymentReference.trim(),
      });
      setSubscriptions(readSubscriptionRecords());
      setSelected(updated);
      setPaymentReference("");
      setPaymentVerified(false);
      setStorageError("");
      setModal("details");
      notifySaveSuccess("Verified payment recorded and subscription activated.");
    } catch (error) {
      console.error("Unable to activate the subscription after payment verification.", error);
      setStorageError(error.message || "Subscription activation could not be completed.");
    }
  };

  const closeModal = () => {
    setModal("");
    setSelected(null);
    setForm({});
    setCancelReason("");
    setPaymentReference("");
    setPaymentVerified(false);
  };

  const getStatusClass = (status) =>
    status.toLowerCase().replace(/\s+/g, "-");

  const downloadCsv = () => {
    const headers = [
      "Subscription ID",
      "Organization",
      "Plan",
      "Billing Cycle",
      "Amount",
      "Start Date",
      "Renewal Date",
      "Payment Status",
      "Subscription Status",
    ];

    const rows = filteredSubscriptions.map((item) => [
      item.id,
      item.organization,
      item.plan,
      item.billing,
      item.amount,
      item.startDate,
      item.renewalDate,
      item.payment,
      item.status,
    ]);

    const csvContent = [
      headers.map(csvEscape).join(","),
      ...rows.map((row) => row.map(csvEscape).join(",")),
    ].join("\r\n");

    return downloadAuthorizedCsv("subscription-register.csv", csvContent);
  };

  return (
    <div className="subscription-page">
      <div className="subscription-page-heading">
        <div>
          <p>
            Review organization subscriptions, billing, renewals, and payment status.
          </p>
        </div>
      </div>
      {storageError && (
        <p className="subscription-storage-error" role="alert">{storageError}</p>
      )}

      {/* Small pill KPI navigation */}
      <div className="subscription-pill-nav">
        {pillItems.map((pill) => {
          const Icon = pill.icon;

          return (
            <button
              type="button"
              key={pill.value}
              className={`subscription-pill sa-pill-kpi ${
                activeTab === pill.value ? "active" : ""
              }`}
              onClick={() => selectPill(pill.value)}
            >
              <Icon size={15} />
              {pill.label}
              <small>{pill.count}</small>
            </button>
          );
        })}
      </div>

      {/* Main KPI cards */}
      <div className="subscription-stats-grid sa-main-kpi-grid">
        {stats.map((item) => {
          const Icon = item.icon;

          return (
            <button
              type="button"
              key={item.label}
              className={`subscription-stat-card sa-main-kpi-card ${
                activeTab === item.filter ? "selected" : ""
              }`}
              onClick={() => selectKpi(item.filter)}
            >
              <div className="sa-kpi-heading subscription-stat-heading">
                <span>{item.label}</span>
                <div className={`subscription-stat-icon ${item.color}`}>
                  <Icon size={18} />
                </div>
              </div>
              <h2>{item.value}</h2>
            </button>
          );
        })}
      </div>

      {/* Subscription register */}
      <section className="subscription-section">
        <div className="subscription-section-heading">
          <div>
            <h2>Subscription Register</h2>
            <p>View and manage organization subscription records.</p>
          </div>

          <span className="subscription-record-count">
            {filteredSubscriptions.length} Records
          </span>
        </div>

        <div className="subscription-toolbar">
          <div className="subscription-search">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search organization, subscription ID or plan..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div className="subscription-select">
            <Filter size={16} />
            <select
              value={planFilter}
              onChange={(event) => setPlanFilter(event.target.value)}
            >
              <option value="All">All Plans</option>
              {plans.map((plan) => (
                <option key={plan.name} value={plan.name}>
                  {plan.name}
                </option>
              ))}
            </select>
          </div>

          <div className="subscription-select">
            <select
              aria-label="Filter by billing type"
              value={billingFilter}
              onChange={(event) => setBillingFilter(event.target.value)}
            >
              <option value="All">All Billing</option>
              <option value="Monthly">Monthly</option>
              <option value="Annual">Annual</option>
            </select>
          </div>

          <div className="subscription-select">
            <select
              aria-label="Filter by subscription status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Pending">Pending</option>
              <option value="Trial">Trial</option>
              <option value="Expired">Expired</option>
              <option value="Cancelled">Cancelled</option>
              <option value="Suspended">Suspended</option>
            </select>
          </div>

          <button
            type="button"
            className="subscription-csv-btn"
            onClick={resetFilters}
          >
            <X size={15} />
            Reset
          </button>

          <button
            type="button"
            className="subscription-csv-btn"
            onClick={downloadCsv}
            disabled={filteredSubscriptions.length === 0}
          >
            <Download size={16} />
            Download CSV
          </button>
        </div>

        {(search || statusFilter !== "All" || planFilter !== "All" ||
          billingFilter !== "All" || activeTab !== "Overview") && (
          <p className="subscription-active-filters" aria-live="polite">
            Active filters: {[
              search && `Search: ${search}`,
              statusFilter !== "All" && `Status: ${statusFilter}`,
              planFilter !== "All" && `Plan: ${planFilter}`,
              billingFilter !== "All" && `Billing: ${billingFilter}`,
              activeTab !== "Overview" && activeTab,
            ].filter(Boolean).join(" · ")}
          </p>
        )}

        <div className="subscription-table-wrap">
          <table className="subscription-table">
            <thead>
              <tr>
                <th>Subscription</th>
                <th>Organization</th>
                <th>Employees</th>
                <th>Current Plan</th>
                <th>Billing</th>
                <th>Amount</th>
                <th>Renewal Date</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredSubscriptions.map((subscription) => (
                <tr key={subscription.id}>
                  <td>
                    <strong>{subscription.id}</strong>
                    <small>{subscription.orgId}</small>
                  </td>

                  <td className="subscription-org-name">
                    {subscription.organization}
                  </td>

                  <td>{subscription.employeeCount.toLocaleString("en-IN")}</td>

                  <td>
                    <span
                      className={`subscription-plan-tag ${subscription.plan.toLowerCase()}`}
                    >
                      {subscription.plan}
                    </span>
                  </td>

                  <td>{subscription.billing}</td>
                  <td>{formatCurrency(subscription.amount)}</td>
                  <td>{formatDate(subscription.renewalDate)}</td>

                  <td>
                    <span
                      className={`subscription-status ${getStatusClass(
                        subscription.payment
                      )}`}
                    >
                      <span className="subscription-status-dot" />
                      {subscription.payment}
                    </span>
                  </td>

                  <td>
                    <span
                      className={`subscription-status ${getStatusClass(
                        subscription.status
                      )}`}
                    >
                      <span className="subscription-status-dot" />
                      {subscription.status}
                    </span>
                  </td>

                  <td>
                    <div className="subscription-actions">
                      <button
                        type="button"
                        title="View details"
                        onClick={() => {
                          setSelected(subscription);
                          setModal("details");
                        }}
                      >
                        <Eye size={16} />
                      </button>

                      <button
                        type="button"
                        title="Edit subscription"
                        onClick={() => openEdit(subscription)}
                      >
                        <Pencil size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredSubscriptions.length === 0 && (
                <tr>
                  <td colSpan="10" className="subscription-empty">
                    No subscriptions match your search or filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Subscription details modal */}
      {selected && modal === "details" && (
        <div className="subscription-overlay" onClick={closeModal}>
          <div
            className="subscription-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="subscription-modal-header">
              <div>
                <span>SUBSCRIPTION PROFILE</span>
                <h2>{selected.organization}</h2>
                <p>{selected.id} · {selected.orgId}</p>
              </div>
              <button type="button" onClick={closeModal} aria-label="Close">
                <X size={20} />
              </button>
            </div>

            <div className="subscription-detail-grid">
              <div><span>Current Plan</span><strong>{selected.plan}</strong></div>
              <div><span>Billing Cycle</span><strong>{selected.billing}</strong></div>
              <div><span>Number of Employees</span><strong>{selected.employeeCount}</strong></div>
              <div><span>Subscription Amount</span><strong>{formatCurrency(selected.amount)}</strong></div>
              <div><span>Subscription Status</span><strong>{selected.status}</strong></div>
              <div><span>Start Date</span><strong>{formatDate(selected.startDate)}</strong></div>
              <div><span>Renewal Date</span><strong>{formatDate(selected.renewalDate)}</strong></div>
              <div><span>Payment Status</span><strong>{selected.payment}</strong></div>
              {selected.cancellationDate && (
                <div><span>Cancellation Date</span><strong>{formatDate(selected.cancellationDate)}</strong></div>
              )}
              {selected.cancellationReason && (
                <div className="subscription-detail-full">
                  <span>Cancellation Reason</span>
                  <strong>{selected.cancellationReason}</strong>
                </div>
              )}
            </div>

            <div className="subscription-history">
              <h3><History size={16} /> Subscription History</h3>
              {selected.history?.length ? (
                selected.history.map((item, index) => (
                  <div
                    className="subscription-history-item"
                    key={`${item.date}-${index}`}
                  >
                    <span>{formatDate(item.date)}</span>
                    <strong>{item.action}</strong>
                    <small>{item.details}</small>
                  </div>
                ))
              ) : (
                <p>No history available.</p>
              )}
            </div>

            <div className="subscription-modal-actions">
              {selected.status !== "Cancelled" && (
                <>
                  {selected.status !== "Active" && (
                    <button
                      type="button"
                      className="subscription-btn primary"
                      onClick={() => {
                        setPaymentReference("");
                        setPaymentVerified(false);
                        setModal("payment");
                      }}
                    >
                      <CheckCircle2 size={15} /> Verify Payment &amp; Activate
                    </button>
                  )}
                  <button
                    type="button"
                    className="subscription-btn secondary"
                    onClick={() => openEdit(selected)}
                  >
                    <Pencil size={15} /> Edit
                  </button>
                  <button
                    type="button"
                    className="subscription-btn secondary"
                    onClick={() => renewSubscription(selected)}
                  >
                    <RefreshCw size={15} /> Request Renewal
                  </button>
                  <button
                    type="button"
                    className="subscription-btn danger"
                    onClick={() => setModal("cancel")}
                  >
                    <Ban size={15} /> Cancel
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit subscription modal */}
      {selected && modal === "edit" && (
        <div className="subscription-overlay" onClick={closeModal}>
          <div
            className="subscription-modal compact"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="subscription-modal-header">
              <div>
                <span>EDIT SUBSCRIPTION</span>
                <h2>{selected.organization}</h2>
              </div>
              <button type="button" onClick={closeModal} aria-label="Close">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={saveEdit} className="subscription-form">
              <label>
                Number of Employees
                <input
                  type="number"
                  min="1"
                  required
                  value={form.employeeCount}
                  onChange={(event) => updateForm("employeeCount", event.target.value)}
                />
              </label>

              <label>
                Billing Cycle
                <select
                  value={form.billing}
                  onChange={(event) => updateForm("billing", event.target.value)}
                >
                  <option value="Monthly">Monthly</option>
                  <option value="Annual">Annual</option>
                </select>
              </label>

              <label>
                Renewal Date
                <input
                  type="date"
                  value={form.renewalDate}
                  onChange={(event) => updateForm("renewalDate", event.target.value)}
                />
              </label>

              <label>
                Payment Status
                <select
                  value={form.payment}
                  onChange={(event) => updateForm("payment", event.target.value)}
                >
                  {selected.payment === "Paid" && <option value="Paid">Paid</option>}
                  <option value="Pending">Pending</option>
                  <option value="Overdue">Overdue</option>
                </select>
              </label>

              <div className="subscription-live-total">
                <span>Updated subscription amount</span>
                <strong>{formatCurrency(formAmount)}</strong>
              </div>

              <div className="subscription-modal-actions">
                <button type="button" className="subscription-btn secondary" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="subscription-btn primary">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selected && modal === "payment" && (
        <div className="subscription-overlay" onClick={closeModal}>
          <div
            className="subscription-modal compact"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="subscription-modal-header">
              <div>
                <span>VERIFY PAYMENT</span>
                <h2>{selected.organization}</h2>
              </div>
              <button type="button" onClick={closeModal} aria-label="Close">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={verifyPaymentAndActivate} className="subscription-form">
              <p className="subscription-cancel-warning">
                This does not process a payment. Confirm only after independently
                verifying the payment outside this application.
              </p>
              <label>
                Verified transaction reference
                <input
                  type="text"
                  value={paymentReference}
                  onChange={(event) => setPaymentReference(event.target.value)}
                  required
                />
              </label>
              <label className="subscription-payment-confirmation">
                <input
                  type="checkbox"
                  checked={paymentVerified}
                  onChange={(event) => setPaymentVerified(event.target.checked)}
                  required
                />
                I independently verified that this payment succeeded.
              </label>
              <div className="subscription-modal-actions">
                <button type="button" className="subscription-btn secondary" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="subscription-btn primary">
                  Activate Subscription
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel subscription modal */}
      {selected && modal === "cancel" && (
        <div className="subscription-overlay" onClick={closeModal}>
          <div
            className="subscription-modal compact"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="subscription-modal-header">
              <div>
                <span>CANCEL SUBSCRIPTION</span>
                <h2>{selected.organization}</h2>
              </div>
              <button type="button" onClick={closeModal} aria-label="Close">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={cancelSubscription} className="subscription-form">
              <p className="subscription-cancel-warning">
                Are you sure you want to cancel this subscription? The record
                will be marked as Cancelled.
              </p>

              <label>
                Cancellation Reason *
                <textarea
                  value={cancelReason}
                  onChange={(event) => setCancelReason(event.target.value)}
                  placeholder="Enter the reason for cancellation..."
                  required
                />
              </label>

              <div className="subscription-modal-actions">
                <button type="button" className="subscription-btn secondary" onClick={closeModal}>
                  Keep Subscription
                </button>
                <button type="submit" className="subscription-btn danger">
                  Confirm Cancellation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

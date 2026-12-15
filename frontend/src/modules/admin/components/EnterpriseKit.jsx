import { AlertTriangle, Inbox, RefreshCw, Search, X } from "lucide-react";
import { useToast } from "../../../context/ToastContext.jsx";

export function useAdminToast() {
  return useToast();
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <header className="ent-page-header">
      <div className="ent-page-header-copy">
        {eyebrow && <span className="ent-eyebrow">{eyebrow}</span>}
        {title && <h1>{title}</h1>}
        {description && <p>{description}</p>}
      </div>
      {actions ? <div className="ent-page-header-actions">{actions}</div> : null}
    </header>
  );
}

export function FilterBar({ children, actions, className = "" }) {
  return (
    <div className={`ent-filter-bar${className ? ` ${className}` : ""}`}>
      <div className="ent-filter-controls">{children}</div>
      {actions ? <div className="ent-filter-actions">{actions}</div> : null}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search...",
  ariaLabel = "Search records",
  className = "",
}) {
  return (
    <div className={`ent-search-input${className ? ` ${className}` : ""}`}>
      <Search size={15} className="ent-search-icon" aria-hidden="true" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
      />
      {value ? (
        <button
          type="button"
          className="ent-search-clear"
          onClick={() => onChange("")}
          aria-label="Clear search"
        >
          <X size={13} />
        </button>
      ) : null}
    </div>
  );
}

const BADGE_TONES = {
  active: "good",
  approved: "good",
  present: "good",
  paid: "good",
  processed: "good",
  finalized: "good",
  completed: "good",
  hired: "good",
  pending: "warn",
  draft: "warn",
  late: "warn",
  screening: "info",
  interview: "info",
  offer: "info",
  "on leave": "info",
  hybrid: "info",
  office: "navy",
  inactive: "neutral",
  rejected: "bad",
  absent: "bad",
  terminated: "bad",
  suspended: "bad",
  failed: "bad",
};

export function StatusBadge({ children, tone }) {
  const text = String(children ?? "");
  const resolvedTone = tone || BADGE_TONES[text.trim().toLowerCase()] || "neutral";
  return <span className={`ent-status-badge tone-${resolvedTone}`}>{children}</span>;
}

export function LoadingSkeleton({ rows = 4, variant = "list", height = 16 }) {
  if (variant === "cards") {
    return (
      <div className="ent-skeleton-cards" aria-busy="true" aria-label="Loading cards">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="ent-skeleton-card">
            <span className="ent-skel-line ent-skel-sm" />
            <span className="ent-skel-line ent-skel-lg" />
            <span className="ent-skel-line ent-skel-md" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="ent-skeleton-list" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="ent-skel-line" style={{ height }} />
      ))}
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title = "No data available",
  description = "Records will appear here once created in the system.",
  action,
}) {
  return (
    <div className="ent-empty-state">
      <span className="ent-empty-icon" aria-hidden="true">
        <Icon size={22} />
      </span>
      <strong>{title}</strong>
      <p>{description}</p>
      {action ? <div className="ent-empty-action">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "Unable to load data",
  message = "An error occurred while communicating with the server.",
  onRetry,
}) {
  return (
    <div className="ent-error-state" role="alert">
      <div className="ent-error-content">
        <AlertTriangle size={18} aria-hidden="true" />
        <div>
          <strong>{title}</strong>
          <p>{message}</p>
        </div>
      </div>
      {onRetry ? (
        <button type="button" className="ent-btn ent-btn-secondary" onClick={onRetry}>
          <RefreshCw size={14} />
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function ChartCard({
  title,
  subtitle,
  action,
  loading = false,
  error = "",
  empty = false,
  emptyTitle = "No chart data",
  emptyDescription = "No matching records found for the selected timeframe.",
  onRetry,
  children,
  className = "",
}) {
  return (
    <section className={`ent-chart-card${className ? ` ${className}` : ""}`}>
      <div className="ent-chart-header">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action ? <div className="ent-chart-actions">{action}</div> : null}
      </div>
      <div className="ent-chart-body">
        {loading ? (
          <LoadingSkeleton rows={4} height={24} />
        ) : error ? (
          <ErrorState title="Chart data unavailable" message={error} onRetry={onRetry} />
        ) : empty ? (
          <EmptyState title={emptyTitle} description={emptyDescription} />
        ) : (
          children
        )}
      </div>
    </section>
  );
}

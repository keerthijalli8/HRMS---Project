import React from 'react';
import { AlertCircle, Inbox, RefreshCw, ArrowUpRight, ArrowDownRight, Minus, X } from 'lucide-react';

export function HrPageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-5 py-4 shadow-sm">
      <div className="min-w-0">
        {eyebrow && (
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-600 mb-0.5">
            {eyebrow}
          </div>
        )}
        <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
          {title}
        </h2>
        {subtitle && (
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function HrLoadingSkeleton({ rows = 3, heightClass = 'h-6' }) {
  return (
    <div className="flex flex-col gap-2.5 animate-pulse" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className={`${heightClass} w-full rounded-lg bg-slate-100`} />
      ))}
    </div>
  );
}

export function HrEmptyState({ icon: CustomIcon, title = 'No records found', description = 'There is no data to display right now.', action }) {
  const IconComp = CustomIcon || Inbox;
  return (
    <div className="flex flex-col items-center justify-center text-center py-8 px-4">
      <div className="w-11 h-11 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 mb-3">
        <IconComp className="w-5 h-5" />
      </div>
      <div className="text-sm font-semibold text-slate-800">{title}</div>
      <p className="text-xs text-slate-500 max-w-sm mt-1">{description}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function HrErrorState({ title = 'Unable to load data', message, onRetry }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-rose-800">
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="text-xs font-bold text-rose-900">{title}</div>
          {message && <p className="text-xs text-rose-700 mt-0.5 break-words">{message}</p>}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-700 hover:bg-rose-100 text-xs font-semibold shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}

export function HrStatusBadge({ status }) {
  const normalized = String(status || 'Unknown').trim();
  const low = normalized.toLowerCase();
  let tone = 'bg-slate-100 text-slate-700 border-slate-200';
  if (['active', 'approved', 'present', 'verified', 'hired', 'completed', 'paid', 'offer accepted', 'clear', 'cleared'].includes(low)) {
    tone = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (['pending', 'probation', 'on probation', 'screening', 'interview', 'late', 'in progress', 'documents pending'].includes(low)) {
    tone = 'bg-amber-50 text-amber-700 border-amber-200';
  } else if (['rejected', 'inactive', 'absent', 'declined', 'expired', 'terminated', 'resigned', 'cancelled', 'overdue'].includes(low)) {
    tone = 'bg-rose-50 text-rose-700 border-rose-200';
  } else if (['open', 'offer', 'offer sent', 'offer generated', 'scheduled'].includes(low)) {
    tone = 'bg-blue-50 text-blue-700 border-blue-200';
  }

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${tone}`}>
      {normalized}
    </span>
  );
}

const TONE_ICON_STYLES = {
  blue: 'bg-blue-50 text-blue-600 border-blue-100',
  emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  amber: 'bg-amber-50 text-amber-600 border-amber-100',
  rose: 'bg-rose-50 text-rose-600 border-rose-100',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100',
};

export function HrStatCard({
  title,
  value,
  subtitle,
  icon: IconComp,
  tone = 'blue',
  delta = null,
  deltaLabel = 'vs prev period',
  loading = false,
  error = '',
  onClick,
}) {
  const clickable = typeof onClick === 'function';
  const iconTone = TONE_ICON_STYLES[tone] || TONE_ICON_STYLES.blue;

  const Wrapper = clickable ? 'button' : 'div';
  return (
    <Wrapper
      type={clickable ? 'button' : undefined}
      onClick={onClick}
      className={`w-full text-left bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2.5 transition-all min-w-0 ${
        clickable
          ? 'hover:border-blue-300 hover:shadow-md cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600'
          : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2 w-full">
        <span className="text-xs font-semibold text-slate-500 leading-snug">{title}</span>
        {IconComp && (
          <span className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${iconTone}`}>
            <IconComp className="w-4 h-4" />
          </span>
        )}
      </div>

      {loading ? (
        <div className="space-y-2 py-1">
          <div className="h-7 w-20 rounded bg-slate-100 animate-pulse" />
          <div className="h-3.5 w-28 rounded bg-slate-100 animate-pulse" />
        </div>
      ) : error ? (
        <div className="text-xs text-rose-600 font-medium py-1">Error loading metric</div>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
              {value}
            </span>
            {typeof delta === 'number' && !Number.isNaN(delta) && (
              <span
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold tabular-nums ${
                  delta > 0
                    ? 'bg-emerald-50 text-emerald-700'
                    : delta < 0
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {delta > 0 ? <ArrowUpRight className="w-3 h-3" /> : delta < 0 ? <ArrowDownRight className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
                {delta > 0 ? `+${delta}%` : `${delta}%`}
              </span>
            )}
          </div>
          {subtitle && (
            <div className="text-[11px] text-slate-500 truncate" title={typeof delta === 'number' ? `${subtitle} (${deltaLabel})` : subtitle}>
              {subtitle}
            </div>
          )}
        </>
      )}
    </Wrapper>
  );
}

export function HrChartCard({
  title,
  subtitle,
  action,
  loading = false,
  error = '',
  empty = false,
  emptyTitle = 'No data in selected range',
  emptyDescription = 'Records will populate automatically once transactions are recorded.',
  onRetry,
  className = '',
  children,
}) {
  return (
    <div className={`bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-sm flex flex-col gap-3 min-w-0 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900 truncate">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>

      {loading ? (
        <HrLoadingSkeleton rows={4} heightClass="h-10" />
      ) : error ? (
        <HrErrorState message={error} onRetry={onRetry} />
      ) : empty ? (
        <HrEmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className="w-full min-w-0">{children}</div>
      )}
    </div>
  );
}

export function HrSectionCard({ title, subtitle, count, action, children, className = '' }) {
  return (
    <section className={`bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col min-w-0 overflow-hidden ${className}`}>
      <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 truncate">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          {typeof count === 'number' && (
            <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-2 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 tabular-nums">
              {count}
            </span>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="p-4 sm:p-5 flex-1 min-w-0">{children}</div>
    </section>
  );
}

export function HrConfirmModal({
  isOpen,
  title,
  description,
  confirmLabel = 'Confirm',
  confirmTone = 'danger',
  loading = false,
  children,
  onConfirm,
  onClose,
}) {
  if (!isOpen) return null;
  const confirmCls =
    confirmTone === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : 'bg-blue-600 hover:bg-blue-700 text-white';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          {description && <p className="text-xs text-slate-600 leading-relaxed">{description}</p>}
          {children}
        </div>
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-60 ${confirmCls}`}
          >
            {loading ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

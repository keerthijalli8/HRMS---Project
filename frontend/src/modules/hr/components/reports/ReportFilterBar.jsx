import React from "react";
import { Icon } from "../Icon.jsx";
import {
  DEPARTMENTS,
  EMPLOYMENT_STATUSES
} from "../../data/reportsData.js";

const fieldClass =
  "w-full h-10 min-w-0 rounded-lg border border-line bg-surface2 px-3 text-xs text-ink outline-none focus:border-accent";

const labelClass =
  "block text-ink text-xs font-semibold mb-2";

function DateField({
  label,
  value,
  onChange,
  onActivate,
  min,
  max
}) {
  const inputRef = React.useRef(null);
  const inputId = React.useId();

  const [nativeFallback, setNativeFallback] =
    React.useState(false);

  const customPicker =
    !nativeFallback &&
    typeof HTMLInputElement !== "undefined" &&
    typeof HTMLInputElement.prototype.showPicker === "function";

  const openCalendar = () => {
    const input = inputRef.current;

    if (!input) return;

    try {
      input.showPicker();
    } catch {
      setNativeFallback(true);
      input.focus();
    }
  };

  return (
    <div className="min-w-0 w-full">

      <label
        htmlFor={inputId}
        className="block text-ink text-xs font-semibold mb-2"
      >
        {label}
      </label>

      <div className="relative w-full">

        <input
          id={inputId}
          ref={inputRef}
          type="date"
          aria-label={label}
          value={value || ""}
          min={min || undefined}
          max={max || undefined}
          onChange={e => {
            onActivate?.();
            onChange(e.target.value);
          }}
          className={
            "hr-report-date-input w-full h-10 rounded-lg border border-line bg-surface2 text-ink text-xs font-semibold outline-none focus:border-accent " +
            (customPicker ? "hr-custom-picker" : "")
          }
          style={{
            paddingLeft: 12,
            paddingRight: customPicker ? 44 : 12,
            color: "var(--ink)",
            colorScheme: "inherit",
            opacity: 1
          }}
        />

        {customPicker && (
          <button
            type="button"
            onClick={openCalendar}
            aria-label={"Open " + label + " calendar"}
            title={"Select " + label}
            style={{
              position: "absolute",
              right: 1,
              top: 1,
              bottom: 1,
              width: 40,
              zIndex: 5,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "transparent",
              color: "var(--ink)",
              border: "none",
              cursor: "pointer",
              borderRadius: 8
            }}
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect
                x="3"
                y="5"
                width="18"
                height="16"
                rx="2"
              />
              <path d="M16 3v4" />
              <path d="M8 3v4" />
              <path d="M3 10h18" />
              <path d="M8 14h2" />
              <path d="M14 14h2" />
              <path d="M8 17h2" />
              <path d="M14 17h2" />
            </svg>
          </button>
        )}

      </div>

      <style>{`
        .hr-report-date-input {
          opacity: 1 !important;
          color: var(--ink) !important;
          color-scheme: inherit !important;
          min-width: 0;
        }

        .hr-report-date-input::-webkit-calendar-picker-indicator {
          display: block !important;
          opacity: 1 !important;
          pointer-events: auto !important;
          cursor: pointer !important;
        }

        .hr-report-date-input.hr-custom-picker::-webkit-calendar-picker-indicator {
          display: none !important;
        }

        .hr-report-date-input::-webkit-datetime-edit {
          color: var(--ink) !important;
          opacity: 1 !important;
        }

        .hr-report-date-input::-webkit-datetime-edit-fields-wrapper {
          opacity: 1 !important;
        }
      `}</style>

    </div>
  );
}

export const ReportFilterBar = ({
  filters,
  onChangeFilter,
  onGenerateReport,
  onResetFilters,
  isGenerating = false
}) => {

  const activateCustomDate = () => {
    if (filters.datePreset !== "custom") {
      onChangeFilter("datePreset", "custom");
    }
  };

  const invalidDates =
    !filters.startDate ||
    !filters.endDate ||
    filters.startDate > filters.endDate;

  return (
    <div className="glass-card !p-3 border border-line w-full min-w-0">

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 w-full">

        <div className="min-w-0">
          <label className={labelClass}>
            Date Range
          </label>

          <select
            aria-label="Date Range"
            value={filters.datePreset}
            onChange={e => onChangeFilter(
              "datePreset",
              e.target.value
            )}
            className={fieldClass}
          >
            <option value="this_month">This Month</option>
            <option value="last_month">Last Month</option>
            <option value="this_quarter">This Quarter</option>
            <option value="ytd">Year to Date</option>
            <option value="custom">Custom Date Range</option>
          </select>
        </div>

        <DateField
          label="Start Date"
          value={filters.startDate}
          max={filters.endDate}
          onActivate={activateCustomDate}
          onChange={value => onChangeFilter("startDate", value)}
        />

        <DateField
          label="End Date"
          value={filters.endDate}
          min={filters.startDate}
          onActivate={activateCustomDate}
          onChange={value => onChangeFilter("endDate", value)}
        />

        <div className="min-w-0">
          <label className={labelClass}>
            Department
          </label>

          <select
            aria-label="Department"
            value={filters.dept}
            onChange={e => onChangeFilter("dept", e.target.value)}
            className={fieldClass}
          >
            <option value="All">All Departments</option>

            {DEPARTMENTS.map(dept => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label className={labelClass}>
            Status
          </label>

          <select
            aria-label="Employment Status"
            value={filters.status}
            onChange={e => onChangeFilter("status", e.target.value)}
            className={fieldClass}
          >
            <option value="All">All Statuses</option>

            {EMPLOYMENT_STATUSES.map(status => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 mt-3">

        {invalidDates && (
          <span className="text-xs font-semibold text-bad mr-auto">
            Select a valid start and end date.
          </span>
        )}

        <button
          type="button"
          onClick={onResetFilters}
          className="h-9 px-4 rounded-lg border border-line bg-surface2 text-ink text-xs font-semibold hover:border-accent"
        >
          Reset
        </button>

        <button
          type="button"
          onClick={onGenerateReport}
          disabled={isGenerating || invalidDates}
          className="h-9 px-4 rounded-lg bg-accent text-on-accent text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
        >
          <Icon name="check" className="w-4 h-4" />

          {isGenerating ? "Processing..." : "Generate Report"}
        </button>

      </div>
    </div>
  );
};

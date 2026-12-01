
import React from "react";

import { ScoreRing } from "./ScoreRing.jsx";
import { Icon } from "./Icon.jsx";

import {
  formatRating,
  formatDelta,
  deltaClass
} from "../utils/format.js";


// ============================================================
// PERFORMANCE HEADER
// ============================================================

function PerformanceHeader({
  cycle,
  onViewFull
}) {

  return (
    <div className="
      flex flex-wrap items-center
      justify-between gap-2
      pb-3 border-b border-line/50
    ">

      <div className="flex items-center gap-2.5">

        <div className="
          w-9 h-9 rounded-lg
          bg-accent/10 text-accent
          flex items-center justify-center
          shrink-0
        ">

          <Icon
            name="trending-up"
            className="w-[18px] h-[18px]"
          />

        </div>

        <div>

          <h3 className="
            font-display font-bold
            text-ink text-base leading-tight
          ">
            My Performance
          </h3>

          <p className="text-[11px] text-muted mt-0.5">
            Appraisal & Goals Summary
          </p>

        </div>

      </div>


      <div className="flex items-center gap-2">

        {cycle && (
          <span className="
            px-2.5 py-1 rounded-lg
            bg-accent/10 text-accent
            font-semibold text-[11px]
          ">
            {cycle}
          </span>
        )}

        {onViewFull && (

          <button
            type="button"
            onClick={onViewFull}
            className="
              min-h-[32px]
              px-3 py-1.5
              rounded-lg
              bg-surface2/40
              border border-line
              text-ink text-xs font-semibold
              flex items-center gap-2
              hover:border-accent
              hover:text-accent
              transition cursor-pointer
            "
          >

            View Full

            <Icon
              name="arrow-right"
              className="w-3.5 h-3.5"
            />

          </button>

        )}

      </div>

    </div>
  );
}


// ============================================================
// PERFORMANCE METRIC
// ============================================================

function PerformanceMetric({
  label,
  score
}) {

  const value = Number(score);

  const valid =
    score !== null &&
    score !== undefined &&
    Number.isFinite(value);

  const percentage =
    valid
      ? Math.min(100, Math.max(0, value))
      : 0;


  return (
    <div className="flex flex-col gap-1.5">

      <div className="
        flex items-center justify-between
        gap-2
      ">

        <span className="
          text-xs font-medium
          text-ink leading-snug
        ">
          {label}
        </span>

        <span className="
          text-xs font-bold
          font-num tabular-nums
          text-accent shrink-0
        ">
          {valid ? `${percentage}%` : "—"}
        </span>

      </div>

      <div
        className="
          w-full h-2 rounded-full
          bg-surface2
          border border-line/40
          overflow-hidden
        "
        role={valid ? "progressbar" : undefined}
        aria-label={label}
        aria-valuemin={valid ? 0 : undefined}
        aria-valuemax={valid ? 100 : undefined}
        aria-valuenow={valid ? percentage : undefined}
      >

        <div
          className="
            h-full rounded-full
            bg-accent
            transition-all duration-300
          "
          style={{
            width: `${percentage}%`
          }}
        />

      </div>

    </div>
  );
}


// ============================================================
// MY PERFORMANCE CARD
// ============================================================

export const MyPerformanceCard = ({
  record,
  onViewFull
}) => {

  const isNewJoiner =
    !record ||
    record.status === "New joiner";


  if (isNewJoiner) {

    return (
      <section className="
        glass-card !p-4
        border border-line rounded-[18px]
        flex flex-col gap-3
        w-full min-w-0
        text-left
      ">

        <PerformanceHeader
          cycle={record?.cycle || "Q3 FY27"}
          onViewFull={onViewFull}
        />

        <div className="
          flex items-center gap-3
          bg-surface2/40 border border-line
          rounded-xl p-3
        ">

          <Icon
            name="clock"
            className="w-5 h-5 text-accent shrink-0"
          />

          <div>

            <p className="text-sm font-semibold text-ink">
              Performance review not yet available
            </p>

            <p className="text-xs text-muted mt-1">
              Your first review starts after 90 days of service.
            </p>

          </div>

        </div>

      </section>
    );
  }


  const trend = record.trend || [];

  let difference = 0;

  if (trend.length >= 2) {

    const previous =
      Number(trend[trend.length - 2].score) || 0;

    const current =
      Number(trend[trend.length - 1].score) || 0;

    difference = current - previous;
  }


  const topMetrics = [
    ...(record.metrics || [])
  ]
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);


  return (
    <section className="
      glass-card !p-4
      border border-line
      rounded-[18px]
      flex flex-col gap-3
      w-full min-w-0
      text-left
      shadow-sm
    ">

      <PerformanceHeader
        cycle={record.cycle}
        onViewFull={onViewFull}
      />


      {/* COMPACT PERFORMANCE LAYOUT */}

      <div className="
        grid grid-cols-1
        md:grid-cols-12
        gap-4 items-center
      ">

        {/* OVERALL SCORE */}

        <div className="
          md:col-span-4
          flex items-center gap-3.5
          min-w-0
          py-1
        ">

          <ScoreRing
            score={record.overall}
            size={92}
          />

          <div className="
            flex-1 min-w-0
            flex flex-col gap-1.5
          ">

            <h4 className="
              font-display font-bold
              text-ink text-sm
              leading-snug
            ">
              {record.ratingLabel || "Not rated"}
            </h4>

            <p className="text-xs text-muted">

              Rating:{" "}

              <strong className="
                font-num font-bold text-ink
              ">
                {formatRating(record.rating)}
              </strong>

            </p>

            <div className="
              flex flex-wrap items-center
              gap-1.5 text-[11px]
            ">

              <span className={`
                px-2 py-0.5 rounded-full
                bg-surface2 font-bold font-num
                ${deltaClass(difference)}
              `}>
                {formatDelta(difference, {
                  suffix: ""
                })}
              </span>

              <span className="text-muted">
                vs last month
              </span>

            </div>

          </div>

        </div>


        {/* KEY PERFORMANCE METRICS */}

        <div className="
          md:col-span-8
          min-w-0
          md:border-l md:border-line/50
          md:pl-5
          flex flex-col gap-3
        ">

          <div className="
            flex items-center
            justify-between gap-2
          ">

            <h4 className="
              uppercase tracking-wide
              text-[10.5px] font-semibold
              text-muted
            ">
              Key Metric Highlights
            </h4>

            <span className="
              text-[11px]
              text-accent font-medium
              whitespace-nowrap
            ">
              out of 100%
            </span>

          </div>


          {topMetrics.length > 0 ? (

            <div className="flex flex-col gap-2.5">

              {topMetrics.map((metric, index) => (

                <PerformanceMetric
                  key={metric.key || index}
                  label={metric.label}
                  score={metric.score}
                />

              ))}

            </div>

          ) : (

            <div className="
              text-xs text-muted
              text-center py-3
            ">
              Performance metrics are not available.
            </div>

          )}

        </div>

      </div>

    </section>
  );
};

export default MyPerformanceCard;

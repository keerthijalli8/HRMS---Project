import React from 'react';

// ============================================================
// MONSOON GLASS COLOR CONFIGURATION
// ============================================================

const colorMap = {
  accent: {
    text: 'text-accent',
    background: 'rgba(110, 231, 208, 0.10)',
    border: 'rgba(110, 231, 208, 0.15)'
  },

  good: {
    text: 'text-good',
    background: 'rgba(94, 234, 212, 0.10)',
    border: 'rgba(94, 234, 212, 0.15)'
  },

  warn: {
    text: 'text-warn',
    background: 'rgba(252, 211, 77, 0.10)',
    border: 'rgba(252, 211, 77, 0.15)'
  },

  bad: {
    text: 'text-bad',
    background: 'rgba(253, 164, 175, 0.10)',
    border: 'rgba(253, 164, 175, 0.15)'
  },

  info: {
    text: 'text-info',
    background: 'rgba(147, 197, 253, 0.10)',
    border: 'rgba(147, 197, 253, 0.15)'
  },

  accent2: {
    text: 'text-accent2',
    background: 'rgba(155, 140, 255, 0.10)',
    border: 'rgba(155, 140, 255, 0.15)'
  }
};

// ============================================================
// KPI CARD COMPONENT
// ============================================================

export const KPICard = ({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  color = 'accent',
  onClick
}) => {

  const theme = colorMap[color] || colorMap.accent;

  const CardElement =
    typeof onClick === 'function' ? 'button' : 'div';

  const isClickable = typeof onClick === 'function';

  return (
    <CardElement
      {...(isClickable
        ? {
            type: 'button',
            onClick
          }
        : {})}
      className={`
        group
        kpi-card
        relative
        flex
        w-full
        min-w-0
        min-h-[84px]
        flex-col
        justify-between
        overflow-hidden
        rounded-[14px]
        border
        border-line
        bg-surface
        px-3.5
        py-2.5
        text-left
        font-body
        backdrop-blur-xl
        transition-[border-color]
        duration-200

        ${isClickable
          ? `
            cursor-pointer
            hover:border-[var(--brand-logo,#e7173d)]
            focus-visible:outline-none
            focus-visible:ring-2
            focus-visible:ring-[#6ee7d066]
          `
          : ''
        }
      `}
    >

      {/* ====================================================
          KPI TITLE AND ICON
      ==================================================== */}

      <div className="
        flex min-w-0 items-center
        justify-between gap-2
      ">

        <span
          className="
            kpi-label
            min-w-0
            flex-1
            font-body
            text-[10px]
            font-semibold
            uppercase
            leading-snug
            tracking-[0.08em]
            text-muted
          "
          title={title}
        >
          {title}
        </span>

        {Icon && (
          <span
            className={`
              flex
              h-7
              w-7
              shrink-0
              items-center
              justify-center
              rounded-lg
              border
              ${theme.text}
            `}
            style={{
              backgroundColor: theme.background,
              borderColor: theme.border
            }}
          >
            <Icon
              size={15}
              strokeWidth={1.6}
              aria-hidden="true"
            />
          </span>
        )}

      </div>

      {/* ====================================================
          KPI VALUE - SPACE MONO
      ==================================================== */}

      <div className="
        mt-1
        flex
        min-w-0
        flex-wrap
        items-center
        justify-between
        gap-1.5
      ">

        <span
          className="
            kpi-value
            min-w-0
            break-words
            font-display
            text-kpi
            font-bold
            leading-none
            tracking-tight
            tabular-nums
            text-ink
          "
          style={{
            fontFamily:
              "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)",
            fontSize: 'clamp(22px, 2.3vw, 31px)'
          }}
        >
          {value ?? '—'}
        </span>

        {/* KPI TREND */}

        {trend && (
          <span
            className="
              rounded-md
              border
              px-1.5
              py-0.5
              font-body
              text-[10px]
              font-medium
              text-good
            "
            style={{
              backgroundColor:
                'rgba(94, 234, 212, 0.10)',
              borderColor:
                'rgba(94, 234, 212, 0.20)'
            }}
          >
            {trend}
          </span>
        )}

      </div>

      {/* ====================================================
          KPI SUPPORTING DESCRIPTION
      ==================================================== */}

      {subtitle && (
        <span
          className={`
            kpi-description
            mt-1
            block
            break-words
            font-body
            text-[11.5px]
            font-normal
            leading-snug

            ${color === 'accent'
              ? 'text-muted'
              : theme.text}
          `}
          title={subtitle}
        >
          {subtitle}
        </span>
      )}

    </CardElement>
  );
};

export default KPICard;
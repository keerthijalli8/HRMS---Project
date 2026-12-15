import { ArrowUpRight, AlertCircle } from "lucide-react";

const TONE_MAP = {
  teal: { bg: "#f0fdfa", color: "#0f766e", border: "#99f6e4" },
  navy: { bg: "#f0fdfa", color: "#0f766e", border: "#99f6e4" },
  blue: { bg: "#f0fdfa", color: "#0f766e", border: "#99f6e4" },
  emerald: { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
  green: { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
  amber: { bg: "#fffbeb", color: "#b45309", border: "#fde68a" },
  orange: { bg: "#fffbeb", color: "#b45309", border: "#fde68a" },
  rose: { bg: "#fef2f2", color: "#be123c", border: "#fecdd3" },
  red: { bg: "#fef2f2", color: "#be123c", border: "#fecdd3" },
  slate: { bg: "#f1f5f9", color: "#334155", border: "#cbd5e1" },
  purple: { bg: "#eef2ff", color: "#3730a3", border: "#c7d2fe" },
};

export default function StatCard({
  label,
  value,
  subtitle,
  icon: Icon,
  tone = "teal",
  loading = false,
  error = "",
  onClick,
  badge,
  active = false,
  className = "",
}) {
  const palette = TONE_MAP[tone] || TONE_MAP.teal;
  const Tag = onClick ? "button" : "article";

  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`ent-stat-card${onClick ? " is-clickable" : ""}${active ? " is-active" : ""}${className ? ` ${className}` : ""}`}
      aria-pressed={onClick ? active : undefined}
    >
      <div className="ent-stat-top">
        <span className="ent-stat-label">{label}</span>
        {Icon && (
          <span
            className="ent-stat-icon"
            style={{ backgroundColor: palette.bg, color: palette.color, borderColor: palette.border }}
            aria-hidden="true"
          >
            <Icon size={17} strokeWidth={2} />
          </span>
        )}
      </div>

      {loading ? (
        <div className="ent-stat-skeleton" aria-busy="true" aria-label={`Loading ${label}`}>
          <span className="ent-skel-line ent-skel-lg" />
          <span className="ent-skel-line ent-skel-sm" />
        </div>
      ) : error ? (
        <div className="ent-stat-error" title={error}>
          <strong className="ent-stat-value">—</strong>
          <span className="ent-stat-error-text">
            <AlertCircle size={12} aria-hidden="true" />
            {error}
          </span>
        </div>
      ) : (
        <>
          <div className="ent-stat-value-row">
            <strong className="ent-stat-value">{value}</strong>
            {badge ? (
              <span
                className="ent-badge"
                style={{ backgroundColor: palette.bg, color: palette.color, borderColor: palette.border }}
              >
                {badge}
              </span>
            ) : null}
          </div>
          <div className="ent-stat-footer">
            <span className="ent-stat-subtitle">{subtitle}</span>
            {onClick && <ArrowUpRight size={14} className="ent-stat-arrow" aria-hidden="true" />}
          </div>
        </>
      )}
    </Tag>
  );
}

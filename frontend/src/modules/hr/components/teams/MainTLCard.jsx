import React from "react";
import { Icon } from "../Icon.jsx";
import { formatNumber } from "../../utils/format.js";

const CompactStat = ({ label, value, accent = false }) => (
  <div
    className="rounded-lg border border-line bg-surface2/40 text-center"
    style={{
      width: "78px",
      height: "38px",
      minHeight: "38px",
      padding: "3px 6px",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: "2px",
      boxSizing: "border-box"
    }}
  >
    <span
      className="text-muted font-medium"
      style={{ fontSize: "10px", lineHeight: "12px" }}
    >
      {label}
    </span>

    <span
      className={`font-num font-bold ${
        accent ? "text-accent" : "text-ink"
      }`}
      style={{ fontSize: "14px", lineHeight: "15px" }}
    >
      {formatNumber(value)}
    </span>
  </div>
);

export const MainTLCard = ({
  mainTl,
  directTLsCount,
  totalSubordinatesCount,
  onViewTLs,
  onViewProfile,
  onViewDetail,
  onViewAllSubordinates,
  isDetailed = true
}) => {
  if (!mainTl) return null;

  const handleProfileClick = onViewProfile || onViewDetail;

  const directCount =
    directTLsCount ?? mainTl.directTlsCount ?? 0;

  const totalCount =
    totalSubordinatesCount ?? mainTl.totalEmployeesCount ?? 0;

  const initials = mainTl.name
    ? mainTl.name
        .split(" ")
        .map(n => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "TL";

  return (
    <div
      className="border border-line rounded-lg bg-surface/60"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "10px 12px",
        gap: "12px"
      }}
    >
      <div className="flex items-center gap-3 min-w-0">

        <div className="shrink-0">
          {mainTl.avatar ? (
            <img
              src={mainTl.avatar}
              alt={mainTl.name}
              className="w-10 h-10 rounded-lg object-cover"
            />
          ) : (
            <div className="w-10 h-10 rounded-lg bg-accent/10 border border-accent/30 text-accent font-bold text-base flex items-center justify-center">
              {initials}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1 min-w-0">

          <h2
            onClick={handleProfileClick}
            className={`font-sans font-bold text-sm text-ink leading-tight ${
              handleProfileClick
                ? "cursor-pointer hover:text-accent"
                : ""
            }`}
          >
            {mainTl.name}
          </h2>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">

            <span className="font-medium text-ink">
              {mainTl.designation || "Engineering Director"}
            </span>

            <span>&bull;</span>

            <span>
              {mainTl.department || mainTl.dept || "Engineering"}
            </span>

            <span>&bull;</span>

            <span className="font-num text-accent">
              {mainTl.id}
            </span>

          </div>
        </div>
      </div>

      <div
        className="flex flex-wrap items-center"
        style={{ gap: "8px" }}
      >
        <CompactStat
          label="Direct TLs"
          value={directCount}
          accent
        />

        <CompactStat
          label="Total Team"
          value={totalCount}
        />

        {onViewTLs && (
          <button
            type="button"
            onClick={onViewTLs}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-on-accent"
            style={{ height: "34px" }}
          >
            View TLs & Hierarchy
            <Icon name="arrow-right" className="w-3.5 h-3.5" />
          </button>
        )}

        {handleProfileClick && (
          <button
            type="button"
            onClick={handleProfileClick}
            className="rounded-lg border border-line bg-surface2/40 px-3 text-xs font-semibold text-ink hover:border-accent cursor-pointer whitespace-nowrap"
            style={{ height: "34px" }}
          >
            View Profile
          </button>
        )}
      </div>
    </div>
  );
};

export default MainTLCard;
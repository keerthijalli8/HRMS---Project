import React from "react";
import Icon from "../Icon";
import ExperienceBadge from "./ExperienceBadge";
import { formatExperience } from "../../config/teams";

export default function TLCard({ tl, onSelect, onViewEmployees, onViewDetail, onEdit }) {
  if (!tl) return null;

  const initials = (tl.name || "")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const teamSize = Array.isArray(tl.subordinates)
    ? tl.subordinates.length
    : (tl.teamSize ?? tl.subordinateCount ?? 0);

  // Present/absent mock snapshot
  const presentCount = tl.presentCount ?? null;
  const absentCount = tl.absentCount ?? null;

  return (
    <div className="group relative rounded-xl border border-line bg-surface/60 p-3 h-full min-w-0 transition-all hover:border-accent/40" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      {/* Top Header: Avatar + Meta + Quick Actions */}
      <div className="flex items-start justify-between gap-2" style={{ minHeight: "84px" }}>
        <div className="flex items-start gap-2 min-w-0">
          <div className="relative shrink-0">
            {tl.avatar ? (
              <img
                src={tl.avatar}
                alt={tl.name}
                className="h-9 w-9 rounded-full object-cover ring-2 ring-emerald-500/30"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500/20 via-teal-500/20 to-sky-500/20 text-base font-semibold text-accent ring-2 ring-emerald-500/30">
                {initials}
              </div>
            )}
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-surface ${
                tl.status === "On Leave"
                  ? "bg-amber-400"
                  : tl.status === "Inactive"
                  ? "bg-rose-500"
                  : "bg-emerald-400"
              }`}
              title={tl.status || "Active"}
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3
                onClick={() => onViewDetail && onViewDetail(tl.id)}
                className="cursor-pointer text-sm font-bold text-ink transition-colors hover:text-accent"
              >
                {tl.name}
              </h3>
              <span className="font-num text-[10px] text-muted">{tl.id}</span>
            </div>
            <p className="text-xs text-muted">{tl.designation}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-md bg-surface2 px-2 py-0.5 text-[11px] font-medium text-muted">
                {tl.department}
              </span>
              
            </div>
          </div>
        </div>

        {/* Action icons */}
        <div className="flex items-center gap-0.5 shrink-0 opacity-80 group-hover:opacity-100">
          {onEdit && (
            <button
              onClick={() => onEdit(tl)}
              title="Edit TL"
              className="rounded-lg p-1.5 text-muted hover:bg-surface2 hover:text-ink"
            >
              <Icon name="edit" className="h-4 w-4" />
            </button>
          )}
          {onViewDetail && (
            <button
              onClick={() => onViewDetail(tl.id)}
              title="View full profile"
              className="rounded-lg p-1.5 text-muted hover:bg-surface2 hover:text-ink"
            >
              <Icon name="info" className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface2/40 p-2" style={{ marginTop: "auto", minHeight: "58px" }}>
        <div>
          <span className="text-[11px] font-medium text-muted">Team Size</span>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <span className="font-mono text-base font-bold text-ink">{teamSize}</span>
            <span className="text-[11px] text-muted">members</span>
          </div>
        </div>
        <div>
          <span className="text-[11px] font-medium text-muted">Today's Attendance</span>
          <div className="mt-0.5 flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-good">
              {presentCount ?? "—"} <span className="text-[10px] text-good">present</span>
            </span>
            <span className="font-mono text-xs font-semibold text-bad">
              {absentCount ?? "—"} <span className="text-[10px] text-bad">absent</span>
            </span>
          </div>
        </div>
      </div>

      {/* Footer: View Team Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2">
        <span className="text-[11px] text-muted">
          Joined <span className="font-mono text-muted">{tl.joiningDate || "—"}</span>
        </span>
        <button
          onClick={() => {
            if (onViewEmployees) onViewEmployees(tl.id);
            else if (onSelect) onSelect(tl.id);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent/10 border border-accent/20 px-2.5 py-1 text-xs font-semibold text-accent transition-all hover:bg-accent hover:text-on-accent"
        >
          <span>View Team</span>
          <Icon name="arrow-right" className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

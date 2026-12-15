import React from 'react';
import Avatar from '../Avatar';
import Progress from '../Progress';
import {
  Layout,
  Server,
  Cloud,
  CheckCircle2,
  Palette,
  BarChart2,
  Users,
  ChevronRight,
  Target,
} from 'lucide-react';

const ICON_MAP = {
  Layout,
  Server,
  Cloud,
  CheckCircle2,
  Palette,
  BarChart2,
};

export default function TeamCard({ team, onSelectTeam, isSelected = false }) {
  const IconComponent = ICON_MAP[team.icon] || Users;
  const { stats, members } = team;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelectTeam(team)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectTeam(team);
        }
      }}
      className={`h-full rounded-xl bg-[var(--card-bg)] border p-4 flex flex-col justify-between gap-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
        isSelected
          ? 'border-accent ring-2 ring-accent/25 shadow-sm'
          : 'border-line hover:border-accent/60 hover:shadow-md'
      }`}
    >
      {/* Header: Icon, Team Name, Department & Location, View Action */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-accent/25 bg-accent/10 text-accent transition-colors">
            <IconComponent size={18} strokeWidth={2} />
          </div>

          <div className="flex flex-col min-w-0">
            <span className="font-display font-bold text-[15px] text-ink group-hover:text-accent transition-colors leading-snug">
              {team.name}
            </span>
            <span className="text-[12px] text-muted leading-snug mt-0.5">
              {team.department} · {team.location}
            </span>
          </div>
        </div>

        <span
          aria-hidden="true"
          className="w-7 h-7 rounded-lg bg-surface2 border border-line flex items-center justify-center shrink-0 text-muted group-hover:text-accent group-hover:border-accent/50 transition-all group-hover:translate-x-0.5"
        >
          <ChevronRight size={14} />
        </span>
      </div>

      {/* Team Information: Description & Team Lead */}
      <div className="flex flex-col gap-3">
        <p className="text-[12.5px] text-muted leading-relaxed line-clamp-2 min-h-[38px]">
          {team.description}
        </p>

        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface2/70 border border-line/80 text-[12px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar name={team.leadName} size={26} />
            <div className="flex flex-col min-w-0">
              <span className="text-[10px] text-muted uppercase tracking-wider font-semibold leading-none">
                Team Lead
              </span>
              <span className="font-semibold text-ink truncate mt-1">
                {team.leadName}
              </span>
            </div>
          </div>
          <span className="text-[11.5px] text-muted font-medium tabular-nums shrink-0">
            {stats.total} {stats.total === 1 ? 'member' : 'members'}
          </span>
        </div>
      </div>

      {/* Team Members: Avatar Stack & Active Count */}
      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-line/70 text-[12px]">
        <div className="flex items-center -space-x-2 overflow-hidden py-0.5">
          {members.slice(0, 4).map((m) => (
            <div key={m.id} className="ring-2 ring-[var(--card-bg)] rounded-full">
              <Avatar name={m.name} size={24} />
            </div>
          ))}
          {members.length > 4 && (
            <div className="w-6 h-6 rounded-full bg-surface2 border border-line flex items-center justify-center text-[10px] font-semibold tabular-nums text-muted ring-2 ring-[var(--card-bg)]">
              +{members.length - 4}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 tabular-nums text-[11.5px] shrink-0">
          <span className="w-2 h-2 rounded-full bg-good shrink-0" />
          <span className="text-ink font-semibold">
            {stats.activeCount} / {stats.total} Active
          </span>
          {stats.onLeave > 0 && (
            <span className="text-warn font-medium">({stats.onLeave} leave)</span>
          )}
        </div>
      </div>

      {/* Progress: Q3 Goals Progress */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="text-muted font-medium flex items-center gap-1.5">
            <Target size={12} className="text-accent shrink-0" />
            <span>Q3 Goals Progress</span>
          </span>
          <span className="font-semibold tabular-nums text-ink">{stats.avgGoals}%</span>
        </div>
        <Progress value={stats.avgGoals} max={100} height={6} />
      </div>

      {/* Footer */}
      <div className="pt-2.5 border-t border-line/70 mt-auto flex items-center justify-between text-[12px]">
        <span className="text-muted">
          {team.activeProjects?.length ? `${team.activeProjects.length} active ${team.activeProjects.length === 1 ? 'project' : 'projects'}` : 'Team overview'}
        </span>
        <span className="font-semibold text-accent group-hover:underline inline-flex items-center gap-1">
          <span>View Team Details</span>
          <ChevronRight size={13} />
        </span>
      </div>
    </div>
  );
}


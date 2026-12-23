import React from 'react';
import { Icon } from './Icon.jsx';
import { Num } from './Num.jsx';
import { formatDelta, deltaClass } from '../utils/format.js';

// KPI Tile component
export const KPITile = ({ metric, label, icon, trend, unit, isWarn = false, hideSuffix = false, onClick }) => {
  let trendElement = null;
  if (trend) {
    // Check if trend starts with a +/- delta (e.g. "+4.2%", "-1.2%", "+8.4%")
    const deltaMatch = String(trend).match(/^([+-−]\d+(?:\.\d+)?%?)(.*)$/);
    if (deltaMatch) {
      const deltaVal = deltaMatch[1];
      const rest = deltaMatch[2];
      const color = isWarn ? "text-warn" : deltaClass(deltaVal);
      trendElement = (
        <span className={`font-num font-semibold ${color}`}>
          {formatDelta(deltaVal)}
          {rest && <span className="font-body font-normal text-muted/90 ml-1">{rest.trim()}</span>}
        </span>
      );
    } else {
      trendElement = (
        <span className={`font-medium ${String(trend).startsWith("+") ? "text-good font-num" : isWarn ? "text-warn" : "text-muted"}`}>
          {trend}
        </span>
      );
    }
  }

  return (
    <div 
      onClick={onClick}
      className={`glass-card kpi-card !p-5 rounded-2xl !gap-2 transition-all duration-200 ${onClick ? 'cursor-pointer hover:shadow-[var(--card-shadow-hover)] hover:-translate-y-[1px]' : ''}`}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
    >
      <div className="flex items-center justify-between gap-2 text-muted">
        <span className="text-xs font-medium tracking-wide leading-tight">{label}</span>
        <span className="w-8 h-8 rounded-xl bg-accent/10 text-accent flex items-center justify-center shrink-0">
          <Icon name={icon} className="w-4 h-4" />
        </span>
      </div>
      <div className="text-[clamp(22px,2.2vw,28px)] font-display font-bold text-ink leading-none tabular-nums flex items-baseline">
        <Num value={metric} unit={unit} weight="font-bold" />
      </div>
      {trend && (
        <div className="flex items-center gap-1 text-xs">
          {trendElement}
          {!hideSuffix && <span className="text-muted/80">vs last month</span>}
        </div>
      )}
    </div>
  );
};

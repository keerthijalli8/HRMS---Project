import React from 'react';

export function LineChart({
  data = [],
  xKey = 'label',
  yKey1 = 'opened',
  yKey2 = 'resolved',
  y1Label = 'Opened',
  y2Label = 'Resolved',
  ariaLabel = 'Tickets opened vs resolved over time',
  height = 190,
  className = '',
}) {
  const padding = { top: 18, right: 32, bottom: 26, left: 26 };
  const width = 500;
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  const maxVal = Math.max(
    ...data.map((d) => Math.max(d[yKey1] || 0, d[yKey2] || 0)),
    6
  );

  const getX = (idx) => padding.left + (idx / Math.max(data.length - 1, 1)) * innerW;
  const getY = (val) => padding.top + innerH - (val / maxVal) * innerH;

  let path1 = '';
  let area1 = '';
  let path2 = '';

  data.forEach((d, idx) => {
    const x = getX(idx);
    const y1 = getY(d[yKey1] || 0);
    const y2 = getY(d[yKey2] || 0);

    if (idx === 0) {
      path1 += `M ${x} ${y1}`;
      area1 += `M ${x} ${padding.top + innerH} L ${x} ${y1}`;
      path2 += `M ${x} ${y2}`;
    } else {
      path1 += ` L ${x} ${y1}`;
      area1 += ` L ${x} ${y1}`;
      path2 += ` L ${x} ${y2}`;
    }
  });

  if (data.length > 0) {
    const lastX = getX(data.length - 1);
    area1 += ` L ${lastX} ${padding.top + innerH} Z`;
  }

  const lastD = data[data.length - 1] || {};
  const lastX = getX(data.length - 1);
  const lastY1 = getY(lastD[yKey1] || 0);
  const lastY2 = getY(lastD[yKey2] || 0);

  return (
    <div className={`w-full min-w-0 max-w-full flex flex-col gap-2 ${className}`}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block w-full max-w-full h-auto overflow-hidden select-none"
        role="img"
        aria-label={ariaLabel}
      >
        {[0, 0.33, 0.66, 1].map((pct, idx) => {
          const y = padding.top + innerH * (1 - pct);
          const val = Math.round(maxVal * pct);
          return (
            <g key={idx}>
              <line
                x1={padding.left}
                y1={y}
                x2={width - padding.right}
                y2={y}
                stroke="var(--line)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <text
                x={padding.left - 5}
                y={y + 3}
                fill="var(--muted)"
                fontSize="10"
                textAnchor="end"
                className="tabular-nums"
              >
                {val}
              </text>
            </g>
          );
        })}

        {area1 && <path d={area1} fill="var(--accent)" fillOpacity="0.1" />}

        {path1 && (
          <path
            d={path1}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {path2 && (
          <path
            d={path2}
            fill="none"
            stroke="var(--accent2)"
            strokeWidth="1.75"
            strokeDasharray="4 3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {data.length > 0 && (
          <>
            <circle cx={lastX} cy={lastY1} r="3.5" fill="var(--accent)" stroke="var(--surface)" strokeWidth="1.5" />
            <text x={lastX + 6} y={lastY1 + 3} fill="var(--accent)" fontSize="10" fontWeight="600">
              {lastD[yKey1]}
            </text>

            <circle cx={lastX} cy={lastY2} r="3" fill="var(--accent2)" stroke="var(--surface)" strokeWidth="1.5" />
            <text x={lastX + 6} y={lastY2 + 3} fill="var(--accent2)" fontSize="10" fontWeight="600">
              {lastD[yKey2]}
            </text>
          </>
        )}

        {data.length > 0 && (
          <>
            <text x={getX(0)} y={height - 6} fill="var(--muted)" fontSize="10" textAnchor="start">
              {data[0][xKey]}
            </text>
            <text x={getX(Math.floor(data.length / 2))} y={height - 6} fill="var(--muted)" fontSize="10" textAnchor="middle">
              {data[Math.floor(data.length / 2)][xKey]}
            </text>
            <text x={getX(data.length - 1)} y={height - 6} fill="var(--muted)" fontSize="10" textAnchor="end">
              {data[data.length - 1][xKey]}
            </text>
          </>
        )}
      </svg>

      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted pt-1">
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-accent rounded" />
          <span className="text-ink font-medium">{y1Label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-accent2 rounded border-b border-dashed border-accent2" />
          <span className="text-ink font-medium">{y2Label}</span>
        </div>
      </div>
    </div>
  );
}

export function BarChart({
  data = [],
  ariaLabel = 'Bar chart visualization',
  height = 175,
  className = '',
  wrapLabels = false,
}) {
  const rawMax = Math.max(...data.map((d) => Number(d.value) || 0), 0);
  const maxVal = Math.max(rawMax, 1);
  const width = 450;
  const padding = { top: 20, right: 14, bottom: wrapLabels ? 38 : 24, left: 32 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const barWidth = Math.min(32, (innerW / Math.max(data.length, 1)) * 0.55);
  const tickValues = [...new Set([0, Math.ceil(maxVal / 2), Math.ceil(maxVal)])];

  return (
    <div className={`w-full min-w-0 max-w-full ${className}`}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block w-full max-w-full h-auto select-none"
        role="img"
        aria-label={ariaLabel}
      >
        {tickValues.map((val) => {
          const y = padding.top + innerH - (val / maxVal) * innerH;
          return (
            <g key={val}>
              <line
                x1={padding.left}
                y1={y}
                x2={width - padding.right}
                y2={y}
                stroke="var(--line)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <text
                x={padding.left - 4}
                y={y + 3}
                fill="var(--muted)"
                fontSize="10"
                textAnchor="end"
                className="tabular-nums"
              >
                {val}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const colX = padding.left + (idx + 0.5) * (innerW / Math.max(data.length, 1));
          const x = colX - barWidth / 2;
          const barH = (d.value / maxVal) * innerH;
          const y = padding.top + innerH - barH;
          const color = d.color || 'var(--accent)';

          return (
            <g key={idx}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                fill={color}
                fillOpacity="0.85"
                rx="3"
                className="transition-opacity hover:opacity-90"
              />
              <text
                x={colX}
                y={y - 4}
                fill="var(--ink)"
                fontSize="10"
                fontWeight="600"
                textAnchor="middle"
                className="tabular-nums"
              >
                {d.value}
              </text>
              <text
                x={colX}
                y={height - (wrapLabels ? 20 : 7)}
                fill="var(--muted)"
                fontSize="10"
                textAnchor="middle"
              >
                {wrapLabels ? String(d.label).split(/\s+/).map((part, lineIndex) => (
                  <tspan key={part + lineIndex} x={colX} dy={lineIndex ? '11' : '0'}>
                    {part}
                  </tspan>
                )) : d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function DonutChart({
  data = [],
  size = 152,
  strokeWidth = 20,
  ariaLabel = 'Asset Distribution Donut Chart',
  className = '',
}) {
  const total = data.reduce((acc, d) => acc + (d.value || 0), 0) || 1;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  let accumulatedPercent = 0;

  return (
    <div className={`flex w-full min-w-0 max-w-full flex-col items-center gap-5 sm:flex-row ${className}`}>
      <div className="relative max-w-full shrink-0" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="rotate-[-90deg] select-none"
          role="img"
          aria-label={ariaLabel}
        >
          {data.map((item, idx) => {
            const pct = item.value / total;
            const dashArray = `${pct * circumference} ${circumference}`;
            const dashOffset = -accumulatedPercent * circumference;
            accumulatedPercent += pct;

            return (
              <circle
                key={idx}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={strokeWidth}
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="font-display font-bold text-[19px] text-ink tabular-nums">{total}</span>
          <span className="text-[9.5px] text-muted uppercase tracking-wider font-semibold">Total</span>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-2 w-full text-[12px]">
        {data.map((item, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3 py-0.5 border-b border-line/60 last:border-b-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
              <span className="text-muted font-medium truncate">{item.label}</span>
            </div>
            <span className="font-data font-semibold text-ink tabular-nums shrink-0">
              {item.value} ({Math.round((item.value / total) * 100)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

import React from 'react';

// Minimalist Status Pill component with soft tint and 6px dot
export const StatusPill = ({ type = "good", text }) => {
  const typeClasses = {
    good: "bg-good/10 text-good",
    warn: "bg-warn/10 text-warn",
    bad: "bg-bad/10 text-bad",
    info: "bg-info/10 text-info",
    accent2: "bg-accent2/10 text-accent2",
  }[type] || "bg-good/10 text-good";

  const dotBg = {
    good: "bg-good",
    warn: "bg-warn",
    bad: "bg-bad",
    info: "bg-info",
    accent2: "bg-accent2",
  }[type] || "bg-good";

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold leading-none whitespace-nowrap ${typeClasses}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dotBg}`}></span>
      {text}
    </span>
  );
};

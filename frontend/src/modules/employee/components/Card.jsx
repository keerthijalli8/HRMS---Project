// src/components/Card.jsx
// Base container component for the Monsoon Glass design system.

import React from 'react';

export function Card({
  title,
  subtext,
  action,
  children,
  className = '',
  id,
  'data-w': dataW,
  ...props
}) {
  return (
    <section
      id={id}
      data-w={dataW}
      className={`glass-card ${className}`}
      {...props}
    >
      {(title || subtext || action) && (
        <div className="flex items-center justify-between gap-2 sm:gap-3 border-b border-line/40 pb-3 flex-wrap">
          <div className="min-w-0 flex-1 basis-[150px]">
            {title && (
              <h2 className="font-display font-semibold text-[18px] text-ink leading-snug">
                {title}
              </h2>
            )}
            {subtext && (
              <p className="text-[12px] text-muted mt-0.5 leading-normal">
                {subtext}
              </p>
            )}
          </div>
          {action && <div className="shrink-0 max-w-full">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export default Card;


import React from 'react';

const SIZE_CLASSES = {
  sm: 'h-8 px-2.5 text-[12px] gap-1.5',
  md: 'h-9 px-3.5 text-[13px] gap-1.5',
  lg: 'h-10 px-4 text-[13.5px] gap-2',
};

const VARIANT_CLASSES = {
  primary:
    'bg-accent text-on-accent border border-transparent font-semibold hover:brightness-105',
  secondary:
    'bg-surface2 text-ink border border-line font-medium hover:border-[var(--line-strong)] hover:bg-surface',
  danger:
    'bg-bad/10 text-bad border border-bad/30 font-medium hover:bg-bad/20 hover:border-bad/50',
  ghost:
    'bg-transparent text-muted border border-transparent font-medium hover:text-ink hover:bg-surface2',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  onClick,
  disabled = false,
  type = 'button',
  ariaLabel,
  ariaPressed,
  className = '',
  icon: Icon,
  title,
}) {
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  const variantClass = VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary;

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      className={`inline-flex items-center justify-center rounded-[var(--radius-sm)] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed select-none whitespace-nowrap focus-visible:outline-accent ${sizeClass} ${variantClass} ${className}`}
    >
      {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
      {children}
    </button>
  );
}

// src/components/Drawer.jsx
// Fixed right drawer (400px, background var(--drawer-bg), 1px line border, focus trap, Esc closes).

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export function Drawer({ isOpen, onClose, title, children, footer, maxWidth = 'max-w-[400px]', className = '' }) {
  const drawerRef = useRef(null);
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (isOpen) {
      previousFocusRef.current = document.activeElement;
      document.body.style.overflow = 'hidden';

      // Focus first focusable element only when the drawer transitions to open
      const focusTimer = setTimeout(() => {
        const focusable = drawerRef.current?.querySelectorAll(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable && focusable.length > 0) {
          focusable[0].focus();
        }
      }, 50);

      const handleKeyDown = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onCloseRef.current?.();
        } else if (e.key === 'Tab') {
          // Focus trap
          const focusables = drawerRef.current?.querySelectorAll(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
          );
          if (!focusables || focusables.length === 0) return;

          const first = focusables[0];
          const last = focusables[focusables.length - 1];

          if (e.shiftKey) {
            if (document.activeElement === first) {
              last.focus();
              e.preventDefault();
            }
          } else {
            if (document.activeElement === last) {
              first.focus();
              e.preventDefault();
            }
          }
        }
      };

      window.addEventListener('keydown', handleKeyDown);
      return () => {
        clearTimeout(focusTimer);
        window.removeEventListener('keydown', handleKeyDown);
        document.body.style.overflow = '';
        previousFocusRef.current?.focus();
      };
    }
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="mod-employee fixed inset-0 z-[9999] flex items-end md:items-stretch justify-end bg-black/60 backdrop-blur-sm transition-opacity"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label={title || 'Panel'}
        onClick={(e) => e.stopPropagation()}
        style={{ backgroundColor: 'var(--drawer-bg, var(--card-bg))' }}
        className={`w-full ${maxWidth} max-h-[92dvh] md:max-h-none md:h-[100dvh] rounded-t-2xl md:rounded-none flex flex-col border-t md:border-t-0 md:border-l border-line shadow-2xl animate-in slide-in-from-right duration-200 text-ink overflow-hidden ${className}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-line shrink-0">
          <h2 className="font-display font-bold text-[17px] text-ink leading-snug min-w-0 truncate">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="w-11 h-11 md:w-8 md:h-8 rounded-full flex items-center justify-center text-muted hover:text-ink hover:bg-surface2 transition-colors shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Content body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 sm:py-5 space-y-4">
          {children}
        </div>

        {/* Optional Footer */}
        {footer && (
          <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-t border-line bg-surface/40 flex flex-wrap items-center justify-end gap-2.5 sm:gap-3 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

export default Drawer;


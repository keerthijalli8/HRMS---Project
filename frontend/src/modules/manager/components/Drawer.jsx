import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export default function Drawer({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 400,
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        onCloseRef.current?.();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const widthStyle = typeof width === 'number' ? `${width}px` : width;

  return createPortal(
    <div className="mod-manager fixed inset-0 z-[9999] overflow-hidden">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="fixed inset-x-0 bottom-0 md:inset-y-0 md:left-auto md:right-0 flex max-w-full md:pl-10">
        <aside
          role="dialog"
          aria-modal="true"
          aria-labelledby="drawer-title"
          className="mgr-drawer-panel w-full max-h-[92dvh] md:max-h-none md:h-full rounded-t-2xl md:rounded-none flex flex-col shadow-2xl overflow-y-auto animate-in slide-in-from-bottom md:slide-in-from-right duration-200"
          style={{
            '--mgr-drawer-max': widthStyle,
            backgroundColor: 'var(--drawer-bg, var(--card-bg))',
            borderLeft: '1px solid var(--line)',
            borderTop: '1px solid var(--line)',
            color: 'var(--ink)',
          }}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 p-4 md:p-5 border-b border-line/50 shrink-0">
            <div className="min-w-0">
              <h2
                id="drawer-title"
                className="text-[17px] md:text-[18px] font-display font-bold text-ink truncate"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="text-[12px] text-muted font-body mt-0.5 truncate">
                  {subtitle}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="w-11 h-11 md:w-8 md:h-8 shrink-0 rounded-full flex items-center justify-center text-muted hover:text-ink hover:bg-surface2 transition-colors border border-line/40 text-lg leading-none"
            >
              ×
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 p-4 md:p-5 overflow-y-auto flex flex-col gap-4">
            {children}
          </div>
        </aside>
      </div>
    </div>,
    document.body
  );
}


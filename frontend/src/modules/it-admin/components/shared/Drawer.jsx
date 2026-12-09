import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { IconX } from './Icons';
import { useLockBodyScroll } from '../../utils/scrollLock';

export function Drawer({
  isOpen,
  onClose,
  title,
  children,
  footer,
  headerActions,
  isHalfWidth = false,
  isCentered = false,
  isFullScreen = false,
  width,
  maxWidth,
  className = '',
  id = 'side-drawer-panel',
  closeButtonLabel = 'Close drawer',
}) {
  const drawerRef = useRef(null);

  useLockBodyScroll(isOpen);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const overlayAlignment =
    isFullScreen || isCentered
      ? 'items-end sm:items-center justify-center p-0 sm:p-4'
      : 'items-end md:items-stretch justify-end';

  const panelSizeStyle = isFullScreen
    ? {
        width: 'min(96vw, 1360px)',
        maxWidth: '96vw',
        height: 'min(92dvh, 920px)',
        maxHeight: '92dvh',
      }
    : {
        '--it-drawer-w': isHalfWidth ? '50vw' : width || '100%',
        '--it-drawer-max': isHalfWidth ? '50vw' : maxWidth || 'min(540px, 94vw)',
      };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
      className={`mod-it fixed inset-0 z-[9999] flex ${overlayAlignment} bg-black/55 backdrop-blur-[2px] transition-opacity`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id={id}
        ref={drawerRef}
        data-half-width={isHalfWidth ? 'true' : undefined}
        style={{
          ...panelSizeStyle,
          backgroundColor: 'var(--panel-bg)',
          border: isFullScreen || isCentered ? '1px solid var(--line)' : undefined,
          borderLeft: isFullScreen || isCentered ? undefined : '1px solid var(--line)',
          borderRadius: isFullScreen || isCentered ? '10px' : undefined,
          boxShadow: 'var(--panel-shadow)',
        }}
        className={`it-drawer-panel flex flex-col justify-between overflow-hidden ${
          isFullScreen || isCentered
            ? 'w-full rounded-t-[10px] sm:rounded-[10px] max-h-[92dvh]'
            : 'w-full max-h-[92dvh] md:max-h-none md:h-full rounded-t-[10px] md:rounded-none'
        } ${
          isHalfWidth && !isFullScreen
            ? 'md:w-[50vw] md:max-w-[50vw]'
            : !isFullScreen
              ? 'md:max-w-[min(540px,94vw)]'
              : ''
        } ${className}`}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-line bg-surface shrink-0">
          <h2
            id="drawer-title"
            className="min-w-0 flex-1 font-display font-semibold text-[15px] text-ink truncate"
          >
            {title}
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label={closeButtonLabel}
              className="w-8 h-8 flex items-center justify-center rounded-[var(--radius-sm)] text-muted hover:text-ink hover:bg-surface2 transition-colors focus-visible:outline-accent cursor-pointer"
            >
              <IconX className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Drawer Content */}
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4 text-ink">
          {children}
        </div>

        {/* Drawer Footer */}
        {footer && (
          <div className="px-5 py-3.5 border-t border-line bg-surface2/50 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

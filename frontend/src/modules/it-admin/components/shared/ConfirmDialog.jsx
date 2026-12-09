import React, { useEffect } from 'react';
import { Button } from './Button';
import { IconAlertTriangle } from './Icons';
import { useLockBodyScroll } from '../../utils/scrollLock';

export function ConfirmDialog({
  isOpen,
  onCancel,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
}) {
  useLockBodyScroll(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-desc"
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          backgroundColor: 'var(--panel-bg)',
          border: '1px solid var(--line)',
          borderRadius: 'var(--radius-lg)',
          boxShadow: 'var(--panel-shadow)',
        }}
        className="flex flex-col gap-4 p-5 text-left"
      >
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-bad/10 border border-bad/25 flex items-center justify-center text-bad shrink-0 mt-0.5">
            <IconAlertTriangle className="w-4 h-4" />
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <h3 id="confirm-title" className="font-display font-semibold text-[15px] text-ink">
              {title}
            </h3>
            <p id="confirm-desc" className="text-[13px] text-muted leading-relaxed">
              {message}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

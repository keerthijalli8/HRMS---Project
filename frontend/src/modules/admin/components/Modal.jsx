import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, X } from "lucide-react";
import { useCompanyTheme } from "../context/CompanyThemeContext";

export default function Modal({
  open = false,
  title,
  subtitle,
  onClose,
  children,
  footer,
  maxWidth = 540,
}) {
  const { adminTheme = "light" } = useCompanyTheme() || {};
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const content = (
    <div
      className="ent-modal-backdrop"
      data-admin-theme={adminTheme}
      role="dialog"
      aria-modal="true"
      aria-label={title || "Dialog"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="ent-modal-panel" style={{ maxWidth }}>
        <div className="ent-modal-header">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            type="button"
            className="ent-modal-close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>
        <div className="ent-modal-body">{children}</div>
        {footer ? <div className="ent-modal-footer">{footer}</div> : null}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}

export function ConfirmationModal({
  open = false,
  title = "Confirm action",
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "primary",
  busy = false,
  inputLabel = "",
  inputPlaceholder = "",
  inputRequired = false,
  initialInputValue = "",
  onConfirm,
  onCancel,
}) {
  const [inputValue, setInputValue] = useState(initialInputValue);

  useEffect(() => {
    if (open) {
      setInputValue(initialInputValue || "");
    }
  }, [open, initialInputValue]);

  const handleConfirm = (e) => {
    e?.preventDefault();
    if (inputRequired && !inputValue.trim()) return;
    onConfirm?.(inputValue.trim());
  };

  return (
    <Modal
      open={open}
      title={title}
      onClose={busy ? undefined : onCancel}
      maxWidth={460}
      footer={
        <div className="ent-confirm-actions">
          <button
            type="button"
            className="ent-btn ent-btn-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`ent-btn ${variant === "danger" ? "ent-btn-danger" : "ent-btn-primary"}`}
            onClick={handleConfirm}
            disabled={busy || (inputRequired && !inputValue.trim())}
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      }
    >
      <div className="ent-confirm-body">
        {variant === "danger" && (
          <span className="ent-confirm-icon is-danger" aria-hidden="true">
            <AlertTriangle size={20} />
          </span>
        )}
        <div className="ent-confirm-copy">
          {message && <p className="ent-confirm-message">{message}</p>}
          {inputLabel && (
            <label className="ent-confirm-field">
              <span>{inputLabel}</span>
              <textarea
                rows={3}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={inputPlaceholder}
                disabled={busy}
              />
            </label>
          )}
        </div>
      </div>
    </Modal>
  );
}

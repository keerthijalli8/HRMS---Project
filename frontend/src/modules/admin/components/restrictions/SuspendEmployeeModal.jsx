import React, { useState } from 'react';
import { ShieldAlert, X, AlertTriangle } from 'lucide-react';
import { restrictionsApi } from '../../../../services/restrictionsApi.js';

export function SuspendEmployeeModal({
  isOpen,
  employee,
  onClose,
  onSuccess,
}) {
  const todayIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(todayIso);
  const [isPaid, setIsPaid] = useState(false);
  const [backdate, setBackdate] = useState(false);
  const [reason, setReason] = useState('');
  const [step, setStep] = useState('form'); // 'form' | 'confirm'
  const [validationError, setValidationError] = useState('');
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen || !employee) return null;

  const isPastStart = startDate && startDate < todayIso;

  const validateForm = () => {
    const trimmed = reason.trim();
    if (!startDate || !endDate) {
      return 'Both start date and end date are required.';
    }
    if (endDate < startDate) {
      return 'End date must be on or after start date.';
    }
    if (isPastStart && !backdate) {
      return 'Start date is in the past. Enable "Explicitly allow backdated suspension" to continue.';
    }
    if (trimmed.length < 10) {
      return 'Reason must be at least 10 characters.';
    }
    if (isPastStart && trimmed.length < 15) {
      return 'Backdated suspension requires a detailed explanation (at least 15 characters).';
    }
    return '';
  };

  const handleNextStep = (e) => {
    e.preventDefault();
    setApiError('');
    const err = validateForm();
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError('');
    setStep('confirm');
  };

  const handleConfirmSuspend = async () => {
    setSubmitting(true);
    setApiError('');
    try {
      const res = await restrictionsApi.suspendEmployee(employee.id, {
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim(),
        is_paid: isPaid,
        backdate: Boolean(backdate),
      });
      onSuccess?.(res);
      onClose();
    } catch (err) {
      setApiError(err.message || 'Unable to suspend employee.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="employee-modal-overlay"
      style={{ zIndex: 10050 }}
      onClick={onClose}
    >
      <div
        className="employee-profile-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Suspend Employee"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '520px' }}
      >
        <div className="employee-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <ShieldAlert size={20} color="#d97706" />
            <div>
              <span>ADMIN RESTRICTION ACTION</span>
              <h2>Suspend {employee.name}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="employee-modal-close"
            aria-label="Close suspend modal"
          >
            <X size={20} />
          </button>
        </div>

        {(validationError || apiError) && (
          <div
            role="alert"
            style={{
              marginBottom: '12px',
              padding: '10px 12px',
              borderRadius: '8px',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              background: 'rgba(239, 68, 68, 0.1)',
              color: '#dc2626',
              fontSize: '12.5px',
              fontWeight: 500,
            }}
          >
            {validationError || apiError}
          </div>
        )}

        {step === 'form' ? (
          <form onSubmit={handleNextStep} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}>
                <span style={{ fontWeight: 600 }}>Start Date *</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                  style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)' }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}>
                <span style={{ fontWeight: 600 }}>End Date *</span>
                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                  style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)' }}
                />
              </label>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.3)' }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600 }}>Paid vs Unpaid Suspension</div>
                <div style={{ fontSize: '11.5px', opacity: 0.7 }}>
                  {isPaid ? 'Paid: Salary continues during suspension' : 'Unpaid: Suspended days flagged for payroll deduction'}
                </div>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={isPaid}
                  onChange={(e) => setIsPaid(e.target.checked)}
                />
                <span>{isPaid ? 'Paid' : 'Unpaid'}</span>
              </label>
            </div>

            {isPastStart && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#b45309', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={backdate}
                  onChange={(e) => setBackdate(e.target.checked)}
                />
                <span>Explicitly allow backdated suspension (reason must explain retroactive dates)</span>
              </label>
            )}

            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}>
              <span style={{ fontWeight: 600 }}>Reason * (minimum 10 characters)</span>
              <textarea
                rows={4}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Provide clear disciplinary or administrative justification..."
                required
                style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)' }}
              />
            </label>

            <div className="employee-profile-actions">
              <button type="button" className="employee-profile-cancel" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="employee-profile-done">
                Review &amp; Confirm
              </button>
            </div>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '13px' }}>
            <div
              style={{
                padding: '12px',
                borderRadius: '10px',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                background: 'rgba(245, 158, 11, 0.1)',
                display: 'flex',
                gap: '10px',
                alignItems: 'flex-start',
              }}
            >
              <AlertTriangle size={18} color="#d97706" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>Confirm Employee Suspension</strong>
                <div style={{ marginTop: '4px', fontSize: '12px' }}>
                  <strong>{employee.name}</strong> ({employee.id}) will be blocked from checking in between{' '}
                  <strong>{startDate}</strong> and <strong>{endDate}</strong> ({isPaid ? 'Paid' : 'Unpaid'}).
                </div>
                <div style={{ marginTop: '6px', fontSize: '12px' }}>
                  <strong>Reason:</strong> {reason.trim()}
                </div>
              </div>
            </div>

            <div className="employee-profile-actions">
              <button
                type="button"
                className="employee-profile-cancel"
                disabled={submitting}
                onClick={() => setStep('form')}
              >
                Back to Edit
              </button>
              <button
                type="button"
                className="employee-profile-done"
                disabled={submitting}
                onClick={handleConfirmSuspend}
                style={{ background: '#d97706' }}
              >
                {submitting ? 'Suspending...' : 'Confirm Suspension'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default SuspendEmployeeModal;

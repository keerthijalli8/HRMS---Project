import React, { useState } from 'react';
import { Ban, X, AlertTriangle } from 'lucide-react';
import { restrictionsApi } from '../../../../services/restrictionsApi.js';

const TERMINATION_TYPES = [
  { value: 'RESIGNATION', label: 'Resignation' },
  { value: 'MISCONDUCT', label: 'Misconduct (Immediate Session Revocation)' },
  { value: 'REDUNDANCY', label: 'Redundancy' },
  { value: 'CONTRACT_END', label: 'Contract End' },
  { value: 'RETIREMENT', label: 'Retirement' },
];

export function TerminateEmployeeModal({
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

  const [lastWorkingDate, setLastWorkingDate] = useState(todayIso);
  const [terminationType, setTerminationType] = useState('RESIGNATION');
  const [backdate, setBackdate] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [validationError, setValidationError] = useState('');
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen || !employee) return null;

  const isPastLwd = lastWorkingDate && lastWorkingDate < todayIso;
  const expectedName = String(employee.name || '').trim();
  const nameMatches = confirmName.trim() === expectedName && expectedName.length > 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setApiError('');

    if (!lastWorkingDate) {
      setValidationError('Last working date is required.');
      return;
    }
    if (isPastLwd && !backdate) {
      setValidationError('Last working date is in the past. Enable backdate confirmation to proceed.');
      return;
    }
    if (reason.trim().length < 10) {
      setValidationError('Reason must be at least 10 characters.');
      return;
    }
    if (!nameMatches) {
      setValidationError(`Please type the exact employee name "${expectedName}" to confirm termination.`);
      return;
    }

    setValidationError('');
    setSubmitting(true);
    try {
      const res = await restrictionsApi.terminateEmployee(employee.id, {
        last_working_date: lastWorkingDate,
        termination_type: terminationType,
        reason: reason.trim(),
        backdate: Boolean(backdate),
      });
      onSuccess?.(res);
      onClose();
    } catch (err) {
      setApiError(err.message || 'Failed to terminate employee.');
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
        aria-label="Terminate Employee"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '520px' }}
      >
        <div className="employee-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Ban size={20} color="#dc2626" />
            <div>
              <span>IRREVERSIBLE ADMIN ACTION</span>
              <h2>Terminate {employee.name}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="employee-modal-close"
            aria-label="Close terminate modal"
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

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}>
              <span style={{ fontWeight: 600 }}>Last Working Date *</span>
              <input
                type="date"
                value={lastWorkingDate}
                onChange={(e) => setLastWorkingDate(e.target.value)}
                required
                style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)' }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}>
              <span style={{ fontWeight: 600 }}>Termination Type *</span>
              <select
                value={terminationType}
                onChange={(e) => setTerminationType(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)' }}
              >
                {TERMINATION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </label>
          </div>

          {isPastLwd && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#b45309', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={backdate}
                onChange={(e) => setBackdate(e.target.checked)}
              />
              <span>Explicitly allow backdated last working date</span>
            </label>
          )}

          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}>
            <span style={{ fontWeight: 600 }}>Termination Reason * (minimum 10 characters)</span>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Document official termination reason for audit & HR exit workflow..."
              required
              style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)' }}
            />
          </label>

          <div
            style={{
              padding: '12px',
              borderRadius: '10px',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              background: 'rgba(239, 68, 68, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              fontSize: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#dc2626', fontWeight: 700 }}>
              <AlertTriangle size={15} />
              <span>Type &ldquo;{expectedName}&rdquo; to confirm termination</span>
            </div>
            <input
              type="text"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              placeholder={`Type ${expectedName}`}
              style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.4)' }}
            />
          </div>

          <div className="employee-profile-actions">
            <button type="button" className="employee-profile-cancel" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={!nameMatches || submitting}
              className="employee-profile-delete"
              style={{
                opacity: !nameMatches || submitting ? 0.5 : 1,
                cursor: !nameMatches || submitting ? 'not-allowed' : 'pointer',
              }}
            >
              {submitting ? 'Terminating...' : 'Confirm Termination'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default TerminateEmployeeModal;

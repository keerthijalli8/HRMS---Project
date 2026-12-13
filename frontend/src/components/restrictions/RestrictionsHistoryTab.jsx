import React, { useState, useEffect, useCallback } from 'react';
import { ShieldAlert, Ban, CheckCircle2, Clock, Edit3, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react';
import { restrictionsApi } from '../../services/restrictionsApi.js';

const STATUS_BADGE = {
  ACTIVE: { label: 'Active', style: { background: 'rgba(245, 158, 11, 0.16)', color: '#d97706', border: '1px solid rgba(245, 158, 11, 0.35)' } },
  SCHEDULED: { label: 'Scheduled', style: { background: 'rgba(59, 130, 246, 0.14)', color: '#2563eb', border: '1px solid rgba(59, 130, 246, 0.35)' } },
  TERMINATED: { label: 'Terminated', style: { background: 'rgba(239, 68, 68, 0.15)', color: '#dc2626', border: '1px solid rgba(239, 68, 68, 0.35)' } },
  REVOKED: { label: 'Revoked', style: { background: 'rgba(16, 185, 129, 0.14)', color: '#059669', border: '1px solid rgba(16, 185, 129, 0.35)' } },
  COMPLETED: { label: 'Completed', style: { background: 'rgba(100, 116, 139, 0.14)', color: '#475569', border: '1px solid rgba(100, 116, 139, 0.3)' } },
};

export function RestrictionsHistoryTab({
  employeeId,
  canManage = false,
  refreshKey = 0,
  onMutated = null,
}) {
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [payload, setPayload] = useState({
    employment_status: 'ACTIVE',
    last_working_date: null,
    termination_type: null,
    total: 0,
    data: [],
  });

  // Inline Edit & Revoke state (ADMIN only)
  const [editingRow, setEditingRow] = useState(null);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editPaid, setEditPaid] = useState(false);
  const [editReason, setEditReason] = useState('');
  const [editBackdate, setEditBackdate] = useState(false);

  const [revokingRow, setRevokingRow] = useState(null);
  const [revokeReason, setRevokeReason] = useState('Suspension ended early by administrator.');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const fetchHistory = useCallback(async () => {
    if (!employeeId) return;
    setLoading(true);
    setError('');
    try {
      const res = await restrictionsApi.getEmployeeRestrictions(employeeId, { page, page_size: pageSize });
      setPayload(res);
    } catch (err) {
      setError(err.message || 'Unable to load restriction history.');
    } finally {
      setLoading(false);
    }
  }, [employeeId, page]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory, refreshKey]);

  const openEdit = (row) => {
    setActionError('');
    setEditingRow(row);
    setEditStart(row.start_date || '');
    setEditEnd(row.end_date || '');
    setEditPaid(Boolean(row.is_paid));
    setEditReason(row.reason || '');
    setEditBackdate(false);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!canManage || !editingRow) return;
    if (editEnd && editStart && editEnd < editStart) {
      setActionError('End date must be on or after start date.');
      return;
    }
    if (editReason.trim().length < 10) {
      setActionError('Reason must be at least 10 characters.');
      return;
    }
    setActionBusy(true);
    setActionError('');
    try {
      await restrictionsApi.updateRestriction(editingRow.id, {
        start_date: editStart,
        end_date: editEnd,
        is_paid: editPaid,
        reason: editReason.trim(),
        backdate: editBackdate,
      });
      setEditingRow(null);
      await fetchHistory();
      onMutated?.('Restriction dates updated.');
    } catch (err) {
      setActionError(err.message || 'Failed to update restriction.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmRevoke = async (e) => {
    e.preventDefault();
    if (!canManage || !revokingRow) return;
    if (revokeReason.trim().length < 10) {
      setActionError('Please enter a revoke reason (at least 10 characters).');
      return;
    }
    setActionBusy(true);
    setActionError('');
    try {
      await restrictionsApi.revokeRestriction(revokingRow.id, { reason: revokeReason.trim() });
      setRevokingRow(null);
      await fetchHistory();
      onMutated?.('Suspension revoked early.');
    } catch (err) {
      setActionError(err.message || 'Failed to revoke suspension.');
    } finally {
      setActionBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil((payload.total || 0) / pageSize));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Current Employment Restriction Banner */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '10px 12px',
          borderRadius: '10px',
          border: '1px solid rgba(148, 163, 184, 0.25)',
          background: 'rgba(148, 163, 184, 0.08)',
          fontSize: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {payload.employment_status === 'TERMINATED' ? (
            <Ban size={16} color="#dc2626" />
          ) : (
            <CheckCircle2 size={16} color="#059669" />
          )}
          <span>
            <strong>Employment Status:</strong> {payload.employment_status || 'ACTIVE'}
            {payload.last_working_date ? ` · Last Working Date: ${payload.last_working_date}` : ''}
            {payload.termination_type ? ` (${payload.termination_type})` : ''}
          </span>
        </div>
        {!canManage && (
          <span style={{ fontSize: '11px', opacity: 0.75, fontWeight: 600 }}>
            Read-Only View (HR)
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: '10px 12px',
            borderRadius: '8px',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            background: 'rgba(239, 68, 68, 0.1)',
            color: '#dc2626',
            fontSize: '12px',
          }}
        >
          {error}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          style={{
            padding: '10px 12px',
            borderRadius: '8px',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            background: 'rgba(239, 68, 68, 0.1)',
            color: '#dc2626',
            fontSize: '12px',
          }}
        >
          {actionError}
        </div>
      )}

      {/* Admin Edit Form */}
      {canManage && editingRow && (
        <form
          onSubmit={handleSaveEdit}
          style={{
            padding: '12px',
            borderRadius: '10px',
            border: '1px solid rgba(59, 130, 246, 0.35)',
            background: 'rgba(59, 130, 246, 0.06)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            fontSize: '12px',
          }}
        >
          <div style={{ fontWeight: 700 }}>Edit Suspension #{editingRow.id}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span>Start Date</span>
              <input
                type="date"
                value={editStart}
                onChange={(e) => setEditStart(e.target.value)}
                required
                style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.4)' }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span>End Date</span>
              <input
                type="date"
                value={editEnd}
                onChange={(e) => setEditEnd(e.target.value)}
                required
                style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.4)' }}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingTop: '18px' }}>
              <input type="checkbox" checked={editPaid} onChange={(e) => setEditPaid(e.target.checked)} />
              <span>Paid Suspension</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingTop: '18px' }}>
              <input type="checkbox" checked={editBackdate} onChange={(e) => setEditBackdate(e.target.checked)} />
              <span>Allow Backdate</span>
            </label>
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span>Reason (min 10 characters)</span>
            <textarea
              rows={2}
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              required
              style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.4)' }}
            />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setEditingRow(null)}
              disabled={actionBusy}
              style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.4)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionBusy}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                background: '#0f766e',
                color: '#fff',
                fontWeight: 600,
              }}
            >
              {actionBusy ? 'Saving...' : 'Save Dates'}
            </button>
          </div>
        </form>
      )}

      {/* Admin Revoke Form */}
      {canManage && revokingRow && (
        <form
          onSubmit={handleConfirmRevoke}
          style={{
            padding: '12px',
            borderRadius: '10px',
            border: '1px solid rgba(245, 158, 11, 0.4)',
            background: 'rgba(245, 158, 11, 0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            fontSize: '12px',
          }}
        >
          <div style={{ fontWeight: 700 }}>Revoke Active Suspension #{revokingRow.id}?</div>
          <textarea
            rows={2}
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            placeholder="Reason for early revocation (min 10 characters)"
            required
            style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.4)' }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setRevokingRow(null)}
              disabled={actionBusy}
              style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.4)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionBusy}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                background: '#d97706',
                color: '#fff',
                fontWeight: 600,
              }}
            >
              {actionBusy ? 'Revoking...' : 'Confirm Revoke'}
            </button>
          </div>
        </form>
      )}

      {/* Restrictions Table */}
      <div style={{ overflowX: 'auto', border: '1px solid rgba(148, 163, 184, 0.2)', borderRadius: '10px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.25)', background: 'rgba(148,163,184,0.08)' }}>
              <th style={{ padding: '8px 10px' }}>Type</th>
              <th style={{ padding: '8px 10px' }}>Dates</th>
              <th style={{ padding: '8px 10px' }}>Status</th>
              <th style={{ padding: '8px 10px' }}>Reason</th>
              <th style={{ padding: '8px 10px' }}>Created By</th>
              {canManage && <th style={{ padding: '8px 10px' }}>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={canManage ? 6 : 5} style={{ padding: '18px', textAlign: 'center', opacity: 0.7 }}>
                  Loading restrictions history...
                </td>
              </tr>
            ) : payload.data?.length > 0 ? (
              payload.data.map((row) => {
                const badge = STATUS_BADGE[row.computed_status] || STATUS_BADGE[row.status] || STATUS_BADGE.ACTIVE;
                const canActOnRow = canManage && row.status === 'ACTIVE' && row.type === 'SUSPENSION';
                return (
                  <tr key={row.id} style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.14)' }}>
                    <td style={{ padding: '8px 10px', fontWeight: 600 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {row.type === 'TERMINATION' ? (
                          <Ban size={13} color="#dc2626" />
                        ) : (
                          <ShieldAlert size={13} color="#d97706" />
                        )}
                        <span>{row.type}</span>
                      </div>
                      <div style={{ fontSize: '10.5px', opacity: 0.75 }}>
                        {row.type === 'SUSPENSION'
                          ? (row.is_paid ? 'Paid' : 'Unpaid (Payroll Deduction)')
                          : (row.termination_type || 'Termination')}
                      </div>
                    </td>
                    <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                      {row.start_date}
                      {row.end_date && row.end_date !== row.start_date ? ` → ${row.end_date}` : ''}
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <span
                        style={{
                          ...badge.style,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontSize: '10.5px',
                          fontWeight: 700,
                          display: 'inline-block',
                        }}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td style={{ padding: '8px 10px', maxWidth: '240px' }}>{row.reason}</td>
                    <td style={{ padding: '8px 10px' }}>
                      <div>{row.created_by_name || row.created_by}</div>
                      <div style={{ fontSize: '10px', opacity: 0.65 }}>{row.created_by}</div>
                    </td>
                    {canManage && (
                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                        {canActOnRow ? (
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '4px 8px',
                                borderRadius: '6px',
                                border: '1px solid rgba(59,130,246,0.4)',
                                color: '#2563eb',
                                fontSize: '11px',
                                fontWeight: 600,
                              }}
                            >
                              <Edit3 size={12} />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActionError('');
                                setRevokingRow(row);
                                setRevokeReason('Suspension ended early by administrator.');
                              }}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '4px 8px',
                                borderRadius: '6px',
                                border: '1px solid rgba(245,158,11,0.45)',
                                color: '#d97706',
                                fontSize: '11px',
                                fontWeight: 600,
                              }}
                            >
                              <RotateCcw size={12} />
                              Revoke
                            </button>
                          </div>
                        ) : (
                          <span style={{ opacity: 0.5, fontSize: '11px' }}>—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={canManage ? 6 : 5} style={{ padding: '18px', textAlign: 'center', opacity: 0.7 }}>
                  <Clock size={14} style={{ display: 'inline', marginRight: '6px' }} />
                  No suspension or termination history recorded for this employee.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '8px', fontSize: '12px' }}>
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.35)' }}
          >
            <ChevronLeft size={14} />
          </button>
          <span>Page {page} of {totalPages}</span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.35)' }}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

export default RestrictionsHistoryTab;

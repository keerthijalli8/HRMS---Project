import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient, getStoredToken } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';

const MODES = {
  projects: { title: 'Projects', endpoint: '/v1/projects' },
  meetings: { title: 'Meetings', endpoint: '/v1/meetings' },
  timesheets: { title: 'Timesheets', endpoint: '/v1/timesheets' },
};

function listRows(response) {
  return Array.isArray(response?.data) ? response.data : [];
}

function EmptyState({ title }) {
  return <div className="glass-card p-6 text-sm text-muted">No {title.toLowerCase()} are available in your authorized scope.</div>;
}

export function Workspace({ mode = 'projects' }) {
  const config = MODES[mode] || MODES.projects;
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ weekStart: '', weekEnd: '', totalHours: '', reason: '' });

  const refresh = useCallback(async () => {
    const token = getStoredToken();
    if (!token || token.startsWith('hrms-test-only:')) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await apiClient.get(config.endpoint);
      setRows(listRows(response));
    } catch (err) {
      setRows([]);
      setError(err?.message || `Unable to load ${config.title.toLowerCase()}.`);
    } finally {
      setLoading(false);
    }
  }, [config.endpoint, config.title]);

  useEffect(() => {
    refresh();
    return subscribeLiveSync(['projects', 'meetings', 'timesheets', 'workspace', 'state'], refresh);
  }, [refresh]);

  const submitTimesheet = async (event) => {
    event.preventDefault();
    if (!form.weekStart || !form.weekEnd) return;
    setSubmitting(true);
    setError('');
    try {
      await apiClient.post('/v1/timesheets', {
        weekStart: form.weekStart,
        weekEnd: form.weekEnd,
        totalHours: Number(form.totalHours || 0),
        entries: [],
        reason: form.reason,
      });
      setForm({ weekStart: '', weekEnd: '', totalHours: '', reason: '' });
      await refresh();
    } catch (err) {
      setError(err?.message || 'Unable to submit timesheet.');
    } finally {
      setSubmitting(false);
    }
  };

  const columns = useMemo(() => {
    if (mode === 'projects') return [['name', 'Project'], ['department', 'Department'], ['status', 'Status'], ['progress', 'Progress']];
    if (mode === 'meetings') return [['title', 'Meeting'], ['date', 'Date'], ['startTime', 'Start'], ['status', 'Status']];
    return [['weekStart', 'Week'], ['weekEnd', 'Through'], ['totalHours', 'Hours'], ['status', 'Status']];
  }, [mode]);

  return (
    <div className="space-y-4">
      <div className="glass-card p-5">
        <h2 className="text-xl font-semibold text-ink">{config.title}</h2>
        <p className="mt-1 text-sm text-muted">Database-backed records visible only within your authorized employee scope.</p>
      </div>

      {mode === 'timesheets' && (
        <form className="glass-card p-5 grid gap-3 sm:grid-cols-2" onSubmit={submitTimesheet}>
          <label className="text-sm text-muted">Week start<input required type="date" value={form.weekStart} onChange={(e) => setForm((v) => ({ ...v, weekStart: e.target.value }))} className="mt-1 w-full rounded border border-line bg-surface2 p-2 text-ink" /></label>
          <label className="text-sm text-muted">Week end<input required type="date" value={form.weekEnd} onChange={(e) => setForm((v) => ({ ...v, weekEnd: e.target.value }))} className="mt-1 w-full rounded border border-line bg-surface2 p-2 text-ink" /></label>
          <label className="text-sm text-muted">Total hours<input min="0" step="0.25" type="number" value={form.totalHours} onChange={(e) => setForm((v) => ({ ...v, totalHours: e.target.value }))} className="mt-1 w-full rounded border border-line bg-surface2 p-2 text-ink" /></label>
          <label className="text-sm text-muted">Note<input type="text" value={form.reason} onChange={(e) => setForm((v) => ({ ...v, reason: e.target.value }))} className="mt-1 w-full rounded border border-line bg-surface2 p-2 text-ink" /></label>
          <button disabled={submitting} className="rounded bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-60 sm:col-span-2" type="submit">{submitting ? 'Submitting…' : 'Submit timesheet'}</button>
        </form>
      )}

      {error && <div role="alert" className="rounded border border-bad/40 bg-bad/10 p-3 text-sm text-bad">{error}</div>}
      {loading ? <div className="glass-card p-6 text-sm text-muted">Loading {config.title.toLowerCase()}…</div> : rows.length === 0 ? <EmptyState title={config.title} /> : (
        <div className="glass-card overflow-x-auto">
          <table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted">{columns.map(([, label]) => <th key={label} className="p-3 font-medium">{label}</th>)}</tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id} className="border-b border-line/60 text-ink last:border-0">{columns.map(([key]) => <td key={key} className="p-3">{key === 'progress' ? `${row[key] ?? 0}%` : row[key] ?? '—'}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default Workspace;

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  GraduationCap,
  CheckCircle2,
  Clock,
  AlertCircle,
  Plus,
  BookOpen,
  Megaphone,
  X,
} from 'lucide-react';
import { apiClient, hasBackendSession } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import {
  HrPageHeader,
  HrStatCard,
  HrSectionCard,
  HrStatusBadge,
  HrEmptyState,
  HrErrorState,
  HrLoadingSkeleton,
} from '../components/enterprise/HrUi.jsx';

export const TrainingView = ({ currentUser, onTriggerToast }) => {
  const [tasks, setTasks] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    assigneeId: '',
    priority: 'Medium',
    dueDate: '',
  });

  const hasLoadedRef = useRef(false);
  const lastSnapshotRef = useRef('');

  const loadTraining = useCallback(async ({ silent = false } = {}) => {
    if (!hasBackendSession()) {
      hasLoadedRef.current = true;
      setLoading(false);
      return;
    }
    if (!silent && !hasLoadedRef.current) {
      setLoading(true);
    }
    setError('');
    try {
      const [taskRes, empRes, annRes] = await Promise.all([
        apiClient.get('/v1/tasks'),
        apiClient.get('/v1/employees'),
        apiClient.get('/v1/announcements').catch(() => ({ data: [] })),
      ]);

      const allTasks = Array.isArray(taskRes?.data) ? taskRes.data : [];
      const trainingTasks = allTasks.filter((t) => {
        const cat = String(t.meta?.category || '').toLowerCase();
        const text = `${t.title || ''} ${t.description || ''}`.toLowerCase();
        return cat.includes('training') || text.includes('training') || text.includes('posh') || text.includes('onboarding workshop');
      });

      const allAnns = Array.isArray(annRes?.data) ? annRes.data : [];
      const trainingAnns = allAnns.filter((a) =>
        String(a.category || '').toLowerCase().includes('training') ||
        String(a.title || '').toLowerCase().includes('training')
      );

      const nextEmployees = Array.isArray(empRes?.data) ? empRes.data : [];
      const snapshot = JSON.stringify({ tasks: trainingTasks, employees: nextEmployees, announcements: trainingAnns });
      if (snapshot !== lastSnapshotRef.current) {
        lastSnapshotRef.current = snapshot;
        setTasks(trainingTasks);
        setEmployees(nextEmployees);
        setAnnouncements(trainingAnns);
      }
      hasLoadedRef.current = true;
    } catch (err) {
      if (!silent || !hasLoadedRef.current) {
        setError(err?.message || 'Unable to load Training & Development records.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTraining();
    const unsub = subscribeLiveSync(
      ['tasks', 'employees', 'announcements'],
      () => loadTraining({ silent: true }),
      { pollIntervalMs: 0, triggerOnFocus: false, debounceMs: 400 }
    );
    return unsub;
  }, [loadTraining]);

  const metrics = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => ['completed', 'closed', 'done'].includes(String(t.status || '').toLowerCase())).length;
    const inProgress = tasks.filter((t) => String(t.status || '').toLowerCase() === 'in progress').length;
    const pending = Math.max(total - completed - inProgress, 0);
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, inProgress, pending, completionPct };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    if (statusFilter === 'All') return tasks;
    return tasks.filter((t) => String(t.status || '').toLowerCase() === statusFilter.toLowerCase());
  }, [tasks, statusFilter]);

  const handleAssignTraining = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      onTriggerToast?.('Program / Training title is required.');
      return;
    }
    setSaving(true);
    try {
      const targetEmp = employees.find((emp) => emp.id === form.assigneeId);
      await apiClient.post('/v1/tasks', {
        title: form.title.trim(),
        description: form.description.trim(),
        assigneeId: form.assigneeId || currentUser?.employeeId,
        assigneeName: targetEmp?.name || currentUser?.name,
        priority: form.priority,
        status: 'Pending',
        dueDate: form.dueDate || undefined,
        meta: { category: 'Training & Development' },
      });
      onTriggerToast?.(`Assigned training "${form.title.trim()}".`);
      setModalOpen(false);
      setForm({ title: '', description: '', assigneeId: '', priority: 'Medium', dueDate: '' });
      await loadTraining();
    } catch (err) {
      onTriggerToast?.(err?.message || 'Failed to assign training task.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkComplete = async (task) => {
    try {
      await apiClient.patch(`/v1/tasks/${encodeURIComponent(task.id)}`, {
        status: 'Completed',
        progress: 100,
      });
      onTriggerToast?.(`Marked "${task.title}" completed.`);
      await loadTraining();
    } catch (err) {
      onTriggerToast?.(err?.message || 'Unable to update training status.');
    }
  };

  return (
    <div className="w-full min-w-0 flex flex-col gap-4 text-left">
      <HrPageHeader
        eyebrow="Learning & Compliance"
        title="Training & Development"
        subtitle="Track mandatory compliance programs, upskilling assignments, and completion rates"
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="h-9 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Assign Training</span>
          </button>
        }
      />

      {error && <HrErrorState message={error} onRetry={loadTraining} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <HrStatCard title="Assigned Trainings" value={metrics.total} icon={GraduationCap} tone="blue" loading={loading} />
        <HrStatCard title="Completed" value={metrics.completed} subtitle={`${metrics.completionPct}% completion rate`} icon={CheckCircle2} tone="emerald" loading={loading} />
        <HrStatCard title="In Progress" value={metrics.inProgress} icon={Clock} tone="indigo" loading={loading} />
        <HrStatCard title="Pending" value={metrics.pending} icon={AlertCircle} tone="amber" loading={loading} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <HrSectionCard
          className="lg:col-span-8"
          title="Training Assignments"
          subtitle="Live records stored under Training & Development in PostgreSQL"
          count={filteredTasks.length}
          action={
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
            </select>
          }
        >
          {loading ? (
            <HrLoadingSkeleton rows={4} heightClass="h-10" />
          ) : filteredTasks.length === 0 ? (
            <HrEmptyState
              icon={BookOpen}
              title="No training assignments yet"
              description="Assign a compliance or upskilling program (e.g., POSH Awareness, Security Onboarding) using the button above."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                    <th className="py-2.5 px-3">Program</th>
                    <th className="py-2.5 px-3">Assignee</th>
                    <th className="py-2.5 px-3">Due Date</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTasks.map((t) => {
                    const isDone = ['completed', 'closed', 'done'].includes(String(t.status || '').toLowerCase());
                    return (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{t.title}</div>
                          {t.description && <div className="text-[11px] text-slate-500 truncate max-w-md">{t.description}</div>}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{t.assigneeName || t.assigneeId}</td>
                        <td className="py-2.5 px-3 text-slate-600 tabular-nums">{t.dueDate || '—'}</td>
                        <td className="py-2.5 px-3"><HrStatusBadge status={t.status} /></td>
                        <td className="py-2.5 px-3 text-right">
                          {!isDone ? (
                            <button
                              type="button"
                              onClick={() => handleMarkComplete(t)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Mark Complete
                            </button>
                          ) : (
                            <span className="text-[11px] text-emerald-700 font-semibold">Done</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </HrSectionCard>

        <HrSectionCard
          className="lg:col-span-4"
          title="Training Notices"
          subtitle="Announcements categorized as Training"
          count={announcements.length}
        >
          {announcements.length === 0 ? (
            <HrEmptyState
              icon={Megaphone}
              title="No training notices"
              description="Training announcements published under Announcements appear here."
            />
          ) : (
            <div className="space-y-2.5">
              {announcements.map((a) => (
                <div key={a.id} className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-xs font-bold text-slate-900">{a.title}</div>
                  <p className="text-[11px] text-slate-600 mt-1 line-clamp-3">{a.message}</p>
                </div>
              ))}
            </div>
          )}
        </HrSectionCard>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Assign Training Program</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAssignTraining} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Program Title *</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Annual POSH Awareness Training"
                  className="w-full h-9 rounded-lg border border-slate-300 px-3 text-slate-900"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Assign To Employee</label>
                <select
                  value={form.assigneeId}
                  onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
                  className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                >
                  <option value="">-- Self ({currentUser?.name || 'HR'}) --</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.id} · {emp.department})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Priority</label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description / Instructions</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Course link or completion instructions..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Assigning…' : 'Assign Program'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

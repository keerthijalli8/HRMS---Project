import React, { useState, useEffect } from 'react';
import { apiClient, getStoredToken } from '../../../api/index.js';
import { Icon } from './Icon.jsx';

function hasBackendSession() {
  const token = getStoredToken();
  return Boolean(token && !token.startsWith('hrms-test-only:'));
}

const INITIAL_OFFBOARDING = [
  {
    id: "EXIT-101",
    empId: "NEX-108",
    name: "Rahul Deshmukh",
    role: "Backend Engineer",
    department: "Engineering",
    resignationDate: "2026-11-01",
    lastWorkingDay: "2026-11-30",
    reason: "Higher Studies",
    status: "Clearance Pending", // 'Pending Approval' | 'Clearance Pending' | 'Completed'
    checklist: {
      itAssets: true,
      financeSettlement: false,
      managerHandover: true,
      exitInterview: false
    }
  },
  {
    id: "EXIT-102",
    empId: "NEX-114",
    name: "Neha Kulkarni",
    role: "QA Analyst",
    department: "Engineering",
    resignationDate: "2026-10-15",
    lastWorkingDay: "2026-11-15",
    reason: "Relocation",
    status: "Completed",
    checklist: {
      itAssets: true,
      financeSettlement: true,
      managerHandover: true,
      exitInterview: true
    }
  }
];

const CHECKLIST_ITEMS = [
  { key: "itAssets", label: "IT Assets & Laptop Return" },
  { key: "managerHandover", label: "Knowledge & Project Handover" },
  { key: "financeSettlement", label: "Finance & FnF Settlement" },
  { key: "exitInterview", label: "HR Exit Interview & NOC" }
];

export function Offboarding({ onTriggerToast }) {
  const [activeTab, setActiveTab] = useState("active"); // 'active' (Resignation & Clearance) | 'records' (Exit Records)
  const [records, setRecords] = useState(() => {
    try {
      const saved = localStorage.getItem('nexora_offboarding_records');
      return saved ? JSON.parse(saved) : INITIAL_OFFBOARDING;
    } catch {
      return INITIAL_OFFBOARDING;
    }
  });

  const [exitFilter, setExitFilter] = useState("All");
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [formData, setFormData] = useState({
    empId: "",
    name: "",
    role: "",
    department: "Engineering",
    resignationDate: new Date().toISOString().split('T')[0],
    lastWorkingDay: "",
    reason: "Better Career Opportunity"
  });

  useEffect(() => {
    if (!hasBackendSession()) return;
    let active = true;
    apiClient
      .get('/v1/offboarding')
      .then((res) => {
        if (active && Array.isArray(res?.data) && res.data.length) {
          setRecords(res.data);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    localStorage.setItem('nexora_offboarding_records', JSON.stringify(records));
  }, [records]);

  // Submit New Resignation
  const handleAddResignation = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.empId.trim()) return;

    const tempId = `EXIT-${Math.floor(100 + Math.random() * 900)}`;
    const newRecord = {
      id: tempId,
      ...formData,
      empId: formData.empId.toUpperCase(),
      status: "Pending Approval",
      checklist: {
        itAssets: false,
        financeSettlement: false,
        managerHandover: false,
        exitInterview: false
      }
    };

    setRecords(prev => [newRecord, ...prev]);
    setIsModalOpen(false);
    setFormData({
      empId: "",
      name: "",
      role: "",
      department: "Engineering",
      resignationDate: new Date().toISOString().split('T')[0],
      lastWorkingDay: "",
      reason: "Better Career Opportunity"
    });
    if (hasBackendSession()) {
      try {
        const res = await apiClient.post('/v1/offboarding', {
          employeeId: newRecord.empId,
          employeeName: newRecord.name,
          roleTitle: newRecord.role || 'Employee',
          department: newRecord.department,
          resignationDate: newRecord.resignationDate,
          lastWorkingDay: newRecord.lastWorkingDay || newRecord.resignationDate,
          reason: newRecord.reason,
          checklist: newRecord.checklist
        });
        if (res?.id) {
          setRecords(prev => prev.map(r => (r.id === tempId ? { ...r, id: res.id } : r)));
        }
      } catch (err) {
        console.warn('Failed to persist offboarding record:', err);
      }
    }
    onTriggerToast?.(`Resignation submitted for ${newRecord.name}`);
  };

  // Approve Resignation -> Move to Clearance
  const handleApproveResignation = (id) => {
    setRecords(prev =>
      prev.map(rec =>
        rec.id === id ? { ...rec, status: "Clearance Pending" } : rec
      )
    );
    if (hasBackendSession() && String(id).startsWith('EXIT_')) {
      apiClient.patch(`/v1/offboarding/${encodeURIComponent(id)}`, {
        clearanceStatus: "Clearance Pending"
      }).catch(() => {});
    }
    onTriggerToast?.("Resignation approved. Clearance checklist initiated.");
  };

  // Toggle Individual Checklist Item
  const handleToggleChecklist = (id, key) => {
    let nextChecklist = null;
    setRecords(prev =>
      prev.map(rec => {
        if (rec.id !== id) return rec;
        nextChecklist = {
          ...rec.checklist,
          [key]: !rec.checklist[key]
        };
        return {
          ...rec,
          checklist: nextChecklist
        };
      })
    );
    if (hasBackendSession() && String(id).startsWith('EXIT_') && nextChecklist) {
      apiClient.patch(`/v1/offboarding/${encodeURIComponent(id)}`, {
        checklist: nextChecklist
      }).catch(() => {});
    }
  };

  // Finalize Exit -> Move to Exit Records
  const handleCompleteExit = (rec) => {
    const allCleared = Object.values(rec.checklist).every(Boolean);
    if (!allCleared) {
      onTriggerToast?.("Please complete all 4 clearance checklist items before finalizing exit.");
      return;
    }

    setRecords(prev =>
      prev.map(item =>
        item.id === rec.id ? { ...item, status: "Completed" } : item
      )
    );
    if (hasBackendSession() && String(rec.id).startsWith('EXIT_')) {
      apiClient.patch(`/v1/offboarding/${encodeURIComponent(rec.id)}`, {
        clearanceStatus: "Completed"
      }).catch(() => {});
    }
    onTriggerToast?.(`Offboarding completed for ${rec.name}. Moved to Exit Records.`);
  };

  const activeOffboardings = records.filter(r => r.status !== "Completed");
  const completedExits = records.filter(r => r.status === "Completed");

  const filteredActive = activeOffboardings.filter(
    r => exitFilter === "All" || r.status === exitFilter
  );

  const filteredCompleted = completedExits;

  const summary = [
    {
      label: "Pending Approvals",
      count: records.filter(r => r.status === "Pending Approval").length,
      status: "Pending Approval",
      tab: "active"
    },
    {
      label: "Clearance Process",
      count: records.filter(r => r.status === "Clearance Pending").length,
      status: "Clearance Pending",
      tab: "active"
    },
    {
      label: "Completed Exits",
      count: completedExits.length,
      status: "All",
      tab: "records"
    }
  ];

  return (
    <div className="hr-admin-page flex flex-col gap-3 w-full min-w-0">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full">
        {summary.map(item => (
          <button
            key={item.label}
            type="button"
            aria-pressed={
              activeTab === item.tab && exitFilter === item.status
            }
            onClick={() => {
              setActiveTab(item.tab);
              setExitFilter(item.status);
            }}
            className="glass-card hr-admin-kpi text-left"
          >
            <span className="text-xs font-semibold text-muted">
              {item.label}
            </span>

            <span className="text-2xl font-bold font-num text-ink">
              {item.count}
            </span>
          </button>
        ))}
      </div>

      <div className="hr-admin-toolbar">

        <div className="hr-admin-tabs flex flex-wrap bg-surface2 p-1 rounded-xl border border-line">

          <button
            type="button"
            onClick={() => {
              setActiveTab("active");
              setExitFilter("All");
            }}
            className={
              "px-3 py-2 rounded-lg text-xs font-semibold " +
              (activeTab === "active"
                ? "bg-accent text-on-accent"
                : "text-ink")
            }
          >
            Resignations & Clearance ({activeOffboardings.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("records");
              setExitFilter("All");
            }}
            className={
              "px-3 py-2 rounded-lg text-xs font-semibold " +
              (activeTab === "records"
                ? "bg-accent text-on-accent"
                : "text-ink")
            }
          >
            Exit Records ({completedExits.length})
          </button>

        </div>

        <div className="flex flex-wrap items-center gap-2">

          {activeTab === "active" && (
            <select
              aria-label="Clearance status"
              value={exitFilter}
              onChange={e => setExitFilter(e.target.value)}
              className="rounded-lg px-3 py-2 text-xs"
            >
              <option value="All">All Active Records</option>
              <option value="Pending Approval">Pending Approval</option>
              <option value="Clearance Pending">Clearance Pending</option>
            </select>
          )}

          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="bg-accent text-on-accent px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            + Submit Resignation
          </button>

        </div>
      </div>

      {/* TAB 1: RESIGNATIONS & CLEARANCE CHECKLIST */}
      {activeTab === "active" && (
        <div className="flex flex-col gap-3 w-full">
          {filteredActive.length > 0 ? (
            filteredActive.map(rec => {
              const clearedCount = Object.values(rec.checklist).filter(Boolean).length;
              const isAllCleared = clearedCount === 4;

              return (
                <div key={rec.id} className="glass-card !p-4 border border-line rounded-xl w-full">
                  {/* Top Employee & Resignation Info */}
                  <div>
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <h3 className="text-base font-bold text-ink">{rec.name}</h3>
                        <p className="text-xs text-muted">{rec.empId} • {rec.role} ({rec.department})</p>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border ${
                        rec.status === "Pending Approval"
                          ? "bg-amber-500/15 text-warn border-amber-500/30"
                          : "bg-sky-500/15 text-accent border-sky-500/30"
                      }`}>
                        {rec.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 p-3 rounded-xl bg-surface2/50 border border-line/50 text-[11px]">
                      <div>
                        <span className="text-muted block">Resigned On</span>
                        <strong className="text-ink">{rec.resignationDate}</strong>
                      </div>
                      <div>
                        <span className="text-muted block">Last Working Day</span>
                        <strong className="text-ink">{rec.lastWorkingDay || "TBD"}</strong>
                      </div>
                      <div>
                        <span className="text-muted block">Reason</span>
                        <strong className="text-ink break-words block">{rec.reason}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Clearance Checklist */}
                  <div className="space-y-2">
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="font-semibold text-muted uppercase tracking-wider">Clearance Checklist</span>
                      <span className="font-bold text-accent">{clearedCount} / 4 Cleared</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {CHECKLIST_ITEMS.map(item => {
                        const checked = rec.checklist[item.key];
                        return (
                          <label
                            key={item.key}
                            className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                              checked
                                ? "bg-emerald-500/10 border-emerald-500/30 text-good"
                                : "bg-surface2/40 border-line/60 text-muted hover:text-ink"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={rec.status === "Pending Approval"}
                              onChange={() => handleToggleChecklist(rec.id, item.key)}
                              className="accent-emerald-400 cursor-pointer"
                            />
                            <span className="break-words">{item.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex justify-end gap-2 pt-3 border-t border-line/50">
                    {rec.status === "Pending Approval" ? (
                      <button
                        type="button"
                        onClick={() => handleApproveResignation(rec.id)}
                        className="bg-amber-500/20 hover:bg-amber-500/30 text-warn border border-amber-500/40 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
                      >
                        Approve Resignation
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleCompleteExit(rec)}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                          isAllCleared
                            ? "bg-emerald-500 text-slate-950 shadow hover:brightness-105"
                            : "bg-surface2 text-muted border border-line hover:text-ink"
                        }`}
                      >
                        Complete Exit & Archive
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="col-span-full glass-card p-10 border border-line/80 rounded-2xl text-center text-muted text-xs">
              No active resignation or clearance requests found.
            </div>
          )}
        </div>
      )}

      {/* TAB 2: COMPLETED EXIT RECORDS */}
      {activeTab === "records" && (
        <div className="glass-card !p-0 border border-line rounded-xl overflow-x-auto w-full">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line/60 text-muted uppercase text-[10px] tracking-wider bg-surface2/40">
                <th className="p-4 font-semibold">Employee</th>
                <th className="p-4 font-semibold">Role & Department</th>
                <th className="p-4 font-semibold">Resignation & LWD</th>
                <th className="p-4 font-semibold">Exit Reason</th>
                <th className="p-4 font-semibold text-right">Exit Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/40 text-xs">
              {filteredCompleted.length > 0 ? (
                filteredCompleted.map(rec => (
                  <tr key={rec.id} className="hover:bg-surface2/30 transition">
                    <td className="p-4">
                      <span className="font-semibold text-ink block">{rec.name}</span>
                      <span className="text-[11px] text-muted">{rec.empId} • {rec.id}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-ink block">{rec.role}</span>
                      <span className="text-[11px] text-muted">{rec.department}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-ink block">LWD: {rec.lastWorkingDay}</span>
                      <span className="text-[11px] text-muted">Resigned: {rec.resignationDate}</span>
                    </td>
                    <td className="p-4 text-ink/90">{rec.reason}</td>
                    <td className="p-4 text-right">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-good border border-emerald-500/30">
                        Relieved & Cleared
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" className="p-8 text-center text-muted text-xs">
                    No completed exit records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL: SUBMIT RESIGNATION */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="glass-card hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-surface2/80 border-b border-line p-4 flex justify-between items-center">
              <h3 className="font-semibold text-sm text-ink font-display">Submit Employee Resignation</h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-muted hover:text-ink text-lg font-bold cursor-pointer">×</button>
            </div>
            <form onSubmit={handleAddResignation} className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Employee ID *</label>
                  <input
                    type="text"
                    required
                    value={formData.empId}
                    onChange={(e) => setFormData({ ...formData, empId: e.target.value })}
                    placeholder="e.g. NEX-105"
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Tarun Kumar"
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Role</label>
                  <input
                    type="text"
                    required
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    placeholder="e.g. UI Developer"
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Department</label>
                  <select
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  >
                    <option value="Engineering">Engineering</option>
                    <option value="Product & Design">Product & Design</option>
                    <option value="HR & Operations">HR & Operations</option>
                    <option value="Sales & Marketing">Sales & Marketing</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Resignation Date</label>
                  <input
                    type="date"
                    required
                    value={formData.resignationDate}
                    onChange={(e) => setFormData({ ...formData, resignationDate: e.target.value })}
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Last Working Day *</label>
                  <input
                    type="date"
                    required
                    value={formData.lastWorkingDay}
                    onChange={(e) => setFormData({ ...formData, lastWorkingDay: e.target.value })}
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-muted mb-1">Exit Reason</label>
                <select
                  value={formData.reason}
                  onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                  className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                >
                  <option value="Better Career Opportunity">Better Career Opportunity</option>
                  <option value="Higher Studies">Higher Studies</option>
                  <option value="Relocation">Relocation</option>
                  <option value="Personal / Health Reasons">Personal / Health Reasons</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <button type="button" onClick={() => setIsModalOpen(false)} className="bg-surface2 text-ink px-4 py-2 rounded-xl text-xs font-semibold border border-line cursor-pointer">Cancel</button>
                <button type="submit" className="bg-accent text-on-accent px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer">Submit Resignation</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
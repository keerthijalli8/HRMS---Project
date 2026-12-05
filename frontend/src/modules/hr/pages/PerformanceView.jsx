import React, { useEffect, useState } from 'react';
import { apiClient, getStoredToken } from '../../../api/index.js';
import { Icon } from '../components/Icon.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { getPerformanceList } from '../data/performanceData.js';

function SummaryCards({ items, selected, onSelect }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 w-full">
      {items.map(item => (
        <button
          key={item.id}
          type="button"
          aria-pressed={selected === item.id}
          onClick={() => onSelect(item.id)}
          className="glass-card hr-admin-kpi text-left cursor-pointer"
          style={{
            minHeight: 86,
            borderColor: selected === item.id
              ? 'var(--accent)'
              : undefined
          }}
        >
          <div className="flex items-start justify-between gap-2 w-full">
            <span className="text-xs font-semibold text-ink">
              {item.label}
            </span>

            <Icon
              name={item.icon}
              className="w-4 h-4 text-accent shrink-0"
            />
          </div>

          <span className="text-xl font-bold font-num text-ink break-words">
            {item.value}
          </span>
        </button>
      ))}
    </div>
  );
}


export const PerformanceView = ({ currentUser }) => {

  const [filter, setFilter] = useState('all');
  const [dept, setDept] = useState('All');
  const [selected, setSelected] = useState(null);
  const [records, setRecords] = useState(() => getPerformanceList(currentUser));

  useEffect(() => {
    const baseRecords = getPerformanceList(currentUser);
    setRecords(baseRecords);

    const token = getStoredToken();
    if (!token || token.startsWith('hrms-test-only:')) return;

    let active = true;
    apiClient
      .get('/v1/performance')
      .then((res) => {
        if (!active || !Array.isArray(res?.data) || !res.data.length) return;
        const byId = new Map(baseRecords.map((e) => [e.employeeId, e]));
        res.data.forEach((r) => {
          const empId = r.employeeId;
          if (!empId) return;
          const prev = byId.get(empId) || {};
          byId.set(empId, {
            ...prev,
            employeeId: empId,
            name: r.employeeName || prev.name || empId,
            role: prev.role || 'Employee',
            dept: r.department || prev.dept || 'Engineering',
            overall: Number(r.overallScore ?? prev.overall ?? 80),
            rating: r.rating || prev.rating || 'Meets Expectations',
            status: r.status || prev.status || 'Reviewed',
            summary: r.comments || r.summary || prev.summary || ''
          });
        });
        setRecords([...byId.values()]);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [currentUser]);

  const reviewed = records.filter(
    r => r.status === 'Reviewed' && r.overall != null
  );

  const top = reviewed.filter(
    r => r.overall >= 85
  );

  const attention = reviewed.filter(
    r => r.overall < 65
  );

  const visible = (
    filter === 'reviewed'
      ? reviewed
      : filter === 'top'
      ? top
      : filter === 'attention'
      ? attention
      : records
  ).filter(r => dept === 'All' || r.dept === dept);

  const record = records.find(
    r => r.employeeId === selected
  );

  return (

    <div className="hr-admin-page flex flex-col gap-3 w-full min-w-0">

      <SummaryCards
        selected={filter}
        onSelect={id => {
          setFilter(id);
          setDept('All');
          setSelected(null);
        }}
        items={[
          {
            id:'all',
            label:'Total Employees',
            value:records.length,
            icon:'users'
          },
          {
            id:'reviewed',
            label:'Reviewed',
            value:reviewed.length,
            icon:'check-circle'
          },
          {
            id:'top',
            label:'Top Performers (85+)',
            value:top.length,
            icon:'trending-up'
          },
          {
            id:'attention',
            label:'Needs Improvement (<65)',
            value:attention.length,
            icon:'alert-triangle'
          }
        ]}
      />

      <div className="glass-card !p-0 overflow-hidden border border-line">

        <div className="p-3 flex flex-wrap items-center justify-between gap-2 border-b border-line">

          <div>
            <h3 className="text-sm font-semibold text-ink">
              Employee Performance Records
            </h3>

            <span className="text-xs text-muted">
              {visible.length} records - Demo appraisal data
            </span>
          </div>

          <select
            aria-label="Department"
            value={dept}
            onChange={e => setDept(e.target.value)}
            className="h-9 rounded-lg px-3 text-xs"
          >
            <option value="All">
              All Departments
            </option>

            {[...new Set(records.map(r => r.dept))]
              .sort()
              .map(d => (
                <option key={d}>{d}</option>
              ))
            }
          </select>

        </div>

        <div className="overflow-x-auto">

          <table className="w-full text-left text-xs">

            <thead className="bg-surface2 text-ink">
              <tr>
                {[
                  'Employee',
                  'Department',
                  'Score',
                  'Rating',
                  'Status',
                  'Actions'
                ].map(h => (
                  <th
                    key={h}
                    className="p-3 whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-line">

              {visible.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="p-8 text-center text-muted"
                  >
                    No matching performance records.
                  </td>
                </tr>
              )}

              {visible.map(r => (

                <tr
                  key={r.employeeId}
                  className="hover:bg-surface2/40"
                >

                  <td className="p-3">

                    <div className="flex items-center gap-2">

                      <Avatar name={r.name} />

                      <div>
                        <div className="font-semibold text-ink">
                          {r.name}
                        </div>

                        <div className="text-muted">
                          {r.employeeId}
                        </div>
                      </div>

                    </div>

                  </td>

                  <td className="p-3">
                    {r.dept}
                  </td>

                  <td className="p-3 font-semibold text-ink">
                    {r.overall == null
                      ? 'Not rated'
                      : r.overall + '%'}
                  </td>

                  <td className="p-3">
                    {r.ratingLabel}
                  </td>

                  <td className="p-3">
                    {r.status}
                  </td>

                  <td className="p-3">

                    <button
                      type="button"
                      onClick={() => setSelected(r.employeeId)}
                      className="h-8 px-3 rounded-lg border border-line text-accent font-semibold hover:border-accent"
                    >
                      View Details
                    </button>

                  </td>

                </tr>

              ))}

            </tbody>

          </table>

        </div>

      </div>


      {/* EMPLOYEE PERFORMANCE DETAILS */}

      {record && (

        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setSelected(null)}
        >

          <section
            role="dialog"
            aria-modal="true"
            aria-label="Performance details"
            onClick={e => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-xl border border-line p-4 text-ink text-xs"
            style={{
              background:'var(--surface-dark)'
            }}
          >

            <div className="flex items-center justify-between gap-3 border-b border-line pb-3">

              <div>
                <h2 className="text-sm font-bold">
                  {record.name}
                </h2>

                <p className="text-muted">
                  {record.employeeId} / {record.dept}
                </p>
              </div>

              <button
                type="button"
                aria-label="Close"
                onClick={() => setSelected(null)}
              >
                <Icon name="x" className="w-5 h-5" />
              </button>

            </div>

            <p className="my-3 text-muted">
              Demo appraisal data
            </p>

            <div className="grid grid-cols-2 gap-3">

              <div className="border border-line rounded-lg p-3">

                Overall Score

                <div className="text-xl font-bold">
                  {record.overall == null
                    ? 'Not rated'
                    : record.overall + '%'}
                </div>

              </div>

              <div className="border border-line rounded-lg p-3">

                Rating

                <div className="font-semibold mt-2">
                  {record.ratingLabel}
                </div>

              </div>

            </div>

            {(record.metrics || []).map(m => (

              <div
                key={m.key}
                className="flex justify-between border-b border-line py-3"
              >
                <span>{m.label}</span>
                <strong>{m.score}%</strong>
              </div>

            ))}

            {(record.goals || []).length > 0 && (
              <h3 className="font-semibold mt-4">
                Goals
              </h3>
            )}

            {(record.goals || []).map((g,i) => (

              <div
                key={i}
                className="flex items-center justify-between gap-3 border-b border-line py-3"
              >
                <span>{g.title}</span>
                <strong className="shrink-0">
                  {g.progress}%
                </strong>
              </div>

            ))}

            {record.feedback && (

              <div className="mt-3 rounded-lg border border-line p-3">

                <strong>Manager Feedback</strong>

                <p className="mt-2">
                  {record.feedback.text}
                </p>

              </div>

            )}

            <div className="flex justify-end mt-4">

              <button
                type="button"
                onClick={() => setSelected(null)}
                className="h-9 px-4 rounded-lg bg-accent text-on-accent font-semibold"
              >
                Close
              </button>

            </div>

          </section>

        </div>

      )}

    </div>

  );
};

export default PerformanceView;

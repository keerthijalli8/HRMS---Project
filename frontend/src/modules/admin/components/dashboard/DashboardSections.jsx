import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Bell,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  Clock3,
  FileBarChart2,
  KeyRound,
  MapPin,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { apiClient, hasBackendSession } from "../../../../api/index.js";
import { ConfirmationModal } from "../Modal";
import Modal from "../Modal";
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge, useAdminToast } from "../EnterpriseKit";
import { isEmployeeActive, isLeaveCoveringDate, normalizeLeaveDateKey } from "../../services/adminDashboardService";
import { isLateArrival } from "../../services/attendanceSettings";

const formatInr = (val) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(val || 0));

const formatShortDateTime = (val) => {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 16);
  return d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
};

export default function DashboardSections({
  data,
  kpis,
  loading,
  selectedDate,
  attendanceSettings,
  onRefresh,
  recruitmentModalOpen,
  onSetRecruitmentModalOpen,
}) {
  const navigate = useNavigate();
  const { showToast } = useAdminToast();
  const [activityTab, setActivityTab] = useState("audit");
  const [leaveReviewTarget, setLeaveReviewTarget] = useState(null);
  const [leaveReviewBusy, setLeaveReviewBusy] = useState(false);

  const employees = data.employees.data;
  const departments = data.departments.data;
  const attendance = data.attendance.data;
  const leaves = data.leaves.data;
  const payrollRuns = data.payrollRuns.data;
  const payslips = data.payslips.data;
  const jobs = data.jobs.data;
  const applicants = data.applicants.data;
  const auditLogs = data.auditLogs.data;
  const notifications = data.notifications.data;

  const recentEmployees = useMemo(() => {
    return [...employees]
      .sort((a, b) =>
        String(b.joiningDate || b.created_at || "").localeCompare(String(a.joiningDate || a.created_at || ""))
      )
      .slice(0, 5);
  }, [employees]);

  const deptBreakdown = useMemo(() => {
    const map = new Map();
    employees.filter(isEmployeeActive).forEach((e) => {
      const dept = e.department || "Unassigned";
      map.set(dept, (map.get(dept) || 0) + 1);
    });
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [employees]);

  const dayAttendance = useMemo(() => {
    const tz = attendanceSettings?.timezone || "Asia/Kolkata";
    const empById = new Map(employees.map((e) => [String(e.id), e]));
    return attendance
      .filter((rec) => normalizeLeaveDateKey(rec.workDate || rec.date, tz) === selectedDate)
      .map((rec) => {
        const emp = empById.get(String(rec.employeeId));
        const gpsLoc = rec.checkInLocation || rec.location || null;
        return {
          ...rec,
          employeeName: emp?.name || rec.employeeId,
          department: emp?.department || "—",
          isLate: String(rec.status || "").toLowerCase() === "late" || isLateArrival(rec.checkIn, attendanceSettings),
          hasGps: Boolean(gpsLoc?.address || (gpsLoc?.latitude !== undefined && gpsLoc?.longitude !== undefined)),
          gpsLabel: gpsLoc?.address || (gpsLoc?.latitude !== undefined ? `${gpsLoc.latitude}, ${gpsLoc.longitude}` : "No GPS"),
        };
      });
  }, [attendance, employees, selectedDate, attendanceSettings]);

  const gpsVerifiedCount = dayAttendance.filter((r) => r.hasGps).length;

  const pendingLeaves = useMemo(
    () => leaves.filter((lv) => String(lv.status || "").toLowerCase() === "pending").slice(0, 5),
    [leaves]
  );

  const leaveSummary = useMemo(() => {
    let approved = 0;
    let rejected = 0;
    const typeCounts = new Map();
    leaves.forEach((lv) => {
      const st = String(lv.status || "").toLowerCase();
      if (st === "approved") approved += 1;
      if (st === "rejected") rejected += 1;
      const t = lv.leaveType || "Leave";
      typeCounts.set(t, (typeCounts.get(t) || 0) + 1);
    });
    const onLeaveNames = leaves
      .filter((lv) => String(lv.status || "").toLowerCase() === "approved" && isLeaveCoveringDate(lv, selectedDate, attendanceSettings?.timezone))
      .map((lv) => lv.employeeName || lv.employeeId);
    return { approved, rejected, types: [...typeCounts.entries()].slice(0, 4), onLeaveNames };
  }, [leaves, selectedDate, attendanceSettings]);

  const payrollSummary = useMemo(() => {
    const latestRun = payrollRuns[0] || null;
    const totalGross = payrollRuns.reduce((s, r) => s + Number(r.totalGross ?? r.total_gross ?? 0), 0);
    const totalDeductions = payrollRuns.reduce((s, r) => s + Number(r.totalDeductions ?? r.total_deductions ?? 0), 0);
    const totalNet = payrollRuns.reduce((s, r) => s + Number(r.totalNet ?? r.total_net ?? 0), 0);
    const processedRuns = payrollRuns.filter((r) => ["approved", "processed", "finalized", "paid"].includes(String(r.status || "").toLowerCase())).length;
    const pendingRuns = payrollRuns.filter((r) => ["draft", "pending", "processing"].includes(String(r.status || "").toLowerCase())).length;
    return { latestRun, totalGross, totalDeductions, totalNet, processedRuns, pendingRuns, payslipCount: payslips.length };
  }, [payrollRuns, payslips]);

  const recruitmentSummary = useMemo(() => {
    const activeJobs = jobs.filter((j) => ["ACTIVE", "OPEN"].includes(String(j.status || "").toUpperCase()));
    const interviewCount = applicants.filter((a) => String(a.stage || "").toLowerCase().includes("interview")).length;
    const recentApplicants = [...applicants]
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
      .slice(0, 5);
    return { activeJobs, interviewCount, recentApplicants };
  }, [jobs, applicants]);

  const handleConfirmLeaveAction = async (comment) => {
    if (!leaveReviewTarget) return;
    const { item, nextStatus } = leaveReviewTarget;
    if (!hasBackendSession()) {
      showToast("Backend session required to review leave requests.", "warn");
      setLeaveReviewTarget(null);
      return;
    }
    setLeaveReviewBusy(true);
    try {
      await apiClient.patch(`/v1/leaves/${encodeURIComponent(item.id)}/review`, {
        status: nextStatus,
        comment: comment || (nextStatus === "Approved" ? "Approved by Admin" : "Rejected by Admin"),
      });
      showToast(`Leave request ${nextStatus.toLowerCase()}.`, "success");
      setLeaveReviewTarget(null);
      onRefresh?.();
    } catch (err) {
      showToast(err?.message || "Failed to update leave request.", "error");
    } finally {
      setLeaveReviewBusy(false);
    }
  };

  const quickActions = [
    { label: "Add Employee", desc: "Create a new employee profile", icon: UserPlus, path: "/admin/employees?action=add" },
    { label: "Add Department", desc: "Create or assign department", icon: Building2, path: "/admin/departments/add" },
    { label: "View Attendance", desc: "Daily logs & GPS punch history", icon: Clock3, path: "/admin/attendance" },
    { label: "Manage Leaves", desc: "Review leave requests & balances", icon: CalendarDays, path: "/admin/leaves" },
    { label: "Manage Payroll", desc: "Payroll runs & payslips", icon: Wallet, path: "/admin/payroll" },
    { label: "Manage Permissions", desc: "Role & user access controls", icon: KeyRound, path: "/admin/permissions" },
    { label: "View Reports", desc: "Analytics, usage & audit logs", icon: FileBarChart2, path: "/admin/reports" },
  ];

  return (
    <>
      <section className="ent-sections-grid" aria-label="Operational overview sections">
        {/* A. Employee Overview */}
        <article className="ent-section-card">
          <div className="ent-section-head">
            <div className="ent-section-title-group">
              <span className="ent-section-icon"><Users size={17} /></span>
              <div>
                <h3>Employee Overview</h3>
                <p>Workforce summary, recent joiners, and department spread</p>
              </div>
            </div>
            <button type="button" className="ent-link-btn" onClick={() => navigate("/admin/employees")}>
              Directory <ArrowRight size={13} />
            </button>
          </div>

          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : data.employees.error ? (
            <ErrorState message={data.employees.error} onRetry={onRefresh} />
          ) : (
            <>
              <div className="ent-mini-metrics">
                <div className="ent-mini-metric"><span>Total</span><strong>{kpis.totalEmployees}</strong></div>
                <div className="ent-mini-metric"><span>Active</span><strong>{kpis.activeEmployees}</strong></div>
                <div className="ent-mini-metric"><span>Inactive</span><strong>{kpis.inactiveEmployees}</strong></div>
                <div className="ent-mini-metric"><span>Departments</span><strong>{departments.length}</strong></div>
              </div>

              {deptBreakdown.length > 0 && (
                <div className="ent-list-rows">
                  {deptBreakdown.map(([dept, count]) => (
                    <div className="ent-list-row" key={dept}>
                      <div className="ent-list-row-main">
                        <strong>{dept}</strong>
                        <small>Active headcount</small>
                      </div>
                      <StatusBadge tone="navy">{count} staff</StatusBadge>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <p style={{ margin: "4px 0 8px", fontSize: 12, fontWeight: 700, color: "#475569" }}>
                  Recently Joined Employees
                </p>
                {recentEmployees.length ? (
                  <div className="ent-list-rows">
                    {recentEmployees.map((emp) => (
                      <div className="ent-list-row" key={emp.id}>
                        <div className="ent-list-row-main">
                          <strong>{emp.name}</strong>
                          <small>{emp.department} · {emp.designation || emp.role}</small>
                        </div>
                        <div className="ent-list-row-actions">
                          <StatusBadge>{emp.status || "Active"}</StatusBadge>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState title="No employees found" description="Create employees to populate directory statistics." />
                )}
              </div>
            </>
          )}
        </article>

        {/* B. Attendance Overview */}
        <article className="ent-section-card">
          <div className="ent-section-head">
            <div className="ent-section-title-group">
              <span className="ent-section-icon"><Clock3 size={17} /></span>
              <div>
                <h3>Attendance Overview</h3>
                <p>Daily summary and GPS punch verification for {selectedDate}</p>
              </div>
            </div>
            <button type="button" className="ent-link-btn" onClick={() => navigate("/admin/attendance/history")}>
              History <ArrowRight size={13} />
            </button>
          </div>

          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : data.attendance.error ? (
            <ErrorState message={data.attendance.error} onRetry={onRefresh} />
          ) : (
            <>
              <div className="ent-mini-metrics">
                <div className="ent-mini-metric"><span>Present</span><strong>{kpis.presentToday}</strong></div>
                <div className="ent-mini-metric"><span>Absent</span><strong>{kpis.absentToday}</strong></div>
                <div className="ent-mini-metric"><span>Late</span><strong>{kpis.lateToday}</strong></div>
                <div className="ent-mini-metric"><span>GPS Punches</span><strong>{gpsVerifiedCount}</strong></div>
              </div>

              {dayAttendance.length ? (
                <div className="ent-list-rows">
                  {dayAttendance.slice(0, 5).map((rec) => (
                    <div className="ent-list-row" key={`${rec.id || rec.employeeId}-${rec.workDate || rec.date}`}>
                      <div className="ent-list-row-main">
                        <strong>{rec.employeeName}</strong>
                        <small>
                          <MapPin size={11} style={{ display: "inline", verticalAlign: "-1px", marginRight: 3 }} />
                          In: {rec.checkIn || "--"} · {rec.gpsLabel}
                        </small>
                      </div>
                      <StatusBadge tone={rec.isLate ? "warn" : "good"}>
                        {rec.isLate ? "Late" : "Present"}
                      </StatusBadge>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No attendance punches recorded"
                  description={`No check-ins recorded for ${selectedDate}.`}
                />
              )}
            </>
          )}
        </article>

        {/* C. Leave Management */}
        <article className="ent-section-card">
          <div className="ent-section-head">
            <div className="ent-section-title-group">
              <span className="ent-section-icon"><CalendarDays size={17} /></span>
              <div>
                <h3>Leave Management</h3>
                <p>Pending approvals, leave breakdown, and quick review</p>
              </div>
            </div>
            <button type="button" className="ent-link-btn" onClick={() => navigate("/admin/leaves")}>
              Manage Leaves <ArrowRight size={13} />
            </button>
          </div>

          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : data.leaves.error ? (
            <ErrorState message={data.leaves.error} onRetry={onRefresh} />
          ) : (
            <>
              <div className="ent-mini-metrics">
                <div className="ent-mini-metric"><span>Pending</span><strong>{kpis.pendingLeaveRequests}</strong></div>
                <div className="ent-mini-metric"><span>Approved</span><strong>{leaveSummary.approved}</strong></div>
                <div className="ent-mini-metric"><span>Rejected</span><strong>{leaveSummary.rejected}</strong></div>
                <div className="ent-mini-metric"><span>On Leave</span><strong>{kpis.onLeaveToday}</strong></div>
              </div>

              {pendingLeaves.length ? (
                <div className="ent-list-rows">
                  {pendingLeaves.map((lv) => (
                    <div className="ent-list-row" key={lv.id}>
                      <div className="ent-list-row-main">
                        <strong>{lv.employeeName || lv.employeeId}</strong>
                        <small>{lv.leaveType} · {lv.startDate} to {lv.endDate} ({lv.days}d)</small>
                      </div>
                      <div className="ent-list-row-actions">
                        <button
                          type="button"
                          className="ent-btn ent-btn-primary"
                          style={{ minHeight: 28, padding: "3px 9px", fontSize: 11.5 }}
                          onClick={() => setLeaveReviewTarget({ item: lv, nextStatus: "Approved" })}
                          title="Approve leave"
                        >
                          <Check size={13} /> Approve
                        </button>
                        <button
                          type="button"
                          className="ent-btn ent-btn-danger"
                          style={{ minHeight: 28, padding: "3px 9px", fontSize: 11.5 }}
                          onClick={() => setLeaveReviewTarget({ item: lv, nextStatus: "Rejected" })}
                          title="Reject leave"
                        >
                          <X size={13} /> Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="No pending leave requests" description="All employee leave applications are reviewed." />
              )}
            </>
          )}
        </article>

        {/* D. Payroll Overview */}
        <article className="ent-section-card">
          <div className="ent-section-head">
            <div className="ent-section-title-group">
              <span className="ent-section-icon"><Wallet size={17} /></span>
              <div>
                <h3>Payroll Overview</h3>
                <p>Processed runs, pending runs, and aggregate payouts</p>
              </div>
            </div>
            <button type="button" className="ent-link-btn" onClick={() => navigate("/admin/payroll")}>
              Payroll <ArrowRight size={13} />
            </button>
          </div>

          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : data.payrollRuns.error ? (
            <ErrorState message={data.payrollRuns.error} onRetry={onRefresh} />
          ) : (
            <>
              <div className="ent-mini-metrics">
                <div className="ent-mini-metric"><span>Gross Total</span><strong>{formatInr(payrollSummary.totalGross)}</strong></div>
                <div className="ent-mini-metric"><span>Deductions</span><strong>{formatInr(payrollSummary.totalDeductions)}</strong></div>
                <div className="ent-mini-metric"><span>Net Total</span><strong>{formatInr(payrollSummary.totalNet)}</strong></div>
                <div className="ent-mini-metric"><span>Pending Runs</span><strong>{payrollSummary.pendingRuns}</strong></div>
              </div>

              {payrollRuns.length ? (
                <div className="ent-list-rows">
                  {payrollRuns.slice(0, 4).map((run) => (
                    <div className="ent-list-row" key={run.id}>
                      <div className="ent-list-row-main">
                        <strong>Period: {run.payPeriod || run.pay_period}</strong>
                        <small>{run.employeeCount ?? run.employee_count ?? 0} employees · Net {formatInr(run.totalNet ?? run.total_net)}</small>
                      </div>
                      <StatusBadge>{run.status || "Draft"}</StatusBadge>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="No payroll runs recorded" description="Generate a payroll run in Payroll Management to track disbursements." />
              )}
            </>
          )}
        </article>

        {/* E. Recruitment Overview */}
        <article className="ent-section-card" id="recruitment-overview">
          <div className="ent-section-head">
            <div className="ent-section-title-group">
              <span className="ent-section-icon"><BriefcaseBusiness size={17} /></span>
              <div>
                <h3>Recruitment Overview</h3>
                <p>Open positions, active applicants, and hiring pipeline</p>
              </div>
            </div>
            <button
              type="button"
              className="ent-link-btn"
              onClick={() => onSetRecruitmentModalOpen?.(true)}
            >
              Inspect Pipeline <ArrowRight size={13} />
            </button>
          </div>

          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : (data.jobs.error || data.applicants.error) ? (
            <ErrorState message={data.jobs.error || data.applicants.error} onRetry={onRefresh} />
          ) : (
            <>
              <div className="ent-mini-metrics">
                <div className="ent-mini-metric"><span>Open Positions</span><strong>{kpis.openPositions}</strong></div>
                <div className="ent-mini-metric"><span>Active Jobs</span><strong>{recruitmentSummary.activeJobs.length}</strong></div>
                <div className="ent-mini-metric"><span>Applicants</span><strong>{applicants.length}</strong></div>
                <div className="ent-mini-metric"><span>Interviewing</span><strong>{recruitmentSummary.interviewCount}</strong></div>
              </div>

              {recruitmentSummary.recentApplicants.length ? (
                <div className="ent-list-rows">
                  {recruitmentSummary.recentApplicants.map((app) => (
                    <div className="ent-list-row" key={app.id}>
                      <div className="ent-list-row-main">
                        <strong>{app.name || app.fullName}</strong>
                        <small>{app.role || "Candidate"} · {app.email}</small>
                      </div>
                      <StatusBadge>{app.stage || "Applied"}</StatusBadge>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="No candidates in pipeline" description="Open positions and applicants from Recruitment will appear here." />
              )}
            </>
          )}
        </article>

        {/* F. Recent Activities */}
        <article className="ent-section-card">
          <div className="ent-section-head">
            <div className="ent-section-title-group">
              <span className="ent-section-icon">
                {activityTab === "audit" ? <ShieldCheck size={17} /> : <Bell size={17} />}
              </span>
              <div>
                <h3>Recent Activities</h3>
                <p>Audit events and system notifications</p>
              </div>
            </div>
            <div className="ent-segmented">
              <button
                type="button"
                className={activityTab === "audit" ? "is-active" : ""}
                onClick={() => setActivityTab("audit")}
              >
                Audit ({auditLogs.length})
              </button>
              <button
                type="button"
                className={activityTab === "notifications" ? "is-active" : ""}
                onClick={() => setActivityTab("notifications")}
              >
                Alerts ({notifications.length})
              </button>
            </div>
          </div>

          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : activityTab === "audit" ? (
            data.auditLogs.error ? (
              <ErrorState message={data.auditLogs.error} onRetry={onRefresh} />
            ) : auditLogs.length ? (
              <>
                <div className="ent-list-rows">
                  {auditLogs.slice(0, 5).map((evt, idx) => (
                    <div className="ent-list-row" key={evt.id || idx}>
                      <div className="ent-list-row-main">
                        <strong>{evt.actor || "System"} · {evt.action || "Event"}</strong>
                        <small>{evt.summary || evt.description || evt.module}</small>
                      </div>
                      <small style={{ fontSize: 11, color: "#64748b", whiteSpace: "nowrap" }}>
                        {formatShortDateTime(evt.timestamp || evt.createdAt)}
                      </small>
                    </div>
                  ))}
                </div>
                <div>
                  <button type="button" className="ent-link-btn" onClick={() => navigate("/admin/reports?section=audit")}>
                    Open Audit Logs <ArrowRight size={13} />
                  </button>
                </div>
              </>
            ) : (
              <EmptyState title="No audit events" description="Administrative activity logs will appear here." />
            )
          ) : data.notifications.error ? (
            <ErrorState message={data.notifications.error} onRetry={onRefresh} />
          ) : notifications.length ? (
            <>
              <div className="ent-list-rows">
                {notifications.slice(0, 5).map((n) => (
                  <div className="ent-list-row" key={n.id}>
                    <div className="ent-list-row-main">
                      <strong>{n.title || "Notification"}</strong>
                      <small>{n.message || n.desc || ""}</small>
                    </div>
                    <StatusBadge tone={n.isRead ? "neutral" : "info"}>
                      {n.isRead ? "Read" : "Unread"}
                    </StatusBadge>
                  </div>
                ))}
              </div>
              <div>
                <button type="button" className="ent-link-btn" onClick={() => navigate("/admin/notifications")}>
                  View All Notifications <ArrowRight size={13} />
                </button>
              </div>
            </>
          ) : (
            <EmptyState title="No notifications" description="System notifications will appear here." />
          )}
        </article>

        {/* G. Quick Actions */}
        <article className="ent-section-card is-full">
          <div className="ent-section-head">
            <div className="ent-section-title-group">
              <span className="ent-section-icon"><Building2 size={17} /></span>
              <div>
                <h3>Quick Actions</h3>
                <p>Direct shortcuts to core HRMS administration workflows</p>
              </div>
            </div>
          </div>
          <div className="ent-quick-actions-grid">
            {quickActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.path}
                  type="button"
                  className="ent-quick-action-card"
                  onClick={() => navigate(act.path)}
                >
                  <span className="ent-quick-action-icon" aria-hidden="true">
                    <Icon size={17} />
                  </span>
                  <span>
                    <strong>{act.label}</strong>
                    <small>{act.desc}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </article>
      </section>

      <ConfirmationModal
        open={Boolean(leaveReviewTarget)}
        title={leaveReviewTarget?.nextStatus === "Approved" ? "Approve Leave Request" : "Reject Leave Request"}
        message={
          leaveReviewTarget
            ? `${leaveReviewTarget.nextStatus === "Approved" ? "Approve" : "Reject"} ${leaveReviewTarget.item.leaveType} for ${leaveReviewTarget.item.employeeName || leaveReviewTarget.item.employeeId} (${leaveReviewTarget.item.startDate} to ${leaveReviewTarget.item.endDate})?`
            : ""
        }
        confirmLabel={leaveReviewTarget?.nextStatus === "Approved" ? "Approve Leave" : "Reject Leave"}
        variant={leaveReviewTarget?.nextStatus === "Rejected" ? "danger" : "primary"}
        busy={leaveReviewBusy}
        inputLabel="Review comment (optional)"
        inputPlaceholder="Add note for employee..."
        onConfirm={handleConfirmLeaveAction}
        onCancel={() => !leaveReviewBusy && setLeaveReviewTarget(null)}
      />

      <Modal
        open={Boolean(recruitmentModalOpen)}
        title="Recruitment Pipeline Overview"
        subtitle="Live job postings and applicant stages from Recruitment database"
        onClose={() => onSetRecruitmentModalOpen?.(false)}
        maxWidth={720}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <h4 style={{ margin: "0 0 8px", fontSize: 13.5, fontWeight: 700, color: "#0f172a" }}>
              Open Job Postings ({recruitmentSummary.activeJobs.length})
            </h4>
            {recruitmentSummary.activeJobs.length ? (
              <div className="ent-list-rows">
                {recruitmentSummary.activeJobs.map((job) => (
                  <div className="ent-list-row" key={job.id}>
                    <div className="ent-list-row-main">
                      <strong>{job.title}</strong>
                      <small>{job.department || job.dept} · {job.location} · {job.employmentType || job.type}</small>
                    </div>
                    <StatusBadge tone="info">{job.openings || 1} openings</StatusBadge>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No open job postings" description="No active recruitment postings found." />
            )}
          </div>

          <div>
            <h4 style={{ margin: "0 0 8px", fontSize: 13.5, fontWeight: 700, color: "#0f172a" }}>
              Applicants ({applicants.length})
            </h4>
            {applicants.length ? (
              <div className="ent-list-rows">
                {applicants.map((app) => (
                  <div className="ent-list-row" key={app.id}>
                    <div className="ent-list-row-main">
                      <strong>{app.name || app.fullName}</strong>
                      <small>{app.role} · {app.email} {app.expectedCtc ? `· CTC ${app.expectedCtc}` : ""}</small>
                    </div>
                    <StatusBadge>{app.stage || "Applied"}</StatusBadge>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No applicants" description="No recruitment applicants recorded." />
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}

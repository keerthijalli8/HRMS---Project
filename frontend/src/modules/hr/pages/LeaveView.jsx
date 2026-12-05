import React, { useState, useEffect, useMemo } from 'react';
import { KPITile } from '../components/KPITile.jsx';
import { LeaveCalendar } from '../components/LeaveCalendar.jsx';
import { HolidayCalendarPanel } from '../components/HolidayCalendarPanel.jsx';
import { loadHolidays, syncHolidaysFromApi } from '../services/holidayStore.js';
import { PendingLeaveApprovals } from '../components/leave/PendingLeaveApprovals.jsx';
import { loadLeaveRequests, getEmployeeLeaveBalance, canUserApproveLeave, subscribeLeave, syncLeavesFromApi } from '../services/leaveService.js';
import { ApplyLeaveModal } from '../components/leave/ApplyLeaveModal.jsx';
import { Icon } from '../components/Icon.jsx';


export const LeaveView = ({ currentUser, selectedCalDay, setSelectedCalDay, onTriggerToast }) => {
  const [activeTab, setActiveTab] = useState(() => {
    try {
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        if (params.get("tab") === "holidays") return "holidays";
      }
      const saved = sessionStorage.getItem("hrms_leave_tab");
      if (saved === "holidays") {
        sessionStorage.removeItem("hrms_leave_tab");
        return "holidays";
      }
    } catch (e) {}
    return "leave";
  });

  const [holidays, setHolidays] = useState(() => loadHolidays());
  const [leaveRequests, setLeaveRequests] = useState(() => loadLeaveRequests());
  const [selectedKpi, setSelectedKpi] = useState(null);
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);

  const isPrivileged = useMemo(() => {
    const r = (currentUser?.systemRole || currentUser?.role || "").toLowerCase();
    return r.includes("hr") || r.includes("admin") || r.includes("manager");
  }, [currentUser]);

  useEffect(() => {
    const handleSync = () => setHolidays(loadHolidays());
    window.addEventListener("hrms_holidays_updated", handleSync);
    window.addEventListener("storage", handleSync);

    const unsubLeave = subscribeLeave(() => {
      setLeaveRequests(loadLeaveRequests());
    });

    syncHolidaysFromApi().catch(() => {});
    syncLeavesFromApi().catch(() => {});

    return () => {
      window.removeEventListener("hrms_holidays_updated", handleSync);
      window.removeEventListener("storage", handleSync);
      unsubLeave();
    };
  }, []);

  const handleTabSwitch = (tab) => {
    setActiveTab(tab);
    setSelectedKpi(null);
    try {
      const url = new URL(window.location.href);
      url.pathname = "/hr/leave";
      if (tab === "holidays") {
        url.searchParams.set("tab", "holidays");
      } else {
        url.searchParams.delete("tab");
      }
      window.history.replaceState({}, "", url.toString());
    } catch (e) {}
  };

  const todayIso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());

  const monthKey = todayIso.slice(0, 7);
  const yearKey = todayIso.slice(0, 4);

  const monthLabel = new Intl.DateTimeFormat("en-IN", {
    month: "short",
    timeZone: "Asia/Kolkata"
  }).format(new Date());

  const employeeId = String(
    currentUser?.employeeId || currentUser?.id || ""
  ).toLowerCase();

  const myRequests = leaveRequests.filter(
    r => employeeId &&
      String(r.employeeId || "").toLowerCase() === employeeId
  );

  const scopedRequests = isPrivileged
    ? leaveRequests.filter(r =>
        (employeeId &&
          String(r.employeeId || "").toLowerCase() === employeeId) ||
        canUserApproveLeave(currentUser, r)
      )
    : myRequests;

  const onLeaveToday = scopedRequests.filter(r =>
    r.status === "Approved" &&
    r.startDate <= todayIso &&
    (r.endDate || r.startDate) >= todayIso
  );

  const onLeaveCount = new Set(
    onLeaveToday.map(r => r.employeeId)
  ).size;

  const pendingRequests = scopedRequests.filter(
    r => r.status === "Pending"
  );

  const pendingCount = pendingRequests.length;

  const approvedMonth = scopedRequests.filter(r =>
    r.status === "Approved" &&
    String(r.startDate || "").startsWith(monthKey)
  );

  const approvedYear = myRequests.filter(r =>
    r.status === "Approved" &&
    String(r.startDate || "").startsWith(yearKey)
  );

  const leavesTaken = approvedYear.reduce(
    (sum, r) => sum + (Number(r.daysCount) || 0), 0
  );

  const balance = getEmployeeLeaveBalance(
    currentUser?.employeeId || currentUser?.id
  );

  const currentMonthHolidays = holidays.filter(h =>
    String(h.date || "").startsWith(monthKey) &&
    h.status === "Active" &&
    !h.isOptional
  );

  const officialNovCount = currentMonthHolidays.length;

  const novHolidaySummary = currentMonthHolidays
    .map(h => `${h.name.split(" ")[0]} (${Number(h.date.slice(-2))} ${monthLabel})`)
    .slice(0, 2)
    .join(" & ") || "No official holidays";

  const kpiDetails = {
    today: {
      title: "Employees On Leave Today",
      records: onLeaveToday
    },
    pending: {
      title: "Pending Leave Requests",
      records: pendingRequests
    },
    approved: {
      title: `Approved Leaves (${monthLabel})`,
      records: approvedMonth
    },
    taken: {
      title: "Approved Leave Records This Year",
      records: approvedYear
    }
  };

  const toggleKpi = key =>
    setSelectedKpi(prev => prev === key ? null : key);
  return (
    <div className="flex flex-col gap-3 w-full min-w-0">
      {/* ================= UNIFIED SLIM PAGE HEADER ================= */}
      <div className="glass-card !p-3 border border-line rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 w-full">
          {/* Segmented Tab Switcher */}
          <div
            role="tablist"
            aria-label="Leave Management Navigation"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg border border-line bg-surface2/70"
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                handleTabSwitch(activeTab === "leave" ? "holidays" : "leave");
              }
            }}
          >
            <button
              type="button"
              role="tab"
              id="tab-leave-overview"
              aria-selected={activeTab === "leave"}
              aria-controls="tabpanel-leave-overview"
              tabIndex={activeTab === "leave" ? 0 : -1}
              onClick={() => handleTabSwitch("leave")}
              className={`h-8 px-3 rounded-md text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === "leave"
                  ? "bg-accent text-on-accent shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
            >
              <Icon name="calendar" className="w-3.5 h-3.5" />
              <span>Leave Overview</span>
              {pendingCount > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold font-data ${
                    activeTab === "leave" ? "bg-black/20 text-on-accent" : "bg-surface border border-line text-muted"
                  }`}
                >
                  {pendingCount}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              id="tab-leave-holidays"
              aria-selected={activeTab === "holidays"}
              aria-controls="tabpanel-leave-holidays"
              tabIndex={activeTab === "holidays" ? 0 : -1}
              onClick={() => handleTabSwitch("holidays")}
              className={`h-8 px-3 rounded-md text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === "holidays"
                  ? "bg-accent text-on-accent shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
            >
              <Icon name="sun" className="w-3.5 h-3.5" />
              <span>Holiday Calendar</span>
              {officialNovCount > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold font-data ${
                    activeTab === "holidays" ? "bg-black/20 text-on-accent" : "bg-surface border border-line text-muted"
                  }`}
                >
                  {officialNovCount}
                </span>
              )}
            </button>
          </div>

          {/* Apply Leave Button: Available to ALL users (Employees, Managers & HR) */}
          <button
            type="button"
            onClick={() => setIsApplyModalOpen(true)}
            className="h-9 px-4 rounded-lg bg-accent text-on-accent font-semibold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap hover:brightness-105 active:scale-[0.98] transition cursor-pointer shadow-sm"
          >
            <Icon name="plus" className="w-3.5 h-3.5" />
            <span>Apply Leave</span>
          </button>
        </div>
      </div>

      {/* ================= TAB 1: LEAVE OVERVIEW ================= */}
      {activeTab === "leave" && (
        <div
          role="tabpanel"
          id="tabpanel-leave-overview"
          aria-labelledby="tab-leave-overview"
          className="flex flex-col gap-3 min-w-0 animate-fade-in"
        >
          {/* Role-Aware KPI Row */}
          {isPrivileged ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 items-stretch w-full min-w-0">
              <KPITile hideSuffix={true}
                metric={String(onLeaveCount)}
                label="On Leave Today"
                icon="users"
                trend="Active Absences"
                onClick={() => toggleKpi("today")}
              />
              <KPITile hideSuffix={true}
                metric={String(pendingCount)}
                label="Pending Approvals"
                icon="alert-triangle"
                trend={pendingCount > 0 ? "Requires Sign-off" : "All Clear"}
                onClick={() => toggleKpi("pending")}
                isWarn={pendingCount > 0}
              />
              <KPITile hideSuffix={true}
                metric={String(approvedMonth.length)}
                label={`Approved (${monthLabel})`}
                icon="check-circle"
                trend="Approved Requests"
                onClick={() => toggleKpi("approved")}
              />
              <KPITile hideSuffix={true}
                metric={String(officialNovCount)}
                label={`Public Holidays (${monthLabel})`}
                icon="calendar"
                trend={novHolidaySummary}
                onClick={() => handleTabSwitch("holidays")}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 items-stretch w-full min-w-0">
              <KPITile hideSuffix={true}
                metric={String(balance.total)}
                label="Leave Balance"
                icon="briefcase"
                trend="CL + SL + PL Available"
              />
              <KPITile hideSuffix={true}
                metric={String(pendingCount)}
                label="Pending Requests"
                icon="clock"
                trend={pendingCount > 0 ? "Awaiting Approval" : "No Pending"}
                onClick={() => toggleKpi("pending")}
                isWarn={pendingCount > 0}
              />
              <KPITile hideSuffix={true}
                metric={String(leavesTaken)}
                label="Leaves Taken (YTD)"
                icon="check-circle"
                trend="Approved Days"
                onClick={() => toggleKpi("taken")}
              />
              <KPITile hideSuffix={true}
                metric={String(officialNovCount)}
                label={`Public Holidays (${monthLabel})`}
                icon="calendar"
                trend={novHolidaySummary}
                onClick={() => handleTabSwitch("holidays")}
              />
            </div>
          )}

                    {selectedKpi && kpiDetails[selectedKpi] && (
            <div className="glass-card !p-3 border border-line rounded-xl min-w-0">
              <div className="flex items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-ink">
                    {kpiDetails[selectedKpi].title}
                  </h3>
                  <span className="px-2 py-0.5 rounded-md bg-surface2 border border-line text-xs text-ink">
                    {kpiDetails[selectedKpi].records.length}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedKpi(null)}
                  className="h-8 px-3 rounded-lg bg-surface2 border border-line text-xs font-semibold text-ink"
                >
                  Close
                </button>
              </div>

              <div className="overflow-x-auto w-full">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface2 text-muted border-b border-line">
                    <tr>
                      <th className="p-3">Employee</th>
                      <th className="p-3">Department</th>
                      <th className="p-3">Leave Type</th>
                      <th className="p-3">From</th>
                      <th className="p-3">To</th>
                      <th className="p-3">Days</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {kpiDetails[selectedKpi].records.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-muted">
                          No leave records found.
                        </td>
                      </tr>
                    ) : (
                      kpiDetails[selectedKpi].records.map(r => (
                        <tr key={r.id} className="hover:bg-surface2/40">
                          <td className="p-3">
                            <div className="font-semibold text-ink">
                              {r.employeeName}
                            </div>
                            <div className="text-[10px] text-muted">
                              {r.employeeId}
                            </div>
                          </td>
                          <td className="p-3 text-muted">{r.department}</td>
                          <td className="p-3 text-ink">{r.leaveType}</td>
                          <td className="p-3 text-ink whitespace-nowrap">{r.startDate}</td>
                          <td className="p-3 text-ink whitespace-nowrap">{r.endDate || r.startDate}</td>
                          <td className="p-3 text-ink">{r.daysCount}</td>
                          <td className="p-3">
                            <span className="px-2 py-1 rounded-md bg-surface2 border border-line font-semibold text-ink">
                              {r.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Calendar and Requests Panel */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start w-full min-w-0">
            <div className="glass-card !p-4 border border-line rounded-xl min-w-0 w-full">
              <LeaveCalendar
                selectedDate={selectedCalDay}
                onSelectDate={(d) => setSelectedCalDay(d)}
              />
            </div>

            <div className="min-w-0 w-full">
              <PendingLeaveApprovals
                currentUser={currentUser}
                onTriggerToast={onTriggerToast}
                showTabs={true}
              />
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: HOLIDAY CALENDAR PANEL ================= */}
      {activeTab === "holidays" && (
        <div
          role="tabpanel"
          id="tabpanel-leave-holidays"
          aria-labelledby="tab-leave-holidays"
          className="animate-fade-in"
        >
          <HolidayCalendarPanel
            currentUser={currentUser}
            onTriggerToast={onTriggerToast}
          />
        </div>
      )}

      {/* Apply Leave Modal */}
      <ApplyLeaveModal
        isOpen={isApplyModalOpen}
        onClose={() => setIsApplyModalOpen(false)}
        currentUser={currentUser}
        onTriggerToast={onTriggerToast}
      />
    </div>
  );
};
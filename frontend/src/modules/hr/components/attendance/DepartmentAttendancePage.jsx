import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Icon } from '../Icon.jsx';
import { DepartmentHeader } from './DepartmentHeader.jsx';
import { DepartmentTabs } from './DepartmentTabs.jsx';
import { DepartmentSummaryCards } from './DepartmentSummaryCards.jsx';
import { DepartmentFilters } from './DepartmentFilters.jsx';
import { DepartmentEmployeeTable } from './DepartmentEmployeeTable.jsx';
import { BulkActionsBar } from './BulkActionsBar.jsx';
import { EmployeeAttendanceDrawer } from './EmployeeAttendanceDrawer.jsx';
import { ManualCorrectionModal } from './ManualCorrectionModal.jsx';
import { ApprovalsPanel } from './ApprovalsPanel.jsx';
import { MonthlyMatrix } from './MonthlyMatrix.jsx';
import { AttendanceInsights } from './AttendanceInsights.jsx';
import {
  getDepartmentAttendance,
  getDepartmentRequests,
  getAttendanceInsights,
  bulkMarkAttendance,
  sendAttendanceReminder,
  subscribeAttendanceService,
  isHRorAdmin
} from '../../services/attendanceService.js';

const LOC_STORAGE_PREFIX = 'hrms_attendance_area_city_v1';

function buildGoogleMapUrl(loc) {
  if (!loc) return '';
  if (typeof loc.lat === 'number' && typeof loc.lng === 'number') {
    return `https://www.google.com/maps?q=${loc.lat},${loc.lng}`;
  }
  if (loc.areaCity) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loc.areaCity)}`;
  }
  return '';
}

function getEmployeeStoredLocations(emp, dateKey) {
  const keys = [
    emp?.employeeId,
    emp?.id,
    'default'
  ].filter(Boolean);

  for (const id of keys) {
    try {
      const raw = localStorage.getItem(`${LOC_STORAGE_PREFIX}_${id}_${dateKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.checkIn || parsed.checkOut)) {
          return parsed;
        }
      }
    } catch {}
  }

  const checkInLoc =
    emp?.checkInLocation && typeof emp.checkInLocation === 'object'
      ? emp.checkInLocation
      : emp?.checkInLocation
      ? { areaCity: String(emp.checkInLocation) }
      : null;

  const checkOutLoc =
    emp?.checkOutLocation && typeof emp.checkOutLocation === 'object'
      ? emp.checkOutLocation
      : emp?.checkOutLocation
      ? { areaCity: String(emp.checkOutLocation) }
      : null;

  return { checkIn: checkInLoc, checkOut: checkOutLoc };
}

export const DepartmentAttendancePage = ({
  departmentId,
  selectedDate,
  onDateChange,
  onBack,
  onNavigateAttendance,
  currentUser,
  onTriggerToast
}) => {
  const [dataVersion, setDataVersion] = useState(0);
  const [activeSubTab, setActiveSubTab] = useState("daily");

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      return urlParams.get("status") || "All";
    } catch (e) {
      return "All";
    }
  });
  const [mode, setMode] = useState("All");
  const [shift, setShift] = useState("All");
  const [page, setPage] = useState(1);

  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState([]);
  const [selectedEmployeeForDrawer, setSelectedEmployeeForDrawer] = useState(null);
  const [editingEmployeeRecord, setEditingEmployeeRecord] = useState(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [search, status, mode, shift]);

  useEffect(() => {
    try {
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        if (selectedDate) url.searchParams.set("date", selectedDate);
        if (status && status !== "All") {
          url.searchParams.set("status", status.toLowerCase());
        } else {
          url.searchParams.delete("status");
        }
        window.history.replaceState({}, "", url.toString());
      }
    } catch (e) {}
  }, [selectedDate, status]);

  useEffect(() => {
    const unsub = subscribeAttendanceService(() => {
      setDataVersion(v => v + 1);
    });
    const onStorage = () => setDataVersion(v => v + 1);
    window.addEventListener('storage', onStorage);
    return () => {
      unsub();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const deptData = useMemo(() => {
    try {
      const raw = getDepartmentAttendance(
        departmentId,
        selectedDate,
        { search, status, mode, shift },
        page,
        10,
        currentUser
      );
      if (!raw || raw.notFound || raw.accessDenied) return raw;

      const enrichEmployee = (emp) => {
        const locs = getEmployeeStoredLocations(emp, selectedDate);
        return {
          ...emp,
          checkInLocationData: locs.checkIn,
          checkOutLocationData: locs.checkOut,
          checkInLocation: locs.checkIn?.areaCity || emp.checkInLocation || "",
          checkOutLocation: locs.checkOut?.areaCity || emp.checkOutLocation || "",
          checkInMapUrl: buildGoogleMapUrl(locs.checkIn),
          checkOutMapUrl: buildGoogleMapUrl(locs.checkOut)
        };
      };

      return {
        ...raw,
        employees: (raw.employees || []).map(enrichEmployee),
        allFilteredEmployees: raw.allFilteredEmployees
          ? raw.allFilteredEmployees.map(enrichEmployee)
          : undefined
      };
    } catch (err) {
      console.error("Failed to load department attendance:", err);
      setHasError(true);
      return null;
    }
  }, [departmentId, selectedDate, search, status, mode, shift, page, currentUser, dataVersion]);

  const deptRequests = useMemo(() => {
    try {
      return getDepartmentRequests(departmentId);
    } catch (e) {
      return { regularization: [], wfh: [], totalPending: 0 };
    }
  }, [departmentId, dataVersion]);

  const insightsData = useMemo(() => {
    try {
      const d = new Date(selectedDate);
      return getAttendanceInsights({
        month: d.getMonth() + 1,
        year: d.getFullYear(),
        viewer: currentUser
      });
    } catch (e) {
      return {};
    }
  }, [selectedDate, currentUser, dataVersion]);

  const canEdit = useMemo(() => isHRorAdmin(currentUser), [currentUser]);

  const handleResetFilters = useCallback(() => {
    setSearch("");
    setStatus("All");
    setMode("All");
    setShift("All");
    setPage(1);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("status");
      window.history.replaceState({}, "", url.toString());
    } catch (e) {}
  }, []);

  const handleSelectEmployee = (id) => {
    setSelectedEmployeeIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    const list = deptData?.employees || [];
    if (selectedEmployeeIds.length === list.length) {
      setSelectedEmployeeIds([]);
    } else {
      setSelectedEmployeeIds(list.map(e => e.employeeId));
    }
  };

  const handleBulkMarkPresent = () => {
    const res = bulkMarkAttendance({
      employeeIds: selectedEmployeeIds,
      dateKey: selectedDate,
      status: "Present",
      mode: "office",
      adminUser: currentUser
    });
    if (res.ok) {
      onTriggerToast?.(res.message);
      setSelectedEmployeeIds([]);
      setDataVersion(v => v + 1);
    }
  };

  const handleBulkMarkAbsent = () => {
    const res = bulkMarkAttendance({
      employeeIds: selectedEmployeeIds,
      dateKey: selectedDate,
      status: "Absent",
      adminUser: currentUser
    });
    if (res.ok) {
      onTriggerToast?.(res.message);
      setSelectedEmployeeIds([]);
      setDataVersion(v => v + 1);
    }
  };

  const handleBulkSendReminder = () => {
    const res = sendAttendanceReminder({ employeeIds: selectedEmployeeIds });
    if (res.ok) {
      onTriggerToast?.(res.message);
      setSelectedEmployeeIds([]);
    }
  };

  const handleExportSelected = () => {
    const emps = (deptData?.allFilteredEmployees || deptData?.employees || []).filter(e =>
      selectedEmployeeIds.length > 0 ? selectedEmployeeIds.includes(e.employeeId) : true
    );
    const headers = [
      "Employee ID",
      "Name",
      "Department",
      "Role",
      "Check In",
      "Check-In Location",
      "Check Out",
      "Check-Out Location",
      "Total Hours",
      "Break",
      "Mode",
      "Status"
    ];
    const csvRows = emps.map(e => [
      `"${e.employeeId}"`,
      `"${e.name}"`,
      `"${e.dept}"`,
      `"${e.role}"`,
      `"${e.checkIn}"`,
      `"${e.checkInLocation || '—'}"`,
      `"${e.checkOut}"`,
      `"${e.checkOutLocation || '—'}"`,
      `"${e.totalHours}"`,
      `"${e.breakDuration}"`,
      `"${e.mode}"`,
      `"${e.status}"`
    ]);

    const csv = [headers.join(","), ...csvRows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.setAttribute("download", `${deptData?.department?.name || 'department'}-attendance-${selectedDate}.csv`);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onTriggerToast?.(`Exported attendance for ${emps.length} employees.`);
  };

  if (deptData?.notFound) {
    return (
      <div className="glass-card !p-12 border border-line rounded-2xl flex flex-col items-center justify-center text-center gap-4 shadow-xl">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
          <Icon name="alert-triangle" className="w-8 h-8 text-rose-400" />
        </div>
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-ink">
            Department Not Found
          </h2>
          <p className="text-xs text-muted mt-1.5 max-w-md">
            The department with identifier <code className="px-1.5 py-0.5 rounded bg-surface2 font-num font-bold text-ink">"{departmentId}"</code> does not exist or has been removed.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="mt-2 px-5 py-2.5 rounded-xl bg-accent text-on-accent font-bold text-xs flex items-center gap-2 hover:opacity-95 transition cursor-pointer shadow-lg"
        >
          <Icon name="arrow-left" className="w-4 h-4 text-on-accent" />
          <span>Back to Departments</span>
        </button>
      </div>
    );
  }

  if (deptData?.accessDenied) {
    return (
      <div className="glass-card !p-12 border border-line rounded-2xl flex flex-col items-center justify-center text-center gap-4 shadow-xl">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300">
          <Icon name="shield" className="w-8 h-8 text-amber-300" />
        </div>
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-ink">
            Access Restricted
          </h2>
          <p className="text-xs text-muted mt-1.5 max-w-md">
            As a Department Manager, you can only view attendance for your own department. You do not have access to {deptData.departmentName || "this department"}.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="mt-2 px-5 py-2.5 rounded-xl bg-accent text-on-accent font-bold text-xs flex items-center gap-2 hover:opacity-95 transition cursor-pointer shadow-lg"
        >
          <Icon name="arrow-left" className="w-4 h-4 text-on-accent" />
          <span>Back to Departments</span>
        </button>
      </div>
    );
  }

  if (hasError || !deptData) {
    return (
      <div className="glass-card !p-12 border border-line rounded-2xl flex flex-col items-center justify-center text-center gap-4 shadow-xl">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
          <Icon name="alert-triangle" className="w-7 h-7 text-rose-400" />
        </div>
        <div>
          <h2 className="font-display font-bold text-lg text-ink">
            Unable to Load Attendance
          </h2>
          <p className="text-xs text-muted mt-1">
            An unexpected error occurred while loading department records.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => { setHasError(false); setDataVersion(v => v + 1); }}
            className="px-4 py-2 rounded-xl bg-accent text-on-accent font-semibold text-xs transition cursor-pointer"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 rounded-xl bg-surface2 border border-line text-ink font-semibold text-xs transition cursor-pointer"
          >
            Back to Departments
          </button>
        </div>
      </div>
    );
  }

  const { department, summaryCards, employees, totalFiltered, page: curPage, totalPages } = deptData;
  const employeesWithLocations = employees.filter(
    (e) => e.checkInLocation || e.checkOutLocation
  );

  return (
    <div className="flex flex-col gap-4 w-full animate-fadeIn">
      <DepartmentHeader
        department={department}
        selectedDate={selectedDate}
        onDateChange={onDateChange}
        onBack={onBack}
        onNavigateAttendance={onNavigateAttendance}
      />

      <DepartmentTabs
        activeTab={activeSubTab}
        onTabChange={setActiveSubTab}
        pendingRequestsCount={deptRequests.totalPending}
      />

      {activeSubTab === "daily" && (
        <div className="flex flex-col gap-4 animate-fadeIn">
          <DepartmentSummaryCards
            summary={summaryCards}
            selectedStatus={status}
            onSelectStatus={setStatus}
          />

          {employeesWithLocations.length > 0 && (
            <div className="glass-card !p-3.5 border border-line rounded-xl flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Check-In & Check-Out Locations ({selectedDate})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {employeesWithLocations.map((emp) => (
                  <div
                    key={emp.employeeId}
                    className="px-3 py-2 rounded-lg bg-surface2/70 border border-line/70 flex flex-col gap-1 text-xs"
                  >
                    <div className="font-semibold text-ink truncate">{emp.name}</div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="text-[10px] text-muted block">In: {emp.checkIn || '—'}</span>
                        <span className="text-ink font-medium truncate block">
                          {emp.checkInLocation || '—'}
                        </span>
                        {emp.checkInMapUrl && (
                          <a
                            href={emp.checkInMapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1f7a6e] hover:underline mt-0.5"
                          >
                            <Icon name="map-pin" className="w-3.5 h-3.5 text-[#1f7a6e] shrink-0" />
                            <span>View on Maps</span>
                          </a>
                        )}
                      </div>

                      <div className="min-w-0">
                        <span className="text-[10px] text-muted block">Out: {emp.checkOut || '—'}</span>
                        <span className="text-ink font-medium truncate block">
                          {emp.checkOutLocation || '—'}
                        </span>
                        {emp.checkOutMapUrl && (
                          <a
                            href={emp.checkOutMapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1f7a6e] hover:underline mt-0.5"
                          >
                            <Icon name="map-pin" className="w-3.5 h-3.5 text-[#1f7a6e] shrink-0" />
                            <span>View on Maps</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <DepartmentFilters
            search={search}
            onSearchChange={setSearch}
            status={status}
            onStatusChange={setStatus}
            mode={mode}
            onModeChange={setMode}
            shift={shift}
            onShiftChange={setShift}
            onReset={handleResetFilters}
          />

          {canEdit && (
            <BulkActionsBar
              selectedCount={selectedEmployeeIds.length}
              onClearSelection={() => setSelectedEmployeeIds([])}
              onMarkPresent={handleBulkMarkPresent}
              onMarkAbsent={handleBulkMarkAbsent}
              onSendReminder={handleBulkSendReminder}
              onExportSelected={handleExportSelected}
            />
          )}

          <DepartmentEmployeeTable
            employees={employees}
            totalFiltered={totalFiltered}
            page={curPage}
            pageSize={10}
            totalPages={totalPages}
            onPageChange={setPage}
            selectedEmployeeIds={selectedEmployeeIds}
            onSelectEmployee={handleSelectEmployee}
            onSelectAll={handleSelectAll}
            onRowClick={(emp) => setSelectedEmployeeForDrawer(emp)}
            onEditRecord={(emp) => setEditingEmployeeRecord(emp)}
            canEdit={canEdit}
          />
        </div>
      )}

      {activeSubTab === "monthly" && (
        <div className="animate-fadeIn">
          <MonthlyMatrix
            viewer={currentUser}
            departmentFilter={department.name}
          />
        </div>
      )}

      {activeSubTab === "requests" && (
        <div className="animate-fadeIn">
          <ApprovalsPanel
            regularizationRequests={deptRequests.regularization}
            wfhRequests={deptRequests.wfh}
            reviewer={currentUser}
            onTriggerToast={onTriggerToast}
            onRefresh={() => setDataVersion(v => v + 1)}
          />
        </div>
      )}

      {activeSubTab === "insights" && (
        <div className="animate-fadeIn">
          <AttendanceInsights insights={insightsData} />
        </div>
      )}

      <EmployeeAttendanceDrawer
        isOpen={Boolean(selectedEmployeeForDrawer)}
        onClose={() => setSelectedEmployeeForDrawer(null)}
        employeeRecord={selectedEmployeeForDrawer}
        selectedDate={selectedDate}
        onEditEmployeeAttendance={(emp) => {
          setSelectedEmployeeForDrawer(null);
          setEditingEmployeeRecord(emp);
        }}
      />

      <ManualCorrectionModal
        isOpen={Boolean(editingEmployeeRecord)}
        onClose={() => setEditingEmployeeRecord(null)}
        employeeRecord={editingEmployeeRecord}
        dateKey={selectedDate}
        adminUser={currentUser}
        onSuccessToast={(msg) => {
          onTriggerToast?.(msg);
          setDataVersion(v => v + 1);
        }}
      />
    </div>
  );
};

export default DepartmentAttendancePage;
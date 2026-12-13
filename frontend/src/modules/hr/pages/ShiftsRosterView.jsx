import React, { useState, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { apiClient, hasBackendSession } from "../../../api/index.js";
import { subscribeLiveSync } from "../../../services/liveSync.js";
import { Icon } from "../components/Icon.jsx";
import { Avatar } from "../components/Avatar.jsx";


import {
  getShifts,
  syncShiftsFromApi,
  saveShift,
  setShiftActive,
  deleteShift,
  getRosterGrid,
  setCell,
  copyWeek,
  resetWeek,
  inspectPublishWeek,
  revertPastWeekCells,
  publishWeek,
  createRequest,
  decideRequest,
  cancelRequest,
  getChanges,
  respondToProposal,
  withdrawProposal,
  overrideProposal,
  remindEmployee,
  getPendingCount,
  getNotifications,
  markNotificationsRead,
  getMondayOfWeek,
  getWeekDates,
  getMonthDates,
  isHrRole,
  isHrManagerRole,
  isManagerRole,
  formatDateDisplay,
  formatDateTime,
  formatTime12,
  formatDurationMinutes,
  subscribeShifts,
  PRESET_SHIFT_COLORS
} from "../services/shiftService.js";

const MONTHS = [
  "January", "February", "March", "April",
  "May", "June", "July", "August",
  "September", "October", "November", "December"
];

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const CONTROL =
  "h-9 px-3 rounded-lg border border-line bg-surface2 text-xs text-ink outline-none focus:border-accent transition";

const BUTTON =
  "inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-line bg-surface2 text-xs font-semibold text-ink hover:border-accent transition disabled:opacity-40 disabled:cursor-not-allowed";

const PRIMARY =
  "inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-accent text-on-accent text-xs font-semibold hover:opacity-90 transition disabled:opacity-40 disabled:cursor-not-allowed";

const DANGER =
  "inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-bad/40 text-bad text-xs font-semibold hover:bg-bad/10 transition disabled:opacity-40";

const PANEL =
  "glass-card !p-3 border border-line rounded-xl w-full min-w-0";

const FIELD =
  "flex flex-col gap-1.5 text-xs font-semibold text-muted";

const todayDateKey = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const get = type => parts.find(p => p.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
};

const addDays = (key, amount) => {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + amount);
  return d.toISOString().slice(0, 10);
};

const dateObject = key => new Date(`${key}T12:00:00Z`);

const statusStyle = status => {
  if (["Approved", "Accepted", "Applied (override)", "Active"].includes(status)) {
    return "bg-good/10 text-good border-good/25";
  }

  if (["Pending HR", "Awaiting Employee", "Expired"].includes(status)) {
    return "bg-warn/10 text-warn border-warn/25";
  }

  if (["Rejected", "Declined"].includes(status)) {
    return "bg-bad/10 text-bad border-bad/25";
  }

  return "bg-surface2 text-muted border-line";
};

function Status({ value }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap px-2 py-1 rounded-md border text-[10px] font-semibold ${statusStyle(value)}`}>
      {value}
    </span>
  );
}

function Empty({ text }) {
  return (
    <div className="py-10 px-4 text-center text-xs text-muted">
      {text}
    </div>
  );
}

function Dialog({ title, children, onClose }) {
  useEffect(() => {
    const handler = e => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handler);

    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="glass-card !p-0 border border-line rounded-xl w-full max-w-xl max-h-[85vh] overflow-y-auto shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 p-4 border-b border-line">
          <h3 className="text-sm font-bold text-ink">{title}</h3>

          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg text-muted hover:text-ink hover:bg-surface2"
            aria-label="Close"
          >
            <Icon name="x" className="w-4 h-4 mx-auto" />
          </button>
        </div>

        <div className="p-4">{children}</div>
      </section>
    </div>,
    document.body
  );
}

export const ShiftsRosterView = ({ currentUser, onTriggerToast }) => {
  const isHR = isHrRole(currentUser);
  const isHRManager = isHrManagerRole(currentUser);
  const isManager = isManagerRole(currentUser);
  const privileged = isHR || isManager;

  const today = todayDateKey();
  const tomorrow = addDays(today, 1);

  const [activeTab, setActiveTab] = useState(
    privileged ? "roster" : "my-roster"
  );

  const [revision, setRevision] = useState(0);
  const [viewMode, setViewMode] = useState("week");
  const [weekStart, setWeekStart] = useState(() => getMondayOfWeek(today));

  const [month, setMonth] = useState(() => ({
    year: Number(today.slice(0, 4)),
    month: Number(today.slice(5, 7))
  }));

  const [department, setDepartment] = useState("all");
  const [rosterFilter, setRosterFilter] = useState("all");
  const [shiftFilter, setShiftFilter] = useState("all");
  const [changeFilter, setChangeFilter] = useState("all");
  const [originFilter, setOriginFilter] = useState("all");
  const [showNotifications, setShowNotifications] = useState(false);

  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState("");
  const [dbSwaps, setDbSwaps] = useState([]);

  const syncBackendSwaps = useCallback(() => {
    if (!hasBackendSession()) {
      setDbSwaps([]);
      return Promise.resolve();
    }
    return apiClient
      .get("/v1/shifts/swaps")
      .then((res) => {
        const rows = Array.isArray(res?.data) ? res.data : [];
        const mapped = rows
          .filter((r) => r && r.status !== "Withdrawn")
          .map((r) => ({
            id: r.id,
            _isBackendSwap: true,
            employeeId: r.employeeId,
            name: r.requesterName || r.employeeId,
            origin: "employee",
            type: r.type === "Swap" ? "Shift Swap" : "Shift Change",
            status: r.status === "Pending" ? "Pending HR" : r.status,
            items: [
              {
                dateKey: r.targetDate || r.date,
                fromCode: r.currentShift || "Current",
                toCode: r.requestedShift,
              },
            ],
            reason: r.swapWithName
              ? `${r.reason} (Swap with: ${r.swapWithName})`
              : r.reason,
            history: [
              {
                action: "Submitted",
                by: r.requesterName || r.employeeId,
                detail: r.reason,
                at: r.createdAt,
              },
              ...(r.reviewedBy
                ? [
                    {
                      action: r.status,
                      by: r.reviewedBy,
                      detail: r.reviewComment || r.status,
                      at: r.createdAt,
                    },
                  ]
                : []),
            ],
          }));
        setDbSwaps(mapped);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const unsubLocal = subscribeShifts(() => {
      setRevision(v => v + 1);
    });
    syncBackendSwaps();
    const unsubLive = subscribeLiveSync(["shifts", "attendance", "state"], syncBackendSwaps);
    return () => {
      unsubLocal?.();
      unsubLive?.();
    };
  }, [syncBackendSwaps]);

  useEffect(() => {
    setActiveTab(privileged ? "roster" : "my-roster");
    setDepartment("all");
    setRosterFilter("all");
    setChangeFilter("all");
    setOriginFilter("all");
    setShiftFilter("all");
    setModal(null);
  }, [privileged, currentUser?.employeeId, currentUser?.companyId]);

  const tabs = privileged
    ? [
        { id: "roster", label: "Roster" },
        { id: "shifts", label: "Shifts" },
        { id: "changes", label: "Changes" }
      ]
    : [
        { id: "my-roster", label: "My Roster" },
        { id: "my-changes", label: "My Changes" }
      ];

  const dates = useMemo(() => {
    return viewMode === "week"
      ? getWeekDates(weekStart)
      : getMonthDates(month.year, month.month);
  }, [viewMode, weekStart, month]);

  useEffect(() => {
    syncShiftsFromApi(currentUser).catch(() => {});
  }, [currentUser]);

  const shifts = useMemo(
    () => getShifts(currentUser),
    [currentUser, revision]
  );

  const activeShifts = shifts.filter(s => s.active);

  const grid = useMemo(() => {
    return getRosterGrid(
      currentUser,
      dates[0],
      dates[dates.length - 1],
      { forEdit: isHR && viewMode === "week" }
    );
  }, [currentUser, dates, isHR, viewMode, revision]);

  const todayGrid = useMemo(() => {
    return getRosterGrid(currentUser, today, today, {
      forEdit: false
    });
  }, [currentUser, today, revision]);

  const todayRows = todayGrid?.rows || [];

  const workingIds = new Set(
    todayRows
      .filter(row => {
        const cell = row.cells?.[today];
        return cell && !cell.onLeave &&
          cell.code !== "LV" &&
          !cell.isWeekOff &&
          cell.code !== "WO";
      })
      .map(row => row.employeeId)
  );

  const offIds = new Set(
    todayRows
      .filter(row => {
        const cell = row.cells?.[today];
        return cell && !cell.onLeave &&
          cell.code !== "LV" &&
          (cell.isWeekOff || cell.code === "WO");
      })
      .map(row => row.employeeId)
  );

  const changes = useMemo(() => {
    const localChanges = getChanges(currentUser, {
      origin: "all",
      status: "all"
    });
    if (!hasBackendSession()) return localChanges;
    const byId = new Map();
    dbSwaps.forEach((s) => byId.set(s.id, s));
    localChanges.forEach((c) => {
      if (!byId.has(c.id)) byId.set(c.id, c);
    });
    return [...byId.values()];
  }, [currentUser, revision, dbSwaps]);

  const pendingCount = useMemo(
    () => getPendingCount(currentUser) + dbSwaps.filter((s) => s.status === "Pending HR").length,
    [currentUser, revision, dbSwaps]
  );

  const notifications = useMemo(
    () => getNotifications(currentUser, 5),
    [currentUser, revision]
  );

  const departments = Array.from(
    new Set((grid?.rows || []).map(row => row.dept).filter(Boolean))
  ).sort();

  const rows = (grid?.rows || []).filter(row => {
    if (department !== "all" && row.dept !== department) return false;

    if (rosterFilter === "working") {
      return workingIds.has(row.employeeId);
    }

    if (rosterFilter === "off") {
      return offIds.has(row.employeeId);
    }

    return true;
  });

  const visibleShifts = shifts.filter(shift => {
    if (shiftFilter === "active") return shift.active;
    if (shiftFilter === "inactive") return !shift.active;
    return true;
  });

  const visibleChanges = changes.filter(change => {
    if (originFilter !== "all" && change.origin !== originFilter) {
      return false;
    }

    if (changeFilter === "pending-action") {
      return (
        change.origin === "employee" && change.status === "Pending HR"
      ) || (
        change.origin === "hr" &&
        change.status === "Expired" &&
        !change.handled
      );
    }

    if (changeFilter === "all") return true;

    return change.status === changeFilter;
  });

  const periodLabel = viewMode === "week"
    ? `${formatDateDisplay(dates[0])} - ${formatDateDisplay(dates[dates.length - 1])}`
    : `${MONTHS[month.month - 1]} ${month.year}`;

  const closeModal = () => {
    setModal(null);
    setError("");
  };

  const openModal = (data, initialForm = {}) => {
    setError("");
    setForm(initialForm);
    setModal(data);
  };

  const updateField = (key, value) => {
    setForm(previous => ({ ...previous, [key]: value }));
  };

  const runAction = (action, successMessage, close = true) => {
    try {
      const result = action();

      if (!result?.ok) {
        const message = result?.error || "Unable to complete the action.";
        setError(message);
        onTriggerToast?.(message);
        return false;
      }

      setRevision(v => v + 1);
      onTriggerToast?.(
        typeof successMessage === "function"
          ? successMessage(result)
          : successMessage
      );

      if (close) closeModal();

      return true;
    } catch (err) {
      const message = err?.message || "Something went wrong.";
      setError(message);
      onTriggerToast?.(message);
      return false;
    }
  };

  const goToday = () => {
    setWeekStart(getMondayOfWeek(today));

    setMonth({
      year: Number(today.slice(0, 4)),
      month: Number(today.slice(5, 7))
    });
  };

  const navigatePeriod = direction => {
    setRosterFilter("all");

    if (viewMode === "week") {
      setWeekStart(previous => addDays(previous, direction * 7));
      return;
    }

    setMonth(previous => {
      const d = new Date(Date.UTC(
        previous.year,
        previous.month - 1 + direction,
        1
      ));

      return {
        year: d.getUTCFullYear(),
        month: d.getUTCMonth() + 1
      };
    });
  };

  const selectRosterKPI = filter => {
    setActiveTab("roster");
    setViewMode("week");
    setDepartment("all");
    setRosterFilter(filter);
    goToday();
  };

  const selectTab = tab => {
    setActiveTab(tab);
    setRosterFilter("all");
    setShiftFilter("all");
    setChangeFilter("all");
    setOriginFilter("all");
  };

  const openShiftForm = shift => {
    openModal(
      { kind: "shift", shift },
      {
        name: shift?.name || "",
        code: shift?.code || "",
        start: shift?.start || "09:00",
        end: shift?.end || "18:00",
        breakMinutes: shift?.breakMinutes ?? 60,
        graceMinutes: shift?.graceMinutes ?? 15,
        color: shift?.color || PRESET_SHIFT_COLORS[0],
        effectiveFrom: ""
      }
    );
  };

  const timingChanged = modal?.kind === "shift" &&
    modal.shift && (
      form.start !== modal.shift.start ||
      form.end !== modal.shift.end ||
      Number(form.breakMinutes) !== Number(modal.shift.breakMinutes) ||
      Number(form.graceMinutes) !== Number(modal.shift.graceMinutes)
    );

  const submitShift = e => {
    e.preventDefault();

    if (!isHR) return;

    if (["WO", "LV"].includes(form.code.toUpperCase())) {
      setError("WO and LV are reserved roster codes.");
      return;
    }

    if (timingChanged && (!form.effectiveFrom || form.effectiveFrom < tomorrow)) {
      setError("Choose tomorrow or a later effective date.");
      return;
    }

    runAction(
      () => saveShift(currentUser, {
        ...form,
        id: modal.shift?.id,
        breakMinutes: Number(form.breakMinutes),
        graceMinutes: Number(form.graceMinutes)
      }),
      modal.shift ? "Shift updated successfully." : "Shift created successfully."
    );
  };

  const openCell = (row, dateKey, cell) => {
    if (!isHR || viewMode !== "week") return;

    if (dateKey <= today) {
      onTriggerToast?.("Today and past dates are read-only.");
      return;
    }

    if (cell?.onLeave || cell?.code === "LV") {
      onTriggerToast?.("Employee is on approved leave.");
      return;
    }

    const currentShift = shifts.find(
      s => s.id === cell?.shiftId || s.code === cell?.code
    );

    openModal(
      { kind: "cell", row, dateKey },
      { shiftId: cell?.code === "WO" ? "WO" : currentShift?.id || "" }
    );
  };

  const openPublish = () => {
    try {
      openModal({
        kind: "publish",
        inspection: inspectPublishWeek(currentUser, weekStart)
      }, { note: "" });
    } catch (err) {
      onTriggerToast?.(err.message || "Unable to inspect roster.");
    }
  };

  const confirmAction = (title, message, action, success, danger = false) => {
    openModal({
      kind: "confirm",
      title,
      message,
      action,
      success,
      danger
    });
  };

  const shiftName = code => {
    if (code === "WO") return "Week Off";
    if (code === "LV") return "Leave";

    const shift = shifts.find(s => s.id === code || s.code === code);

    return shift?.name || code || "--";
  };

  const changeAction = (change, action) => {
    openModal(
      { kind: "decision", change, action },
      { remark: "" }
    );
  };

  const submitDecision = async e => {
    e.preventDefault();

    const { change, action } = modal;
    const remark = (form.remark || "").trim();

    const requiresRemark = ["reject", "decline", "override"].includes(action);

    if (requiresRemark && (remark.length < 10 || remark.length > 200)) {
      setError("Enter a reason between 10 and 200 characters.");
      return;
    }

    if (change?._isBackendSwap && ["approve", "reject"].includes(action)) {
      try {
        await apiClient.post(`/v1/shifts/swaps/${encodeURIComponent(change.id)}/review`, {
          status: action === "approve" ? "Approved" : "Rejected",
          comment: remark || undefined,
        });
        await syncBackendSwaps();
        onTriggerToast?.(
          action === "approve"
            ? `Shift change approved for ${change.name}.`
            : `Shift change rejected for ${change.name}.`
        );
        closeModal();
      } catch (err) {
        const message = err?.message || "Unable to update shift swap request.";
        setError(message);
        onTriggerToast?.(message);
      }
      return;
    }

    const actions = {
      approve: () => decideRequest(currentUser, change.id, "approve", remark),
      reject: () => decideRequest(currentUser, change.id, "reject", remark),
      accept: () => respondToProposal(currentUser, change.id, "accept", remark),
      decline: () => respondToProposal(currentUser, change.id, "decline", remark),
      override: () => overrideProposal(currentUser, change.id, remark)
    };

    if (!actions[action]) return;

    runAction(actions[action], "Shift change updated successfully.");
  };

  const isRosterTab = ["roster", "my-roster"].includes(activeTab);
  const isChangesTab = ["changes", "my-changes"].includes(activeTab);

  return (
    <div className="flex flex-col gap-3 w-full min-w-0">

      {/* TOP KPI NAVIGATION */}
      {privileged ? (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 w-full">
          {[
            {
              label: "Working Today",
              value: workingIds.size,
              icon: "users",
              selected: activeTab === "roster" && rosterFilter === "working",
              action: () => selectRosterKPI("working")
            },
            {
              label: "Week Off Today",
              value: offIds.size,
              icon: "calendar",
              selected: activeTab === "roster" && rosterFilter === "off",
              action: () => selectRosterKPI("off")
            },
            {
              label: "Active Shifts",
              value: activeShifts.length,
              icon: "clock",
              selected: activeTab === "shifts",
              action: () => {
                setActiveTab("shifts");
                setShiftFilter("active");
              }
            },
            {
              label: "Pending Approvals & Audit",
              value: pendingCount,
              icon: "alert-triangle",
              selected: activeTab === "changes",
              action: () => {
                setActiveTab("changes");
                setOriginFilter("all");
                setChangeFilter("pending-action");
              }
            }
          ].map(item => (
            <button
              key={item.label}
              type="button"
              aria-pressed={item.selected}
              onClick={item.action}
              className={`glass-card !p-3 rounded-xl border w-full min-w-0 text-left transition-colors ${
                item.selected
                  ? "border-accent"
                  : "border-line hover:border-accent/60"
              }`}
              style={{
                minHeight: 86,
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10
              }}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-muted leading-tight">
                  {item.label}
                </div>

                <div className="mt-1 text-[25px] font-bold font-num leading-none text-ink">
                  {item.value}
                </div>
              </div>

              <span className="shrink-0 w-9 h-9 flex items-center justify-center rounded-lg bg-accent/10 text-accent">
                <Icon name={item.icon} className="w-4 h-4" />
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className={PANEL}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex gap-1 p-1 rounded-lg bg-surface2 border border-line">
              {tabs.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectTab(tab.id)}
                  className={`h-8 px-3 rounded-md text-xs font-semibold ${
                    activeTab === tab.id
                      ? "bg-accent text-on-accent"
                      : "text-muted"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className={PRIMARY}
              onClick={() => openModal(
                { kind: "request" },
                { dateKey: tomorrow, toCode: "", reason: "" }
              )}
            >
              Request Shift Change
            </button>
          </div>
        </div>
      )}

      {/* ROSTER NOTIFICATIONS */}
      {notifications.length > 0 && (
        <div className={PANEL}>
          <button
            type="button"
            aria-expanded={showNotifications}
            className="flex items-center justify-between gap-3 w-full text-xs"
            onClick={() => {
              if (!showNotifications) markNotificationsRead(currentUser);
              setShowNotifications(v => !v);
            }}
          >
            <span className="font-semibold text-ink">
              Recent Roster Updates
              {notifications.some(n => !n.read) && (
                <span className="ml-2 text-accent">New</span>
              )}
            </span>

            <span className="text-muted">
              {showNotifications ? "Hide" : `Show (${notifications.length})`}
            </span>
          </button>

          {showNotifications && (
            <div className="mt-2 divide-y divide-line/30">
              {notifications.map(n => (
                <div key={n.id} className="flex flex-wrap justify-between gap-2 py-2 text-xs">
                  <span className="text-ink">{n.text}</span>
                  <span className="text-muted text-[10px]">
                    {formatDateTime(n.at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ROSTER */}
      {isRosterTab && (
        <>


          {/* ROSTER TOOLBAR */}
          <div className={PANEL}>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-ink">
                  Employee Roster
                </h3>
                <span className="text-[11px] text-muted">
                  {rows.length} employees
                </span>
              </div>

              {privileged && rosterFilter !== "all" && (
                <button
                  type="button"
                  className="text-xs font-semibold text-accent"
                  onClick={() => {
                    setRosterFilter("all");
                    setDepartment("all");
                  }}
                >
                  All Employees
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">

                <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-line bg-surface2">
                  {["week", "month"].map(mode => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        if (mode === "month") {
                          setMonth({
                            year: Number(weekStart.slice(0, 4)),
                            month: Number(weekStart.slice(5, 7))
                          });
                        } else {
                          const first = `${month.year}-${String(month.month).padStart(2, "0")}-01`;

                          setWeekStart(getMondayOfWeek(
                            today.startsWith(first.slice(0, 7))
                              ? today
                              : first
                          ));
                        }

                        setViewMode(mode);
                        setRosterFilter("all");
                      }}
                      className={`px-3 h-7 rounded-md text-xs font-semibold ${
                        viewMode === mode
                          ? "bg-accent text-on-accent"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      {mode === "week" ? "Week" : "Month"}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className={BUTTON}
                  onClick={() => navigatePeriod(-1)}
                  aria-label="Previous period"
                >
                  <Icon name="chevron-left" className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  className={BUTTON}
                  onClick={() => {
                    goToday();
                    setRosterFilter("all");
                  }}
                >
                  Today
                </button>

                <button
                  type="button"
                  className={BUTTON}
                  onClick={() => navigatePeriod(1)}
                  aria-label="Next period"
                >
                  <Icon name="chevron-right" className="w-4 h-4" />
                </button>

                <span className="px-1 text-xs font-bold text-ink">
                  {periodLabel}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {privileged && (
                  <select
                    className={CONTROL}
                    value={department}
                    onChange={e => setDepartment(e.target.value)}
                  >
                    <option value="all">All Departments</option>

                    {departments.map(dept => (
                      <option key={dept} value={dept}>{dept}</option>
                    ))}
                  </select>
                )}

                {isHR && viewMode === "week" && (
                  <>
                    <button
                      type="button"
                      className={BUTTON}
                      onClick={() => confirmAction(
                        "Copy Last Week",
                        "Copy the previous week's assignments into the selected week?",
                        () => copyWeek(currentUser, addDays(weekStart, -7), weekStart),
                        "Roster copied successfully."
                      )}
                    >
                      Copy Last Week
                    </button>

                    <button
                      type="button"
                      className={BUTTON}
                      onClick={() => confirmAction(
                        "Reset Roster",
                        "Reset the selected week to the company default schedule?",
                        () => resetWeek(currentUser, weekStart),
                        "Roster reset successfully.",
                        true
                      )}
                    >
                      Reset
                    </button>

                    <button
                      type="button"
                      className={PRIMARY}
                      onClick={openPublish}
                    >
                      <Icon name="check-circle" className="w-4 h-4" />
                      Publish Week
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>



          {/* ROSTER TABLE */}
          <div className="glass-card !p-0 border border-line rounded-xl overflow-hidden min-w-0">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-surface2">
                  <tr className="border-b border-line">
                    <th className="px-4 py-3 min-w-[210px] text-muted font-semibold">
                      Employee
                    </th>

                    {dates.map(dateKey => {
                      const date = dateObject(dateKey);
                      const isToday = dateKey === today;

                      return (
                        <th
                          key={dateKey}
                          className={`px-2 py-2.5 min-w-[65px] text-center ${
                            isToday ? "bg-accent/10" : ""
                          }`}
                        >
                          <div className="text-[10px] font-medium text-muted">
                            {DAYS[date.getUTCDay()]}
                          </div>

                          <div className={`font-num font-bold ${
                            isToday ? "text-accent" : "text-ink"
                          }`}>
                            {date.getUTCDate()}
                          </div>
                        </th>
                      );
                    })}

                    <th className="px-3 py-3 text-center text-muted font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-line/30">
                  {rows.map(row => (
                    <tr key={row.employeeId} className="hover:bg-surface2/30 transition">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar
                            name={row.name}
                            employeeId={row.employeeId}
                            size="sm"
                            photoUrl={row.avatarUrl}
                          />

                          <div className="min-w-0">
                            <div className="font-semibold text-ink whitespace-nowrap">
                              {row.name}
                            </div>

                            <div className="text-[10px] text-muted whitespace-nowrap">
                              {row.employeeId} · {row.dept}
                            </div>
                          </div>
                        </div>
                      </td>

                      {dates.map(dateKey => {
                        const cell = row.cells?.[dateKey];
                        const code = cell?.code || "--";

                        const editable =
                          isHR &&
                          viewMode === "week" &&
                          dateKey > today &&
                          !cell?.onLeave &&
                          code !== "LV";

                        return (
                          <td
                            key={dateKey}
                            className={`px-2 py-3 text-center ${
                              dateKey === today ? "bg-accent/5" : ""
                            }`}
                          >
                            <button
                              type="button"
                              disabled={!editable}
                              onClick={() => openCell(row, dateKey, cell)}
                              title={editable
                                ? `Change ${row.name}'s shift`
                                : shiftName(code)}
                              className={`font-mono text-[11px] font-bold px-2 py-1 rounded-md ${
                                code === "WO"
                                  ? "text-muted"
                                  : code === "LV"
                                  ? "text-warn"
                                  : "text-accent"
                              } ${
                                editable
                                  ? "hover:bg-accent/10 cursor-pointer"
                                  : "cursor-default"
                              }`}
                            >
                              {code}
                            </button>
                          </td>
                        );
                      })}

                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          className="h-8 px-2 rounded-lg text-muted hover:text-ink hover:bg-surface2"
                          title="View employee schedule"
                          onClick={() => openModal({
                            kind: "employee",
                            row
                          })}
                        >
                          <Icon name="more-vertical" className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}

                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={dates.length + 2}>
                        <Empty text="No employees match the selected filter." />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* SHIFT LEGEND */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-1 text-[11px] text-muted">
            {activeShifts.map(shift => (
              <span key={shift.id} className="flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: shift.color }}
                />
                <strong className="text-ink">{shift.code}</strong>
                {shift.name}
              </span>
            ))}

            <span><strong>WO</strong> Week Off</span>
            <span><strong>LV</strong> Leave</span>
          </div>
        </>
      )}

      {/* SHIFT MANAGEMENT */}
      {activeTab === "shifts" && privileged && (
        <section className="glass-card !p-0 border border-line rounded-xl overflow-hidden w-full min-w-0">

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-line">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-ink">
                Shift Management
              </h3>

              <span className="text-[11px] text-muted">
                {visibleShifts.length} shifts
              </span>
            </div>

            <div className="flex items-center gap-2">
              <select
                className={CONTROL}
                value={shiftFilter}
                onChange={e => setShiftFilter(e.target.value)}
              >
                <option value="all">All Shifts</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>

              {isHR && (
                <button
                  type="button"
                  className={PRIMARY}
                  onClick={() => openShiftForm(null)}
                >
                  <Icon name="plus" className="w-4 h-4" />
                  Add Shift
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface2 text-muted border-b border-line">
                <tr>
                  {[
                    "Shift Name",
                    "Working Hours",
                    "Break",
                    "Net Hours",
                    "Grace Period",
                    "Status",
                    "Actions"
                  ].map(label => (
                    <th
                      key={label}
                      className="px-4 py-3 text-[11px] font-semibold whitespace-nowrap"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-line/40">
                {visibleShifts.map(shift => (
                  <tr
                    key={shift.id}
                    className="text-ink hover:bg-surface2/30"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: shift.color }}
                        />

                        <div>
                          <div className="font-semibold whitespace-nowrap">
                            {shift.name}
                          </div>

                          <div className="text-[10px] text-muted mt-0.5">
                            {shift.code}
                            {shift.isDefault ? " · Default" : ""}
                          </div>

                          {shift.nextVersion && (
                            <div className="text-[10px] text-muted mt-1">
                              Effective: {formatDateDisplay(shift.nextVersion.effectiveFrom)}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-medium">
                        {formatTime12(shift.start)} - {formatTime12(shift.end)}
                      </span>

                      {shift.crossesMidnight && (
                        <div className="text-[10px] text-muted">
                          Next day
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      {shift.breakMinutes} min
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap font-semibold">
                      {formatDurationMinutes(shift.netMinutes)}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      {shift.graceMinutes} min
                    </td>

                    <td className="px-4 py-3">
                      <Status value={shift.active ? "Active" : "Inactive"} />
                    </td>

                    <td className="px-4 py-3">
                      {isHR ? (
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            title="Edit Shift"
                            aria-label="Edit Shift"
                            className="w-8 h-8 rounded-md border border-line bg-surface2 text-ink hover:border-accent"
                            onClick={() => openShiftForm(shift)}
                          >
                            <Icon name="edit" className="w-3.5 h-3.5 mx-auto" />
                          </button>

                          <button
                            type="button"
                            disabled={shift.isDefault}
                            className="h-8 px-2 rounded-md border border-line text-[10px] font-semibold text-ink hover:border-accent disabled:opacity-30"
                            onClick={() => confirmAction(
                              shift.active ? "Deactivate Shift" : "Activate Shift",
                              `${shift.active ? "Deactivate" : "Activate"} ${shift.name}?`,
                              () => setShiftActive(currentUser, shift.id, !shift.active),
                              "Shift status updated."
                            )}
                          >
                            {shift.active ? "Deactivate" : "Activate"}
                          </button>

                          <button
                            type="button"
                            title="Delete Shift"
                            aria-label="Delete Shift"
                            disabled={shift.isDefault}
                            className="w-8 h-8 rounded-md border border-line text-bad hover:bg-bad/10 disabled:opacity-30"
                            onClick={() => confirmAction(
                              "Delete Shift",
                              `Delete ${shift.name}? Assigned shifts cannot be deleted.`,
                              () => deleteShift(currentUser, shift.id),
                              "Shift deleted successfully.",
                              true
                            )}
                          >
                            <Icon name="trash" className="w-3.5 h-3.5 mx-auto" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-muted">Read only</span>
                      )}
                    </td>
                  </tr>
                ))}

                {visibleShifts.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted">
                      No shifts in the selected category.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SHIFT CHANGE MANAGEMENT */}
      {isChangesTab && (
        <div className={PANEL}>
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <h3 className="text-sm font-bold text-ink">
              Shift Changes
              <span className="ml-2 text-xs font-normal text-muted">
                {visibleChanges.length} records
              </span>
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              <select
                className={CONTROL}
                value={originFilter}
                onChange={e => setOriginFilter(e.target.value)}
              >
                <option value="all">All Requests</option>
                <option value="employee">Employee Requests</option>
                <option value="hr">HR Proposals</option>
              </select>

              <select
                className={CONTROL}
                value={changeFilter}
                onChange={e => setChangeFilter(e.target.value)}
              >
                <option value="all">All Statuses</option>

                {privileged && (
                  <option value="pending-action">Pending Approvals & Audit</option>
                )}

                {[
                  "Pending HR", "Awaiting Employee",
                  "Approved", "Accepted", "Rejected",
                  "Declined", "Expired", "Withdrawn",
                  "Cancelled", "Applied (override)"
                ].map(status => (
                  <option key={status} value={status}>{status}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface2 text-muted">
                <tr>
                  {[
                    "Employee", "Request Type", "Schedule",
                    "Reason", "Status", "Actions"
                  ].map(label => (
                    <th key={label} className="px-3 py-3 font-semibold whitespace-nowrap">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-line/30">
                {visibleChanges.map(change => {
                  const own = change.employeeId === (
                    currentUser?.employeeId || currentUser?.id
                  );

                  return (
                    <tr key={change.id} className="text-ink align-top hover:bg-surface2/30">
                      <td className="px-3 py-3">
                        <div className="font-semibold whitespace-nowrap">
                          {change.name}
                        </div>

                        <div className="text-[10px] text-muted">
                          {change.employeeId}
                        </div>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        {change.origin === "hr" ? "HR Proposal" : "Employee Request"}
                      </td>

                      <td className="px-3 py-3">
                        {(change.items || []).slice(0, 2).map((item, index) => (
                          <div key={index} className="mb-1 whitespace-nowrap">
                            <div className="text-muted text-[10px]">
                              {formatDateDisplay(item.dateKey)}
                            </div>
                            <span>
                              {shiftName(item.fromCode)} → {shiftName(item.toCode)}
                            </span>
                          </div>
                        ))}

                        {(change.items || []).length > 2 && (
                          <span className="text-muted text-[10px]">
                            +{change.items.length - 2} more dates
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-3 max-w-[220px]">
                        <div className="line-clamp-2">
                          {change.reason || "--"}
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        <Status value={change.status} />

                        {change.deadline && change.status === "Awaiting Employee" && (
                          <div className="mt-1 text-[10px] text-muted">
                            {formatDateTime(change.deadline)}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            className={BUTTON}
                            onClick={() => openModal({
                              kind: "change-detail",
                              change
                            })}
                          >
                            View
                          </button>

                          {isHR && change.status === "Pending HR" && (
                            <>
                              <button
                                type="button"
                                className={PRIMARY}
                                onClick={() => changeAction(change, "approve")}
                              >
                                Approve
                              </button>

                              <button
                                type="button"
                                className={DANGER}
                                onClick={() => changeAction(change, "reject")}
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {isHR && change.status === "Awaiting Employee" && (
                            <>
                              <button
                                type="button"
                                className={BUTTON}
                                onClick={() => runAction(
                                  () => remindEmployee(currentUser, change.id),
                                  "Reminder sent."
                                )}
                              >
                                Remind
                              </button>

                              <button
                                type="button"
                                className={DANGER}
                                onClick={() => confirmAction(
                                  "Withdraw Proposal",
                                  "Withdraw this pending roster proposal?",
                                  () => withdrawProposal(currentUser, change.id),
                                  "Proposal withdrawn."
                                )}
                              >
                                Withdraw
                              </button>
                            </>
                          )}

                          {isHRManager && change.origin === "hr" &&
                            ["Declined", "Expired"].includes(change.status) && (
                              <button
                                type="button"
                                className={BUTTON}
                                onClick={() => changeAction(change, "override")}
                              >
                                Override
                              </button>
                          )}

                          {own && change.status === "Awaiting Employee" && (
                            <>
                              <button
                                type="button"
                                className={PRIMARY}
                                onClick={() => changeAction(change, "accept")}
                              >
                                Accept
                              </button>

                              <button
                                type="button"
                                className={DANGER}
                                onClick={() => changeAction(change, "decline")}
                              >
                                Decline
                              </button>
                            </>
                          )}

                          {own && change.status === "Pending HR" && (
                            <button
                              type="button"
                              className={DANGER}
                              onClick={() => confirmAction(
                                "Cancel Request",
                                "Cancel your pending shift change request?",
                                () => cancelRequest(currentUser, change.id),
                                "Request cancelled."
                              )}
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {visibleChanges.length === 0 && (
                  changes.length === 0 && isHR &&
                  originFilter === "all" &&
                  ["all", "pending-action"].includes(changeFilter) ? (
                    <>
                      <tr className="bg-surface2/50">
                        <td colSpan={6} className="px-3 py-2 text-[11px] text-muted">
                          Sample requests — preview only. Submitted employee requests will appear here.
                        </td>
                      </tr>

                      {[
                        {
                          id: "DEMO-01",
                          name: "Sample Employee 01",
                          origin: "Employee Request",
                          from: "General",
                          to: "Morning",
                          reason: "Personal scheduling requirement",
                          date: addDays(today, 2)
                        },
                        {
                          id: "DEMO-02",
                          name: "Sample Employee 02",
                          origin: "Employee Request",
                          from: "Evening",
                          to: "General",
                          reason: "Shift availability adjustment",
                          date: addDays(today, 3)
                        }
                      ].map(sample => (
                        <tr key={sample.id} className="text-ink">
                          <td className="px-3 py-3">
                            <div className="font-semibold">{sample.name}</div>
                            <div className="text-[10px] text-muted">{sample.id}</div>
                          </td>

                          <td className="px-3 py-3">{sample.origin}</td>

                          <td className="px-3 py-3">
                            <div className="text-[10px] text-muted">
                              {formatDateDisplay(sample.date)}
                            </div>
                            <div>{sample.from} → {sample.to}</div>
                          </td>

                          <td className="px-3 py-3">{sample.reason}</td>

                          <td className="px-3 py-3">
                            <Status value="Sample" />
                          </td>

                          <td className="px-3 py-3 text-muted">
                            Preview only
                          </td>
                        </tr>
                      ))}
                    </>
                  ) : (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-muted">
                        No records match the selected filters.
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ADD / EDIT SHIFT */}
      {modal?.kind === "shift" && isHR && (
        <Dialog
          title={modal.shift ? "Edit Shift" : "Add Shift"}
          onClose={closeModal}
        >
          <form onSubmit={submitShift} className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <label className={FIELD}>
                Shift Name
                <input
                  required
                  className={CONTROL}
                  value={form.name}
                  onChange={e => updateField("name", e.target.value)}
                />
              </label>

              <label className={FIELD}>
                Shift Code
                <input
                  required
                  maxLength={4}
                  minLength={2}
                  pattern="[A-Z]{2,4}"
                  readOnly={Boolean(modal.shift)}
                  className={CONTROL}
                  value={form.code}
                  onChange={e => updateField("code", e.target.value.toUpperCase())}
                />
              </label>

              <label className={FIELD}>
                Start Time
                <input
                  type="time"
                  required
                  className={CONTROL}
                  value={form.start}
                  onChange={e => updateField("start", e.target.value)}
                />
              </label>

              <label className={FIELD}>
                End Time
                <input
                  type="time"
                  required
                  className={CONTROL}
                  value={form.end}
                  onChange={e => updateField("end", e.target.value)}
                />
              </label>

              <label className={FIELD}>
                Break Minutes
                <input
                  type="number"
                  min="0"
                  required
                  className={CONTROL}
                  value={form.breakMinutes}
                  onChange={e => updateField("breakMinutes", e.target.value)}
                />
              </label>

              <label className={FIELD}>
                Grace Minutes
                <input
                  type="number"
                  min="0"
                  max="60"
                  required
                  className={CONTROL}
                  value={form.graceMinutes}
                  onChange={e => updateField("graceMinutes", e.target.value)}
                />
              </label>
            </div>

            <div className={FIELD}>
              Shift Color

              <div className="flex items-center gap-3">
                {PRESET_SHIFT_COLORS.map(color => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Select ${color}`}
                    aria-pressed={form.color === color}
                    onClick={() => updateField("color", color)}
                    className={`w-7 h-7 rounded-full ${
                      form.color === color
                        ? "ring-2 ring-accent ring-offset-2"
                        : ""
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            {timingChanged && (
              <label className={FIELD}>
                Effective From
                <input
                  type="date"
                  required
                  min={tomorrow}
                  className={CONTROL}
                  value={form.effectiveFrom}
                  onChange={e => updateField("effectiveFrom", e.target.value)}
                />

                <span className="text-[11px] font-normal text-muted">
                  Existing attendance records retain their historical shift timings.
                </span>
              </label>
            )}

            {error && <div className="text-xs text-bad">{error}</div>}

            <div className="flex justify-end gap-2 pt-3 border-t border-line">
              <button type="button" className={BUTTON} onClick={closeModal}>
                Cancel
              </button>

              <button type="submit" className={PRIMARY}>
                {modal.shift ? "Save Changes" : "Create Shift"}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {/* CHANGE ROSTER CELL */}
      {modal?.kind === "cell" && isHR && (
        <Dialog title="Change Employee Shift" onClose={closeModal}>
          <form
            className="flex flex-col gap-3"
            onSubmit={e => {
              e.preventDefault();

              runAction(
                () => setCell(
                  currentUser,
                  modal.row.employeeId,
                  modal.dateKey,
                  form.shiftId
                ),
                "Roster assignment updated. Publish the week to submit changes."
              );
            }}
          >
            <div className="text-xs text-ink">
              <strong>{modal.row.name}</strong>
              <div className="text-muted mt-1">
                {formatDateDisplay(modal.dateKey)}
              </div>
            </div>

            <label className={FIELD}>
              Assign Shift

              <select
                required
                className={CONTROL}
                value={form.shiftId}
                onChange={e => updateField("shiftId", e.target.value)}
              >
                <option value="">Select Shift</option>

                {activeShifts.map(shift => (
                  <option key={shift.id} value={shift.id}>
                    {shift.name} ({shift.code})
                  </option>
                ))}

                <option value="WO">Week Off</option>
              </select>
            </label>

            {error && <div className="text-xs text-bad">{error}</div>}

            <div className="flex justify-end gap-2">
              <button type="button" className={BUTTON} onClick={closeModal}>
                Cancel
              </button>
              <button type="submit" className={PRIMARY}>Save Assignment</button>
            </div>
          </form>
        </Dialog>
      )}

      {/* EMPLOYEE ROW ACTION */}
      {modal?.kind === "employee" && (
        <Dialog title="Employee Schedule" onClose={closeModal}>
          <div className="flex items-center gap-3 mb-4">
            <Avatar
              name={modal.row.name}
              employeeId={modal.row.employeeId}
              size="sm"
              photoUrl={modal.row.avatarUrl}
            />

            <div>
              <div className="text-sm font-semibold text-ink">
                {modal.row.name}
              </div>
              <div className="text-xs text-muted">
                {modal.row.employeeId} · {modal.row.dept}
              </div>
            </div>
          </div>

          <div className="divide-y divide-line/30">
            {dates.map(dateKey => {
              const cell = modal.row.cells?.[dateKey];

              return (
                <div key={dateKey} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <span className="text-muted">{formatDateDisplay(dateKey)}</span>

                  <span className="font-semibold text-ink">
                    {shiftName(cell?.code)}
                  </span>

                  {isHR && viewMode === "week" &&
                    dateKey > today &&
                    !cell?.onLeave &&
                    cell?.code !== "LV" && (
                      <button
                        type="button"
                        className={BUTTON}
                        onClick={() => openCell(modal.row, dateKey, cell)}
                      >
                        Change Shift
                      </button>
                  )}
                </div>
              );
            })}
          </div>
        </Dialog>
      )}

      {/* PUBLISH CONFIRMATION */}
      {modal?.kind === "publish" && isHR && (
        <Dialog title="Publish Weekly Roster" onClose={closeModal}>
          <div className="flex flex-col gap-3">
            <div className="text-xs text-muted">{periodLabel}</div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg border border-line bg-surface2">
                <div className="text-lg font-bold text-ink">
                  {modal.inspection.employeeCount}
                </div>
                <div className="text-xs text-muted">Affected Employees</div>
              </div>

              <div className="p-3 rounded-lg border border-line bg-surface2">
                <div className="text-lg font-bold text-ink">
                  {modal.inspection.totalChangesCount}
                </div>
                <div className="text-xs text-muted">Schedule Changes</div>
              </div>
            </div>

            {modal.inspection.requiresAcceptance && (
              <p className="text-xs text-muted">
                Changed assignments require employee acceptance before becoming effective.
              </p>
            )}

            {Object.values(modal.inspection.diffsByEmp || {}).map(employee => (
              <div key={employee.employeeId} className="p-2 border border-line rounded-lg">
                <div className="text-xs font-semibold text-ink">
                  {employee.name}
                </div>

                {(employee.diffs || []).map((diff, index) => (
                  <div key={index} className="text-[11px] text-muted mt-1">
                    {formatDateDisplay(diff.dateKey)}:
                    {" "}{shiftName(diff.fromCode)} → {shiftName(diff.toCode)}
                  </div>
                ))}
              </div>
            ))}

            {(modal.inspection.warnings || []).length > 0 && (
              <div className="p-3 rounded-lg border border-warn/30 text-xs text-warn">
                <div className="font-semibold mb-1">Roster Warnings</div>

                {modal.inspection.warnings.map((warning, index) => (
                  <div key={index} className="py-1">
                    {typeof warning === "string"
                      ? warning
                      : warning.message || warning.detail ||
                        warning.reason || warning.type || "Review roster coverage."}
                  </div>
                ))}
              </div>
            )}

            {modal.inspection.blockedPastDates?.length > 0 && (
              <div className="p-3 border border-warn/30 rounded-lg text-xs text-warn">
                <div className="font-semibold">
                  Today or past dates contain changes.
                </div>

                <div className="mt-1">
                  {modal.inspection.blockedPastDates.map(formatDateDisplay).join(", ")}
                </div>

                <button
                  type="button"
                  className={`${BUTTON} mt-2`}
                  onClick={() => {
                    const ok = runAction(
                      () => revertPastWeekCells(
                        currentUser,
                        weekStart,
                        modal.inspection.blockedPastDates
                      ),
                      "Past assignments restored.",
                      false
                    );

                    if (ok) {
                      setModal(previous => ({
                        ...previous,
                        inspection: inspectPublishWeek(currentUser, weekStart)
                      }));
                    }
                  }}
                >
                  Revert Past Changes
                </button>
              </div>
            )}

            <label className={FIELD}>
              Publish Note

              <textarea
                rows={3}
                maxLength={200}
                className="p-3 rounded-lg border border-line bg-surface2 text-ink outline-none focus:border-accent"
                value={form.note}
                onChange={e => updateField("note", e.target.value)}
              />
            </label>

            {error && <div className="text-xs text-bad">{error}</div>}

            <div className="flex justify-end gap-2">
              <button type="button" className={BUTTON} onClick={closeModal}>
                Cancel
              </button>

              <button
                type="button"
                className={PRIMARY}
                disabled={modal.inspection.blockedPastDates?.length > 0}
                onClick={() => runAction(
                  () => publishWeek(currentUser, weekStart, { note: form.note }),
                  result => result.requiresAcceptance
                    ? `Roster published. ${result.proposedChangesCount || 0} employee proposals created.`
                    : "Roster published successfully."
                )}
              >
                Confirm Publish
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {/* EMPLOYEE SHIFT CHANGE REQUEST */}
      {modal?.kind === "request" && !privileged && (
        <Dialog title="Request Shift Change" onClose={closeModal}>
          <form
            className="flex flex-col gap-3"
            onSubmit={e => {
              e.preventDefault();

              runAction(
                () => createRequest(currentUser, form),
                "Shift change request submitted."
              );
            }}
          >
            <label className={FIELD}>
              Date
              <input
                type="date"
                required
                min={tomorrow}
                max={addDays(today, 60)}
                className={CONTROL}
                value={form.dateKey}
                onChange={e => updateField("dateKey", e.target.value)}
              />
            </label>

            <label className={FIELD}>
              Requested Shift
              <select
                required
                className={CONTROL}
                value={form.toCode}
                onChange={e => updateField("toCode", e.target.value)}
              >
                <option value="">Select Shift</option>

                {activeShifts.map(shift => (
                  <option key={shift.id} value={shift.id}>
                    {shift.name}
                  </option>
                ))}

                <option value="WO">Week Off</option>
              </select>
            </label>

            <label className={FIELD}>
              Reason
              <textarea
                required
                minLength={10}
                maxLength={200}
                rows={4}
                className="p-3 rounded-lg border border-line bg-surface2 text-ink outline-none focus:border-accent"
                value={form.reason}
                onChange={e => updateField("reason", e.target.value)}
              />
            </label>

            {error && <div className="text-xs text-bad">{error}</div>}

            <div className="flex justify-end gap-2">
              <button type="button" className={BUTTON} onClick={closeModal}>
                Cancel
              </button>
              <button type="submit" className={PRIMARY}>Submit Request</button>
            </div>
          </form>
        </Dialog>
      )}

      {/* APPROVE / REJECT / ACCEPT / DECLINE */}
      {modal?.kind === "decision" && (
        <Dialog
          title={`${modal.action.charAt(0).toUpperCase()}${modal.action.slice(1)} Shift Change`}
          onClose={closeModal}
        >
          <form onSubmit={submitDecision} className="flex flex-col gap-3">
            <div className="text-xs text-ink">
              <strong>{modal.change.name}</strong>
              <div className="mt-1 text-muted">
                {modal.change.reason || "Roster change proposal"}
              </div>
            </div>

            <label className={FIELD}>
              Remarks
              {["reject", "decline", "override"].includes(modal.action)
                ? " (Required)"
                : " (Optional)"}

              <textarea
                rows={4}
                required={["reject", "decline", "override"].includes(modal.action)}
                maxLength={200}
                className="p-3 rounded-lg border border-line bg-surface2 text-ink outline-none focus:border-accent"
                value={form.remark}
                onChange={e => updateField("remark", e.target.value)}
              />
            </label>

            {error && <div className="text-xs text-bad">{error}</div>}

            <div className="flex justify-end gap-2">
              <button type="button" className={BUTTON} onClick={closeModal}>
                Cancel
              </button>

              <button
                type="submit"
                className={["reject", "decline"].includes(modal.action)
                  ? DANGER
                  : PRIMARY}
              >
                Confirm
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {/* CHANGE DETAILS AND AUDIT HISTORY */}
      {modal?.kind === "change-detail" && (
        <Dialog title="Shift Change Details" onClose={closeModal}>
          <div className="flex flex-col gap-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-ink">{modal.change.name}</strong>
              <Status value={modal.change.status} />
            </div>

            <div className="text-muted">
              {modal.change.reason || "No additional reason provided."}
            </div>

            {(modal.change.items || []).map((item, index) => (
              <div key={index} className="p-3 border border-line rounded-lg bg-surface2">
                <div className="text-muted">{formatDateDisplay(item.dateKey)}</div>
                <div className="mt-1 font-semibold text-ink">
                  {shiftName(item.fromCode)} → {shiftName(item.toCode)}
                </div>
              </div>
            ))}

            <h4 className="font-bold text-ink">Activity History</h4>

            {(modal.change.history || []).map((entry, index) => (
              <div key={index} className="border-l-2 border-line pl-3 py-1">
                <div className="font-semibold text-ink">
                  {entry.action} · {entry.by}
                </div>
                <div className="text-muted mt-1">{entry.detail}</div>
                <div className="text-[10px] text-muted mt-1">
                  {formatDateTime(entry.at)}
                </div>
              </div>
            ))}
          </div>
        </Dialog>
      )}

      {/* GENERAL CONFIRMATION */}
      {modal?.kind === "confirm" && (
        <Dialog title={modal.title} onClose={closeModal}>
          <p className="text-xs text-ink leading-relaxed">
            {modal.message}
          </p>

          {error && (
            <div className="mt-3 text-xs text-bad">{error}</div>
          )}

          <div className="flex justify-end gap-2 mt-4">
            <button type="button" className={BUTTON} onClick={closeModal}>
              Cancel
            </button>

            <button
              type="button"
              className={modal.danger ? DANGER : PRIMARY}
              onClick={() => runAction(modal.action, modal.success)}
            >
              Confirm
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
};

export default ShiftsRosterView;
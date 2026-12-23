
import React, { useMemo, useState, useEffect } from "react";
import { useAttendance } from "../context/AttendanceContext.jsx";
import { Icon } from "../components/Icon.jsx";
import { SVGSparkChart } from "../components/SVGSparkChart.jsx";
import { GreetingHero } from "../components/dashboard/GreetingHero.jsx";
import { AttendanceProgressCard } from "../components/attendance/AttendanceProgressCard.jsx";
import { MyPerformanceCard } from "../components/MyPerformanceCard.jsx";
import { StatutoryCalendarCard } from "../components/dashboard/StatutoryCalendarCard.jsx";
import { getEmployeePerformance } from "../data/performanceData.js";

import {
  getMyTasks,
  getTaskStats,
  isTaskOverdue,
  getTaskDueNotice,
  subscribeTasks,
  syncTasksFromApi
} from "../services/taskStore.js";
import { syncTeamFromApi } from "../services/teamService.js";
import { syncAttendanceServiceFromApi } from "../services/attendanceService.js";
import { syncLeavesFromApi } from "../services/leaveService.js";

import DashboardMyTeamWidget from "../components/teams/DashboardMyTeamWidget.jsx";


// ============================================================
// HR DASHBOARD OVERVIEW
// ============================================================

export const OverviewView = ({
  currentUser,
  currentRoute = "overview",
  setCurrentRoute,
  onTriggerToast,
  onNavigateToTasks
}) => {

  const { todayData, historyList } = useAttendance();

  const [tasks, setTasks] = useState(
    () => getMyTasks(currentUser)
  );

  useEffect(() => {
    setTasks(getMyTasks(currentUser));
    syncTasksFromApi().catch(() => {});
    syncTeamFromApi().catch(() => {});
    syncAttendanceServiceFromApi().catch(() => {});
    syncLeavesFromApi().catch(() => {});

    const unsubscribe = subscribeTasks(() => {
      setTasks(getMyTasks(currentUser));
    });

    return unsubscribe;
  }, [currentUser]);


  const taskStats = useMemo(
    () => getTaskStats(tasks),
    [tasks]
  );


  const upcomingDeadlines = useMemo(() => {
    return [...tasks]
      .filter(task => task.status !== "Closed")
      .sort(
        (a, b) =>
          new Date(a.dueDate).getTime() -
          new Date(b.dueDate).getTime()
      )
      .slice(0, 5);
  }, [tasks]);


  const myPerformanceRecord = useMemo(() => {
    return getEmployeePerformance(
      currentUser?.employeeId,
      currentUser
    );
  }, [currentUser]);


  const isPrivileged = useMemo(() => {
    const role = String(
      currentUser?.systemRole ||
      currentUser?.role ||
      ""
    ).toLowerCase();

    return (
      role.includes("hr") ||
      role.includes("admin") ||
      role.includes("manager")
    );
  }, [currentUser]);


  const handleTaskFilterClick = (status) => {
    if (onNavigateToTasks) {
      onNavigateToTasks(status);
    } else {
      setCurrentRoute("my-tasks");
    }
  };


  const quickShortcuts = [
    {
      label: "My Attendance",
      icon: "clock",
      route: "attendance"
    },
    {
      label: "Teams & Org",
      icon: "users",
      route: "teams"
    },
    {
      label: "My Tasks",
      icon: "check-square",
      route: "my-tasks"
    },
    {
      label: isPrivileged ? "Run Payroll" : "My Payslips",
      icon: "dollar-sign",
      route: "payroll"
    },
    {
      label: "Shifts & Roster",
      icon: "calendar",
      route: "shifts-roster"
    },
    {
      label: "Apply Leave",
      icon: "briefcase",
      route: "leave"
    }
  ];


  const taskPills = [
    {
      label: "Total",
      count: taskStats.totalAssigned,
      status: "All",
      tone: "text-ink bg-surface2/80 border-line"
    },
    {
      label: "Pending",
      count: taskStats.pending,
      status: "Pending",
      tone: "text-muted bg-surface2/60 border-line"
    },
    {
      label: "In Progress",
      count: taskStats.inProgress,
      status: "In Progress",
      tone: "text-accent bg-accent/10 border-accent/30"
    },
    {
      label: "Completed",
      count: taskStats.completed,
      status: "Completed",
      tone: "text-good bg-good/10 border-good/30"
    },
    {
      label: "Overdue",
      count: taskStats.overdue,
      status: "Overdue",
      tone:
        taskStats.overdue > 0
          ? "text-bad bg-bad/10 border-bad/30"
          : "text-muted bg-surface2/60 border-line"
    }
  ];


  return (
    <div className="
      max-w-[1440px]
      w-full min-w-0 mx-auto
      flex flex-col gap-4
      text-left
    ">

      {/* Dashboard-specific responsive layout.
          Global theme remains unchanged. */}

      <style>{`
        .hr-compact-hero {
          container-type: inline-size;
          container-name: hr-hero;
        }

        .hr-compact-hero-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 16px;
          align-items: stretch;
        }

        .hr-compact-greeting-actions {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }

        .hr-compact-attendance-stats {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }

        .hr-compact-attendance-column {
          min-width: 0;
          border-top: 1px solid var(--line);
          padding-top: 14px;
        }

        @container hr-hero (min-width: 560px) {
          .hr-compact-greeting-actions {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }

          .hr-compact-attendance-stats {
            grid-template-columns: repeat(4, minmax(0, 1fr));
          }
        }

        @container hr-hero (min-width: 940px) {
          .hr-compact-hero-grid {
            grid-template-columns:
              minmax(0, 1.35fr)
              minmax(0, 1fr);
            gap: 18px;
          }

          .hr-compact-attendance-column {
            border-top: none;
            border-left: 1px solid var(--line);
            padding-top: 0;
            padding-left: 18px;
          }
        }

        @container hr-hero (max-width: 340px) {
          .hr-compact-greeting-actions {
            grid-template-columns: minmax(0, 1fr);
          }
        }
      `}</style>


      {/* ==================================================
          1. COMBINED WELCOME & ATTENDANCE CARD
      ================================================== */}

      <section className="
        hr-compact-hero
        glass-card !p-4
        border border-line
        rounded-[18px]
        shadow-sm
        w-full min-w-0
      ">

        <div className="hr-compact-hero-grid">

          <div className="min-w-0">

            <GreetingHero
              currentUser={currentUser}
              tasks={tasks}
              historyList={historyList}
              todayData={todayData}
              currentRoute={currentRoute}
              onNavigate={setCurrentRoute}
              onNavigateToTasks={handleTaskFilterClick}
              onTriggerToast={onTriggerToast}
            />

          </div>

          <div className="hr-compact-attendance-column">

            <AttendanceProgressCard
              currentUser={currentUser}
              onTriggerToast={onTriggerToast}
              onNavigate={setCurrentRoute}
            />

          </div>

        </div>

      </section>


      {/* ==================================================
          2. MY PERFORMANCE
      ================================================== */}

      <MyPerformanceCard
        record={myPerformanceRecord}
        onViewFull={() => setCurrentRoute("performance")}
      />


      {/* ==================================================
          3. TEAM HIERARCHY
      ================================================== */}

      <DashboardMyTeamWidget
        onNavigate={(path) => {
          setCurrentRoute(path);
        }}
      />


      {/* ==================================================
          4. TASKS, WORKFORCE & COMPLIANCE
      ================================================== */}

      <section className="
        grid grid-cols-1
        lg:[grid-template-columns:2fr_1fr]
        gap-4 items-start w-full
      ">

        <div className="flex flex-col gap-4 w-full min-w-0">

          {/* MY TASKS & UPCOMING DEADLINES */}

          <div className="
            glass-card !p-4 sm:!p-5
            border border-line
            rounded-[18px]
            flex flex-col gap-3 h-fit
          ">

            <div className="
              flex flex-wrap
              items-center justify-between gap-2
              border-b border-line/60 pb-3
            ">

              <div className="flex items-center gap-2.5">

                <div className="
                  w-8 h-8 rounded-lg
                  bg-surface2 text-accent
                  flex items-center justify-center
                  shrink-0 border border-line
                ">
                  <Icon
                    name="check-square"
                    className="w-4 h-4"
                  />
                </div>

                <div>
                  <h3 className="
                    font-display font-semibold
                    text-ink text-[18px] leading-tight
                  ">
                    My Tasks & Upcoming Deadlines
                  </h3>

                  <p className="text-[11.5px] text-muted mt-0.5">
                    View task status and upcoming deliverables
                  </p>
                </div>

              </div>

              <button
                type="button"
                onClick={() => handleTaskFilterClick("All")}
                className="
                  text-xs font-semibold text-accent
                  hover:underline flex items-center
                  gap-1 transition cursor-pointer
                "
              >
                <span>Open Tasks Desk</span>

                <Icon
                  name="arrow-right"
                  className="w-3.5 h-3.5"
                />
              </button>

            </div>


            {/* TASK STATUS */}

            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-5 gap-2">

              {taskPills.map(pill => (

                <button
                  key={pill.label}
                  type="button"
                  onClick={() => handleTaskFilterClick(pill.status)}
                  className={`
                    px-3 py-2 rounded-xl border
                    flex items-center justify-between
                    transition hover:opacity-90 cursor-pointer
                    ${pill.tone}
                  `}
                >

                  <span className="
                    text-[11px]
                    font-semibold truncate
                  ">
                    {pill.label}
                  </span>

                  <span className="
                    font-data font-bold
                    text-sm ml-1.5
                  ">
                    {pill.count}
                  </span>

                </button>

              ))}

            </div>


            {/* UPCOMING TASKS */}

            <div className="flex flex-col gap-2">

              {upcomingDeadlines.length === 0 ? (

                <div className="
                  py-6 text-center
                  text-muted text-xs
                  bg-surface2/20
                  rounded-xl border border-line/40
                ">
                  No active task deadlines. All tasks completed!
                </div>

              ) : (

                upcomingDeadlines.map(task => {

                  const notice = getTaskDueNotice(task);
                  const overdue = isTaskOverdue(task);

                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => handleTaskFilterClick("All")}
                      className={`
                        w-full text-left
                        px-3 py-2.5 rounded-xl border
                        flex items-center justify-between
                        gap-3 text-xs cursor-pointer
                        hover:border-accent transition

                        ${
                          overdue
                            ? "bg-bad/5 border-bad/30"
                            : "bg-surface2/20 border-line/70"
                        }
                      `}
                    >

                      <div className="flex items-center gap-2.5 min-w-0">

                        <span className={`
                          w-2 h-2 rounded-full shrink-0
                          ${
                            task.priority === "High"
                              ? "bg-bad"
                              : task.priority === "Medium"
                                ? "bg-warn"
                                : "bg-good"
                          }
                        `} />

                        <div className="truncate">

                          <div className="
                            font-semibold text-ink
                            truncate text-[13px]
                          ">
                            {task.title}
                          </div>

                          <div className="
                            text-muted text-[11px]
                            truncate mt-0.5
                          ">

                            <span className="
                              font-data text-accent
                              font-semibold
                            ">
                              {task.id}
                            </span>

                            {" · Assigned by "}

                            {task.assignedByName}

                          </div>

                        </div>

                      </div>


                      <div className="
                        flex items-center gap-3 shrink-0
                      ">

                        <div className="flex flex-col items-end">

                          <span className={`
                            font-data font-bold text-[11.5px]
                            ${overdue ? "text-bad" : "text-ink"}
                          `}>
                            {task.dueDate}
                          </span>

                          {notice && (
                            <span className={`
                              text-[10px] font-semibold
                              ${
                                notice.type === "bad"
                                  ? "text-bad"
                                  : notice.type === "warn"
                                    ? "text-warn"
                                    : "text-muted"
                              }
                            `}>
                              {notice.text}
                            </span>
                          )}

                        </div>

                        <span className="
                          font-num font-semibold
                          text-ink text-xs
                          min-w-[32px] text-right
                        ">
                          {task.progress}%
                        </span>

                      </div>

                    </button>
                  );
                })

              )}

            </div>

          </div>


          {/* WORKFORCE DISTRIBUTION */}

          <div className="
            glass-card !p-4 sm:!p-5
            border border-line
            rounded-[18px]
            flex flex-col
          ">

            <div className="
              flex flex-wrap items-center
              justify-between gap-2
              border-b border-line/60 pb-3
            ">

              <div>

                <h3 className="
                  font-display font-semibold
                  text-ink text-[18px] leading-tight
                ">
                  Workforce Distribution & Trend
                </h3>

                <p className="text-[11.5px] text-muted mt-0.5">
                  Monthly additions vs. annualized voluntary attrition
                </p>

              </div>

              <div className="flex items-center gap-2">

                <span className="
                  px-2.5 py-0.5 text-xs
                  text-accent font-data font-semibold
                  bg-surface2 border border-line rounded-lg
                ">
                  1,248 Active
                </span>

                <span className="
                  px-2.5 py-0.5 text-xs
                  text-good font-data font-semibold
                  bg-surface2 border border-line rounded-lg
                ">
                  7.2% Attrition
                </span>

              </div>

            </div>

            <div className="mt-3">

              <SVGSparkChart
                onTriggerToast={onTriggerToast}
              />

            </div>

          </div>

        </div>


        {/* STATUTORY COMPLIANCE CALENDAR */}

        <div className="flex flex-col gap-4 w-full min-w-0">

          <StatutoryCalendarCard
            currentUser={currentUser}
            onTriggerToast={onTriggerToast}
          />

        </div>

      </section>


      {/* ==================================================
          5. ADDITIONAL QUICK SHORTCUTS
      ================================================== */}

      <section className="
        glass-card !p-4 sm:!p-5
        border border-line
        rounded-[18px] w-full
      ">

        <div className="
          flex items-center justify-between
          border-b border-line/60 pb-3 mb-3
        ">

          <h3 className="
            font-display font-semibold
            text-ink text-[18px] leading-tight
          ">
            Quick Actions
          </h3>

          <span className="text-[11.5px] text-muted font-medium">
            Shortcuts
          </span>

        </div>

        <div className="
          grid grid-cols-2
          sm:grid-cols-3 lg:grid-cols-6
          gap-2.5
        ">

          {quickShortcuts.map(item => (

            <button
              key={item.label}
              type="button"
              onClick={() => setCurrentRoute(item.route)}
              className="
                min-h-[48px]
                rounded-xl bg-surface2/50
                hover:bg-surface2
                border border-line/80 hover:border-accent
                text-ink hover:text-accent
                font-medium text-xs
                flex items-center gap-2
                transition cursor-pointer
                px-3 py-2 group
              "
            >

              <div className="
                w-7 h-7 rounded-lg
                bg-surface text-accent
                flex items-center justify-center
                shrink-0 border border-line/60
              ">

                <Icon
                  name={item.icon}
                  className="w-4 h-4 text-accent"
                />

              </div>

              <span className="
                text-left text-[11.5px]
                font-semibold leading-snug
              ">
                {item.label}
              </span>

            </button>

          ))}

        </div>

      </section>

    </div>
  );
};

export default OverviewView;

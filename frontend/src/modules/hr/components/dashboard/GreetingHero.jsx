
import React, {
  useState,
  useEffect,
  useMemo
} from "react";

import { useProfile } from "../../context/ProfileContext.jsx";
import { useAttendance } from "../../context/AttendanceContext.jsx";
import { Icon } from "../Icon.jsx";
import { WfhRequestModal } from "../wfo/WfhRequestModal.jsx";

import {
  getDashboardSummaryStats
} from "../../services/dashboardAttendanceMetrics.js";


// ============================================================
// DYNAMIC GREETING
// ============================================================

function getGreeting() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hourCycle: "h23"
    }).format(new Date())
  );

  if (hour >= 5 && hour < 12) {
    return "Good morning";
  }

  if (hour >= 12 && hour < 17) {
    return "Good afternoon";
  }

  if (hour >= 17 && hour < 21) {
    return "Good evening";
  }

  return "Good night";
}


// ============================================================
// COMPACT QUICK ACTION BUTTON
// ============================================================

function QuickAction({
  label,
  icon,
  count,
  active,
  onClick
}) {

  return (
    <button
      type="button"
      onClick={onClick}
      className={`
        group
        min-h-[46px]
        w-full min-w-0
        px-2.5 py-2
        rounded-xl border
        flex items-center gap-2
        text-left
        transition-colors
        cursor-pointer
        focus-visible:outline-none
        focus-visible:ring-2
        focus-visible:ring-accent/40

        ${
          active
            ? "bg-accent/10 border-accent/40 text-accent"
            : "bg-surface2/30 border-line text-ink hover:bg-accent/5 hover:border-accent/50"
        }
      `}
    >

      <Icon
        name={icon}
        className="
          w-4 h-4
          text-accent shrink-0
        "
      />

      <span className="
        flex-1 min-w-0
        text-[11.5px]
        font-semibold
        leading-snug
      ">
        {label}
      </span>

      {Number(count) > 0 && (

        <span className="
          min-w-[19px] h-5
          px-1 rounded-full
          bg-accent/10 text-accent
          text-[10px] font-bold
          flex items-center justify-center
          shrink-0
        ">
          {count}
        </span>

      )}

      <Icon
        name="arrow-right"
        className="
          w-3 h-3
          text-muted shrink-0
          group-hover:text-accent
        "
      />

    </button>
  );
}


// ============================================================
// GREETING HERO
// ============================================================

export const GreetingHero = ({
  currentUser: propUser,
  tasks = [],
  historyList = [],
  todayData = null,
  currentRoute = "overview",
  onNavigate,
  onNavigateToTasks,
  onTriggerToast
}) => {

  const profileContext = useProfile();

  const currentUser =
    profileContext?.profile || propUser;

  const { setAttendanceTab } = useAttendance();

  const [greeting, setGreeting] =
    useState(getGreeting);

  const [wfhModalOpen, setWfhModalOpen] =
    useState(false);


  useEffect(() => {
    const timer = setInterval(() => {
      setGreeting(getGreeting());
    }, 60000);

    return () => clearInterval(timer);
  }, []);


  const firstName = useMemo(() => {
    const raw = String(
      currentUser?.firstName ||
      currentUser?.name?.trim().split(/\s+/)[0] ||
      "there"
    ).trim();

    if (!raw) return "there";

    return (
      raw.charAt(0).toUpperCase() +
      raw.slice(1).toLowerCase()
    );
  }, [currentUser]);


  const metrics = useMemo(() => {
    return getDashboardSummaryStats(
      currentUser,
      historyList,
      tasks,
      todayData
    );
  }, [
    currentUser,
    historyList,
    tasks,
    todayData
  ]);


  const handleNavigateHistory = () => {
    try {
      localStorage.setItem(
        "hrms_attendance_tab",
        "my"
      );

      sessionStorage.setItem(
        "hrms_my_attendance_subview",
        "history"
      );

      setAttendanceTab?.("my");

    } catch (error) {
      console.error(
        "Attendance navigation error:",
        error
      );
    }

    onNavigate?.("attendance?tab=my");

    setTimeout(() => {
      document
        .getElementById(
          "my-attendance-history-section"
        )
        ?.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
    }, 300);
  };


  const quickActions = [
    {
      id: "teams",
      label: "Teams",
      icon: "users",
      action: () => onNavigate?.("teams")
    },
    {
      id: "payroll",
      label: "Payroll",
      icon: "dollar-sign",
      action: () => onNavigate?.("payroll")
    },
    {
      id: "approvals",
      label: "Approvals",
      icon: "shield",
      action: () => onNavigate?.("approvals")
    },
    {
      id: "wfh",
      label: "Request WFH",
      icon: "layout",
      action: () => setWfhModalOpen(true)
    },
    {
      id: "my-tasks",
      label: "My Tasks",
      icon: "check-square",
      count: metrics?.pendingTasks?.count || 0,

      action: () => {
        if (onNavigateToTasks) {
          onNavigateToTasks("All");
        } else {
          onNavigate?.("my-tasks");
        }
      }
    },
    {
      id: "attendance",
      label: "Attendance History",
      icon: "calendar",
      action: handleNavigateHistory
    }
  ];


  return (
    <>

      {/* No separate outer card */}

      <div className="
        flex flex-col gap-3
        w-full min-w-0
        text-left
      ">

        {/* PROFESSIONAL GREETING */}

        <div className="flex flex-col gap-1.5">

          <h2 className="
            font-display font-bold text-ink
            text-[clamp(22px,2vw,29px)]
            leading-tight tracking-tight
          ">
            {greeting}, {firstName}
          </h2>

          <p className="
            text-xs text-muted
            leading-relaxed
          ">
            Manage your team, payroll and daily HR operations.
          </p>

        </div>


        {/* COMPACT QUICK ACTIONS */}

        <div className="hr-compact-greeting-actions">

          {quickActions.map(item => (

            <QuickAction
              key={item.id}
              label={item.label}
              icon={item.icon}
              count={item.count}
              active={currentRoute === item.id}
              onClick={item.action}
            />

          ))}

        </div>

      </div>


      {/* EXISTING WFH REQUEST MODAL */}

      <WfhRequestModal
        isOpen={wfhModalOpen}
        onClose={() => setWfhModalOpen(false)}
        currentUser={currentUser}
        onTriggerToast={onTriggerToast}
      />

    </>
  );
};

export default GreetingHero;

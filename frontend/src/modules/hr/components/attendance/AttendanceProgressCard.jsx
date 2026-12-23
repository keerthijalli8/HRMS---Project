
import React, { useMemo } from "react";

import { useAttendance } from "../../context/AttendanceContext.jsx";
import { Icon } from "../Icon.jsx";

import {
  calculateMonthlyAttendanceProgress
} from "../../services/dashboardAttendanceMetrics.js";


// ============================================================
// COMPACT ATTENDANCE STAT
// ============================================================

function AttendanceStat({
  value,
  label,
  icon,
  tone = "neutral"
}) {

  const colors = {
    good: "text-good",
    accent: "text-accent",
    bad: "text-bad",
    neutral: "text-ink"
  };

  const iconStyles = {
    good: "bg-good/10 text-good",
    accent: "bg-accent/10 text-accent",
    bad: "bg-bad/10 text-bad",
    neutral: "bg-surface2 text-muted"
  };

  return (
    <div className="
      bg-surface2/30
      border border-line
      rounded-xl
      min-w-0 w-full
      min-h-[62px]
      px-2 py-2
      flex flex-col
      justify-center gap-1
    ">

      <div className="
        flex items-center
        justify-between gap-1
      ">

        <span className={`
          font-display font-bold
          font-num tabular-nums
          text-xl leading-none
          ${colors[tone] || colors.neutral}
        `}>
          {value ?? "—"}
        </span>

        <span className={`
          w-6 h-6 rounded-full
          flex items-center justify-center
          shrink-0
          ${iconStyles[tone] || iconStyles.neutral}
        `}>

          <Icon
            name={icon}
            className="w-3.5 h-3.5"
          />

        </span>

      </div>

      <span className="
        text-[10.5px]
        font-medium text-ink
        leading-snug
      ">
        {label}
      </span>

    </div>
  );
}


// ============================================================
// ATTENDANCE PROGRESS
// ============================================================

export const AttendanceProgressCard = ({
  currentUser,
  onNavigate,
  className = ""
}) => {

  const {
    todayData,
    historyList,
    setAttendanceTab
  } = useAttendance();


  const progress = useMemo(() => {
    return calculateMonthlyAttendanceProgress(
      currentUser,
      historyList,
      todayData
    );
  }, [
    currentUser,
    historyList,
    todayData
  ]);


  const monthName =
    progress?.monthName ||
    new Intl.DateTimeFormat("en-US", {
      month: "long",
      timeZone: "Asia/Kolkata"
    }).format(new Date());


  const attendanceStats = [
    {
      id: "present",
      value: progress?.presentCount,
      label: "Present Days",
      icon: "check-circle",
      tone: "good"
    },
    {
      id: "leave",
      value: progress?.leaveCount,
      label: "Leaves Taken",
      icon: "calendar",
      tone: "accent"
    },
    {
      id: "absent",
      value: progress?.absentCount,
      label: "Absent Days",
      icon: "x",
      tone: "bad"
    },
    {
      id: "holidays",
      value: progress?.holidaysOffCount,
      label: "Holidays / Off",
      icon: "calendar",
      tone: "neutral"
    }
  ];


  const handleViewAttendance = () => {
    try {
      localStorage.setItem(
        "hrms_attendance_tab",
        "my"
      );

      setAttendanceTab?.("my");

    } catch (error) {
      console.error(
        "Attendance navigation error:",
        error
      );
    }

    onNavigate?.("attendance?tab=my");
  };


  return (
    <div className={`
      w-full min-w-0
      flex flex-col gap-3
      text-left
      ${className}
    `}>

      {/* ATTENDANCE HEADER */}

      <div className="
        flex items-center gap-2.5
        min-w-0
      ">

        <div className="
          w-9 h-9 rounded-lg
          bg-accent/10 text-accent
          flex items-center justify-center
          shrink-0
        ">

          <Icon
            name="calendar"
            className="w-[18px] h-[18px]"
          />

        </div>

        <div className="flex-1 min-w-0">

          <h3 className="
            font-display font-bold
            text-ink text-[14px]
            leading-tight
            tracking-tight
          ">
            {monthName} Attendance Progress
          </h3>

          <p className="
            text-[11px] text-muted
            mt-1 leading-snug
          ">
            Monthly attendance overview
          </p>

        </div>

      </div>


      {/* HORIZONTAL ATTENDANCE STATISTICS */}

      <div className="hr-compact-attendance-stats">

        {attendanceStats.map(item => (

          <AttendanceStat
            key={item.id}
            value={item.value}
            label={item.label}
            icon={item.icon}
            tone={item.tone}
          />

        ))}

      </div>


      {/* COMPACT ACTION BUTTONS */}

      <div className="grid grid-cols-2 gap-2">

        <button
          type="button"
          onClick={handleViewAttendance}
          className="
            min-h-[38px]
            min-w-0 w-full
            px-2 py-2
            rounded-xl
            bg-accent/5
            border border-accent/25
            text-accent
            text-[11.5px] font-semibold
            flex items-center
            justify-center gap-1.5
            hover:bg-accent/10
            hover:border-accent/50
            transition-colors cursor-pointer
            focus-visible:outline-none
            focus-visible:ring-2
            focus-visible:ring-accent/40
          "
        >

          <Icon
            name="clock"
            className="w-4 h-4 shrink-0"
          />

          <span>View Attendance</span>

        </button>


        <button
          type="button"
          onClick={() => onNavigate?.("leave")}
          className="
            min-h-[38px]
            min-w-0 w-full
            px-2 py-2 rounded-xl
            bg-accent text-on-accent
            border border-transparent
            text-[11.5px] font-semibold
            flex items-center
            justify-center gap-1.5
            hover:brightness-105
            transition cursor-pointer
            focus-visible:outline-none
            focus-visible:ring-2
            focus-visible:ring-accent/40
          "
        >

          <Icon
            name="calendar"
            className="w-4 h-4 shrink-0"
          />

          <span>Apply Leave</span>

        </button>

      </div>

    </div>
  );
};

export default AttendanceProgressCard;

import React from "react";
import { Icon } from "../Icon.jsx";

export const AnnouncementsStats = ({
  stats = {},
  activeTab,
  activeFilter,
  onFilterClick
}) => {
  const items = [
    {
      label: "Total Announcements",
      value: stats.totalAnnouncements,
      icon: "megaphone",
      tab: "announcements",
      filter: "all"
    },
    {
      label: "Published",
      value: stats.publishedCount,
      icon: "check-circle",
      tab: "announcements",
      filter: "published"
    },
    {
      label: "Scheduled",
      value: stats.scheduledCount,
      icon: "clock",
      tab: "announcements",
      filter: "scheduled"
    },
    {
      label: "Drafts",
      value: stats.draftCount,
      icon: "file-text",
      tab: "announcements",
      filter: "draft"
    },
    {
      label: "Today's Meetings",
      value: stats.todayMeetingsCount,
      icon: "calendar",
      tab: "meetings",
      filter: "today"
    },
    {
      label: "Upcoming Meetings",
      value: stats.upcomingMeetingsCount,
      icon: "video",
      tab: "meetings",
      filter: "upcoming"
    }
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5 w-full">
      {items.map(item => {
        const selected =
          activeTab === item.tab &&
          activeFilter === item.filter;

        return (
          <button
            key={`${item.tab}-${item.filter}`}
            type="button"
            aria-pressed={selected}
            onClick={() =>
              onFilterClick?.(item.tab, item.filter)
            }
            className={`rounded-xl border text-left cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-teal-700 ${
              selected
                ? "bg-teal-50/80 border-teal-600 ring-1 ring-teal-500/20"
                : "bg-surface2/50 border-line hover:border-teal-400"
            }`}
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              padding: "10px 12px",
              minHeight: "72px",
              gap: "6px",
              width: "100%"
            }}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-muted leading-tight">
                {item.label}
              </span>

              <Icon
                name={item.icon}
                className="w-3.5 h-3.5 text-accent shrink-0"
              />
            </div>

            <span
              className="font-num font-bold text-ink"
              style={{
                fontSize: "22px",
                lineHeight: "26px"
              }}
            >
              {item.value ?? 0}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export default AnnouncementsStats;
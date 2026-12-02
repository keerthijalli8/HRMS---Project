
import React, { useEffect, useRef } from "react";
import { Icon } from "./Icon.jsx";
import { useProfile } from "../context/ProfileContext.jsx";

export const ProfilePanel = ({
  isOpen,
  onClose,
  onLogout,
  onTriggerToast,
  onNavigate
}) => {
  const { profile } = useProfile();
  const panelRef = useRef(null);
  const closeButtonRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    const handleOutsideClick = (event) => {
      const avatarButton = event.target.closest?.(
        '[aria-label="User profile account menu"]'
      );

      if (avatarButton) return;

      if (
        panelRef.current &&
        !panelRef.current.contains(event.target)
      ) {
        onClose();
      }
    };

    document.addEventListener(
      "pointerdown",
      handleOutsideClick
    );

    window.addEventListener(
      "keydown",
      handleKeyDown
    );

    return () => {
      document.removeEventListener(
        "pointerdown",
        handleOutsideClick
      );

      window.removeEventListener(
        "keydown",
        handleKeyDown
      );
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const timer = setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 50);

    return () => clearTimeout(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  const fullName =
    profile?.name ||
    `${profile?.firstName || ""} ${
      profile?.lastName || ""
    }`.trim() ||
    "HR User";

  const initials =
    fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "HR";

  const navigateTo = (route) => {
    onClose();
    onNavigate?.(route);
  };

  const menuItems = [
    {
      id: "my-profile",
      label: "My Profile",
      description: "Personal and employment information",
      icon: "user",
      action: () => navigateTo("my-profile")
    },
    {
      id: "payroll",
      label: "My Payslips",
      description: "Salary and payroll information",
      icon: "briefcase",
      action: () => navigateTo("payroll")
    },
    {
      id: "settings",
      label: "Settings",
      description: "Manage preferences and settings",
      icon: "settings",
      action: () => navigateTo("settings")
    },
    {
      id: "notifications",
      label: "Notifications",
      description: "View your latest updates",
      icon: "bell",
      action: () => navigateTo("notifications")
    },
    {
      id: "reports",
      label: "Export Reports",
      description: "Access reports and downloads",
      icon: "download",
      action: () => navigateTo("reports")
    },
    {
      id: "shortcuts",
      label: "Keyboard Shortcuts",
      description: "Quick navigation commands",
      icon: "command",
      action: () => {
        onClose();

        onTriggerToast?.(
          "Shortcuts: Ctrl+K (Search) • Alt+D (Dashboard)"
        );
      }
    }
  ];

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="User profile menu"
      className="
        absolute top-full right-0 mt-3
        w-[calc(100vw-2rem)] sm:w-[350px]
        max-h-[75vh] overflow-y-auto
        z-50 rounded-2xl
        bg-surface border border-line
        text-ink shadow-2xl
        font-sans
      "
    >
      {/* Profile Header */}

      <div className="p-4 border-b border-line bg-surface2 rounded-t-2xl">

        <div className="flex items-start justify-between gap-3">

          <div className="flex items-center gap-3 min-w-0">

            <div className="
              w-12 h-12 shrink-0
              rounded-full overflow-hidden
              bg-accent text-on-accent
              flex items-center justify-center
              font-bold text-sm
            ">
              {profile?.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={fullName}
                  className="w-full h-full object-cover"
                />
              ) : (
                initials
              )}
            </div>

            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm text-ink truncate">
                {fullName}
              </h3>

              <p className="text-xs text-muted mt-1 truncate">
                {profile?.role || "Human Resources"}
              </p>

              <p className="text-[11px] text-muted mt-1 truncate">
                {profile?.email || ""}
              </p>
            </div>

          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close profile menu"
            className="
              p-2 rounded-lg text-muted
              hover:text-ink hover:bg-surface
              transition cursor-pointer
            "
          >
            <Icon name="x" className="w-4 h-4" />
          </button>

        </div>

        <div className="flex flex-wrap items-center gap-2 mt-4">

          <span className="
            px-2.5 py-1 rounded-md
            bg-accent/10 border border-accent/20
            text-accent text-[10px] font-semibold
          ">
            {profile?.systemRole || "HR"}
          </span>

          <span className="
            px-2.5 py-1 rounded-md
            border border-line bg-surface
            text-muted text-[10px] font-semibold
          ">
            {profile?.employeeId || profile?.employee_id || "—"}
          </span>

        </div>
      </div>

      {/* Account Navigation */}

      <div className="p-2">

        <p className="
          px-3 pt-2 pb-2 text-[10px]
          font-semibold uppercase tracking-wider
          text-muted
        ">
          My Account
        </p>

        {menuItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.action}
            className="
              w-full flex items-center gap-3
              px-3 py-2.5 rounded-xl
              text-left text-ink
              hover:bg-surface2
              transition group cursor-pointer
            "
          >

            <div className="
              w-9 h-9 shrink-0 rounded-lg
              border border-line bg-surface2
              flex items-center justify-center
              text-accent
            ">
              <Icon
                name={item.icon}
                className="w-4 h-4"
              />
            </div>

            <div className="flex-1 min-w-0">

              <p className="text-sm font-semibold text-ink">
                {item.label}
              </p>

              <p className="text-[11px] text-muted mt-0.5">
                {item.description}
              </p>

            </div>

            <Icon
              name="chevron-right"
              className="
                w-3.5 h-3.5 text-muted
                group-hover:text-accent
              "
            />

          </button>
        ))}
      </div>

      {/* Sign Out */}

      <div className="p-3 border-t border-line">

        <button
          type="button"
          onClick={() => {
            onClose();
            onLogout?.();
          }}
          className="
            flex items-center justify-center
            gap-2.5 w-full py-3 rounded-xl
            bg-bad/10 hover:bg-bad/20
            text-bad border border-bad/20
            font-semibold text-sm
            transition cursor-pointer
          "
        >
          <Icon
            name="log-out"
            className="w-4 h-4"
          />

          Sign Out

        </button>

      </div>
    </div>
  );
};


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

  const roleSubtitle =
    profile?.designation ||
    profile?.role ||
    profile?.dept ||
    "Human Resources";

  const menuItems = [
    {
      id: "my-profile",
      label: "My profile",
      icon: "user",
      action: () => navigateTo("my-profile")
    },
    {
      id: "payroll",
      label: "My payslips",
      icon: "briefcase",
      action: () => navigateTo("payroll")
    },
    {
      id: "settings",
      label: "Settings",
      icon: "settings",
      action: () => navigateTo("settings")
    },
    {
      id: "notifications",
      label: "Notifications",
      icon: "bell",
      action: () => navigateTo("notifications")
    },
    {
      id: "reports",
      label: "Export reports",
      icon: "download",
      action: () => navigateTo("reports")
    }
  ];

  return (
    <div
      ref={panelRef}
      role="menu"
      aria-label="User profile menu"
      style={{
        borderRadius: "var(--radius, 22px)",
        boxShadow: "var(--card-shadow)",
        backdropFilter: "var(--blur)",
        WebkitBackdropFilter: "var(--blur)"
      }}
      className="
        absolute top-full right-0 mt-2
        w-[252px] max-w-[calc(100vw-24px)]
        z-[100] p-2.5
        bg-card-bg border border-line
        flex flex-col gap-1
        text-ink font-sans
        animate-in fade-in zoom-in-95 duration-150
      "
    >
      {/* Top User Pill Card */}
      <div className="flex items-center gap-3 px-3 py-2 rounded-full bg-surface2/50 border border-line/70 select-none">
        <div
          className="w-9 h-9 shrink-0 rounded-full overflow-hidden flex items-center justify-center font-display font-bold text-white text-[13px] shadow-sm select-none"
          style={{ backgroundColor: "#548a28" }}
        >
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

        <div className="flex flex-col min-w-0 leading-tight">
          <span className="font-display font-bold text-[13.5px] text-ink truncate">
            {fullName}
          </span>
          <span className="text-[11.5px] text-muted truncate mt-0.5 font-normal">
            {roleSubtitle}
          </span>
        </div>
      </div>

      {/* Menu Options */}
      <div className="flex flex-col gap-0.5 pt-1">
        {menuItems.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            onClick={item.action}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-muted hover:text-ink hover:bg-surface2 transition-colors text-left outline-none focus-visible:bg-surface2 focus-visible:text-ink cursor-pointer"
          >
            <Icon name={item.icon} className="w-4 h-4 text-muted/80 shrink-0" />
            <span className="flex-1 truncate">{item.label}</span>
          </button>
        ))}
      </div>

      {/* Dashed Divider */}
      <div className="my-1 border-t border-dashed border-line/60" />

      {/* Sign Out Pill */}
      <button
        ref={closeButtonRef}
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onLogout?.();
        }}
        className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-full border border-line/70 text-[13px] font-medium text-bad hover:bg-bad/10 hover:border-bad/60 transition-all text-center outline-none focus-visible:bg-bad/20 mt-0.5 cursor-pointer"
      >
        <Icon name="log-out" className="w-4 h-4 shrink-0" />
        <span>Sign out</span>
      </button>
    </div>
  );
};

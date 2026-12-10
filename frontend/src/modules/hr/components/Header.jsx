import React, { useState, useEffect } from 'react';
import { navItems, COMPANY_CONFIG } from '../data/mockData.js';
import { Icon } from './Icon.jsx';
import { HeaderSearch } from './HeaderSearch.jsx';
import { HR_ROUTE_LABELS } from '../routes.js';
import { ProfileAvatar } from './ProfileAvatar.jsx';
import { ProfilePanel } from './ProfilePanel.jsx';
import { useProfile } from '../context/ProfileContext.jsx';
import { useAttendance } from '../context/AttendanceContext.jsx';
import { getUnreadCountForUser, subscribeNotifications } from '../services/notificationStore.js';
import { getCurrentLocation } from '../services/geoLocation.js';
import { DashboardSwitcher } from '../../../components/DashboardSwitcher.jsx';

// Helper to format milliseconds into HH:MM:SS (worked time)
function formatDuration(ms) {
  const totalSecs = Math.floor((ms || 0) / 1000);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

// Helper to format live break milliseconds into 00:00 or 00:00:00
function formatLiveBreak(ms) {
  const totalSecs = Math.floor((ms || 0) / 1000);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export const Header = ({
  currentRoute,
  currentUser: propUser,
  onNavigate,
  onLogout,
  onTriggerToast,
  navOpen = false,
  onOpenNav,
  hamburgerRef
}) => {
  const profileCtx = useProfile();
  const activeUser = profileCtx?.profile || propUser;

  const {
    state,
    breakMs,
    workedMs,
    checkInFormatted,
    checkOutFormatted,
    hasCheckedOutToday,
    checkIn,
    startBreak,
    endBreak,
    checkOut
  } = useAttendance();

  const formattedBreak = formatLiveBreak(breakMs);
  const formattedWorked = formatDuration(workedMs);

  const [profilePanelOpen, setProfilePanelOpen] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [unreadCount, setUnreadCount] = useState(() => getUnreadCountForUser(activeUser));

  useEffect(() => {
    const unsub = subscribeNotifications(() => {
      setUnreadCount(getUnreadCountForUser(activeUser));
    });
    return unsub;
  }, [activeUser]);

  const activeItem = navItems.find(n =>
    n.id === currentRoute ||
    (n.id === "dashboard" && currentRoute === "overview") ||
    (n.id === "my-tasks" && currentRoute === "tasks") ||
    (n.id === "shifts-roster" && currentRoute === "shifts") ||
    (n.id === "hr-settings" && currentRoute === "settings") ||
    (n.id === "audit-logs" && currentRoute === "audit") ||
    (n.id === "benefits-allowances" && (currentRoute === "benefits" || currentRoute === "bonus"))
  );

  const pageTitle =
    currentRoute === "my-profile" ? "My Profile" :
    currentRoute === "account-settings" ? "Account Settings" :
    (currentRoute === "benefits" || currentRoute === "benefits-allowances" || currentRoute === "bonus") ? "Benefits & Allowances" :
    activeItem?.label || HR_ROUTE_LABELS[currentRoute] || "Dashboard";

  // Attendance Handlers with Toasts & GPS capture
  const handleCheckInClick = async () => {
    if (isLocating) return;
    setIsLocating(true);
    let location = null;
    try {
      const locRes = await getCurrentLocation({ timeoutMs: 5000 });
      if (locRes?.ok) location = locRes;
    } catch {}
    const res = await checkIn({ mode: 'office', location });
    setIsLocating(false);
    if (res?.ok) {
      const gpsTag = location?.label ? ` · GPS: ${location.label}` : '';
      onTriggerToast?.(`✅ Checked in successfully!${gpsTag}`);
    } else if (res?.error) {
      onTriggerToast?.(res.error);
    }
  };

  const handleBreakToggleClick = async () => {
    if (state === 'working') {
      const res = await startBreak();
      if (res?.ok) onTriggerToast?.('☕ Break started. Timer running...');
    } else if (state === 'on_break') {
      const res = await endBreak();
      if (res?.ok) onTriggerToast?.('💼 Break ended. Back to work!');
    }
  };

  const handleCheckOutClick = async () => {
    if (isLocating) return;
    setIsLocating(true);
    let location = null;
    try {
      const locRes = await getCurrentLocation({ timeoutMs: 5000 });
      if (locRes?.ok) location = locRes;
    } catch {}
    const res = await checkOut({ location });
    setIsLocating(false);
    if (res?.ok) {
      const gpsTag = location?.label ? ` · GPS: ${location.label}` : '';
      onTriggerToast?.(`👋 Checked out for today! Total Break: ${formattedBreak}${gpsTag}`);
    } else if (res?.error) {
      onTriggerToast?.(res.error);
    }
  };

  // Render Attendance Controls (compact on <640px, matching Employee Header)
  const renderAttendanceControls = () => (
    <div className="flex items-center gap-1 sm:gap-2 shrink-0">
      {hasCheckedOutToday ? (
        <div
          title={`Checked out at ${checkOutFormatted} • Total Break: ${formattedBreak}`}
          className="px-2 sm:px-3 py-1 sm:py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] sm:text-xs font-semibold flex items-center gap-1 select-none whitespace-nowrap"
        >
          <Icon name="check" className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span className="sm:hidden">Out {checkOutFormatted}</span>
          <span className="hidden sm:inline">Checked Out ({checkOutFormatted})</span>
        </div>
      ) : state === 'not_checked_in' ? (
        <button
          type="button"
          data-touch="compact"
          disabled={isLocating}
          onClick={handleCheckInClick}
          className="h-8 sm:h-auto px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-accent text-on-accent hover:brightness-110 disabled:opacity-60 text-[11px] sm:text-xs font-semibold transition flex items-center gap-1 sm:gap-1.5 cursor-pointer shadow-sm whitespace-nowrap"
        >
          <Icon name="clock" className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span>{isLocating ? 'Locating…' : 'Check In'}</span>
        </button>
      ) : (
        <>
          {/* 1. Check-In Live Time & Worked Duration */}
          <div
            title={`Checked in at ${checkInFormatted}`}
            className="hidden sm:flex px-3 py-1.5 rounded-full bg-surface2/80 border border-line text-xs font-semibold items-center gap-1.5 text-ink select-none whitespace-nowrap"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="hidden xl:inline text-muted text-[11px]">In: {checkInFormatted}</span>
            <span className="font-mono font-bold text-accent tabular-nums">{formattedWorked}</span>
          </div>

          {/* 2. Break Button */}
          <button
            type="button"
            data-touch="compact"
            onClick={handleBreakToggleClick}
            className={`${state === 'on_break' ? 'flex' : 'hidden sm:flex'} h-8 sm:h-auto px-2 sm:px-3.5 py-1 sm:py-1.5 rounded-full border text-[11px] sm:text-xs font-semibold transition items-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
              state === 'on_break'
                ? 'bg-accent/15 border-accent/40 text-accent'
                : 'bg-surface2/80 border-line text-ink hover:border-line'
            }`}
          >
            <Icon name="coffee" className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-accent shrink-0" />
            <span>{state === 'on_break' ? 'End Break' : 'Break'}</span>
            <span className="hidden md:inline font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-surface2 text-accent tabular-nums">
              {formattedBreak}
            </span>
          </button>

          {/* 3. Check Out Button */}
          <button
            type="button"
            data-touch="compact"
            disabled={state === 'on_break' || isLocating}
            onClick={handleCheckOutClick}
            title={state === 'on_break' ? 'End your break before checking out' : 'Complete shift & Check Out'}
            className={`h-8 sm:h-auto px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition flex items-center gap-1 sm:gap-1.5 whitespace-nowrap ${
              state === 'on_break' || isLocating
                ? 'bg-surface2/40 border border-line text-muted opacity-50 cursor-not-allowed'
                : 'bg-rose-500 border border-rose-500 text-white hover:bg-rose-500 hover:text-white cursor-pointer'
            }`}
          >
            <Icon name="log-out" className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span>{isLocating ? 'Locating…' : 'Check Out'}</span>
          </button>
        </>
      )}
    </div>
  );

  return (
    <header
      style={{ backgroundColor: 'color-mix(in srgb, var(--bg) 88%, transparent)' }}
      className="sticky top-0 z-30 -mx-3 px-3 sm:-mx-4 sm:px-4 md:mx-0 md:px-0 flex flex-col gap-2 py-1.5 backdrop-blur-xl border-b border-line/30 mb-2 min-w-0 overflow-visible"
    >
      {/* Unified Header Row (matching Employee Dashboard Header) */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2.5 min-w-0">
        {/* LEFT: Mobile Hamburger (<768px) + Page h1 */}
        <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1">
          <button
            ref={hamburgerRef}
            type="button"
            data-touch="compact"
            onClick={() => onOpenNav?.()}
            aria-label="Open navigation menu"
            aria-expanded={navOpen}
            aria-controls="hr-mobile-nav-drawer"
            className="md:hidden w-9 h-9 -ml-1 rounded-xl flex items-center justify-center text-ink hover:bg-surface2 border border-transparent hover:border-line transition-colors shrink-0 cursor-pointer"
          >
            <Icon name="menu" className="w-5 h-5 text-ink" />
          </button>

          <h1 className="font-display font-bold text-[clamp(15px,1.55vw,22px)] text-ink leading-tight tracking-tight min-w-0 flex-1 truncate whitespace-nowrap">
            {pageTitle}
          </h1>
        </div>

        {/* RIGHT: Switcher + Search + Attendance + Notifications + Circular Profile */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0 justify-end">
          <DashboardSwitcher className="hidden sm:block" />

          <div className="hidden md:block w-36 lg:w-44 xl:w-48 shrink-0">
            <HeaderSearch currentUser={activeUser} onNavigate={onNavigate} />
          </div>

          <HeaderSearch currentUser={activeUser} onNavigate={onNavigate} isMobile={true} className="md:hidden" />

          {renderAttendanceControls()}

          <button
            type="button"
            data-touch="compact"
            onClick={() => onNavigate("notifications")}
            className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink hover:border-accent/60 transition-colors cursor-pointer shrink-0"
            title={`Notifications (${unreadCount} unread)`}
            aria-label={`Notifications (${unreadCount} unread)`}
          >
            <Icon name="bell" className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span
              className={`absolute -top-1 -right-1 min-w-[16px] sm:min-w-[18px] h-4 sm:h-[18px] px-1 rounded-full font-bold text-[9px] flex items-center justify-center shadow-md tabular-nums ${
                unreadCount > 0
                  ? "bg-accent2 text-white"
                  : "bg-surface2 text-muted border border-line"
              }`}
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          </button>

          <ProfileAvatar
            profile={activeUser}
            onClick={() => setProfilePanelOpen(prev => !prev)}
            isOpen={profilePanelOpen}
          />
        </div>
      </div>

      {/* Profile Panel Drawer */}
      <ProfilePanel
        isOpen={profilePanelOpen}
        onClose={() => setProfilePanelOpen(false)}
        onLogout={onLogout}
        onTriggerToast={triggerToastWrapper(onTriggerToast)}
        onNavigate={onNavigate}
      />

    </header>
  );
};

function triggerToastWrapper(fn) {
  return typeof fn === 'function' ? fn : () => {};
}
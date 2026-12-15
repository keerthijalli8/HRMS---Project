import React, { useState, useEffect, useRef } from 'react';
import {
  Menu,
  Clock,
  Coffee,
  LogOut,
  Check,
  Plus,
  ChevronDown,
  UserPlus,
  Briefcase,
  CalendarCheck2,
  BarChart3,
  Megaphone,
  GraduationCap,
  Calendar as CalendarIcon,
} from 'lucide-react';
import { navItems } from '../data/mockData.js';
import { HeaderSearch } from './HeaderSearch.jsx';
import { HR_ROUTE_LABELS } from '../routes.js';
import { ProfileAvatar } from './ProfileAvatar.jsx';
import { ProfilePanel } from './ProfilePanel.jsx';
import { useProfile } from '../context/ProfileContext.jsx';
import { useAttendance } from '../context/AttendanceContext.jsx';
import { getCurrentLocation } from '../services/geoLocation.js';
import { DashboardSwitcher } from '../../../components/DashboardSwitcher.jsx';
import { NotificationBellButton } from '../../../components/NotificationBellDrawer.jsx';
import { resolveNotificationRoute } from '../../../services/notificationsService.js';

function formatDuration(ms) {
  const totalSecs = Math.floor((ms || 0) / 1000);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

function formatLiveBreak(ms) {
  const totalSecs = Math.floor((ms || 0) / 1000);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function formatCurrentDateIst() {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toDateString();
  }
}

export const Header = ({
  currentRoute,
  currentUser: propUser,
  onNavigate,
  onLogout,
  onTriggerToast,
  navOpen = false,
  onOpenNav,
  hamburgerRef,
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
    checkOut,
  } = useAttendance();

  const formattedBreak = formatLiveBreak(breakMs);
  const formattedWorked = formatDuration(workedMs);

  const [profilePanelOpen, setProfilePanelOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const quickMenuRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (quickMenuRef.current && !quickMenuRef.current.contains(e.target)) {
        setQuickMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const activeItem = navItems.find(
    (n) =>
      n.id === currentRoute ||
      (n.id === 'dashboard' && currentRoute === 'overview') ||
      (n.id === 'my-tasks' && currentRoute === 'tasks') ||
      (n.id === 'shifts-roster' && currentRoute === 'shifts') ||
      (n.id === 'hr-settings' && currentRoute === 'settings') ||
      (n.id === 'audit-logs' && currentRoute === 'audit') ||
      (n.id === 'benefits-allowances' && (currentRoute === 'benefits' || currentRoute === 'bonus'))
  );

  const pageTitle =
    currentRoute === 'my-profile'
      ? 'My Profile'
      : currentRoute === 'account-settings'
      ? 'Account Settings'
      : currentRoute === 'benefits' || currentRoute === 'benefits-allowances' || currentRoute === 'bonus'
      ? 'Benefits & Allowances'
      : HR_ROUTE_LABELS[currentRoute] || activeItem?.label || 'Overview';

  const currentDateText = formatCurrentDateIst();

  const quickActions = [
    { label: 'Add Employee', route: 'employee-management?action=new', icon: UserPlus },
    { label: 'Create Job Opening', route: 'recruitment?action=new-job', icon: Briefcase },
    { label: 'Review Leave Requests', route: 'leave', icon: CalendarCheck2 },
    { label: 'Generate HR Report', route: 'reports', icon: BarChart3 },
    { label: 'Create Announcement', route: 'announcements', icon: Megaphone },
    { label: 'Assign Training', route: 'training', icon: GraduationCap },
  ];

  const handleCheckInClick = async () => {
    if (isLocating) return;
    setIsLocating(true);
    let location = null;
    try {
      const locRes = await getCurrentLocation();
      if (locRes?.ok) location = locRes;
    } catch {}
    const res = await checkIn({ mode: 'office', location });
    setIsLocating(false);
    if (res?.ok) {
      const gpsTag = location?.label ? ` · GPS: ${location.label}` : '';
      onTriggerToast?.(`Checked in successfully.${gpsTag}`);
    } else if (res?.error) {
      onTriggerToast?.(res.error);
    }
  };

  const handleBreakToggleClick = async () => {
    if (state === 'working') {
      const res = await startBreak();
      if (res?.ok) onTriggerToast?.('Break started.');
    } else if (state === 'on_break') {
      const res = await endBreak();
      if (res?.ok) onTriggerToast?.('Break ended. Back to work.');
    }
  };

  const handleCheckOutClick = async () => {
    if (isLocating) return;
    setIsLocating(true);
    let location = null;
    try {
      const locRes = await getCurrentLocation();
      if (locRes?.ok) location = locRes;
    } catch {}
    const res = await checkOut({ location });
    setIsLocating(false);
    if (res?.ok) {
      const gpsTag = location?.label ? ` · GPS: ${location.label}` : '';
      onTriggerToast?.(`Checked out for today. Break: ${formattedBreak}${gpsTag}`);
    } else if (res?.error) {
      onTriggerToast?.(res.error);
    }
  };

  const renderAttendanceControls = () => (
    <div className="flex items-center gap-1.5 shrink-0">
      {hasCheckedOutToday ? (
        <div
          title={`Checked out at ${checkOutFormatted} • Total Break: ${formattedBreak}`}
          className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-1.5 select-none whitespace-nowrap"
        >
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span className="sm:hidden">Out {checkOutFormatted}</span>
          <span className="hidden sm:inline">Checked Out ({checkOutFormatted})</span>
        </div>
      ) : state === 'not_checked_in' ? (
        <button
          type="button"
          data-touch="compact"
          disabled={isLocating}
          onClick={handleCheckInClick}
          className="h-9 px-3 rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-60 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm whitespace-nowrap"
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{isLocating ? 'Locating…' : 'Check In'}</span>
        </button>
      ) : (
        <>
          <div
            title={`Checked in at ${checkInFormatted}`}
            className="hidden xl:flex px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold items-center gap-1.5 text-slate-800 select-none whitespace-nowrap"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <span className="font-mono font-bold text-teal-700 tabular-nums">{formattedWorked}</span>
          </div>

          <button
            type="button"
            data-touch="compact"
            onClick={handleBreakToggleClick}
            className={`${
              state === 'on_break' ? 'flex' : 'hidden sm:flex'
            } h-9 px-3 rounded-lg border text-xs font-semibold transition items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              state === 'on_break'
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Coffee className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>{state === 'on_break' ? 'End Break' : 'Break'}</span>
            <span className="hidden md:inline font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 tabular-nums">
              {formattedBreak}
            </span>
          </button>

          <button
            type="button"
            data-touch="compact"
            disabled={state === 'on_break' || isLocating}
            onClick={handleCheckOutClick}
            title={state === 'on_break' ? 'End your break before checking out' : 'Complete shift & Check Out'}
            className={`h-9 px-3 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap ${
              state === 'on_break' || isLocating
                ? 'bg-slate-100 border border-slate-200 text-slate-400 cursor-not-allowed'
                : 'bg-rose-600 border border-rose-600 text-white hover:bg-rose-700 cursor-pointer'
            }`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>{isLocating ? 'Locating…' : 'Check Out'}</span>
          </button>
        </>
      )}
    </div>
  );

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-2.5 min-w-0">
      <div className="max-w-[1480px] mx-auto flex items-center justify-between gap-2 sm:gap-4 min-w-0">
        {/* LEFT: Mobile Hamburger + Breadcrumb & Title */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            ref={hamburgerRef}
            type="button"
            data-touch="compact"
            onClick={() => onOpenNav?.()}
            aria-label="Open navigation menu"
            aria-expanded={navOpen}
            aria-controls="hr-mobile-nav-drawer"
            className="md:hidden w-9 h-9 -ml-1 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 border border-slate-200 transition-colors shrink-0 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="min-w-0 flex flex-col">
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <button
                type="button"
                onClick={() => onNavigate?.('dashboard')}
                className="hover:text-teal-700 transition-colors cursor-pointer"
              >
                HR Portal
              </button>
              <span>/</span>
              <span className="text-slate-700 font-semibold truncate">{pageTitle}</span>
            </div>
            <h1 className="font-display font-bold text-base sm:text-lg text-slate-900 leading-tight tracking-tight truncate">
              {pageTitle}
            </h1>
          </div>
        </div>

        {/* RIGHT: Date + Quick Action + Search + Switcher + Attendance + Notifications + Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 justify-end">
          <div
            title="Current Organization Date (Asia/Kolkata)"
            className="hidden 2xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-600 whitespace-nowrap"
          >
            <CalendarIcon className="w-3.5 h-3.5 text-slate-400" />
            <span>{currentDateText}</span>
          </div>

          <div className="hidden md:block w-44 lg:w-52 shrink-0">
            <HeaderSearch currentUser={activeUser} onNavigate={onNavigate} />
          </div>

          <HeaderSearch currentUser={activeUser} onNavigate={onNavigate} isMobile={true} className="md:hidden" />

          {/* Quick Actions Dropdown */}
          <div ref={quickMenuRef} className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setQuickMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={quickMenuOpen}
              className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Quick Action</span>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-300 transition-transform ${quickMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {quickMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-56 rounded-xl bg-white border border-slate-200 shadow-lg p-1.5 z-50"
              >
                <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 mb-1">
                  HR Quick Actions
                </div>
                {quickActions.map((act) => {
                  const ActIcon = act.icon;
                  return (
                    <button
                      key={act.route + act.label}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setQuickMenuOpen(false);
                        onNavigate?.(act.route);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-700 transition-colors cursor-pointer"
                    >
                      <ActIcon className="w-4 h-4 text-teal-700 shrink-0" />
                      <span>{act.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <DashboardSwitcher className="hidden sm:block" />

          {renderAttendanceControls()}

          <NotificationBellButton
            iconSize={16}
            onViewAll={() => onNavigate('notifications')}
            onOpenNotification={(notif) => {
              const path = resolveNotificationRoute(notif, 'HR');
              const slug = path.replace(/^\/hr\/?/, '') || 'notifications';
              onNavigate(slug);
            }}
          />

          <ProfileAvatar
            profile={activeUser}
            onClick={() => setProfilePanelOpen((prev) => !prev)}
            isOpen={profilePanelOpen}
          />
        </div>
      </div>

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

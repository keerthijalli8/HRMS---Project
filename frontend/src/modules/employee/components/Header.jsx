// src/components/Header.jsx
// Main column header row with page h1, context chips, global search, punch control, notification bell, and account dropdown.

import React, { useState, useEffect, useRef, useId, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Bell, Search, User, Settings, HelpCircle, LogOut, X, ArrowUpRight, Menu } from 'lucide-react';
import { useAuth } from '../../../auth/AuthContext.jsx';
import { DashboardSwitcher } from '../../../components/DashboardSwitcher.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';
import { Avatar } from './Avatar.jsx';
import { PunchControl } from './PunchControl.jsx';
import { Drawer } from './Drawer.jsx';
import { INITIAL_EMPLOYEE } from '../data/employee.js';
import { filterDashboardModules } from '../config/navigation.js';

function ModuleSearchBar({ mobileOpen = false, onMobileClose }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [announcement, setAnnouncement] = useState('');

  const navigate = useNavigate();
  const { pathname } = useLocation();
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const optionRefs = useRef([]);

  const inputId = useId();
  const listboxId = useId();

  const trimmedQuery = searchQuery.trim();
  const hasQuery = trimmedQuery.length > 0;
  const results = useMemo(
    () => (hasQuery ? filterDashboardModules(trimmedQuery) : []),
    [hasQuery, trimmedQuery]
  );
  const showDropdown = isOpen && hasQuery;

  // Keep highlight index within current result bounds
  useEffect(() => {
    setActiveIndex(0);
  }, [searchQuery]);

  // Scroll keyboard-highlighted option into view smoothly
  useEffect(() => {
    if (!showDropdown) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, showDropdown]);

  // Auto-focus when mobile overlay opens
  useEffect(() => {
    if (mobileOpen) {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [mobileOpen]);

  // Close dropdown automatically after navigation
  useEffect(() => {
    setIsOpen(false);
    onMobileClose?.();
  }, [pathname]);

  // Close on outside click
  useEffect(() => {
    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  // Keyboard shortcut (Ctrl+K / Cmd+K or "/" outside editable fields) focuses search bar
  useEffect(() => {
    const handleGlobalKey = (e) => {
      const isModK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      const tag = document.activeElement?.tagName;
      const isEditing =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        document.activeElement?.isContentEditable;
      const isSlash = e.key === '/' && !isEditing;

      if (isModK || isSlash) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  // Debounce live-region result announcements so rapid typing doesn't spam screen readers
  useEffect(() => {
    if (!showDropdown) {
      setAnnouncement('');
      return undefined;
    }
    const timer = setTimeout(() => {
      setAnnouncement(
        results.length === 0
          ? `No modules matching ${trimmedQuery}`
          : `${results.length} dashboard ${results.length === 1 ? 'module' : 'modules'} available`
      );
    }, 180);
    return () => clearTimeout(timer);
  }, [showDropdown, results.length, trimmedQuery]);

  const selectModule = (mod) => {
    if (!mod) return;
    setSearchQuery('');
    setIsOpen(false);
    navigate(mod.to);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      if (!hasQuery) return;
      e.preventDefault();
      if (!showDropdown) {
        setIsOpen(true);
        return;
      }
      if (results.length > 0) {
        setActiveIndex((prev) => (prev + 1) % results.length);
      }
    } else if (e.key === 'ArrowUp') {
      if (!hasQuery) return;
      e.preventDefault();
      if (!showDropdown) {
        setIsOpen(true);
        return;
      }
      if (results.length > 0) {
        setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
      }
    } else if (e.key === 'Enter') {
      if (hasQuery && results.length > 0) {
        e.preventDefault();
        selectModule(results[activeIndex] || results[0]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (showDropdown) {
        setIsOpen(false);
      } else if (searchQuery) {
        setSearchQuery('');
      } else if (mobileOpen) {
        onMobileClose?.();
      } else {
        inputRef.current?.blur();
      }
    }
  };

  const activeOptionId =
    showDropdown && results[activeIndex] ? `${listboxId}-opt-${activeIndex}` : undefined;

  return (
    <div
      ref={containerRef}
      className={
        mobileOpen
          ? 'fixed inset-x-0 top-0 z-50 backdrop-blur-xl border-b border-line p-2.5 shadow-2xl md:hidden'
          : 'hidden md:block relative w-36 lg:w-44 xl:w-48 shrink-0'
      }
      style={
        mobileOpen
          ? { backgroundColor: 'color-mix(in srgb, var(--bg) 96%, transparent)' }
          : undefined
      }
    >
      <label htmlFor={inputId} className="sr-only">
        Search dashboard modules
      </label>

      <div className="relative flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search
            aria-hidden="true"
            className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.8}
          />

          <input
            ref={inputRef}
            id={inputId}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showDropdown}
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            placeholder="Search modules..."
            autoComplete="off"
            value={searchQuery}
            onFocus={() => {
              if (searchQuery.trim()) setIsOpen(true);
            }}
            onClick={() => {
              if (searchQuery.trim()) setIsOpen(true);
            }}
            onChange={(e) => {
              const val = e.target.value;
              setSearchQuery(val);
              setIsOpen(val.trim().length > 0);
            }}
            onKeyDown={handleKeyDown}
            className={`w-full pl-8 pr-10 md:pr-12 rounded-full bg-surface2/60 border border-line text-[12px] text-ink placeholder:text-muted/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus:border-accent transition-all ${
              mobileOpen ? 'min-h-[44px] py-2' : 'py-1.5'
            }`}
          />

          {searchQuery ? (
            <button
              type="button"
              data-touch={mobileOpen ? undefined : 'compact'}
              onClick={() => {
                setSearchQuery('');
                setIsOpen(false);
                inputRef.current?.focus();
              }}
              aria-label="Clear search query"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[28px] min-w-[28px] flex items-center justify-center rounded-full text-muted hover:text-ink hover:bg-surface2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <X aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="hidden lg:inline-flex items-center px-1.5 py-0.5 rounded bg-surface2 border border-line/70 text-[10px] font-mono text-muted/80 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            >
              Ctrl K
            </kbd>
          )}
        </div>

        {mobileOpen && (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onMobileClose?.();
            }}
            aria-label="Close search"
            className="w-11 h-11 rounded-full bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {showDropdown && (
        <div className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-full sm:w-80 rounded-tpl bg-card-bg backdrop-blur-xl border border-line shadow-2xl z-50 overflow-hidden">
          <div className="px-3 py-2 border-b border-line/50 flex items-center justify-between text-[10.5px] font-mono text-muted">
            <span>Matching "{trimmedQuery}"</span>
            <span>{results.length} found</span>
          </div>

          {results.length > 0 ? (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Dashboard modules"
              className="max-h-[min(340px,62vh)] overflow-y-auto p-1.5 space-y-0.5"
            >
              {results.map((mod, idx) => {
                const Icon = mod.icon;
                const isSelected = idx === activeIndex;
                const isCurrentRoute = mod.to === '/employee/dashboard' ? pathname === '/employee/dashboard' : pathname.startsWith(mod.to);

                return (
                  <li
                    key={mod.to}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectModule(mod)}
                    className={`min-h-[42px] px-2.5 py-2 rounded-lg cursor-pointer flex items-center justify-between gap-2.5 transition-colors ${
                      isSelected
                        ? 'bg-surface2 border border-accent/50 text-ink'
                        : 'border border-transparent text-ink hover:bg-surface2/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
                          isSelected
                            ? 'bg-accent/15 border-accent/50 text-accent'
                            : 'bg-surface2 border-line/60 text-muted'
                        }`}
                      >
                        <Icon aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={1.8} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[12.5px] font-semibold truncate">{mod.label}</span>
                          {isCurrentRoute && (
                            <span className="text-[9.5px] font-mono px-1.5 py-0.2 rounded-full bg-accent/15 text-accent border border-accent/30">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted truncate">{mod.description}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[9.5px] font-mono uppercase tracking-wider text-muted/80 px-1.5 py-0.5 rounded bg-surface2/80 border border-line/50">
                        {mod.group}
                      </span>
                      <ArrowUpRight aria-hidden="true" className="w-3.5 h-3.5 text-muted" />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="p-4 text-center space-y-2">
              <p className="text-xs text-muted">
                No module matches <span className="text-ink font-semibold">"{trimmedQuery}"</span>
              </p>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setSearchQuery('');
                  setIsOpen(false);
                  inputRef.current?.focus();
                }}
                className="text-[11px] text-accent hover:underline font-medium min-h-[28px] px-2"
              >
                Clear search
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function Header({ title = 'Overview', className = '', navOpen = false, onOpenNav, hamburgerRef }) {
  const { user, logout } = useAuth();
  const { notifications, unreadCount, markAsRead } = useNotifications();
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const menuContainerRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!menuOpen) return undefined;
    const handleOutside = (e) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const handleSignOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const latestNotifications = notifications.slice(0, 8);

  return (
    <header
      className={`sticky top-0 z-30 -mx-3 px-3 sm:-mx-4 sm:px-4 md:mx-0 md:px-0 flex flex-col gap-2 py-1.5 border-b border-line/30 mb-2 ${className}`}
    >
      <div
        aria-hidden="true"
        style={{ backgroundColor: 'color-mix(in srgb, var(--bg) 88%, transparent)' }}
        className="pointer-events-none absolute inset-0 -z-10 backdrop-blur-xl"
      />
      {/* Mobile Full-Width Search Overlay */}
      {mobileSearchOpen && (
        <ModuleSearchBar
          mobileOpen={true}
          onMobileClose={() => setMobileSearchOpen(false)}
        />
      )}

      {/* Top Bar */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2.5 min-w-0">
        {/* Left: Mobile Hamburger + Page h1 */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <button
            ref={hamburgerRef}
            type="button"
            data-touch="compact"
            onClick={() => onOpenNav?.()}
            aria-label="Open navigation menu"
            aria-expanded={navOpen}
            aria-controls="mobile-nav-drawer"
            className="md:hidden w-9 h-9 -ml-1 rounded-xl flex items-center justify-center text-ink hover:bg-surface2 border border-transparent hover:border-line transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" strokeWidth={2} />
          </button>

          <h1 className="font-display font-bold text-[clamp(15px,1.55vw,22px)] text-ink leading-tight tracking-tight min-w-0 flex-1 truncate whitespace-nowrap">
            {title}
          </h1>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <DashboardSwitcher className="hidden sm:block" />

          {/* Desktop/Tablet Inline Search */}
          <ModuleSearchBar />

          {/* Mobile Search Trigger Button */}
          <button
            type="button"
            data-touch="compact"
            onClick={() => setMobileSearchOpen(true)}
            aria-label="Open search"
            className="md:hidden w-8 h-8 rounded-full bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink hover:border-accent/60 transition-colors shrink-0"
          >
            <Search className="w-3.5 h-3.5" strokeWidth={1.8} />
          </button>

          {/* Punch Control (Section 8) */}
          <PunchControl compact />

          {/* Notification Bell */}
          <button
            type="button"
            data-touch="compact"
            onClick={() => setNotifDrawerOpen(true)}
            aria-label={`Open notifications (${unreadCount} unread)`}
            className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink hover:border-accent/60 transition-colors shrink-0"
          >
            <Bell className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={1.8} />
            <span
              className={`absolute -top-1 -right-1 min-w-[16px] sm:min-w-[18px] h-4 sm:h-[18px] px-1 rounded-full font-bold text-[9px] flex items-center justify-center shadow-md tabular-nums ${
                unreadCount > 0
                  ? 'bg-accent2 text-white animate-pulse'
                  : 'bg-surface2 text-muted border border-line'
              }`}
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          </button>

          {/* User Account Menu */}
          <div ref={menuContainerRef} className="relative shrink-0">
            <button
              type="button"
              data-touch="compact"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="User Account Menu"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 p-0 rounded-full hover:bg-surface2 transition-colors border border-transparent hover:border-line"
            >
              <Avatar name={user?.name || INITIAL_EMPLOYEE.name} src={user?.avatarUrl} size={32} />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="Employee account menu"
                style={{
                  borderRadius: 'var(--radius, 22px)',
                  boxShadow: 'var(--card-shadow)',
                  backdropFilter: 'var(--blur)',
                  WebkitBackdropFilter: 'var(--blur)',
                }}
                className="absolute right-0 top-12 z-50 w-[252px] max-w-[calc(100vw-24px)] p-2.5 bg-card-bg border border-line shadow-2xl flex flex-col gap-1 text-ink animate-in fade-in zoom-in-95 duration-150"
                onClick={() => setMenuOpen(false)}
              >
                {/* Top User Pill Card */}
                <div className="flex items-center gap-3 px-3 py-2 rounded-full bg-surface2/50 border border-line/70 select-none">
                  <Avatar name={user?.name || INITIAL_EMPLOYEE.name} src={user?.avatarUrl} size={36} />
                  <div className="flex flex-col min-w-0 leading-tight">
                    <span className="font-display font-bold text-[13.5px] text-ink truncate">
                      {user?.name || INITIAL_EMPLOYEE.name}
                    </span>
                    <span className="text-[11.5px] text-muted truncate mt-0.5 font-normal">
                      {user?.designation || user?.role || INITIAL_EMPLOYEE.designation || 'Employee'}
                    </span>
                  </div>
                </div>

                {/* Menu Options */}
                <div className="flex flex-col gap-0.5 pt-1">
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => navigate('/employee/profile')}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-muted hover:text-ink hover:bg-surface2 transition-colors text-left cursor-pointer"
                  >
                    <User className="w-4 h-4 text-muted/80 shrink-0" strokeWidth={1.8} />
                    <span className="flex-1 truncate">My profile</span>
                  </button>
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => navigate('/employee/settings')}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-muted hover:text-ink hover:bg-surface2 transition-colors text-left cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-muted/80 shrink-0" strokeWidth={1.8} />
                    <span className="flex-1 truncate">Settings</span>
                  </button>
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => navigate('/employee/support')}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-muted hover:text-ink hover:bg-surface2 transition-colors text-left cursor-pointer"
                  >
                    <HelpCircle className="w-4 h-4 text-muted/80 shrink-0" strokeWidth={1.8} />
                    <span className="flex-1 truncate">Help &amp; support</span>
                  </button>
                </div>

                {/* Dashed Divider */}
                <div className="my-1 border-t border-dashed border-line/60" />

                {/* Sign Out Pill */}
                <button
                  role="menuitem"
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-full border border-line/70 text-[13px] font-medium text-bad hover:bg-bad/10 hover:border-bad/60 transition-all text-center mt-0.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Notifications Drawer (Section 16: 8 latest items) */}
      <Drawer
        isOpen={notifDrawerOpen}
        onClose={() => setNotifDrawerOpen(false)}
        title={`Notifications (${unreadCount} unread)`}
        footer={
          <div className="w-full flex justify-between items-center text-[12px]">
            <button
              onClick={() => {
                setNotifDrawerOpen(false);
                navigate('/employee/notifications');
              }}
              className="text-accent hover:underline font-semibold"
            >
              View all notifications →
            </button>
            <button
              onClick={() => setNotifDrawerOpen(false)}
              className="text-muted hover:text-ink"
            >
              Close
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {latestNotifications.map((n) => (
            <div
              key={n.id}
              onClick={() => {
                markAsRead(n.id);
                if (n.link) {
                  setNotifDrawerOpen(false);
                  navigate(n.link);
                }
              }}
              className={`p-3 rounded-tpl border transition-all cursor-pointer ${
                n.isRead
                  ? 'bg-surface2/30 border-line/40 text-muted'
                  : 'bg-surface2/70 border-accent2/50 text-ink shadow-sm'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-[13px] leading-tight">
                  {n.title}
                </span>
                {!n.isRead && (
                  <span className="w-2 h-2 rounded-full bg-accent2 shrink-0 mt-1" />
                )}
              </div>
              <p className="text-[12px] text-muted mt-1 leading-snug line-clamp-2">
                {n.detail}
              </p>
              <div className="flex items-center justify-between mt-2 text-[10.5px] text-muted/80">
                <span className="uppercase tracking-wider font-mono">{n.category}</span>
                <span>{n.time}</span>
              </div>
            </div>
          ))}
        </div>
      </Drawer>
    </header>
  );
}

export default Header;


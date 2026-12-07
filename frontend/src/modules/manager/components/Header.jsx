import React, { useState, useRef, useEffect } from 'react';
import { Search, Bell, X, Menu } from 'lucide-react';
import Avatar from './Avatar';
import AccountMenu from './AccountMenu';
import PunchControl from './attendance/PunchControl.jsx';
import GlobalSearchDropdown from './GlobalSearchDropdown';
import { DashboardSwitcher } from '../../../components/DashboardSwitcher.jsx';

export default function Header({
  pageTitle,
  searchQuery,
  onSearchChange,
  pendingCount = 0,
  onOpenExportModal,
  onToggleNotifications,
  isNotificationsOpen,
  user,
  onNavigate,
  onOpenShortcuts,
  onSignOut,
  employees = [],
  onSelectEmployee,
  pendingRequests = [],
  navOpen = false,
  onOpenNav,
  hamburgerRef,
}) {
  // Account menu state
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const avatarBtnRef = useRef(null);

  // Global search state
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const searchContainerRef = useRef(null);
  const searchInputRef = useRef(null);

  // Close dropdowns on click outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target)) {
        setIsSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut to focus search input
  useEffect(() => {
    function handleKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        if (searchInputRef.current) {
          searchInputRef.current.focus();
          setIsSearchOpen(Boolean(searchQuery?.trim()));
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchQuery]);

  return (
    <header
      className="sticky top-0 z-30 -mx-3 px-3 sm:-mx-4 sm:px-4 md:mx-0 md:px-0 flex flex-col gap-2 py-1.5 border-b border-line/30 mb-2"
    >
      <div
        aria-hidden="true"
        style={{ backgroundColor: 'color-mix(in srgb, var(--bg) 88%, transparent)' }}
        className="pointer-events-none absolute inset-0 -z-10 backdrop-blur-xl"
      />
      {/* Main Title & Action Bar (matching Employee Dashboard Header) */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2.5 min-w-0">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <button
            ref={hamburgerRef}
            type="button"
            data-touch="compact"
            onClick={() => onOpenNav?.()}
            aria-label="Open navigation menu"
            aria-expanded={navOpen}
            aria-controls="mgr-mobile-nav-drawer"
            className="md:hidden w-9 h-9 -ml-1 rounded-xl flex items-center justify-center text-ink hover:bg-surface2 border border-transparent hover:border-line transition-colors shrink-0"
          >
            <Menu size={20} strokeWidth={2} />
          </button>

          {/* Page H1 */}
          <h1
            className="font-display font-bold text-ink tracking-tight leading-tight flex-1 truncate whitespace-nowrap min-w-0"
            style={{ fontSize: 'clamp(15px, 1.55vw, 22px)' }}
          >
            {pageTitle}
          </h1>
        </div>

        {/* Right Controls: Switcher + Search + Punch Control + Notifications + Account */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0 flex-nowrap justify-end">
          <DashboardSwitcher className="hidden sm:block" />

          {/* Global Search Input with Live Dropdown & Keyboard Shortcut */}
          <div
            ref={searchContainerRef}
            style={
              mobileSearchOpen
                ? { backgroundColor: 'color-mix(in srgb, var(--bg) 96%, transparent)' }
                : undefined
            }
            className={
              mobileSearchOpen
                ? 'fixed inset-x-0 top-0 z-50 border-b border-line p-2.5 shadow-2xl flex items-center gap-2 backdrop-blur-xl md:hidden'
                : 'hidden md:block relative w-36 lg:w-44 xl:w-48 shrink-0 min-w-0'
            }
          >
            <div className="relative flex-1 min-w-0">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setIsSearchOpen(true);
                }}
                onFocus={() => {
                  if (searchQuery?.trim()) setIsSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setIsSearchOpen(false);
                    setMobileSearchOpen(false);
                  }
                }}
                placeholder="Search modules..."
                aria-label="Global search input"
                className={`w-full bg-surface2/60 border border-line rounded-full pl-8 pr-10 md:pr-12 text-[12px] text-ink placeholder:text-muted/60 focus:outline-none focus:border-accent transition-colors ${
                  mobileSearchOpen ? 'min-h-[44px] py-2' : 'py-1.5'
                }`}
              />

              {/* Right inside input: Clear (X) or Ctrl K hint */}
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSearchChange('');
                      setIsSearchOpen(false);
                      searchInputRef.current?.focus();
                    }}
                    className="p-0.5 rounded-full hover:bg-surface text-muted hover:text-ink transition-colors cursor-pointer"
                    title="Clear search"
                    aria-label="Clear search query"
                  >
                    <X size={13} />
                  </button>
                ) : (
                  <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-muted/80 bg-surface2 border border-line/70 rounded select-none">
                    Ctrl K
                  </kbd>
                )}
              </div>
            </div>

            {mobileSearchOpen && (
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(false);
                  setMobileSearchOpen(false);
                }}
                aria-label="Close search"
                className="w-11 h-11 rounded-full bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink shrink-0"
              >
                <X size={16} />
              </button>
            )}

            {/* Live Search Results Dropdown */}
            <GlobalSearchDropdown
              searchQuery={searchQuery}
              onSearchChange={onSearchChange}
              isOpen={isSearchOpen}
              onClose={() => {
                setIsSearchOpen(false);
                setMobileSearchOpen(false);
              }}
              employees={employees}
              onSelectEmployee={onSelectEmployee}
              onNavigate={(dest) => {
                setMobileSearchOpen(false);
                onNavigate?.(dest);
              }}
              pendingRequests={pendingRequests}
            />
          </div>

          <button
            type="button"
            data-touch="compact"
            onClick={() => {
              setMobileSearchOpen(true);
              setTimeout(() => searchInputRef.current?.focus(), 40);
            }}
            aria-label="Open search"
            className="md:hidden w-8 h-8 rounded-full bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink hover:border-accent/60 transition-colors shrink-0"
          >
            <Search size={14} />
          </button>

          {/* Header Punch Control */}
          <PunchControl
            onNavigateToMine={() => onNavigate?.('/manager/attendance?view=mine')}
          />

          {/* Notification Button */}
          <div className="relative shrink-0">
            <button
              type="button"
              data-touch="compact"
              onClick={onToggleNotifications}
              aria-label={`Notifications, ${pendingCount} pending`}
              className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full border flex items-center justify-center transition-colors active:scale-95 ${
                isNotificationsOpen
                  ? 'bg-accent/20 border-accent text-accent'
                  : 'bg-surface2 border-line text-muted hover:text-ink hover:border-accent/60'
              }`}
            >
              <Bell size={15} />
              <span
                className={`absolute -top-1 -right-1 min-w-[16px] sm:min-w-[18px] h-4 sm:h-[18px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center shadow-md select-none tabular-nums ${
                  pendingCount > 0
                    ? 'bg-accent2 text-white'
                    : 'bg-surface2 text-muted border border-line'
                }`}
              >
                {pendingCount > 99 ? '99+' : pendingCount}
              </span>
            </button>
          </div>

          {/* Manager Circular Avatar Button triggering AccountMenu */}
          <div className="relative shrink-0">
            <button
              ref={avatarBtnRef}
              type="button"
              data-touch="compact"
              onClick={() => setIsAccountMenuOpen(!isAccountMenuOpen)}
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={isAccountMenuOpen}
              className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 p-0 rounded-full hover:bg-surface2 transition-colors border border-transparent hover:border-line focus:outline-none focus:ring-2 focus:ring-accent shrink-0"
            >
              {user?.photoUrl ? (
                <img
                  src={user.photoUrl}
                  alt={user.name || 'Manager'}
                  className="w-8 h-8 rounded-full object-cover ring-1 ring-accent shrink-0"
                />
              ) : (
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center font-display font-bold text-white text-[12px] shadow-sm select-none shrink-0"
                  style={{ backgroundColor: '#1e8e7e' }}
                  aria-label={user?.name || 'Manager'}
                >
                  {(user?.name || 'Manager').split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()}
                </div>
              )}
            </button>

            <AccountMenu
              isOpen={isAccountMenuOpen}
              onClose={() => setIsAccountMenuOpen(false)}
              triggerRef={avatarBtnRef}
              user={user}
              onNavigate={onNavigate}
              onOpenShortcuts={onOpenShortcuts}
              onOpenExportModal={onOpenExportModal}
              onSignOut={onSignOut}
            />
          </div>
        </div>
      </div>
    </header>
  );
}

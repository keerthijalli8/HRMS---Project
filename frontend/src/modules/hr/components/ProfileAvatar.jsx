import React from 'react';

export const ProfileAvatar = ({
  profile,
  onClick,
  isOpen = false,
  className = ""
}) => {
  const avatarUrl = profile?.avatarUrl;

  // Compute initials fallback
  const first = (profile?.firstName || profile?.name?.split(' ')[0] || "P")[0] || "P";
  const last = (profile?.lastName || profile?.name?.split(' ').slice(1).join(' ') || "P")[0] || "P";
  const initials = `${first}${last}`.toUpperCase();

  return (
    <button
      type="button"
      data-touch="compact"
      onClick={onClick}
      className={`relative flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 p-0 rounded-full hover:bg-surface2 transition-all duration-200 cursor-pointer shrink-0 border ${
        isOpen
          ? "border-accent ring-2 ring-accent/30"
          : "border-transparent hover:border-line"
      } focus:outline-none focus:ring-2 focus:ring-accent ${className}`}
      aria-label="User profile account menu"
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      title={`${profile?.name || "User"} (${profile?.role || "Employee"})`}
    >
      <div className="w-full h-full rounded-full overflow-hidden bg-surface2 flex items-center justify-center">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={profile?.name || "User Avatar"}
            className="w-full h-full object-cover rounded-full"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : (
          <div
            className="w-full h-full rounded-full flex items-center justify-center font-display font-bold text-xs text-white tracking-wider select-none"
            style={{ backgroundColor: '#1e8e7e' }}
          >
            {initials}
          </div>
        )}
      </div>
    </button>
  );
};

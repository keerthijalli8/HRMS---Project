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
      onClick={onClick}
      className={`relative w-9 h-9 rounded-full border ${
        isOpen
          ? "border-accent ring-2 ring-accent/30"
          : "border-transparent hover:border-line"
      } bg-surface2 transition-all duration-200 cursor-pointer overflow-hidden shrink-0 focus:outline-none focus:ring-2 focus:ring-accent ${className}`}
      aria-label="User profile account menu"
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      title={`${profile?.name || "User"} (${profile?.role || "Employee"})`}
    >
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
    </button>
  );
};

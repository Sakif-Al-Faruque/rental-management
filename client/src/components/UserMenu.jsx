import { useEffect, useRef, useState } from 'react';

export function Avatar({ user }) {
  return user.photo ? (
    <img className="avatar" src={user.photo} alt="" />
  ) : (
    <span className="avatar" aria-hidden="true">
      {user.username[0].toUpperCase()}
    </span>
  );
}

// The profile opens a small menu with Log and Settings (admin only) and Log out
export default function UserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e) => !box.current?.contains(e.target) && setOpen(false);
    const escape = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="user-menu" ref={box}>
      <button type="button" className="profile-button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Avatar user={user} />
        <span className="user-name">
          {user.username}
          <small>{user.role === 'admin' ? 'Admin' : 'Staff'}</small>
        </span>
        <span className="caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="profile-dropdown" role="menu">
          {user.role === 'admin' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                window.location.hash = 'log';
              }}
            >
              🕓 Log
            </button>
          )}
          {user.role === 'admin' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                window.location.hash = 'settings';
              }}
            >
              ⚙️ Settings
            </button>
          )}
          <button type="button" role="menuitem" className="logout-item" onClick={onLogout}>
            <svg className="logout-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M15 8l4 4-4 4M19 12H9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

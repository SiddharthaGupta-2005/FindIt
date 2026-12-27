import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useNotifications } from '../hooks/useNotifications.js';
import { NotificationBell } from './NotificationBell.jsx';
import { useToast } from './ToastProvider.jsx';

function navLinkClass({ isActive }) {
  return `text-[0.875rem] font-medium px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
    isActive
      ? 'text-accent bg-accent-subtle'
      : 'text-neutral-700 hover:text-neutral-900 hover:bg-neutral-100'
  }`;
}

export function Navbar() {
  const { user, logout } = useAuth();
  const notificationState = useNotifications(user);
  const toast = useToast();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('findit-theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
    toast.info('Signed out of FindIt.');
    navigate('/');
  }

  return (
    <header className="sticky top-0 z-40 bg-white/90 dark:bg-[#14171d]/90 backdrop-blur-sm border-b border-neutral-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-[1.375rem] font-bold tracking-[-0.03em] text-neutral-900 hover:text-accent transition-colors whitespace-nowrap"
          >
            <span
              className="w-2.5 h-2.5 rounded-full bg-accent inline-block shrink-0"
              aria-hidden="true"
            />
            FindIt
          </Link>
          <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
            <NavLink to="/" end className={navLinkClass}>
              Browse
            </NavLink>
            <NavLink to="/post" className={navLinkClass}>
              Post item
            </NavLink>
            <NavLink to="/dashboard" className={navLinkClass}>
              Dashboard
            </NavLink>
            {user?.role === 'admin' && (
              <NavLink to="/admin" className={navLinkClass}>
                Admin
              </NavLink>
            )}
          </nav>
        </div>

        <div className="hidden md:flex items-center gap-3">
          <NotificationBell user={user} {...notificationState} />
          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={isDark}
            className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:text-neutral-900 border border-neutral-300 rounded-lg px-2.5 py-1.5 bg-white hover:bg-neutral-50 transition-colors whitespace-nowrap shrink-0"
          >
            {isDark ? (
              <>
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Dark</span>
              </>
            )}
          </button>

          {user ? (
            <>
              <div className="flex items-center gap-2.5 pr-3 border-r border-neutral-200">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="w-7 h-7 rounded-full object-cover border border-neutral-200"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div
                    className="w-7 h-7 rounded-full bg-neutral-200 text-neutral-800 flex items-center justify-center text-[0.75rem] font-semibold"
                    aria-hidden="true"
                  >
                    {user.name?.charAt(0)?.toUpperCase() || 'U'}
                  </div>
                )}
                <span className="text-[0.875rem] font-medium text-neutral-800 max-w-[160px] truncate">
                  {user.name}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:text-neutral-900 border border-neutral-300 rounded-lg px-3 py-1.5 bg-white hover:bg-neutral-50 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign out
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center justify-center text-[0.8125rem] font-medium bg-accent text-white rounded-lg px-4 py-2 hover:bg-accent-hover transition-colors whitespace-nowrap"
            >
              Sign in
            </Link>
          )}
        </div>

        <div className="md:hidden flex items-center gap-2">
          <NotificationBell user={user} {...notificationState} />
          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={isDark}
            className="inline-flex items-center justify-center p-2 rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 transition-colors"
          >
            {isDark ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            className="inline-flex items-center justify-center p-2 rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 transition-colors"
          >
            {menuOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="md:hidden border-t border-neutral-200 bg-white px-4 py-3 space-y-2">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            <NavLink to="/" end className={navLinkClass} onClick={() => setMenuOpen(false)}>
              Browse
            </NavLink>
            <NavLink to="/post" className={navLinkClass} onClick={() => setMenuOpen(false)}>
              Post item
            </NavLink>
            <NavLink
              to="/dashboard"
              className={navLinkClass}
              onClick={() => setMenuOpen(false)}
            >
              Dashboard
            </NavLink>
            {user?.role === 'admin' && (
              <NavLink
                to="/admin"
                className={navLinkClass}
                onClick={() => setMenuOpen(false)}
              >
                Admin
              </NavLink>
            )}
          </nav>
          <div className="pt-3 border-t border-neutral-200">
            {user ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.name}
                      className="w-7 h-7 rounded-full object-cover border border-neutral-200"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div
                      className="w-7 h-7 rounded-full bg-neutral-200 text-neutral-800 flex items-center justify-center text-[0.75rem] font-semibold"
                      aria-hidden="true"
                    >
                      {user.name?.charAt(0)?.toUpperCase() || 'U'}
                    </div>
                  )}
                  <span className="text-[0.875rem] font-medium text-neutral-800 truncate">
                    {user.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:text-neutral-900 border border-neutral-300 rounded-lg px-3 py-1.5 bg-white hover:bg-neutral-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="w-full inline-flex items-center justify-center text-[0.8125rem] font-medium bg-accent text-white rounded-lg px-4 py-2 hover:bg-accent-hover transition-colors"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

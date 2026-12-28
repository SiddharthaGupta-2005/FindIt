import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useNotifications } from '../hooks/useNotifications.js';
import { NotificationBell } from './NotificationBell.jsx';
import { useToast } from './ToastProvider.jsx';

function navPillClass(isActive) {
  return `text-sm font-medium px-3.5 py-1.5 rounded-xl transition-colors whitespace-nowrap ${
    isActive
      ? 'bg-neutral-900 text-white'
      : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
  }`;
}

function navLinkClass({ isActive }) {
  return navPillClass(isActive);
}

export function Navbar() {
  const { user, logout } = useAuth();
  const notificationState = useNotifications(user);
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains('dark')
  );

  const isBrowseActive =
    location.pathname === '/' ||
    location.pathname === '/items' ||
    location.pathname.startsWith('/items/');
  const shortName = user?.name?.trim().split(/\s+/)[0] || user?.name || 'User';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('findit-theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
    toast.info('Signed out of FindIt.');
    navigate('/');
  }

  return (
    <header className="sticky top-0 z-40 bg-white/90 dark:bg-[#14171d]/90 backdrop-blur-md border-b border-neutral-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-neutral-900 hover:text-accent transition-colors whitespace-nowrap shrink-0"
        >
          <span
            className="w-3 h-3 rounded-full bg-accent inline-block shrink-0"
            aria-hidden="true"
          />
          <span>FindIt</span>
          <span className="hidden sm:inline-block px-1.5 py-0.5 rounded-md text-[10px] font-mono-tabular font-semibold bg-accent-subtle text-accent border border-blue-200 dark:border-blue-500/25 leading-tight">
            v2.0
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
          <NavLink
            to="/"
            end
            aria-current={isBrowseActive ? 'page' : undefined}
            className={() => navPillClass(isBrowseActive)}
          >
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

        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <NotificationBell
            user={user}
            closeSignal={location.pathname}
            {...notificationState}
          />
          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={isDark}
            className="w-9 h-9 rounded-full border border-neutral-200 bg-white text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 flex items-center justify-center transition-colors shrink-0"
          >
            {isDark ? (
              <span key="sun" className="fi-icon-pop">
                <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
              </span>
            ) : (
              <span key="moon" className="fi-icon-pop">
                <Moon className="w-4 h-4" aria-hidden="true" />
              </span>
            )}
          </button>

          {user ? (
            <>
              <div
                className="rounded-full border border-neutral-200 bg-white pl-1 pr-3 py-1 flex items-center gap-2"
                title={user.name}
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="w-7 h-7 rounded-full object-cover border border-neutral-200 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div
                    className="w-7 h-7 rounded-full bg-accent text-white font-semibold text-xs flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    {user.name?.charAt(0)?.toUpperCase() || 'U'}
                  </div>
                )}
                <span className="text-[0.8125rem] font-medium text-neutral-800 max-w-[120px] truncate">
                  {shortName}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:text-neutral-900 border border-neutral-200 rounded-xl px-3 py-1.5 bg-white hover:bg-neutral-50 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign out
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center justify-center text-[0.8125rem] font-medium bg-accent text-white rounded-xl px-4 py-2 hover:bg-accent-hover transition-colors whitespace-nowrap"
            >
              Sign in
            </Link>
          )}
        </div>

        <div className="md:hidden flex items-center gap-2 shrink-0">
          <NotificationBell
            user={user}
            closeSignal={location.pathname}
            {...notificationState}
          />
          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={isDark}
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-full border border-neutral-200 bg-white text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 flex items-center justify-center transition-colors shrink-0"
          >
            {isDark ? (
              <span key="sun-m" className="fi-icon-pop">
                <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
              </span>
            ) : (
              <span key="moon-m" className="fi-icon-pop">
                <Moon className="w-4 h-4" aria-hidden="true" />
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            className="w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 transition-colors shrink-0"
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
        <div className="fi-popover-enter md:hidden border-t border-neutral-200 bg-white px-4 py-3 space-y-2">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            <NavLink
              to="/"
              end
              aria-current={isBrowseActive ? 'page' : undefined}
              className={() => navPillClass(isBrowseActive)}
              onClick={() => setMenuOpen(false)}
            >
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
                      className="w-7 h-7 rounded-full object-cover border border-neutral-200 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div
                      className="w-7 h-7 rounded-full bg-accent text-white font-semibold text-xs flex items-center justify-center shrink-0"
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
                  className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:text-neutral-900 border border-neutral-200 rounded-xl px-3 py-1.5 bg-white hover:bg-neutral-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="w-full inline-flex items-center justify-center text-[0.8125rem] font-medium bg-accent text-white rounded-xl px-4 py-2 hover:bg-accent-hover transition-colors"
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

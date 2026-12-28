import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useNotifications } from '../hooks/useNotifications.js';
import { formatShortDate } from '../lib/constants.js';

function formatNotificationTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  if (diffMs >= 0 && diffMs < 60 * 1000) return 'just now';
  if (diffMs >= 0 && diffMs < 60 * 60 * 1000) return `${Math.floor(diffMs / 60000)}m ago`;
  if (diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000) return `${Math.floor(diffMs / 3600000)}h ago`;
  if (diffMs >= 0 && diffMs < 7 * 24 * 60 * 60 * 1000) return `${Math.floor(diffMs / 86400000)}d ago`;
  return formatShortDate(isoString);
}

export function NotificationBell({
  user,
  notifications: externalNotifications,
  unreadCount: externalUnreadCount,
  markRead: externalMarkRead,
  markAllRead: externalMarkAllRead,
  closeSignal,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const containerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const useExternal = externalNotifications !== undefined;
  const hookState = useNotifications(useExternal ? null : user);

  const notifications = useExternal ? externalNotifications : hookState.notifications;
  const unreadCount = useExternal ? (externalUnreadCount ?? 0) : hookState.unreadCount;
  const markRead = useExternal ? externalMarkRead : hookState.markRead;
  const markAllRead = useExternal ? externalMarkAllRead : hookState.markAllRead;

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, closeSignal]);

  useEffect(() => {
    function handleOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  if (!user) return null;

  async function handleSelect(notification) {
    if (!notification.readAt) {
      await markRead(notification.id);
    }
    setOpen(false);
    if (notification.link) {
      navigate(notification.link);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl border border-neutral-200 flex items-center justify-center relative bg-white text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 transition-colors shrink-0"
      >
        <Bell className="w-4 h-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            data-testid="unread-badge"
            className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono-tabular font-bold flex items-center justify-center leading-none"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label="Notifications"
          className="fi-popover-enter absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-neutral-200 rounded-2xl shadow-xl overflow-hidden z-50"
        >
          <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between gap-2">
            <span className="text-[0.875rem] font-semibold text-neutral-900">
              Notifications
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-[0.75rem] font-medium text-accent hover:underline rounded-md px-1 py-0.5 transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                Mark all read
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p className="px-4 py-8 text-center text-[0.8125rem] text-neutral-500">
              No notifications yet.
            </p>
          ) : (
            <ul className="max-h-80 overflow-y-auto divide-y divide-neutral-200">
              {notifications.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(n)}
                    className={`w-full text-left px-4 py-3 hover:bg-neutral-50 transition-colors ${
                      n.readAt ? 'opacity-75' : 'bg-accent-subtle'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {!n.readAt && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-accent shrink-0 mt-1.5"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[0.8125rem] font-semibold text-neutral-900">
                          {n.title}
                        </p>
                        <p className="text-[0.75rem] text-neutral-600 mt-0.5 line-clamp-2">
                          {n.body}
                        </p>
                        <p className="font-mono-tabular text-[0.7rem] text-neutral-500 mt-1">
                          {formatNotificationTime(n.createdAt)}
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

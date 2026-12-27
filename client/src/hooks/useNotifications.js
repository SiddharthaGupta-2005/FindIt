import { useCallback, useEffect, useRef, useState } from 'react';
import { notificationsApi } from '../lib/api.js';

export function useNotifications(user) {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [mode, setMode] = useState('sse');
  const errorTimesRef = useRef([]);

  const refresh = useCallback(
    async (signal) => {
      if (!user) return;
      try {
        const data = await notificationsApi.list(signal);
        if (data) {
          setNotifications(data.notifications || []);
          setUnreadCount(Number(data.unreadCount || 0));
        }
      } catch {
        // Non-blocking notification fetch
      }
    },
    [user]
  );

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return undefined;
    }

    const controller = new AbortController();
    refresh(controller.signal);
    errorTimesRef.current = [];
    setMode('sse');

    return () => controller.abort();
  }, [user, refresh]);

  useEffect(() => {
    if (!user || mode !== 'sse' || typeof EventSource === 'undefined') {
      return undefined;
    }

    const base = import.meta.env.VITE_API_BASE_URL || '';
    const es = new EventSource(`${base}/api/events/stream`, {
      withCredentials: true,
    });

    es.onmessage = (event) => {
      try {
        const incoming = JSON.parse(event.data);
        if (!incoming?.id) return;
        setNotifications((prev) => {
          if (prev.some((n) => n.id === incoming.id)) return prev;
          return [incoming, ...prev].slice(0, 30);
        });
        setUnreadCount((prev) => prev + 1);
      } catch {
        // Ignore non-JSON pings
      }
    };

    es.onerror = () => {
      const now = Date.now();
      errorTimesRef.current = errorTimesRef.current.filter((t) => now - t < 60000);
      errorTimesRef.current.push(now);
      if (errorTimesRef.current.length >= 2) {
        es.close();
        setMode('poll');
      }
    };

    return () => {
      es.close();
    };
  }, [user, mode]);

  useEffect(() => {
    if (!user || (mode !== 'poll' && typeof EventSource !== 'undefined')) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    }, 20000);

    return () => window.clearInterval(timer);
  }, [user, mode, refresh]);

  async function markRead(id) {
    try {
      await notificationsApi.markRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, readAt: n.readAt || new Date().toISOString() } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch {
      // Ignore error
    }
  }

  async function markAllRead() {
    try {
      await notificationsApi.markAllRead();
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || now })));
      setUnreadCount(0);
    } catch {
      // Ignore error
    }
  }

  return {
    notifications,
    unreadCount,
    mode,
    markRead,
    markAllRead,
    refresh,
  };
}

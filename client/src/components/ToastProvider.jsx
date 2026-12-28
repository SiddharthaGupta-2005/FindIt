import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Info, X, AlertCircle } from 'lucide-react';

const ToastContext = createContext(null);

const TONE_STYLES = {
  success: 'bg-white border-emerald-300 text-neutral-900',
  error: 'bg-white border-rose-300 text-neutral-900',
  info: 'bg-white border-neutral-300 text-neutral-900',
};

const TONE_ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

const TONE_ICON_COLORS = {
  success: 'text-emerald-700',
  error: 'text-rose-700',
  info: 'text-accent',
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idCounter = useRef(0);
  const timersRef = useRef(new Map());

  const clearTimer = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer]
  );

  const scheduleDismiss = useCallback(
    (id, duration) => {
      clearTimer(id);
      if (duration > 0) {
        const timer = window.setTimeout(() => dismiss(id), duration);
        timersRef.current.set(id, timer);
      }
    },
    [clearTimer, dismiss]
  );

  const push = useCallback(
    (type, message, duration = 4000) => {
      idCounter.current += 1;
      const id = idCounter.current;
      setToasts((prev) => [...prev, { id, type, message, duration }]);
      scheduleDismiss(id, duration);
      return id;
    },
    [scheduleDismiss]
  );

  const api = useMemo(
    () => ({
      success: (message) => push('success', message),
      error: (message) => push('error', message, 5500),
      info: (message) => push('info', message),
      dismiss,
    }),
    [push, dismiss]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="fixed top-20 right-4 z-50 flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm pointer-events-none"
      >
        {toasts.map((toast) => {
          const Icon = TONE_ICONS[toast.type] || Info;
          const isError = toast.type === 'error';
          return (
            <div
              key={toast.id}
              role={isError ? 'alert' : 'status'}
              aria-live={isError ? 'assertive' : 'polite'}
              aria-atomic="true"
              onMouseEnter={() => clearTimer(toast.id)}
              onFocus={() => clearTimer(toast.id)}
              onMouseLeave={() => scheduleDismiss(toast.id, Math.min(toast.duration || 4000, 3000))}
              onBlur={() => scheduleDismiss(toast.id, Math.min(toast.duration || 4000, 3000))}
              className={`fi-toast-enter pointer-events-auto flex items-start gap-3 rounded-xl shadow-md border px-4 py-3 text-[0.8125rem] ${TONE_STYLES[toast.type] || TONE_STYLES.info}`}
            >
              <Icon
                className={`w-4 h-4 mt-0.5 shrink-0 ${TONE_ICON_COLORS[toast.type] || TONE_ICON_COLORS.info}`}
                aria-hidden="true"
              />
              <span className="flex-1 leading-snug">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="text-neutral-500 hover:text-neutral-900 rounded-md p-2 -m-1.5 shrink-0 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

export function ServerWakeBanner() {
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    function handleServerStatus(event) {
      setWaking(Boolean(event?.detail?.waking));
    }
    window.addEventListener('findit:server-status', handleServerStatus);
    return () => window.removeEventListener('findit:server-status', handleServerStatus);
  }, []);

  if (!waking) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print border-b border-amber-200 bg-amber-50 text-amber-900"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-2 text-xs sm:text-sm font-medium">
        <Loader2 className="w-4 h-4 shrink-0 animate-spin text-amber-700" aria-hidden="true" />
        <span>Server is waking up — hang tight, this can take a moment...</span>
      </div>
    </div>
  );
}

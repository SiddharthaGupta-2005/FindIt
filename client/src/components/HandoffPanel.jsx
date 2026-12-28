import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AlertCircle, CheckCircle2, KeyRound } from 'lucide-react';
import { itemsApi } from '../lib/api.js';
import { SAFE_HANDOFF_ZONES } from '../lib/campusZones.js';
import { useToast } from './ToastProvider.jsx';

export function HandoffPanel({
  role,
  itemId,
  handoffCode = '',
  verified = false,
  onVerified,
}) {
  const toast = useToast();
  const [qrUrl, setQrUrl] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [isVerified, setIsVerified] = useState(verified);

  useEffect(() => {
    setIsVerified(verified);
  }, [verified]);

  useEffect(() => {
    if (role !== 'claimant' || !handoffCode) {
      setQrUrl('');
      return undefined;
    }
    let active = true;
    QRCode.toDataURL(String(handoffCode), {
      width: 180,
      margin: 1,
      color: { dark: '#111315', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [role, handoffCode]);

  async function handleVerify(event) {
    event.preventDefault();
    const trimmed = codeInput.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      setError('Enter the 6-digit handoff PIN shown on the claimant’s screen.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const data = await itemsApi.confirmHandoff(itemId, trimmed);
      setIsVerified(true);
      setCodeInput('');
      toast.success('Handoff verified. Item marked as resolved.');
      await onVerified?.(data?.item);
    } catch (err) {
      setError(err?.message || 'Unable to verify handoff code.');
    } finally {
      setSubmitting(false);
    }
  }

  if (isVerified) {
    return (
      <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-2xl p-5 flex items-start gap-3">
        <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-300 mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            Secure handoff verified
          </p>
          <p className="text-xs sm:text-[0.8125rem] text-neutral-600 mt-0.5">
            Physical handover was confirmed via 6-digit PIN and recorded in the item activity history.
          </p>
        </div>
      </div>
    );
  }

  if (role === 'claimant') {
    if (!handoffCode) return null;
    return (
      <section className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <KeyRound className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
            <h3 className="text-sm sm:text-[0.9375rem] font-bold tracking-tight text-neutral-900 truncate">
              Secure Handoff PIN
            </h3>
          </div>
          <span className="bg-accent-subtle text-accent rounded-md px-2 py-0.5 text-[10px] font-mono-tabular font-semibold uppercase tracking-wide shrink-0">
            6-digit PIN
          </span>
        </div>

        <div className="flex items-center gap-4">
          {qrUrl && (
            <div
              style={{ backgroundColor: '#ffffff' }}
              className="p-2 rounded-xl border border-neutral-200 shrink-0"
            >
              <img
                src={qrUrl}
                alt="Handoff PIN QR code"
                className="w-20 h-20 block rounded"
              />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.08em] text-neutral-500">
              Show to finder at meetup
            </p>
            <p
              data-testid="handoff-pin"
              className="mt-1.5 text-3xl font-mono-tabular font-bold tracking-[0.22em] leading-none text-neutral-900"
            >
              {handoffCode}
            </p>
            <p className="mt-2 text-xs font-medium text-amber-800 dark:text-amber-300">
              Only share this PIN in person once the item is in your hand.
            </p>
          </div>
        </div>

        <div className="border-t border-neutral-200 pt-3.5 space-y-2">
          <p className="font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.08em] text-neutral-500">
            Recommended safe public meetup spots
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {SAFE_HANDOFF_ZONES.map((zone) => (
              <li
                key={zone.id}
                className="rounded-lg border border-neutral-200 bg-neutral-100 px-2.5 py-1 text-[11px] font-medium text-neutral-700"
              >
                {zone.name}
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <KeyRound className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
          <h3 className="text-sm sm:text-[0.9375rem] font-bold tracking-tight text-neutral-900 truncate">
            Secure Handoff PIN
          </h3>
        </div>
        <span className="bg-accent-subtle text-accent rounded-md px-2 py-0.5 text-[10px] font-mono-tabular font-semibold uppercase tracking-wide shrink-0">
          6-digit PIN
        </span>
      </div>

      <p className="text-xs sm:text-[0.8125rem] text-neutral-600">
        Ask the approved claimant for their 6-digit handoff PIN in person to verify and resolve this item safely.
      </p>

      <form onSubmit={handleVerify} className="flex flex-col sm:flex-row gap-2.5" noValidate>
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="000000"
          aria-label="6-digit handoff PIN"
          className="w-full sm:w-44 h-10 px-3.5 rounded-xl border border-neutral-300 bg-white font-mono-tabular text-base font-bold tracking-[0.22em] text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
        />
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center rounded-xl bg-accent hover:bg-accent-hover text-white px-4 h-10 text-xs font-semibold disabled:opacity-60 transition-colors whitespace-nowrap"
        >
          {submitting ? 'Verifying...' : 'Verify Handoff & Resolve'}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </section>
  );
}

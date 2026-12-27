import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AlertCircle, CheckCircle2, MapPin, ShieldCheck } from 'lucide-react';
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
      <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 flex items-start gap-3">
        <CheckCircle2 className="w-5 h-5 text-emerald-800 mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-[0.9375rem] font-semibold text-emerald-900">
            Cryptographic handoff verified
          </p>
          <p className="text-[0.8125rem] text-emerald-800 mt-0.5">
            Physical handover was confirmed via 6-digit PIN and recorded in the custody timeline.
          </p>
        </div>
      </div>
    );
  }

  if (role === 'claimant') {
    if (!handoffCode) return null;
    return (
      <section className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-neutral-200">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-accent mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="text-[1.0625rem] font-semibold tracking-[-0.015em] text-neutral-900">
                Your 6-digit handoff PIN
              </h3>
              <p className="text-[0.8125rem] text-neutral-600 mt-0.5">
                Share this PIN with the finder only in person when you receive your item.
              </p>
            </div>
          </div>
          <span className="rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 font-mono-tabular text-[0.6875rem] font-semibold uppercase tracking-[0.05em] text-neutral-700 shrink-0">
            In-person
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4 bg-neutral-50 border border-neutral-200 rounded-xl p-4 sm:p-5">
          <div className="flex-1 min-w-0">
            <p className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
              Handoff verification code
            </p>
            <p
              data-testid="handoff-pin"
              className="mt-2 font-mono-tabular text-[2rem] sm:text-[2.25rem] font-bold tracking-[0.2em] leading-none text-neutral-900"
            >
              {handoffCode}
            </p>
          </div>
          {qrUrl && (
            <div
              style={{ backgroundColor: '#ffffff' }}
              className="p-1.5 rounded-xl border border-neutral-200 shrink-0 self-start sm:self-center"
            >
              <img
                src={qrUrl}
                alt="Handoff PIN QR code"
                className="w-24 h-24 block rounded-md"
              />
            </div>
          )}
        </div>

        <div className="space-y-2 pt-1">
          <p className="font-mono-tabular text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-neutral-500">
            Safe campus handoff desks
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {SAFE_HANDOFF_ZONES.map((zone) => (
              <li
                key={zone.id}
                className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 flex items-center gap-2 text-[0.75rem] font-medium text-neutral-800"
              >
                <MapPin className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
                <span className="truncate">{zone.name}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 sm:p-6 space-y-4">
      <div className="flex items-start gap-2.5 pb-4 border-b border-neutral-200">
        <ShieldCheck className="w-5 h-5 text-accent mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <h3 className="text-[1.0625rem] font-semibold tracking-[-0.015em] text-neutral-900">
            Confirm physical handoff
          </h3>
          <p className="text-[0.8125rem] text-neutral-600 mt-0.5">
            Ask the approved claimant for their 6-digit handoff PIN to resolve this item safely.
          </p>
        </div>
      </div>

      <form onSubmit={handleVerify} className="flex flex-col sm:flex-row gap-3" noValidate>
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="000000"
          aria-label="6-digit handoff PIN"
          className="w-full sm:w-44 h-10 px-3.5 rounded-xl border border-neutral-300 bg-white font-mono-tabular text-[1rem] font-semibold tracking-[0.2em] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
        />
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center rounded-xl shadow-sm bg-emerald-800 text-white px-4 h-10 text-[0.8125rem] font-medium hover:bg-emerald-900 disabled:opacity-60 transition-colors whitespace-nowrap"
        >
          {submitting ? 'Verifying...' : 'Verify Handoff & Resolve'}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[0.8125rem] text-rose-800"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </section>
  );
}

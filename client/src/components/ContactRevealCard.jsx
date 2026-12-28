import { useState } from 'react';
import { Check, Copy, Mail, ShieldCheck } from 'lucide-react';
import { useToast } from './ToastProvider.jsx';

export function ContactRevealCard({
  claimStatus,
  contact,
  label = 'Claim Approved · Verified Contact Unlocked',
  role = 'claimant',
}) {
  let toast = null;
  try {
    toast = useToast();
  } catch {
    toast = null;
  }

  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');

  if (claimStatus !== 'approved' || !contact?.email) {
    return null;
  }

  const subtitle =
    role === 'finder'
      ? 'You approved this claim. Arrange a safe public meetup to return the item:'
      : 'Your verification answer was approved. Arrange a safe public meetup to return the item:';

  async function handleCopy() {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(contact.email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      const message = 'Could not copy email — select and copy it manually.';
      if (toast) {
        toast.error(message);
      } else {
        setCopyError(message);
      }
    }
  }

  return (
    <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-2xl p-5 space-y-3">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            {label}
          </p>
          <p className="text-xs sm:text-[0.8125rem] text-neutral-600">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="bg-white border border-neutral-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-neutral-900 truncate">
            {contact.name}
          </p>
          <p className="font-mono-tabular text-xs sm:text-[0.8125rem] text-emerald-700 dark:text-emerald-300 break-all">
            {contact.email}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 text-xs font-semibold transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy Email
              </>
            )}
          </button>
          <a
            href={`mailto:${contact.email}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 transition-colors"
          >
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            Email
          </a>
        </div>
      </div>

      {copyError && (
        <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
          {copyError}
        </p>
      )}
    </div>
  );
}

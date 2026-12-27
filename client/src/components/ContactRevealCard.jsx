import { useState } from 'react';
import { Check, Copy, Mail, ShieldCheck } from 'lucide-react';

export function ContactRevealCard({
  claimStatus,
  contact,
  label = 'Verified contact unlocked',
}) {
  const [copied, setCopied] = useState(false);

  if (claimStatus !== 'approved' || !contact?.email) {
    return null;
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(contact.email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold text-emerald-900">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          {label}
        </p>
        <span className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 font-mono-tabular text-[0.6875rem] font-semibold uppercase tracking-[0.05em] text-emerald-800">
          Unlocked
        </span>
      </div>
      <div className="pt-2.5 border-t border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.875rem] font-semibold text-neutral-900 truncate">
            {contact.name}
          </p>
          <p className="font-mono-tabular text-[0.8125rem] text-neutral-800 break-all">
            {contact.email}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-[0.8125rem] font-medium text-emerald-900 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy email
              </>
            )}
          </button>
          <a
            href={`mailto:${contact.email}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 text-white px-3.5 py-1.5 text-[0.8125rem] font-medium hover:bg-emerald-900 transition-colors"
          >
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            Email
          </a>
        </div>
      </div>
    </div>
  );
}

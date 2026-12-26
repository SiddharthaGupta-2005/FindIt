import { useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';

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
    <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 space-y-2.5">
      <p className="text-[0.8125rem] font-semibold text-emerald-900">{label}</p>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.875rem] font-medium text-neutral-900 truncate">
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
            className="inline-flex items-center gap-1.5 border border-emerald-400 bg-white px-3 py-1.5 text-[0.8125rem] font-medium text-emerald-900 hover:bg-emerald-100 transition-colors"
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
            className="inline-flex items-center gap-1.5 bg-emerald-800 text-white px-3 py-1.5 text-[0.8125rem] font-medium hover:bg-emerald-900 transition-colors"
          >
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            Email
          </a>
        </div>
      </div>
    </div>
  );
}

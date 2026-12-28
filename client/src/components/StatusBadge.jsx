import { STATUS_LABELS, STATUS_STYLES } from '../lib/constants.js';

const PREVIEW_STATUS_STYLES = {
  lost: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25',
  found: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  open: 'bg-neutral-500/10 text-neutral-700 dark:text-neutral-300 border-neutral-500/25',
  claimed: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25',
  resolved: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
  pending: 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25',
  archived: 'bg-neutral-500/10 text-neutral-700 dark:text-neutral-300 border-neutral-500/25',
  needs_info: 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25',
  approved: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  rejected: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25',
  suggested: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25',
  confirmed: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
  dismissed: 'bg-neutral-500/10 text-neutral-700 dark:text-neutral-300 border-neutral-500/25',
};

export function StatusBadge({ value, label }) {
  const key = String(value || '').toLowerCase();
  const styleClass =
    PREVIEW_STATUS_STYLES[key] ||
    STATUS_STYLES[key] ||
    'bg-neutral-500/10 text-neutral-700 dark:text-neutral-300 border-neutral-500/25';
  const text = label || STATUS_LABELS[key] || key.toUpperCase();

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-semibold uppercase tracking-wide border whitespace-nowrap shrink-0 ${styleClass}`}
    >
      {text}
    </span>
  );
}

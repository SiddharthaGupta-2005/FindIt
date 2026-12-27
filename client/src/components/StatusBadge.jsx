import { STATUS_LABELS, STATUS_STYLES } from '../lib/constants.js';

export function StatusBadge({ value, label }) {
  const key = String(value || '').toLowerCase();
  const styleClass =
    STATUS_STYLES[key] || 'bg-neutral-100 text-neutral-700 border-neutral-300';
  const text = label || STATUS_LABELS[key] || key.toUpperCase();

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono-tabular text-[0.75rem] font-medium leading-4 tracking-[0.02em] whitespace-nowrap shrink-0 ${styleClass}`}
    >
      {text}
    </span>
  );
}

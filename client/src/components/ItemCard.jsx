import { Link } from 'react-router-dom';
import {
  Backpack,
  BookOpen,
  Cpu,
  CreditCard,
  FlaskConical,
  KeyRound,
  MapPin,
  Package,
  Shirt,
  Wallet,
} from 'lucide-react';
import { getZoneLabel } from '../lib/campusZones.js';
import { CATEGORY_LABELS, formatShortDate } from '../lib/constants.js';
import { StatusBadge } from './StatusBadge.jsx';

const CATEGORY_ICONS = {
  id_card: CreditCard,
  electronics: Cpu,
  bottle: FlaskConical,
  keys: KeyRound,
  bag: Backpack,
  wallet: Wallet,
  books: BookOpen,
  clothing: Shirt,
  other: Package,
};

function formatCardDate(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  if (diffMs >= 0 && diffMs < 60 * 1000) return 'just now';
  if (diffMs >= 0 && diffMs < 60 * 60 * 1000) return `${Math.floor(diffMs / 60000)}m ago`;
  if (diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000) return `${Math.floor(diffMs / 3600000)}h ago`;
  if (diffMs >= 0 && diffMs < 7 * 24 * 60 * 60 * 1000) return `${Math.floor(diffMs / 86400000)}d ago`;
  return formatShortDate(isoString);
}

export function ItemCard({ item }) {
  const Icon = CATEGORY_ICONS[item.category] || Package;
  const categoryLabel = CATEGORY_LABELS[item.category] || item.category;
  const dateLabel = formatCardDate(item.createdAt);
  const rawZoneName = item.zoneId ? getZoneLabel(item.zoneId).split(' / ')[0] : '';
  const locationText =
    rawZoneName &&
    item.location &&
    !item.location.toLowerCase().includes(rawZoneName.toLowerCase())
      ? `${rawZoneName} · ${item.location}`
      : item.location || rawZoneName || 'Campus';
  const reporterFirstName = (item.user?.name || 'Campus member').trim().split(/\s+/)[0];

  return (
    <Link
      to={`/items/${item.id}`}
      className="group bg-white border border-neutral-200 rounded-2xl overflow-hidden hover:border-[var(--accent)] transition-colors flex flex-col"
    >
      <div className="h-44 w-full border-b border-neutral-200 overflow-hidden relative fi-blueprint-bg bg-neutral-100">
        {item.imageUrl ? (
          <img
            src={item.imageUrl}
            alt={item.title}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200 ease-out"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-neutral-500">
            <Icon className="w-14 h-14 stroke-[1.35] text-neutral-500" aria-hidden="true" />
            <span className="font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
              {categoryLabel}
            </span>
          </div>
        )}
      </div>

      <div className="p-4 flex flex-col flex-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <StatusBadge value={item.type} />
          <StatusBadge value={item.status || 'open'} />
          {dateLabel && (
            <span className="ml-auto font-mono-tabular text-[11px] text-neutral-500 whitespace-nowrap">
              {dateLabel}
            </span>
          )}
        </div>

        <h2 className="mt-2.5 font-semibold text-base leading-snug text-neutral-900 group-hover:text-accent transition-colors line-clamp-2">
          {item.title}
        </h2>

        {item.description && (
          <p className="text-xs text-neutral-600 mt-1 line-clamp-2">{item.description}</p>
        )}

        <div className="mt-auto pt-3">
          <div className="pt-3 border-t border-neutral-200 flex items-center justify-between gap-2 text-xs text-neutral-500">
            <div className="flex items-center gap-1.5 min-w-0">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-neutral-500" aria-hidden="true" />
              <span className="truncate">{locationText}</span>
            </div>
            <span className="shrink-0 font-medium text-neutral-500">{reporterFirstName}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}

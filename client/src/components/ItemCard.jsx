import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { getZoneLabel } from '../lib/campusZones.js';
import { formatShortDate } from '../lib/constants.js';
import { ItemIllustration } from './ItemIllustration.jsx';
import { StatusBadge } from './StatusBadge.jsx';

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
  const dateLabel = formatCardDate(item.createdAt);
  const rawZoneName = item.zoneId ? getZoneLabel(item.zoneId).split(' / ')[0] : '';
  const locationText =
    rawZoneName &&
    item.location &&
    !item.location.toLowerCase().includes(rawZoneName.toLowerCase())
      ? `${rawZoneName} · ${item.location}`
      : item.location || rawZoneName || 'Local area';
  const reporterFirstName = (item.user?.name || 'Community member').trim().split(/\s+/)[0];

  return (
    <Link
      to={`/items/${item.id}`}
      className="fi-card-interactive group bg-white border border-neutral-200 rounded-2xl overflow-hidden hover:border-[var(--accent)] transition-colors flex flex-col"
    >
      <div className="h-44 w-full border-b border-neutral-200 overflow-hidden relative">
        {item.imageUrl ? (
          <img
            src={item.imageUrl}
            alt={item.title}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200 ease-out"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full group-hover:scale-[1.02] transition-transform duration-200 ease-out">
            <ItemIllustration category={item.category} title={item.title} />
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

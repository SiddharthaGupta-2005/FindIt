import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Package } from 'lucide-react';
import { getZoneLabel } from '../lib/campusZones.js';
import { CATEGORY_LABELS } from '../lib/constants.js';
import { StatusBadge } from './StatusBadge.jsx';

const DISMISS_REASONS = [
  { value: 'wrong_color', label: 'Wrong color' },
  { value: 'different_item', label: 'Different item' },
  { value: 'wrong_location', label: 'Wrong location' },
  { value: 'other', label: 'Other' },
];

const TIER_STYLES = {
  strong:
    'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  likely:
    'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/25',
  possible:
    'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
};

const ROLE_PILL_STYLES = {
  rose: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
  blue: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/25',
  emerald:
    'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
};

function formatItemLocation(item) {
  const zoneLabel = item.zoneId ? getZoneLabel(item.zoneId) : '';
  const location = item.location || '';
  if (zoneLabel && location) {
    if (location.toLowerCase().includes(zoneLabel.toLowerCase())) {
      return location;
    }
    return `${zoneLabel} · ${location}`;
  }
  return location || zoneLabel || CATEGORY_LABELS[item.category] || item.category || '';
}

function ItemMiniPreview({ item, label, pillTone }) {
  const locationText = formatItemLocation(item);

  return (
    <div className="border border-neutral-200 rounded-xl p-3.5 flex items-center gap-3.5 min-w-0">
      <div
        className={`w-14 h-14 shrink-0 rounded-xl border border-neutral-200 overflow-hidden flex items-center justify-center ${
          item.imageUrl ? 'bg-neutral-100' : 'fi-blueprint-bg'
        }`}
      >
        {item.imageUrl ? (
          <img
            src={item.imageUrl}
            alt={item.title}
            className="w-full h-full object-cover"
          />
        ) : (
          <Package className="w-6 h-6 text-neutral-500" aria-hidden="true" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <span
          className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono-tabular text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap ${
            ROLE_PILL_STYLES[pillTone] || ROLE_PILL_STYLES.blue
          }`}
        >
          {label}
        </span>
        <p className="text-sm font-bold text-neutral-900 truncate mt-1">
          {item.title}
        </p>
        {locationText && (
          <p className="text-xs text-neutral-500 truncate mt-0.5">
            {locationText}
          </p>
        )}
      </div>
    </div>
  );
}

export function MatchCard({ match, currentUserId, onDismiss, dismissing = false }) {
  const [showReasons, setShowReasons] = useState(false);

  const isLostOwner = match.lostItem?.userId === currentUserId;
  const ownItem = isLostOwner ? match.lostItem : match.foundItem;
  const counterpartItem = isLostOwner ? match.foundItem : match.lostItem;
  const scorePct = Math.round((match.similarityScore || 0) * 100);
  const tier = match.confidenceTier ? String(match.confidenceTier).toLowerCase() : '';
  const tierClass =
    TIER_STYLES[tier] ||
    'bg-neutral-500/10 text-neutral-600 dark:text-neutral-300 border-neutral-500/25';
  const reasons = Array.isArray(match.matchReasons) ? match.matchReasons : [];

  const ownPillLabel = ownItem.type === 'lost' ? 'YOUR LOST' : 'YOUR ITEM';
  const ownPillTone = ownItem.type === 'lost' ? 'rose' : 'blue';
  const matchedPillLabel =
    counterpartItem.type === 'found' ? 'FOUND CANDIDATE' : 'MATCHED ITEM';

  function handleSelectReason(reason) {
    setShowReasons(false);
    onDismiss(match.id, reason);
  }

  return (
    <article className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono-tabular text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap ${tierClass}`}
          >
            {scorePct}% MATCH
          </span>
          {tier && (
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono-tabular text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap ${tierClass}`}
            >
              {tier.toUpperCase()}
            </span>
          )}
          {match.status && match.status !== 'suggested' && (
            <StatusBadge value={match.status} />
          )}
          {reasons.map((reason, idx) => (
            <span
              key={`${reason.code}-${idx}`}
              className="inline-flex items-center rounded-md bg-neutral-100 text-neutral-600 px-2 py-0.5 text-[11px] font-mono-tabular whitespace-nowrap"
            >
              {reason.label}
            </span>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            to={`/items/${counterpartItem.id}`}
            className="inline-flex items-center justify-center bg-neutral-900 text-white hover:bg-neutral-800 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            View item
          </Link>
          <button
            type="button"
            disabled={dismissing}
            aria-expanded={showReasons}
            onClick={() => setShowReasons((prev) => !prev)}
            className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap ${
              showReasons
                ? 'border-neutral-300 bg-neutral-100 text-neutral-900'
                : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100'
            }`}
          >
            {dismissing ? 'Dismissing...' : 'Dismiss'}
          </button>
        </div>
      </div>

      {showReasons && (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 flex flex-wrap items-center gap-2">
          <span className="font-mono-tabular text-[11px] uppercase tracking-wide text-neutral-500 mr-1">
            Why dismiss?
          </span>
          {DISMISS_REASONS.map((option) => (
            <button
              key={option.value}
              type="button"
              disabled={dismissing}
              onClick={() => handleSelectReason(option.value)}
              className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-accent hover:text-accent disabled:opacity-50 transition-colors"
            >
              {option.label}
            </button>
          ))}
          <button
            type="button"
            disabled={dismissing}
            onClick={() => handleSelectReason(undefined)}
            className="ml-auto text-xs font-medium text-neutral-500 hover:text-neutral-900 underline underline-offset-2 transition-colors"
          >
            Skip
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <ItemMiniPreview
          item={ownItem}
          label={ownPillLabel}
          pillTone={ownPillTone}
        />
        <ItemMiniPreview
          item={counterpartItem}
          label={matchedPillLabel}
          pillTone="emerald"
        />
      </div>
    </article>
  );
}

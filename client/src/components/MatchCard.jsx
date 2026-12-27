import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, Package } from 'lucide-react';
import { CATEGORY_LABELS } from '../lib/constants.js';
import { StatusBadge } from './StatusBadge.jsx';

const DISMISS_REASONS = [
  { value: 'wrong_color', label: 'Wrong color' },
  { value: 'different_item', label: 'Different item' },
  { value: 'wrong_location', label: 'Wrong location' },
  { value: 'other', label: 'Other' },
];

const TIER_STYLES = {
  strong: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  likely: 'bg-blue-50 text-blue-800 border-blue-200',
  possible: 'bg-amber-50 text-amber-800 border-amber-200',
};

function ItemMiniPreview({ item, label }) {
  return (
    <div className="flex gap-3 min-w-0">
      <div className="w-16 h-16 shrink-0 rounded-lg bg-neutral-100 border border-neutral-200 overflow-hidden flex items-center justify-center">
        {item.imageUrl ? (
          <img src={item.imageUrl} alt={item.title} className="w-full h-full object-cover" />
        ) : (
          <Package className="w-5 h-5 text-neutral-400" aria-hidden="true" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-mono-tabular text-[0.75rem] text-neutral-500">{label}</p>
        <p className="text-[0.9375rem] font-medium text-neutral-900 truncate mt-0.5">
          {item.title}
        </p>
        <p className="text-[0.8125rem] text-neutral-600 flex items-center gap-1 mt-0.5 truncate">
          <MapPin className="w-3.5 h-3.5 shrink-0 text-neutral-400" aria-hidden="true" />
          <span className="truncate font-mono-tabular">{item.location}</span>
        </p>
        <p className="font-mono-tabular text-[0.75rem] text-neutral-500 mt-0.5">
          {CATEGORY_LABELS[item.category] || item.category}
        </p>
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
  const reasons = Array.isArray(match.matchReasons) ? match.matchReasons : [];

  function handleSelectReason(reason) {
    setShowReasons(false);
    onDismiss(match.id, reason);
  }

  return (
    <article className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-neutral-200">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center rounded-full border border-accent bg-accent-subtle text-accent px-2.5 py-0.5 font-mono-tabular text-[0.75rem] font-semibold">
            {scorePct}% MATCH
          </span>
          {tier && (
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono-tabular text-[0.7rem] font-semibold uppercase tracking-[0.04em] ${
                TIER_STYLES[tier] || 'bg-neutral-100 text-neutral-700 border-neutral-300'
              }`}
            >
              {tier}
            </span>
          )}
          <StatusBadge value={match.status} />
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={`/items/${counterpartItem.id}`}
            className="inline-flex items-center gap-1 rounded-xl bg-neutral-900 text-white px-3 py-1.5 text-[0.8125rem] font-medium hover:bg-neutral-800 transition-colors"
          >
            View item
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            disabled={dismissing}
            onClick={() => setShowReasons((prev) => !prev)}
            className="rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 transition-colors"
          >
            {dismissing ? 'Dismissing...' : 'Dismiss'}
          </button>
        </div>
      </div>

      {showReasons && (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex flex-wrap items-center gap-2">
          <span className="text-[0.75rem] font-medium text-neutral-600 mr-1">
            Why dismiss?
          </span>
          {DISMISS_REASONS.map((option) => (
            <button
              key={option.value}
              type="button"
              disabled={dismissing}
              onClick={() => handleSelectReason(option.value)}
              className="rounded-full border border-neutral-300 bg-white px-3 py-1 text-[0.75rem] font-medium text-neutral-800 hover:border-accent hover:text-accent transition-colors"
            >
              {option.label}
            </button>
          ))}
          <button
            type="button"
            disabled={dismissing}
            onClick={() => handleSelectReason(undefined)}
            className="ml-auto text-[0.75rem] font-medium text-neutral-600 hover:text-neutral-900 underline"
          >
            Skip
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
        <ItemMiniPreview item={ownItem} label={`Your ${ownItem.type} item`} />
        <div className="md:pl-6 md:border-l md:border-neutral-200">
          <ItemMiniPreview
            item={counterpartItem}
            label={`Matched ${counterpartItem.type} item`}
          />
        </div>
      </div>

      {reasons.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-neutral-200">
          {reasons.map((reason, idx) => (
            <span
              key={`${reason.code}-${idx}`}
              className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[0.7rem] text-neutral-700 font-mono-tabular"
            >
              {reason.label}
            </span>
          ))}
        </div>
      )}
    </article>
  );
}

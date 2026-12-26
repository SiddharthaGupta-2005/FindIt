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

export function ItemCard({ item }) {
  const Icon = CATEGORY_ICONS[item.category] || Package;
  const categoryLabel = CATEGORY_LABELS[item.category] || item.category;
  const dateLabel = formatShortDate(item.createdAt);

  return (
    <Link
      to={`/items/${item.id}`}
      className="group flex flex-col bg-white border border-neutral-200 rounded-2xl shadow-sm hover:shadow-md hover:border-neutral-400 hover:-translate-y-0.5 transition-[transform,box-shadow,border-color] duration-200 overflow-hidden"
    >
      <div className="aspect-[4/3] w-full bg-neutral-100 border-b border-neutral-200 overflow-hidden relative">
        {item.imageUrl ? (
          <img
            src={item.imageUrl}
            alt={item.title}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200 ease-out"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-neutral-500">
            <Icon className="w-9 h-9 stroke-[1.5]" aria-hidden="true" />
            <span className="font-mono-tabular text-[0.75rem] text-neutral-600">
              {categoryLabel}
            </span>
          </div>
        )}
      </div>

      <div className="p-4 flex flex-col flex-1 gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <StatusBadge value={item.type} />
            {item.status && item.status !== 'open' && <StatusBadge value={item.status} />}
          </div>
          <span className="font-mono-tabular text-[0.75rem] text-neutral-600">
            {categoryLabel}
          </span>
        </div>

        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-neutral-900 group-hover:text-accent transition-colors line-clamp-2">
          {item.title}
        </h2>

        <div className="mt-auto pt-3 border-t border-neutral-200 space-y-1.5 text-[0.8125rem] text-neutral-600">
          <div className="flex items-center gap-1.5 min-w-0">
            <MapPin className="w-3.5 h-3.5 shrink-0 text-neutral-500" aria-hidden="true" />
            <span className="truncate font-mono-tabular">{item.location}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-neutral-700">{item.user?.name || 'Campus member'}</span>
            <span className="font-mono-tabular text-neutral-500 shrink-0">{dateLabel}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}

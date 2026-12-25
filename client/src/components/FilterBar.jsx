import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { CATEGORIES } from '../lib/constants.js';

const TYPE_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'lost', label: 'Lost' },
  { value: 'found', label: 'Found' },
];

const STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'claimed', label: 'Claimed' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'all', label: 'All statuses' },
];

export function FilterBar({ type, category, status, q, onChange }) {
  const [searchText, setSearchText] = useState(q);

  useEffect(() => {
    setSearchText(q);
  }, [q]);

  useEffect(() => {
    if (searchText === q) return undefined;
    const timer = window.setTimeout(() => {
      onChange({ q: searchText.trim(), page: 1 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchText, q, onChange]);

  return (
    <div className="bg-white border border-neutral-200 p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center gap-3">
      <div
        role="group"
        aria-label="Filter by item type"
        className="inline-flex border border-neutral-300 bg-neutral-50 shrink-0 self-start"
      >
        {TYPE_OPTIONS.map((option) => {
          const active = type === option.value;
          return (
            <button
              key={option.value || 'all'}
              type="button"
              aria-pressed={active}
              onClick={() => onChange({ type: option.value, page: 1 })}
              className={`px-4 py-2 text-[0.8125rem] font-medium transition-colors whitespace-nowrap ${
                option.value !== '' ? 'border-l border-neutral-300' : ''
              } ${
                active
                  ? 'bg-neutral-900 text-white'
                  : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <div className="relative flex-1 min-w-0">
        <Search
          className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Search title, description, or location..."
          aria-label="Search items"
          className="w-full h-[38px] pl-9 pr-8 border border-neutral-300 bg-white text-[0.875rem] text-neutral-900 placeholder:text-neutral-500 focus:border-accent"
        />
        {searchText && (
          <button
            type="button"
            onClick={() => {
              setSearchText('');
              onChange({ q: '', page: 1 });
            }}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-900 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:flex items-center gap-3">
        <select
          aria-label="Filter by category"
          value={category}
          onChange={(e) => onChange({ category: e.target.value, page: 1 })}
          className="h-[38px] px-3 border border-neutral-300 bg-white text-[0.8125rem] text-neutral-900 focus:border-accent"
        >
          <option value="">All categories</option>
          {CATEGORIES.map((cat) => (
            <option key={cat.value} value={cat.value}>
              {cat.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => onChange({ status: e.target.value, page: 1 })}
          className="h-[38px] px-3 border border-neutral-300 bg-white text-[0.8125rem] text-neutral-900 focus:border-accent"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

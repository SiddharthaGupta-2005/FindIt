import { useEffect, useState } from 'react';
import { Camera, LayoutGrid, MapPin, Search, X } from 'lucide-react';
import { CAMPUS_ZONES } from '../lib/campusZones.js';
import { CATEGORIES } from '../lib/constants.js';

const TYPE_OPTIONS = [
  { value: 'lost', label: 'Lost' },
  { value: 'found', label: 'Found' },
];

const STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'claimed', label: 'Claimed' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'all', label: 'All statuses' },
];

export function FilterBar({
  type,
  category,
  status,
  zoneId = '',
  q,
  viewMode = 'grid',
  onViewModeChange,
  onOpenVisualSearch,
  searchInputRef,
  onChange,
}) {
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
    <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-3 sm:p-4 space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div
          role="group"
          aria-label="Filter by item type"
          className="inline-flex rounded-xl p-1 bg-neutral-100 border border-neutral-200 shrink-0 self-start"
        >
          {TYPE_OPTIONS.map((option) => {
            const active = type === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ type: option.value, page: 1 })}
                className={`px-4 py-1.5 rounded-lg text-[0.8125rem] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-neutral-900 text-white shadow-sm'
                    : 'text-neutral-700 hover:text-neutral-900'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            id="filter-search"
            name="q"
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search title, description, or location..."
            aria-label="Search items"
            className="w-full h-10 pl-10 pr-10 rounded-xl border border-neutral-300 bg-white text-[0.875rem] text-neutral-900 placeholder:text-neutral-500 focus:border-accent transition-colors"
          />
          {searchText ? (
            <button
              type="button"
              onClick={() => {
                setSearchText('');
                onChange({ q: '', page: 1 });
              }}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="hidden sm:inline-flex items-center justify-center absolute right-3 top-1/2 -translate-y-1/2 min-w-[20px] h-5 px-1.5 rounded-md border border-neutral-200 bg-neutral-50 font-mono-tabular text-[0.6875rem] font-medium text-neutral-500 pointer-events-none"
            >
              /
            </kbd>
          )}
        </div>

        {onOpenVisualSearch && (
          <button
            type="button"
            onClick={onOpenVisualSearch}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl border border-neutral-300 bg-white text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-50 hover:border-neutral-400 transition-colors whitespace-nowrap shrink-0"
          >
            <Camera className="w-4 h-4 text-accent" aria-hidden="true" />
            Search by Photo
          </button>
        )}
      </div>

      <div className="pt-3 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            id="filter-category"
            name="category"
            aria-label="Filter by category"
            value={category}
            onChange={(e) => onChange({ category: e.target.value, page: 1 })}
            className="h-9 px-3 rounded-xl border border-neutral-300 bg-white text-[0.8125rem] text-neutral-900 focus:border-accent transition-colors"
          >
            <option value="">All categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>

          <select
            id="filter-zone"
            name="zoneId"
            aria-label="Filter by campus zone"
            value={zoneId}
            onChange={(e) => onChange({ zoneId: e.target.value, page: 1 })}
            className="h-9 px-3 rounded-xl border border-neutral-300 bg-white text-[0.8125rem] text-neutral-900 focus:border-accent transition-colors"
          >
            <option value="">All zones</option>
            {CAMPUS_ZONES.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.name}
              </option>
            ))}
          </select>

          <select
            id="filter-status"
            name="status"
            aria-label="Filter by status"
            value={status}
            onChange={(e) => onChange({ status: e.target.value, page: 1 })}
            className="h-9 px-3 rounded-xl border border-neutral-300 bg-white text-[0.8125rem] text-neutral-900 focus:border-accent transition-colors"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {onViewModeChange && (
          <div
            role="group"
            aria-label="Toggle feed view"
            className="inline-flex rounded-xl p-1 bg-neutral-100 border border-neutral-200"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'grid'}
              onClick={() => onViewModeChange('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[0.8125rem] font-medium transition-colors ${
                viewMode === 'grid'
                  ? 'bg-neutral-900 text-white shadow-sm'
                  : 'text-neutral-700 hover:text-neutral-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              Grid
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'map'}
              onClick={() => onViewModeChange('map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[0.8125rem] font-medium transition-colors ${
                viewMode === 'map'
                  ? 'bg-neutral-900 text-white shadow-sm'
                  : 'text-neutral-700 hover:text-neutral-900'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              Map
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

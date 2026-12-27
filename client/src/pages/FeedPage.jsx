import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { itemsApi, statsApi } from '../lib/api.js';
import { getZoneLabel } from '../lib/campusZones.js';
import { CampusZoneMap } from '../components/CampusZoneMap.jsx';
import { FilterBar } from '../components/FilterBar.jsx';
import { ItemCard } from '../components/ItemCard.jsx';
import { VisualSearchModal } from '../components/VisualSearchModal.jsx';

const PAGE_LIMIT = 12;

export function FeedPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef(null);

  const [items, setItems] = useState([]);
  const [mapItems, setMapItems] = useState([]);
  const [stats, setStats] = useState(null);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState('grid');
  const [showVisualSearch, setShowVisualSearch] = useState(false);

  const rawType = searchParams.get('type');
  const type = rawType === 'found' ? 'found' : 'lost';
  const category = searchParams.get('category') || '';
  const zoneId = searchParams.get('zoneId') || '';
  const status = searchParams.get('status') || 'open';
  const q = searchParams.get('q') || '';
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);

  const updateFilters = useCallback(
    (updates) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(updates)) {
        if (
          value === undefined ||
          value === null ||
          String(value).trim() === '' ||
          (key === 'page' && Number(value) === 1) ||
          (key === 'type' && value === 'lost') ||
          (key === 'status' && value === 'open')
        ) {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      }
      setSearchParams(next);
    },
    [searchParams, setSearchParams]
  );

  // `/` shortcut focuses the search input
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    statsApi
      .public(controller.signal)
      .then((data) => {
        if (data && typeof data.openCount === 'number') {
          setStats(data);
        }
      })
      .catch(() => {
        // Non-critical stats strip
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    itemsApi
      .list(
        {
          type,
          category: category || undefined,
          zoneId: zoneId || undefined,
          status,
          q: q || undefined,
          page,
          limit: PAGE_LIMIT,
        },
        controller.signal
      )
      .then((data) => {
        setItems(data?.items || []);
        setPagination(
          data?.pagination || { page, limit: PAGE_LIMIT, total: 0, totalPages: 0 }
        );
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Unable to load campus items right now.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [type, category, zoneId, status, q, page]);

  useEffect(() => {
    if (viewMode !== 'map') return undefined;
    const controller = new AbortController();
    itemsApi
      .list({ status: 'open', limit: 50 }, controller.signal)
      .then((data) => setMapItems(data?.items || []))
      .catch(() => {});
    return () => controller.abort();
  }, [viewMode]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-neutral-200">
        <div>
          <h1 className="text-[2rem] sm:text-[2.25rem] font-bold tracking-[-0.03em] leading-[1.1] text-neutral-900">
            Campus lost and found
          </h1>
          <p className="mt-2 text-[0.9375rem] text-neutral-600 max-w-[62ch]">
            Browse reported items across campus. Post a photo or description to let AI matching
            surface possible pairs automatically.
          </p>
        </div>
        <Link
          to="/post"
          className="inline-flex items-center justify-center gap-2 bg-accent text-white rounded-xl shadow-sm px-4 py-2.5 text-[0.8125rem] font-semibold hover:bg-accent-hover transition-colors self-start sm:self-auto whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
          Post an item
        </Link>
      </div>

      {stats && (
        <section
          aria-label="Campus impact stats"
          className="mt-5 grid grid-cols-3 bg-white border border-neutral-200 rounded-2xl shadow-sm divide-x divide-neutral-200 overflow-hidden"
        >
          <div className="px-4 py-3.5 sm:px-5 sm:py-4">
            <p className="font-mono-tabular text-[1.25rem] sm:text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-neutral-900">
              {stats.returnedCount}
            </p>
            <p className="mt-1.5 font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
              Returned
            </p>
          </div>
          <div className="px-4 py-3.5 sm:px-5 sm:py-4">
            <p className="font-mono-tabular text-[1.25rem] sm:text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-neutral-900">
              {stats.openCount}
            </p>
            <p className="mt-1.5 font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
              Open reports
            </p>
          </div>
          <div className="px-4 py-3.5 sm:px-5 sm:py-4">
            <p className="font-mono-tabular text-[1.25rem] sm:text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-accent">
              {stats.activeMatchesCount}
            </p>
            <p className="mt-1.5 font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
              AI matches
            </p>
          </div>
        </section>
      )}

      <section className="mt-6" aria-label="Filter items">
        <FilterBar
          type={type}
          category={category}
          status={status}
          zoneId={zoneId}
          q={q}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onOpenVisualSearch={() => setShowVisualSearch(true)}
          searchInputRef={searchInputRef}
          onChange={updateFilters}
        />
      </section>

      {viewMode === 'map' && (
        <section className="mt-6" aria-label="Campus map view">
          <CampusZoneMap
            items={mapItems.length > 0 ? mapItems : items}
            selectedZoneId={zoneId}
            onSelectZone={(nextZone) => updateFilters({ zoneId: nextZone, page: 1 })}
          />
        </section>
      )}

      <section className="mt-6" aria-label="Item listings">
        {error && (
          <div
            role="alert"
            className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[0.875rem] text-rose-800"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div
            aria-label="Loading campus items"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
          >
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-neutral-200 rounded-2xl shadow-sm overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-neutral-200 border-b border-neutral-200" />
                <div className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-5 w-16 rounded-full bg-neutral-200" />
                    <div className="h-3.5 w-14 rounded bg-neutral-100" />
                  </div>
                  <div className="h-5 w-3/4 rounded-lg bg-neutral-200" />
                  <div className="pt-3 border-t border-neutral-200 space-y-2">
                    <div className="h-3.5 w-2/3 rounded bg-neutral-100" />
                    <div className="flex items-center justify-between">
                      <div className="h-3.5 w-24 rounded bg-neutral-100" />
                      <div className="h-3.5 w-16 rounded bg-neutral-100" />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm px-6 py-16 text-center">
            <h2 className="text-[1.25rem] font-semibold tracking-[-0.02em] text-neutral-900">
              No matching items found
            </h2>
            <p className="mt-2 text-[0.9375rem] text-neutral-600 max-w-md mx-auto">
              Try clearing your filters or post a new lost or found report so others on campus can
              help.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {(q || category || zoneId || status !== 'open') && (
                <button
                  type="button"
                  onClick={() => updateFilters({ q: '', category: '', zoneId: '', status: 'open', page: 1 })}
                  className="inline-flex items-center justify-center rounded-xl border border-neutral-300 bg-white px-4 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-50 transition-colors"
                >
                  Clear filters
                </button>
              )}
              <Link
                to="/post"
                className="inline-flex items-center justify-center gap-2 bg-accent text-white rounded-xl px-4 py-2 text-[0.8125rem] font-semibold hover:bg-accent-hover transition-colors"
              >
                <Plus className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
                Post an item
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between text-[0.8125rem] text-neutral-600">
              <span className="font-mono-tabular">
                {pagination.total} {pagination.total === 1 ? 'item' : 'items'}
                {zoneId ? ` in ${getZoneLabel(zoneId)}` : ''}
              </span>
              {pagination.totalPages > 1 && (
                <span className="font-mono-tabular">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {items.map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </div>

            {pagination.totalPages > 1 && (
              <div className="mt-8 pt-6 border-t border-neutral-200 flex items-center justify-between">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => updateFilters({ page: pagination.page - 1 })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  Previous
                </button>
                <span className="font-mono-tabular text-[0.8125rem] text-neutral-600">
                  {pagination.page} / {pagination.totalPages}
                </span>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => updateFilters({ page: pagination.page + 1 })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Next
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {showVisualSearch && (
        <VisualSearchModal onClose={() => setShowVisualSearch(false)} />
      )}
    </main>
  );
}

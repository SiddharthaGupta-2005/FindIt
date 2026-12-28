import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Loader2, Plus } from 'lucide-react';
import { itemsApi, statsApi } from '../lib/api.js';
import { getZoneLabel } from '../lib/campusZones.js';
import { FilterBar } from '../components/FilterBar.jsx';
import { ItemCard } from '../components/ItemCard.jsx';
import { VisualSearchModal } from '../components/VisualSearchModal.jsx';

const PAGE_LIMIT = 12;

export function FeedPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef(null);

  const [items, setItems] = useState([]);
  const [stats, setStats] = useState(null);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statsError, setStatsError] = useState(false);
  const [serverWaking, setServerWaking] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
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
    function handleServerStatus(event) {
      setServerWaking(Boolean(event?.detail?.waking));
    }
    window.addEventListener('findit:server-status', handleServerStatus);
    return () => window.removeEventListener('findit:server-status', handleServerStatus);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setStatsError(false);
    statsApi
      .public(controller.signal)
      .then((data) => {
        if (data && typeof data.openCount === 'number') {
          setStats(data);
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setStatsError(true);
      });
    return () => controller.abort();
  }, [reloadTick]);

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
        setError(err?.message || 'Unable to load items right now.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [type, category, zoneId, status, q, page, reloadTick]);

  const returnedCount = stats ? (stats.returnedCount ?? stats.resolvedCount ?? 0) : null;
  const openCount = stats ? (stats.openCount ?? 0) : null;
  const activeMatchesCount = stats ? (stats.activeMatchesCount ?? stats.matchesCount ?? 0) : null;
  const totalReports = stats
    ? (stats.totalItems ??
      stats.totalReports ??
      (openCount ?? 0) + (returnedCount ?? 0))
    : null;
  const recoveryCaption =
    totalReports !== null && totalReports > 0 && returnedCount !== null
      ? `${((returnedCount / totalReports) * 100).toFixed(1)}% recovery rate`
      : 'Verified handoffs';

  const kpiCards = [
    {
      label: 'Total Reports',
      value: totalReports ?? '—',
      caption: statsError && !stats ? 'Unavailable' : 'All reports',
    },
    {
      label: 'Items Returned',
      value: returnedCount ?? '—',
      caption: statsError && !stats ? 'Unavailable' : recoveryCaption,
    },
    {
      label: 'Open Reports',
      value: openCount ?? '—',
      caption: statsError && !stats ? 'Unavailable' : 'Active on feed',
    },
    {
      label: 'Active AI Matches',
      value: activeMatchesCount ?? '—',
      caption: statsError && !stats ? 'Unavailable' : 'Suggested by AI',
    },
  ];

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
            Community lost and found
          </h1>
          <p className="text-sm text-neutral-600 mt-1 text-pretty">
            AI-matched reports with privacy-gated verification. Contact details stay hidden until
            approved.
          </p>
        </div>
        <Link
          to="/post"
          className="inline-flex items-center justify-center gap-2 bg-accent hover:bg-accent-hover text-white rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors self-start sm:self-auto whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
          Post an item
        </Link>
      </div>

      <section
        aria-label="Community stats"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        {kpiCards.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-neutral-200 rounded-2xl p-4"
          >
            <p className="text-xs font-medium text-neutral-500">{kpi.label}</p>
            <p className="text-2xl font-bold font-mono-tabular mt-1 text-neutral-900">
              {kpi.value}
            </p>
            <p className="text-xs text-neutral-500 mt-1">{kpi.caption}</p>
          </div>
        ))}
      </section>

      <section aria-label="Filter items">
        <FilterBar
          type={type}
          category={category}
          status={status}
          q={q}
          onOpenVisualSearch={() => setShowVisualSearch(true)}
          searchInputRef={searchInputRef}
          onChange={updateFilters}
        />
      </section>

      <section aria-label="Item listings">
        {serverWaking && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 flex items-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <Loader2 className="w-4 h-4 shrink-0 animate-spin text-amber-700" aria-hidden="true" />
            <span>Server is waking up — hang tight, this can take a moment...</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              className="self-start sm:self-auto shrink-0 rounded-xl border border-rose-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 transition-colors"
            >
              Try again
            </button>
          </div>
        )}

        {loading ? (
          <div
            aria-label="Loading items"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
          >
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-neutral-200 rounded-2xl overflow-hidden animate-pulse"
              >
                <div className="h-44 w-full bg-neutral-200 border-b border-neutral-200" />
                <div className="p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <div className="h-5 w-14 rounded-md bg-neutral-200" />
                    <div className="h-5 w-12 rounded-md bg-neutral-200" />
                    <div className="ml-auto h-3.5 w-12 rounded bg-neutral-100" />
                  </div>
                  <div className="h-5 w-3/4 rounded-lg bg-neutral-200" />
                  <div className="h-3.5 w-full rounded bg-neutral-100" />
                  <div className="pt-3 border-t border-neutral-200 flex items-center justify-between">
                    <div className="h-3.5 w-32 rounded bg-neutral-100" />
                    <div className="h-3.5 w-14 rounded bg-neutral-100" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : !error && items.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-2xl px-6 py-16 text-center">
            <h2 className="text-xl font-semibold tracking-tight text-neutral-900">
              No matching items found
            </h2>
            <p className="mt-2 text-sm text-neutral-600 max-w-md mx-auto">
              Try clearing your filters or post a new lost or found report so others in the
              community can help.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {(q || category || zoneId || status !== 'open') && (
                <button
                  type="button"
                  onClick={() => updateFilters({ q: '', category: '', zoneId: '', status: 'open', page: 1 })}
                  className="inline-flex items-center justify-center rounded-xl border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 transition-colors"
                >
                  Clear filters
                </button>
              )}
              <Link
                to="/post"
                className="inline-flex items-center justify-center gap-2 bg-accent hover:bg-accent-hover text-white rounded-xl px-4 py-2 text-xs font-semibold transition-colors"
              >
                <Plus className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
                Post an item
              </Link>
            </div>
          </div>
        ) : items.length > 0 ? (
          <>
            <div className="mb-3 flex items-center justify-between text-xs text-neutral-500">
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
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  Previous
                </button>
                <span className="font-mono-tabular text-xs text-neutral-500">
                  {pagination.page} / {pagination.totalPages}
                </span>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => updateFilters({ page: pagination.page + 1 })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Next
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        ) : null}
      </section>

      {showVisualSearch && (
        <VisualSearchModal onClose={() => setShowVisualSearch(false)} />
      )}
    </main>
  );
}

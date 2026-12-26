import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { itemsApi } from '../lib/api.js';
import { FilterBar } from '../components/FilterBar.jsx';
import { ItemCard } from '../components/ItemCard.jsx';

const PAGE_LIMIT = 12;

export function FeedPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const rawType = searchParams.get('type');
  const type = rawType === 'found' ? 'found' : 'lost';
  const category = searchParams.get('category') || '';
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

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    itemsApi
      .list(
        {
          type,
          category: category || undefined,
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
  }, [type, category, status, q, page]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-neutral-200">
        <div>
          <h1 className="text-[2rem] sm:text-[2.25rem] font-bold tracking-[-0.03em] leading-tight text-neutral-900">
            Campus lost and found
          </h1>
          <p className="mt-1.5 text-[0.9375rem] text-neutral-600 max-w-[62ch]">
            Browse reported items across campus. Post a photo or description to let AI matching
            surface possible pairs automatically.
          </p>
        </div>
        <Link
          to="/post"
          className="inline-flex items-center justify-center gap-2 bg-accent text-white rounded-xl shadow-sm px-4 py-2.5 text-[0.8125rem] font-medium hover:bg-accent-hover transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Post an item
        </Link>
      </div>

      <section className="mt-6" aria-label="Filter items">
        <FilterBar
          type={type}
          category={category}
          status={status}
          q={q}
          onChange={updateFilters}
        />
      </section>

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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-neutral-200 rounded-2xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-neutral-200" />
                <div className="p-4 space-y-3">
                  <div className="h-4 w-20 rounded-full bg-neutral-200" />
                  <div className="h-5 w-3/4 rounded-lg bg-neutral-200" />
                  <div className="h-4 w-1/2 rounded-lg bg-neutral-100" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm px-6 py-16 text-center">
            <h2 className="text-[1.25rem] font-semibold text-neutral-900">
              No matching items found
            </h2>
            <p className="mt-2 text-[0.9375rem] text-neutral-600 max-w-md mx-auto">
              Try clearing your filters or post a new lost or found report so others on campus can
              help.
            </p>
            <div className="mt-6">
              <Link
                to="/post"
                className="inline-flex items-center justify-center gap-2 bg-accent text-white rounded-xl px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover transition-colors"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Post an item
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between text-[0.8125rem] text-neutral-600">
              <span className="font-mono-tabular">
                {pagination.total} {pagination.total === 1 ? 'item' : 'items'}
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
    </main>
  );
}

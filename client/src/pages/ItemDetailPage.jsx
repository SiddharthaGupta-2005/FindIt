import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  MapPin,
  Package,
  Trash2,
} from 'lucide-react';
import { claimsApi, itemsApi, matchesApi } from '../lib/api.js';
import { CATEGORY_LABELS, formatShortDate } from '../lib/constants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { ClaimForm } from '../components/ClaimForm.jsx';
import { ContactRevealCard } from '../components/ContactRevealCard.jsx';
import { MatchCard } from '../components/MatchCard.jsx';
import { OwnerClaimsPanel } from '../components/OwnerClaimsPanel.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function ItemDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [item, setItem] = useState(null);
  const [matches, setMatches] = useState([]);
  const [myClaim, setMyClaim] = useState(null);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [dismissingId, setDismissingId] = useState(null);

  const loadItem = useCallback(
    async (signal, { silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
      }
      setError('');
      try {
        const data = await itemsApi.getById(id, signal);
        setItem(data?.item ?? null);
      } catch (err) {
        if (err?.name === 'AbortError') return;
        if (!silent) {
          setItem(null);
          setError(err?.message || 'Unable to load this item.');
        }
      } finally {
        if (!signal?.aborted && !silent) {
          setLoading(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadItem(controller.signal);
    return () => controller.abort();
  }, [loadItem]);

  const isOwner = Boolean(user && item && user.id === item.userId);

  const loadMatches = useCallback(
    async (signal) => {
      if (!isOwner || !item) return;
      try {
        const data = await matchesApi.listForItem(item.id, signal);
        setMatches(data?.matches || []);
      } catch {
        setMatches([]);
      }
    },
    [isOwner, item]
  );

  useEffect(() => {
    if (!isOwner) {
      setMatches([]);
      return undefined;
    }
    const controller = new AbortController();
    loadMatches(controller.signal);
    return () => controller.abort();
  }, [isOwner, loadMatches, refreshKey]);

  useEffect(() => {
    if (!user || !item || isOwner || item.type !== 'found') {
      setMyClaim(null);
      setClaimsLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setClaimsLoading(true);
    claimsApi
      .listMine(controller.signal)
      .then((data) => {
        const latest = (data?.claims || []).find((c) => c.itemId === item.id) || null;
        setMyClaim(latest);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setMyClaim(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setClaimsLoading(false);
        }
      });

    return () => controller.abort();
  }, [user, item, isOwner, refreshKey]);

  async function handleResolve() {
    setBusyAction('resolve');
    try {
      const data = await itemsApi.resolve(item.id);
      setItem(data.item);
      setRefreshKey((prev) => prev + 1);
      toast.success('Item marked as resolved.');
    } catch (err) {
      toast.error(err?.message || 'Unable to mark item resolved.');
    } finally {
      setBusyAction('');
    }
  }

  async function handleDelete() {
    setBusyAction('delete');
    try {
      await itemsApi.remove(item.id);
      toast.success('Post deleted.');
      navigate('/dashboard');
    } catch (err) {
      toast.error(err?.message || 'Unable to delete post.');
      setBusyAction('');
    }
  }

  async function handleDismissMatch(matchId) {
    setDismissingId(matchId);
    try {
      await matchesApi.dismiss(matchId);
      setMatches((prev) => prev.filter((m) => m.id !== matchId));
      toast.info('Match dismissed.');
    } catch (err) {
      toast.error(err?.message || 'Unable to dismiss match.');
    } finally {
      setDismissingId(null);
    }
  }

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        <p className="font-mono-tabular text-[0.8125rem] text-neutral-600">
          Loading item details...
        </p>
      </main>
    );
  }

  if (error || !item) {
    return (
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-neutral-200 p-8">
          <div className="flex items-start gap-2.5 text-rose-800">
            <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h1 className="text-[1.25rem] font-semibold text-neutral-900">
                Item unavailable
              </h1>
              <p className="mt-1.5 text-[0.9375rem] text-neutral-600">
                {error || 'This item could not be found.'}
              </p>
            </div>
          </div>
          <Link
            to="/"
            className="mt-6 inline-flex items-center gap-1.5 border border-neutral-300 bg-white px-4 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-50 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to browse
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-neutral-600 hover:text-neutral-900 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Back to browse
      </Link>

      <article className="bg-white border border-neutral-200 rounded-2xl shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-6 bg-neutral-100 border-b lg:border-b-0 lg:border-r border-neutral-200 aspect-[4/3] lg:aspect-auto flex items-center justify-center overflow-hidden">
          {item.imageUrl ? (
            <img
              src={item.imageUrl}
              alt={item.title}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 text-neutral-500 p-8">
              <Package className="w-12 h-12 stroke-[1.5]" aria-hidden="true" />
              <span className="font-mono-tabular text-[0.8125rem]">
                No photo uploaded
              </span>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 p-5 sm:p-8 flex flex-col gap-5">
          <div className="flex items-center gap-2 flex-wrap">
            <StatusBadge value={item.type} />
            <StatusBadge value={item.status} />
            <span className="font-mono-tabular text-[0.75rem] text-neutral-600">
              {CATEGORY_LABELS[item.category] || item.category}
            </span>
          </div>

          <h1 className="text-[1.75rem] font-bold tracking-[-0.025em] leading-tight text-neutral-900">
            {item.title}
          </h1>

          <p className="text-[0.9375rem] text-neutral-700 whitespace-pre-wrap">
            {item.description}
          </p>

          <dl className="pt-4 border-t border-neutral-200 grid grid-cols-1 sm:grid-cols-2 gap-4 text-[0.8125rem]">
            <div>
              <dt className="text-neutral-500">Location</dt>
              <dd className="mt-1 font-mono-tabular text-neutral-900 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 shrink-0 text-neutral-500" aria-hidden="true" />
                {item.location}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-500">Posted</dt>
              <dd className="mt-1 font-mono-tabular text-neutral-900">
                {formatShortDate(item.createdAt)}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-neutral-500">Reported by</dt>
              <dd className="mt-1 text-neutral-900 font-medium">
                {item.user?.name || 'Campus member'}
              </dd>
            </div>
          </dl>

          {isOwner && (
            <div className="mt-auto pt-5 border-t border-neutral-200 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {((item.type === 'found' && item.status === 'claimed') ||
                  (item.type === 'lost' && item.status === 'open')) && (
                  <button
                    type="button"
                    disabled={busyAction !== ''}
                    onClick={handleResolve}
                    className="inline-flex items-center gap-1.5 rounded-xl shadow-sm bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover disabled:opacity-60 transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    {busyAction === 'resolve'
                      ? 'Updating...'
                      : item.type === 'lost'
                        ? 'Mark as found'
                        : 'Mark resolved'}
                  </button>
                )}

                {!confirmDelete && (
                  <button
                    type="button"
                    disabled={busyAction !== ''}
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 border border-neutral-300 bg-white px-3.5 py-2 text-[0.8125rem] font-medium text-neutral-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 disabled:opacity-60 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    Delete post
                  </button>
                )}
              </div>

              {confirmDelete && (
                <div className="border border-rose-200 bg-rose-50 p-3.5 space-y-2.5">
                  <p className="text-[0.8125rem] text-rose-900">
                    Delete this post permanently? This also removes any uploaded photo and matches.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction === 'delete'}
                      onClick={handleDelete}
                      className="bg-rose-700 text-white px-3.5 py-1.5 text-[0.8125rem] font-medium hover:bg-rose-800 disabled:opacity-60 transition-colors"
                    >
                      {busyAction === 'delete' ? 'Deleting...' : 'Confirm delete'}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === 'delete'}
                      onClick={() => setConfirmDelete(false)}
                      className="border border-neutral-300 bg-white px-3.5 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </article>

      {isOwner ? (
        <div className="space-y-6">
          {item.type === 'found' && (
            <OwnerClaimsPanel
              itemId={item.id}
              refreshKey={refreshKey}
              onReviewed={async () => {
                await loadItem(undefined, { silent: true });
                setRefreshKey((prev) => prev + 1);
              }}
            />
          )}

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[1.25rem] font-semibold text-neutral-900">
                AI matches for this item
              </h2>
              <span className="font-mono-tabular text-[0.8125rem] text-neutral-600">
                {matches.length}
              </span>
            </div>
            {matches.length === 0 ? (
              <div className="bg-white border border-neutral-200 p-6 text-[0.875rem] text-neutral-600">
                No suggested matches yet. New matching posts will appear here automatically.
              </div>
            ) : (
              <div className="space-y-3">
                {matches.map((match) => (
                  <MatchCard
                    key={match.id}
                    match={match}
                    currentUserId={user.id}
                    onDismiss={handleDismissMatch}
                    dismissing={dismissingId === match.id}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div>
          {item.type === 'found' && user && myClaim?.status === 'approved' ? (
            <ContactRevealCard
              claimStatus="approved"
              contact={myClaim.item?.user}
              label="Claim approved — finder contact unlocked"
            />
          ) : item.status !== 'open' ? (
            <div className="border border-blue-200 bg-blue-50 px-5 py-4 text-[0.9375rem] text-blue-900">
              This item is currently marked <strong className="uppercase font-mono-tabular">{item.status}</strong> and is no longer accepting new claims.
            </div>
          ) : item.type === 'found' ? (
            user ? (
              claimsLoading ? (
                <p className="font-mono-tabular text-[0.8125rem] text-neutral-600">
                  Checking your claim status...
                </p>
              ) : myClaim?.status === 'pending' ? (
                <section className="bg-white border border-amber-200 rounded-2xl shadow-sm p-5 sm:p-6 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <h2 className="text-[1.125rem] font-semibold text-neutral-900">
                        Claim Pending Review
                      </h2>
                      <p className="text-[0.875rem] text-neutral-600 mt-1">
                        Your verification answer has been submitted to the finder. Contact details will unlock once approved.
                      </p>
                    </div>
                  </div>
                  <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4">
                    <p className="text-[0.75rem] font-mono-tabular text-neutral-600 mb-1">
                      Your submitted answer
                    </p>
                    <p className="text-[0.9375rem] text-neutral-900">{myClaim.answer}</p>
                  </div>
                </section>
              ) : (
                <div className="space-y-4">
                  {myClaim?.status === 'rejected' && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[0.875rem] text-amber-900"
                    >
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
                      <span>
                        Your previous claim attempt was rejected. You may submit another verification answer if you have additional details.
                      </span>
                    </div>
                  )}
                  <ClaimForm
                    item={item}
                    onSubmitted={(createdClaim) => {
                      if (createdClaim) {
                        setMyClaim(createdClaim);
                      }
                    }}
                  />
                </div>
              )
            ) : (
              <div className="bg-white border border-neutral-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-[1.125rem] font-semibold text-neutral-900">
                    Think this is yours?
                  </h2>
                  <p className="text-[0.875rem] text-neutral-600 mt-1">
                    Sign in with Google to answer the finder's verification question.
                  </p>
                </div>
                <Link
                  to="/login"
                  state={{ from: { pathname: `/items/${item.id}` } }}
                  className="inline-flex items-center justify-center bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover transition-colors whitespace-nowrap"
                >
                  Sign in to claim
                </Link>
              </div>
            )
          ) : item.type === 'lost' ? (
            <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-[1.125rem] font-semibold text-neutral-900">
                  Found this item?
                </h2>
                <p className="text-[0.875rem] text-neutral-600 mt-1">
                  Post a Found report with a verification question so AI matching pairs it with
                  this owner automatically.
                </p>
              </div>
              <Link
                to={`/post?${new URLSearchParams({
                  type: 'found',
                  lostItemId: item.id,
                  ...(item.category ? { category: item.category } : {}),
                  ...(item.location ? { location: item.location } : {}),
                }).toString()}`}
                className="inline-flex items-center justify-center rounded-xl shadow-sm bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover transition-colors whitespace-nowrap"
              >
                I found this
              </Link>
            </div>
          ) : null}
        </div>
      )}
    </main>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ClipboardCheck,
  MapPin,
  Package,
  Plus,
  Sparkles,
} from 'lucide-react';
import { claimsApi, itemsApi, matchesApi } from '../lib/api.js';
import { getZoneLabel } from '../lib/campusZones.js';
import { formatShortDate } from '../lib/constants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { ItemIllustration } from '../components/ItemIllustration.jsx';
import { MatchCard } from '../components/MatchCard.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

const TABS = [
  { id: 'matches', label: 'AI matches' },
  { id: 'posts', label: 'My posts' },
  { id: 'claims', label: 'My claims' },
];

function formatPostLocation(post) {
  const zoneLabel = post.zoneId ? getZoneLabel(post.zoneId) : '';
  const location = post.location || '';
  if (zoneLabel && location) {
    if (location.toLowerCase().includes(zoneLabel.toLowerCase())) {
      return location;
    }
    return `${zoneLabel} · ${location}`;
  }
  return location || zoneLabel || '';
}

export function DashboardPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab');
  const activeTab = TABS.some((t) => t.id === rawTab) ? rawTab : 'matches';

  const [posts, setPosts] = useState([]);
  const [matches, setMatches] = useState([]);
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dismissingId, setDismissingId] = useState(null);
  const [replyDrafts, setReplyDrafts] = useState({});
  const [replyingClaimId, setReplyingClaimId] = useState(null);

  const loadDashboardData = useCallback(
    async (tab, signal) => {
      if (!user) return;
      setLoading(true);
      setError('');
      try {
        if (tab === 'matches') {
          const data = await matchesApi.listMine(signal);
          setMatches(data?.matches || []);
        } else if (tab === 'claims') {
          const data = await claimsApi.listMine(signal);
          setClaims(data?.claims || []);
        } else {
          const data = await itemsApi.listMine(signal);
          setPosts(data?.items || []);
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Unable to load dashboard data.');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [user]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadDashboardData(activeTab, controller.signal);
    return () => controller.abort();
  }, [activeTab, loadDashboardData]);

  function setTab(tabId) {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tabId);
    setSearchParams(next);
  }

  async function handleDismissMatch(matchId, dismissReason) {
    setDismissingId(matchId);
    try {
      await matchesApi.dismiss(matchId, dismissReason);
      setMatches((prev) => prev.filter((m) => m.id !== matchId));
      toast.info('Match dismissed.');
    } catch (err) {
      toast.error(err?.message || 'Unable to dismiss match.');
    } finally {
      setDismissingId(null);
    }
  }

  async function handleReplyClaim(claimId) {
    const answer = String(replyDrafts[claimId] || '').trim();
    if (answer.length < 2) {
      toast.error('Please enter at least 2 characters.');
      return;
    }
    setReplyingClaimId(claimId);
    try {
      const data = await claimsApi.reply(claimId, answer);
      setClaims((prev) =>
        prev.map((c) => (c.id === claimId ? data.claim : c))
      );
      setReplyDrafts((prev) => ({ ...prev, [claimId]: '' }));
      toast.success('Clarification reply sent.');
    } catch (err) {
      toast.error(err?.message || 'Unable to send reply.');
    } finally {
      setReplyingClaimId(null);
    }
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
            My Dashboard
          </h1>
          <p className="text-sm text-neutral-600 mt-0.5">
            Review explainable AI matches, manage your posts, and track claims.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Dashboard sections"
          className="inline-flex items-center gap-1 bg-neutral-100 rounded-xl p-1 overflow-x-auto max-w-full self-start sm:self-auto"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            const label =
              tab.id === 'matches' && matches.length > 0
                ? `${tab.label} (${matches.length})`
                : tab.label;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <p className="font-mono-tabular text-xs text-neutral-500">
            Loading {activeTab}...
          </p>
          {[0, 1].map((idx) => (
            <div
              key={idx}
              aria-hidden="true"
              className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4 animate-pulse"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-24 rounded-md bg-neutral-200" />
                  <div className="h-5 w-16 rounded-md bg-neutral-100" />
                </div>
                <div className="h-8 w-24 rounded-xl bg-neutral-200" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="h-20 rounded-xl bg-neutral-100" />
                <div className="h-20 rounded-xl bg-neutral-100" />
              </div>
            </div>
          ))}
        </div>
      ) : activeTab === 'matches' ? (
        matches.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-2xl px-6 py-12 text-center">
            <div className="w-11 h-11 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center mx-auto mb-3.5">
              <Sparkles className="w-5 h-5 text-accent" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold tracking-tight text-neutral-900">
              No AI matches yet
            </h2>
            <p className="mt-1.5 text-sm text-neutral-600 max-w-md mx-auto">
              When a lost and found report look similar, we will surface the pair here and notify
              both owners by email.
            </p>
            <div className="mt-5">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 transition-colors"
              >
                Browse lost & found
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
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
        )
      ) : activeTab === 'posts' ? (
        posts.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-2xl px-6 py-12 text-center">
            <div className="w-11 h-11 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center mx-auto mb-3.5">
              <Package className="w-5 h-5 text-neutral-500" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold tracking-tight text-neutral-900">
              You have not posted any items
            </h2>
            <p className="mt-1.5 text-sm text-neutral-600 max-w-md mx-auto">
              Create a lost or found report to start matching with other posts.
            </p>
            <div className="mt-5">
              <Link
                to="/post"
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent text-white px-4 py-2 text-xs font-semibold hover:bg-accent-hover transition-colors"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Post an item
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {posts.map((post) => {
              const locationText = formatPostLocation(post);
              return (
                <article
                  key={post.id}
                  className="bg-white border border-neutral-200 rounded-2xl p-4 flex items-center gap-3.5 min-w-0 hover:border-neutral-300 transition-colors"
                >
                  <div className="w-14 h-14 shrink-0 rounded-xl border border-neutral-200 overflow-hidden flex items-center justify-center bg-neutral-100">
                    {post.imageUrl ? (
                      <img
                        src={post.imageUrl}
                        alt={post.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ItemIllustration category={post.category} title={post.title} compact />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <StatusBadge value={post.type} />
                      <StatusBadge value={post.status} />
                      {post.quarantined && (
                        <span className="inline-flex items-center rounded-md border px-2 py-0.5 font-mono-tabular text-[11px] font-semibold uppercase tracking-wide bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25 whitespace-nowrap">
                          HIDDEN
                        </span>
                      )}
                      {(post.embeddingStatus === 'pending' ||
                        post.embeddingStatus === 'processing') && (
                        <span className="inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25 whitespace-nowrap">
                          Preparing matching
                        </span>
                      )}
                      {post.embeddingStatus === 'failed' && (
                        <span className="inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25 whitespace-nowrap">
                          Matching delayed
                        </span>
                      )}
                    </div>
                    <Link
                      to={`/items/${post.id}`}
                      className="block text-sm font-bold text-neutral-900 hover:text-accent hover:underline truncate transition-colors"
                    >
                      {post.title}
                    </Link>
                    <div className="text-xs text-neutral-500 flex items-center gap-1.5 min-w-0">
                      {locationText && (
                        <span className="flex items-center gap-1 min-w-0">
                          <MapPin className="w-3.5 h-3.5 shrink-0 text-neutral-400" aria-hidden="true" />
                          <span className="truncate">{locationText}</span>
                        </span>
                      )}
                      {post.createdAt && (
                        <span className="shrink-0 font-mono-tabular text-neutral-500">
                          {locationText ? '· ' : ''}
                          {formatShortDate(post.createdAt)}
                        </span>
                      )}
                    </div>
                  </div>
                  <Link
                    to={`/items/${post.id}`}
                    className="shrink-0 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 transition-colors whitespace-nowrap"
                  >
                    Manage
                  </Link>
                </article>
              );
            })}
          </div>
        )
      ) : claims.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-2xl px-6 py-12 text-center">
          <div className="w-11 h-11 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center mx-auto mb-3.5">
            <ClipboardCheck className="w-5 h-5 text-neutral-500" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-bold tracking-tight text-neutral-900">
            No claims submitted yet
          </h2>
          <p className="mt-1.5 text-sm text-neutral-600 max-w-md mx-auto">
            Browse found items and answer verification questions to claim yours.
          </p>
          <div className="mt-5">
            <Link
              to="/?type=found"
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 transition-colors"
            >
              Browse found items
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {claims.map((claim) => {
            const itemHref = `/items/${claim.item?.id || claim.itemId}`;
            const contactEmail = claim.item?.user?.email;

            return (
              <article
                key={claim.id}
                className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <Link
                    to={itemHref}
                    className="text-base font-bold text-neutral-900 hover:text-accent transition-colors"
                  >
                    {claim.item?.title || 'Found item'}
                  </Link>
                  <StatusBadge value={claim.status} />
                </div>

                {claim.status === 'approved' && (
                  <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        Verified Finder Contact Unlocked
                      </p>
                      <p className="font-mono-tabular text-xs text-neutral-800 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="break-all">
                          {contactEmail ? contactEmail : 'Contact unlocked on item page'}
                        </span>
                        {claim.handoffCode && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Handoff PIN: {claim.handoffCode}</span>
                            <span className="font-sans text-[11px] text-emerald-800 dark:text-emerald-300">
                              Only share in person once received
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                    <Link
                      to={itemHref}
                      className="inline-flex items-center justify-center bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      Open Handoff QR
                    </Link>
                  </div>
                )}

                {claim.status === 'pending' && (
                  <p className="text-xs text-neutral-600">
                    Your verification answer is under review. Finder contact details remain strictly
                    hidden until approval.
                  </p>
                )}

                {claim.status === 'rejected' && (
                  <p className="text-xs text-neutral-600">
                    This claim was not approved. Finder contact details remain hidden.
                    {claim.createdAt ? ` · Submitted ${formatShortDate(claim.createdAt)}` : ''}
                  </p>
                )}

                {claim.status === 'needs_info' && claim.clarificationQuestion && (
                  <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 space-y-2.5">
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                      Follow-up question: {claim.clarificationQuestion}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={replyDrafts[claim.id] || ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [claim.id]: e.target.value }))
                        }
                        placeholder="Reply once to the finder..."
                        className="flex-1 px-3 py-2 rounded-xl border border-neutral-200 bg-white text-xs text-neutral-900 focus:border-accent transition-colors"
                      />
                      <button
                        type="button"
                        disabled={replyingClaimId === claim.id}
                        onClick={() => handleReplyClaim(claim.id)}
                        className="rounded-xl bg-accent text-white px-4 py-2 text-xs font-semibold hover:bg-accent-hover disabled:opacity-60 transition-colors whitespace-nowrap"
                      >
                        {replyingClaimId === claim.id ? 'Sending...' : 'Send reply'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}

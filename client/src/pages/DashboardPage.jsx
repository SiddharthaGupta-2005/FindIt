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
import { CATEGORY_LABELS, formatShortDate } from '../lib/constants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { ContactRevealCard } from '../components/ContactRevealCard.jsx';
import { MatchCard } from '../components/MatchCard.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

const TABS = [
  { id: 'matches', label: 'AI matches' },
  { id: 'posts', label: 'My posts' },
  { id: 'claims', label: 'My claims' },
];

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

  const activeItems =
    activeTab === 'matches' ? matches : activeTab === 'posts' ? posts : claims;
  const activeNoun =
    activeTab === 'matches'
      ? activeItems.length === 1
        ? 'match'
        : 'matches'
      : activeTab === 'posts'
      ? activeItems.length === 1
        ? 'post'
        : 'posts'
      : activeItems.length === 1
      ? 'claim'
      : 'claims';

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-neutral-200">
        <div>
          <p className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.08em] text-neutral-500">
            Account workspace
          </p>
          <h1 className="mt-1 text-[2rem] font-bold tracking-[-0.03em] text-neutral-900">
            Dashboard
          </h1>
          <p className="mt-1 text-[0.9375rem] text-neutral-600">
            Track your reported items, AI match suggestions, and claim approvals.
          </p>
        </div>
        <Link
          to="/post"
          className="inline-flex items-center justify-center gap-2 rounded-xl shadow-sm bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Post an item
        </Link>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Dashboard sections"
          className="inline-flex items-center gap-1 rounded-xl bg-neutral-100 border border-neutral-200 p-1 overflow-x-auto max-w-full"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-[0.8125rem] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-neutral-900 text-white shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {!loading && !error && (
          <p className="font-mono-tabular text-[0.75rem] text-neutral-500">
            {activeItems.length} {activeNoun}
          </p>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[0.875rem] text-rose-800"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <p className="font-mono-tabular text-[0.75rem] text-neutral-500">
            Loading {activeTab}...
          </p>
          {[0, 1].map((idx) => (
            <div
              key={idx}
              aria-hidden="true"
              className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 space-y-4 animate-pulse"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-24 rounded-full bg-neutral-200" />
                  <div className="h-5 w-16 rounded-full bg-neutral-100" />
                </div>
                <div className="h-8 w-24 rounded-xl bg-neutral-200" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="h-16 rounded-xl bg-neutral-100" />
                <div className="h-16 rounded-xl bg-neutral-100" />
              </div>
            </div>
          ))}
        </div>
      ) : activeTab === 'matches' ? (
        matches.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm px-6 py-12 text-center">
            <div className="w-11 h-11 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center mx-auto mb-3.5">
              <Sparkles className="w-5 h-5 text-accent" aria-hidden="true" />
            </div>
            <h2 className="text-[1.125rem] font-semibold tracking-[-0.02em] text-neutral-900">
              No AI matches yet
            </h2>
            <p className="mt-1.5 text-[0.875rem] text-neutral-600 max-w-md mx-auto">
              When a lost and found report look similar, we will surface the pair here and notify
              both owners by email.
            </p>
            <div className="mt-5">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-4 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-100 transition-colors"
              >
                Browse campus feed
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
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm px-6 py-12 text-center">
            <div className="w-11 h-11 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center mx-auto mb-3.5">
              <Package className="w-5 h-5 text-neutral-600" aria-hidden="true" />
            </div>
            <h2 className="text-[1.125rem] font-semibold tracking-[-0.02em] text-neutral-900">
              You have not posted any items
            </h2>
            <p className="mt-1.5 text-[0.875rem] text-neutral-600 max-w-md mx-auto">
              Create a lost or found report to start matching with campus posts.
            </p>
            <div className="mt-5">
              <Link
                to="/post"
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover transition-colors"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Post an item
              </Link>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm overflow-hidden divide-y divide-neutral-200">
            {posts.map((post) => (
              <Link
                key={post.id}
                to={`/items/${post.id}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 p-4 hover:bg-neutral-50 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 shrink-0 rounded-xl bg-neutral-100 border border-neutral-200 overflow-hidden flex items-center justify-center">
                    {post.imageUrl ? (
                      <img
                        src={post.imageUrl}
                        alt={post.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package className="w-4 h-4 text-neutral-500" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <StatusBadge value={post.type} />
                      <StatusBadge value={post.status} />
                      <span className="font-mono-tabular text-[0.7rem] text-neutral-500 uppercase tracking-[0.04em]">
                        {CATEGORY_LABELS[post.category] || post.category}
                      </span>
                    </div>
                    <p className="text-[0.9375rem] font-semibold text-neutral-900 truncate">
                      {post.title}
                    </p>
                    <p className="font-mono-tabular text-[0.75rem] text-neutral-600 flex items-center gap-1.5 truncate">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-neutral-500" aria-hidden="true" />
                      <span className="truncate">{post.location}</span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{formatShortDate(post.createdAt)}</span>
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[0.8125rem] font-medium text-accent shrink-0 sm:pl-3">
                  Manage
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        )
      ) : claims.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm px-6 py-12 text-center">
          <div className="w-11 h-11 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center mx-auto mb-3.5">
            <ClipboardCheck className="w-5 h-5 text-neutral-600" aria-hidden="true" />
          </div>
          <h2 className="text-[1.125rem] font-semibold tracking-[-0.02em] text-neutral-900">
            No claims submitted yet
          </h2>
          <p className="mt-1.5 text-[0.875rem] text-neutral-600 max-w-md mx-auto">
            Browse found items on campus and answer verification questions to claim yours.
          </p>
          <div className="mt-5">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-4 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-100 transition-colors"
            >
              Browse found items
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {claims.map((claim) => (
            <article
              key={claim.id}
              className="bg-white border border-neutral-200 rounded-2xl shadow-sm overflow-hidden"
            >
              <div className="flex items-start justify-between gap-3 flex-wrap px-5 py-3.5 bg-neutral-50 border-b border-neutral-200">
                <div className="min-w-0">
                  <Link
                    to={`/items/${claim.item?.id || claim.itemId}`}
                    className="text-[1rem] font-semibold text-neutral-900 hover:text-accent transition-colors"
                  >
                    {claim.item?.title || 'Found item'}
                  </Link>
                  <p className="font-mono-tabular text-[0.75rem] text-neutral-500 mt-0.5">
                    Submitted {formatShortDate(claim.createdAt)}
                  </p>
                </div>
                <StatusBadge value={claim.status} />
              </div>

              <div className="p-5 space-y-3.5">
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3">
                  <p className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500 mb-1">
                    Your answer
                  </p>
                  <p className="text-[0.875rem] text-neutral-800 whitespace-pre-wrap">
                    {claim.answer}
                  </p>
                </div>

                {claim.status === 'needs_info' && claim.clarificationQuestion && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2.5">
                    <p className="text-[0.8125rem] font-medium text-amber-900">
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
                        className="flex-1 px-3 py-2 rounded-xl border border-neutral-300 bg-white text-[0.875rem] text-neutral-900 focus:border-accent transition-colors"
                      />
                      <button
                        type="button"
                        disabled={replyingClaimId === claim.id}
                        onClick={() => handleReplyClaim(claim.id)}
                        className="rounded-xl bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover disabled:opacity-60 transition-colors whitespace-nowrap"
                      >
                        {replyingClaimId === claim.id ? 'Sending...' : 'Send reply'}
                      </button>
                    </div>
                  </div>
                )}

                {claim.status === 'approved' && claim.handoffCode && (
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 flex items-center justify-between gap-3">
                    <span className="font-mono-tabular text-[0.75rem] uppercase tracking-[0.06em] text-neutral-600">
                      6-digit handoff PIN
                    </span>
                    <span className="font-mono-tabular text-[1.25rem] font-bold tracking-[0.2em] text-neutral-900">
                      {claim.handoffCode}
                    </span>
                  </div>
                )}

                <ContactRevealCard
                  claimStatus={claim.status}
                  contact={claim.item?.user}
                  label="Finder email unlocked"
                />
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

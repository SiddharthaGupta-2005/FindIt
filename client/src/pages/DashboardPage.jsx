import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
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

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-neutral-200">
        <div>
          <h1 className="text-[2rem] font-bold tracking-[-0.03em] text-neutral-900">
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

      <div
        role="tablist"
        aria-label="Dashboard sections"
        className="flex border-b border-neutral-200 gap-1 overflow-x-auto"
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
              className={`px-4 py-2.5 text-[0.875rem] font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-accent text-accent'
                  : 'border-transparent text-neutral-600 hover:text-neutral-900 hover:border-neutral-300'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="border border-rose-200 bg-rose-50 px-4 py-3 text-[0.875rem] text-rose-800"
        >
          {error}
        </div>
      )}

      {loading ? (
        <p className="font-mono-tabular text-[0.8125rem] text-neutral-600 py-8">
          Loading {activeTab}...
        </p>
      ) : activeTab === 'matches' ? (
        matches.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-10 text-center">
            <h2 className="text-[1.125rem] font-semibold text-neutral-900">
              No AI matches yet
            </h2>
            <p className="mt-1.5 text-[0.875rem] text-neutral-600 max-w-md mx-auto">
              When a lost and found report look similar, we will surface the pair here and notify
              both owners by email.
            </p>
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
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-10 text-center">
            <h2 className="text-[1.125rem] font-semibold text-neutral-900">
              You have not posted any items
            </h2>
            <p className="mt-1.5 text-[0.875rem] text-neutral-600">
              Create a lost or found report to start matching with campus posts.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm overflow-hidden divide-y divide-neutral-200">
            {posts.map((post) => (
              <Link
                key={post.id}
                to={`/items/${post.id}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-neutral-50 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <StatusBadge value={post.type} />
                    <StatusBadge value={post.status} />
                    <span className="font-mono-tabular text-[0.75rem] text-neutral-500">
                      {CATEGORY_LABELS[post.category] || post.category}
                    </span>
                  </div>
                  <p className="text-[0.9375rem] font-semibold text-neutral-900 truncate">
                    {post.title}
                  </p>
                  <p className="font-mono-tabular text-[0.75rem] text-neutral-600">
                    {post.location} · {formatShortDate(post.createdAt)}
                  </p>
                </div>
                <span className="text-[0.8125rem] font-medium text-accent shrink-0">
                  Manage
                </span>
              </Link>
            ))}
          </div>
        )
      ) : claims.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-10 text-center">
          <h2 className="text-[1.125rem] font-semibold text-neutral-900">
            No claims submitted yet
          </h2>
          <p className="mt-1.5 text-[0.875rem] text-neutral-600">
            Browse found items on campus and answer verification questions to claim yours.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {claims.map((claim) => (
            <article
              key={claim.id}
              className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <Link
                    to={`/items/${claim.item?.id || claim.itemId}`}
                    className="text-[1.0625rem] font-semibold text-neutral-900 hover:text-accent transition-colors"
                  >
                    {claim.item?.title || 'Found item'}
                  </Link>
                  <p className="font-mono-tabular text-[0.75rem] text-neutral-500 mt-0.5">
                    Submitted {formatShortDate(claim.createdAt)}
                  </p>
                </div>
                <StatusBadge value={claim.status} />
              </div>

              <div className="bg-neutral-50 border-l-2 border-neutral-300 pl-3.5 py-2 pr-3">
                <p className="font-mono-tabular text-[0.75rem] text-neutral-500 mb-0.5">
                  Your answer
                </p>
                <p className="text-[0.875rem] text-neutral-800 whitespace-pre-wrap">
                  {claim.answer}
                </p>
              </div>

              {claim.status === 'needs_info' && claim.clarificationQuestion && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-2.5">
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
                      className="flex-1 px-3 py-1.5 rounded-xl border border-neutral-300 bg-white text-[0.875rem] text-neutral-900"
                    />
                    <button
                      type="button"
                      disabled={replyingClaimId === claim.id}
                      onClick={() => handleReplyClaim(claim.id)}
                      className="rounded-xl bg-accent text-white px-3.5 py-1.5 text-[0.8125rem] font-medium hover:bg-accent-hover disabled:opacity-60 transition-colors"
                    >
                      {replyingClaimId === claim.id ? 'Sending...' : 'Send reply'}
                    </button>
                  </div>
                </div>
              )}

              {claim.status === 'approved' && claim.handoffCode && (
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[0.8125rem] text-neutral-700">
                    6-digit handoff PIN
                  </span>
                  <span className="font-mono-tabular text-[1.125rem] font-semibold tracking-[0.18em] text-neutral-900">
                    {claim.handoffCode}
                  </span>
                </div>
              )}

              <ContactRevealCard
                claimStatus={claim.status}
                contact={claim.item?.user}
                label="Finder email unlocked"
              />
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

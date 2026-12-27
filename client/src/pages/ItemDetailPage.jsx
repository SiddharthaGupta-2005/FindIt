import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flag,
  Loader2,
  MapPin,
  MessageSquare,
  Package,
  Pencil,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { claimsApi, itemsApi, matchesApi } from '../lib/api.js';
import { CAMPUS_ZONES, getZoneLabel } from '../lib/campusZones.js';
import { CATEGORIES, CATEGORY_LABELS, formatShortDate } from '../lib/constants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { ClaimForm } from '../components/ClaimForm.jsx';
import { ContactRevealCard } from '../components/ContactRevealCard.jsx';
import { HandoffPanel } from '../components/HandoffPanel.jsx';
import { MatchCard } from '../components/MatchCard.jsx';
import { OwnerClaimsPanel } from '../components/OwnerClaimsPanel.jsx';
import { PosterModal } from '../components/PosterModal.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

const EVENT_LABELS = {
  POSTED: 'Report posted',
  EMBEDDED: 'AI embeddings indexed',
  MATCH_SUGGESTED: 'Possible AI match found',
  EDITED: 'Post details updated',
  CLAIM_SUBMITTED: 'Claim submitted',
  CLAIM_CLARIFICATION_REQUESTED: 'Follow-up question sent',
  CLAIM_CLARIFICATION_REPLIED: 'Follow-up answer submitted',
  CLAIM_APPROVED: 'Claim approved & handoff PIN issued',
  HANDOFF_VERIFIED: 'Physical handoff verified',
  AUTO_QUARANTINED: 'Auto-quarantined pending review',
  ADMIN_QUARANTINED: 'Quarantined by moderator',
  ADMIN_RESTORED: 'Restored by moderator',
};

const REPORT_REASONS = [
  { value: 'spam', label: 'Spam or duplicate' },
  { value: 'pii_leak', label: 'Exposes personal info (ID/phone)' },
  { value: 'fake_listing', label: 'Fake or misleading listing' },
  { value: 'inappropriate', label: 'Inappropriate content' },
  { value: 'other', label: 'Other' },
];

export function ItemDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [item, setItem] = useState(null);
  const [matches, setMatches] = useState([]);
  const [timeline, setTimeline] = useState([]);
  const [myClaim, setMyClaim] = useState(null);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [dismissingId, setDismissingId] = useState(null);

  const [showPoster, setShowPoster] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState('spam');
  const [reportNotes, setReportNotes] = useState('');
  const [replyText, setReplyText] = useState('');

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

  // Poll item every 3s while AI embedding is pending or processing
  useEffect(() => {
    if (!item || (item.embeddingStatus !== 'pending' && item.embeddingStatus !== 'processing')) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      loadItem(undefined, { silent: true });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [item, loadItem]);

  // Custody timeline
  useEffect(() => {
    if (!item?.id) return undefined;
    const controller = new AbortController();
    itemsApi
      .timeline(item.id, controller.signal)
      .then((data) => setTimeline(data?.events || []))
      .catch(() => setTimeline([]));
    return () => controller.abort();
  }, [item?.id, refreshKey, item?.embeddingStatus, item?.status]);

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
  }, [isOwner, loadMatches, refreshKey, item?.embeddingStatus]);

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

  function openEditModal() {
    setEditForm({
      title: item.title || '',
      description: item.description || '',
      category: item.category || 'other',
      location: item.location || '',
      zoneId: item.zoneId || '',
      verificationQuestion: item.verificationQuestion || '',
    });
    setShowEdit(true);
  }

  async function handleSaveEdit(event) {
    event.preventDefault();
    setBusyAction('edit');
    try {
      const payload = {
        title: editForm.title.trim(),
        description: editForm.description.trim(),
        category: editForm.category,
        location: editForm.location.trim(),
        ...(editForm.zoneId ? { zoneId: editForm.zoneId } : {}),
        ...(item.type === 'found' && editForm.verificationQuestion.trim()
          ? { verificationQuestion: editForm.verificationQuestion.trim() }
          : {}),
      };
      const data = await itemsApi.update(item.id, payload);
      setItem(data.item);
      setShowEdit(false);
      setRefreshKey((prev) => prev + 1);
      toast.success('Post updated. Re-running AI matching.');
    } catch (err) {
      toast.error(err?.message || 'Unable to update post.');
    } finally {
      setBusyAction('');
    }
  }

  async function handleReportSubmit(event) {
    event.preventDefault();
    setBusyAction('report');
    try {
      const data = await itemsApi.report(item.id, {
        reason: reportReason,
        ...(reportNotes.trim() ? { notes: reportNotes.trim() } : {}),
      });
      setShowReport(false);
      setReportNotes('');
      toast.success(
        data?.quarantined
          ? 'Report submitted. Item auto-quarantined for moderator review.'
          : 'Report submitted for review.'
      );
    } catch (err) {
      toast.error(err?.message || 'Unable to submit report.');
    } finally {
      setBusyAction('');
    }
  }

  async function handleReplyClarification(event) {
    event.preventDefault();
    const trimmed = replyText.trim();
    if (trimmed.length < 2 || trimmed.length > 500) {
      toast.error('Please enter an answer between 2 and 500 characters.');
      return;
    }
    setBusyAction('reply');
    try {
      const data = await claimsApi.reply(myClaim.id, trimmed);
      setMyClaim(data.claim);
      setReplyText('');
      setRefreshKey((prev) => prev + 1);
      toast.success('Clarification reply sent to finder.');
    } catch (err) {
      toast.error(err?.message || 'Unable to send reply.');
    } finally {
      setBusyAction('');
    }
  }

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <p className="sr-only">Loading item details...</p>
        <div className="h-6 w-28 rounded-lg bg-neutral-200 animate-pulse" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="bg-white border border-neutral-200 rounded-2xl shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12"
        >
          <div className="lg:col-span-6 bg-neutral-100 aspect-[4/3] lg:min-h-[360px] animate-pulse" />
          <div className="lg:col-span-6 p-5 sm:p-8 space-y-4">
            <div className="flex gap-2">
              <div className="h-5 w-16 rounded-full bg-neutral-200 animate-pulse" />
              <div className="h-5 w-16 rounded-full bg-neutral-200 animate-pulse" />
            </div>
            <div className="h-8 w-3/4 rounded-lg bg-neutral-200 animate-pulse" />
            <div className="space-y-2 pt-2">
              <div className="h-4 w-full rounded bg-neutral-100 animate-pulse" />
              <div className="h-4 w-5/6 rounded bg-neutral-100 animate-pulse" />
            </div>
            <div className="pt-4 border-t border-neutral-200 grid grid-cols-2 gap-4">
              <div className="h-10 rounded-lg bg-neutral-100 animate-pulse" />
              <div className="h-10 rounded-lg bg-neutral-100 animate-pulse" />
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (error || !item) {
    return (
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-neutral-200 rounded-2xl p-8">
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
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-4 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-50 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to browse
          </Link>
        </div>
      </main>
    );
  }

  const aiProcessing =
    item.embeddingStatus === 'pending' || item.embeddingStatus === 'processing';

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-neutral-600 hover:text-neutral-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to browse
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPoster(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-1.5 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-100 transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            Share / Print Poster
          </button>

          {user && !isOwner && (
            <button
              type="button"
              onClick={() => setShowReport(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 transition-colors"
            >
              <Flag className="w-3.5 h-3.5" aria-hidden="true" />
              Report
            </button>
          )}
        </div>
      </div>

      {aiProcessing && (
        <div
          role="status"
          className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-4 py-1.5 text-[0.8125rem] font-medium text-blue-900"
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          <span>Analyzing photo &amp; finding matches…</span>
          <span className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.05em] text-blue-800 border-l border-blue-200 pl-2">
            {item.embeddingStatus}
          </span>
        </div>
      )}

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
            <span className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 font-mono-tabular text-[0.7rem] font-medium text-neutral-600">
              {CATEGORY_LABELS[item.category] || item.category}
            </span>
          </div>

          <h1 className="text-[1.75rem] font-bold tracking-[-0.03em] leading-tight text-neutral-900">
            {item.title}
          </h1>

          <p className="text-[0.9375rem] text-neutral-700 whitespace-pre-wrap">
            {item.description}
          </p>

          <dl className="pt-4 border-t border-neutral-200 grid grid-cols-1 sm:grid-cols-2 gap-4 text-[0.8125rem]">
            <div>
              <dt className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
                Location
              </dt>
              <dd className="mt-1 font-mono-tabular text-neutral-900 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 shrink-0 text-neutral-500" aria-hidden="true" />
                <span>
                  {item.location}
                  {item.zoneId ? ` (${getZoneLabel(item.zoneId)})` : ''}
                </span>
              </dd>
            </div>
            <div>
              <dt className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
                Posted
              </dt>
              <dd className="mt-1 font-mono-tabular text-neutral-900">
                {formatShortDate(item.createdAt)}
              </dd>
            </div>
            <div>
              <dt className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
                Reported by
              </dt>
              <dd className="mt-1 text-neutral-900 font-medium">
                {item.user?.name || 'Campus member'}
              </dd>
            </div>
            <div>
              <dt className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
                Reference ID
              </dt>
              <dd className="mt-1 font-mono-tabular text-neutral-700 uppercase">
                {String(item.id || '').slice(0, 8)}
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

                {item.status === 'open' && (
                  <button
                    type="button"
                    disabled={busyAction !== ''}
                    onClick={openEditModal}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-100 disabled:opacity-60 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    Edit post
                  </button>
                )}

                {!confirmDelete && (
                  <button
                    type="button"
                    disabled={busyAction !== ''}
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-[0.8125rem] font-medium text-neutral-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 disabled:opacity-60 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    Delete post
                  </button>
                )}
              </div>

              {confirmDelete && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 space-y-2.5">
                  <p className="text-[0.8125rem] text-rose-900">
                    Delete this post permanently? This also removes any uploaded photo and matches.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction === 'delete'}
                      onClick={handleDelete}
                      className="rounded-xl bg-rose-700 text-white px-3.5 py-1.5 text-[0.8125rem] font-medium hover:bg-rose-800 disabled:opacity-60 transition-colors"
                    >
                      {busyAction === 'delete' ? 'Deleting...' : 'Confirm delete'}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === 'delete'}
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-xl border border-neutral-300 bg-white px-3.5 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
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
              itemStatus={item.status}
              refreshKey={refreshKey}
              onReviewed={async () => {
                await loadItem(undefined, { silent: true });
                setRefreshKey((prev) => prev + 1);
              }}
            />
          )}

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[1.25rem] font-semibold tracking-[-0.02em] text-neutral-900">
                AI matches for this item
              </h2>
              <span className="rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 font-mono-tabular text-[0.75rem] font-semibold text-neutral-700">
                {matches.length}
              </span>
            </div>
            {matches.length === 0 ? (
              <div className="bg-white border border-neutral-200 rounded-2xl p-6 text-[0.875rem] text-neutral-600">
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
        <div className="space-y-4">
          {item.type === 'found' && user && myClaim?.status === 'approved' ? (
            <>
              <ContactRevealCard
                claimStatus="approved"
                contact={myClaim.item?.user}
                label="Claim approved — finder contact unlocked"
              />
              <HandoffPanel
                role="claimant"
                itemId={item.id}
                handoffCode={myClaim.handoffCode}
                verified={item.status === 'resolved' || Boolean(myClaim.handoffVerifiedAt)}
              />
            </>
          ) : item.status !== 'open' ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-4 text-[0.9375rem] text-blue-900">
              This item is currently marked{' '}
              <strong className="uppercase font-mono-tabular">{item.status}</strong> and is no
              longer accepting new claims.
            </div>
          ) : item.type === 'found' ? (
            user ? (
              claimsLoading ? (
                <p className="font-mono-tabular text-[0.8125rem] text-neutral-600">
                  Checking your claim status...
                </p>
              ) : myClaim?.status === 'needs_info' ? (
                <section className="bg-white border border-amber-300 rounded-2xl shadow-sm p-5 sm:p-6 space-y-4">
                  <div className="flex items-start gap-2.5">
                    <MessageSquare className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <h2 className="text-[1.125rem] font-semibold text-neutral-900">
                        Finder asked 1 follow-up question
                      </h2>
                      <p className="text-[0.875rem] text-neutral-600 mt-1">
                        Reply once below. Contact emails stay hidden until approved.
                      </p>
                    </div>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-[0.9375rem] text-amber-900 font-medium">
                    {myClaim.clarificationQuestion}
                  </div>
                  <form onSubmit={handleReplyClarification} className="space-y-3">
                    <textarea
                      rows={3}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write your clarification answer..."
                      className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:border-accent"
                    />
                    <button
                      type="submit"
                      disabled={busyAction === 'reply'}
                      className="rounded-xl bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover disabled:opacity-60 transition-colors"
                    >
                      {busyAction === 'reply' ? 'Sending...' : 'Send reply'}
                    </button>
                  </form>
                </section>
              ) : myClaim?.status === 'pending' ? (
                <section className="bg-white border border-amber-200 rounded-2xl shadow-sm p-5 sm:p-6 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <h2 className="text-[1.125rem] font-semibold text-neutral-900">
                        Claim Pending Review
                      </h2>
                      <p className="text-[0.875rem] text-neutral-600 mt-1">
                        Your verification answer has been submitted to the finder. Contact details
                        will unlock once approved.
                      </p>
                    </div>
                  </div>
                  <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4">
                    <p className="text-[0.75rem] font-mono-tabular text-neutral-600 mb-1">
                      Your submitted answer
                    </p>
                    <p className="text-[0.9375rem] text-neutral-900">{myClaim.answer}</p>
                  </div>
                  {myClaim.clarificationAnswer && (
                    <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4">
                      <p className="text-[0.75rem] font-mono-tabular text-neutral-600 mb-1">
                        Your follow-up reply
                      </p>
                      <p className="text-[0.9375rem] text-neutral-900">
                        {myClaim.clarificationAnswer}
                      </p>
                    </div>
                  )}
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
                        Your previous claim attempt was rejected. You may submit another
                        verification answer if you have additional details.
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
              <div className="bg-white border border-neutral-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
                  className="inline-flex items-center justify-center rounded-xl bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover transition-colors whitespace-nowrap"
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

      {timeline.length > 0 && (
        <section
          aria-label="Chain of custody timeline"
          className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-neutral-200">
            <h2 className="text-[1.125rem] font-semibold tracking-[-0.015em] text-neutral-900">
              Chain-of-custody timeline
            </h2>
            <span className="rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 font-mono-tabular text-[0.75rem] font-semibold text-neutral-700">
              {timeline.length} {timeline.length === 1 ? 'event' : 'events'}
            </span>
          </div>
          <ol className="relative border-l border-neutral-200 ml-2 space-y-4">
            {timeline.map((evt) => (
              <li key={evt.id} className="pl-5 relative">
                <span
                  className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-accent border-2 border-white dark:border-[#14171d]"
                  aria-hidden="true"
                />
                <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-4">
                  <p className="text-[0.875rem] font-medium text-neutral-900">
                    {EVENT_LABELS[evt.eventType] || evt.eventType}
                  </p>
                  <p className="font-mono-tabular text-[0.75rem] text-neutral-500 shrink-0">
                    {formatShortDate(evt.createdAt)}
                  </p>
                </div>
                {evt.actor?.name && (
                  <p className="font-mono-tabular text-[0.7rem] text-neutral-500 mt-0.5">
                    by {evt.actor.name}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {showPoster && <PosterModal item={item} onClose={() => setShowPoster(false)} />}

      {showEdit && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-item-title"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h2 id="edit-item-title" className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-neutral-900">
                Edit post
              </h2>
              <button
                type="button"
                onClick={() => setShowEdit(false)}
                aria-label="Close edit dialog"
                className="p-1.5 rounded-lg text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 sm:p-6 space-y-3">
              <div>
                <label htmlFor="edit-title" className="block text-[0.75rem] font-medium text-neutral-700 mb-1">
                  Title
                </label>
                <input
                  id="edit-title"
                  type="text"
                  required
                  value={editForm.title}
                  onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Title"
                  className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-category" className="block text-[0.75rem] font-medium text-neutral-700 mb-1">
                    Category
                  </label>
                  <select
                    id="edit-category"
                    value={editForm.category}
                    onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-[0.875rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-zone" className="block text-[0.75rem] font-medium text-neutral-700 mb-1">
                    Campus zone
                  </label>
                  <select
                    id="edit-zone"
                    value={editForm.zoneId}
                    onChange={(e) => setEditForm((p) => ({ ...p, zoneId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-[0.875rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
                  >
                    <option value="">Auto-detect zone</option>
                    {CAMPUS_ZONES.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="edit-location" className="block text-[0.75rem] font-medium text-neutral-700 mb-1">
                  Location
                </label>
                <input
                  id="edit-location"
                  type="text"
                  required
                  value={editForm.location}
                  onChange={(e) => setEditForm((p) => ({ ...p, location: e.target.value }))}
                  placeholder="Location"
                  className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
                />
              </div>
              <div>
                <label htmlFor="edit-description" className="block text-[0.75rem] font-medium text-neutral-700 mb-1">
                  Description
                </label>
                <textarea
                  id="edit-description"
                  rows={3}
                  required
                  value={editForm.description}
                  onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Description"
                  className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
                />
              </div>
              {item.type === 'found' && (
                <div>
                  <label htmlFor="edit-question" className="block text-[0.75rem] font-medium text-neutral-700 mb-1">
                    Verification question
                  </label>
                  <input
                    id="edit-question"
                    type="text"
                    value={editForm.verificationQuestion}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, verificationQuestion: e.target.value }))
                    }
                    placeholder="Verification question"
                    className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-[0.875rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
                  />
                </div>
              )}
            </div>
            <div className="px-5 py-4 border-t border-neutral-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEdit(false)}
                className="rounded-xl border border-neutral-300 bg-white px-4 py-2 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === 'edit'}
                className="rounded-xl bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover disabled:opacity-60 transition-colors"
              >
                {busyAction === 'edit' ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {showReport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-item-title"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleReportSubmit}
            className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h2 id="report-item-title" className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-neutral-900">
                Report post
              </h2>
              <button
                type="button"
                onClick={() => setShowReport(false)}
                aria-label="Close report dialog"
                className="p-1.5 rounded-lg text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 sm:p-6 space-y-3">
              <div>
                <label htmlFor="report-reason" className="block text-[0.75rem] font-medium text-neutral-700 mb-1">
                  Reason
                </label>
                <select
                  id="report-reason"
                  aria-label="Report reason"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-[0.875rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
                >
                  {REPORT_REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="report-notes" className="block text-[0.75rem] font-medium text-neutral-700 mb-1">
                  Details (optional)
                </label>
                <textarea
                  id="report-notes"
                  rows={3}
                  value={reportNotes}
                  onChange={(e) => setReportNotes(e.target.value)}
                  placeholder="Optional details for moderators..."
                  className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-[0.875rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
                />
              </div>
            </div>
            <div className="px-5 py-4 border-t border-neutral-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReport(false)}
                className="rounded-xl border border-neutral-300 bg-white px-4 py-2 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === 'report'}
                className="rounded-xl bg-rose-700 text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-rose-800 disabled:opacity-60 transition-colors"
              >
                {busyAction === 'report' ? 'Submitting...' : 'Submit report'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, MessageSquare } from 'lucide-react';
import { claimsApi } from '../lib/api.js';
import { formatShortDate } from '../lib/constants.js';
import { ContactRevealCard } from './ContactRevealCard.jsx';
import { HandoffPanel } from './HandoffPanel.jsx';
import { StatusBadge } from './StatusBadge.jsx';
import { useToast } from './ToastProvider.jsx';

export function OwnerClaimsPanel({ itemId, itemStatus = 'open', refreshKey = 0, onReviewed }) {
  const toast = useToast();
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmApproveId, setConfirmApproveId] = useState(null);
  const [confirmRejectId, setConfirmRejectId] = useState(null);
  const [clarifyingId, setClarifyingId] = useState(null);
  const [clarifyText, setClarifyText] = useState('');
  const [busyClaimId, setBusyClaimId] = useState(null);

  const loadClaims = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const data = await claimsApi.listForItem(itemId, signal);
        setClaims(data?.claims || []);
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Unable to load incoming claims.');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [itemId]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadClaims(controller.signal);
    return () => controller.abort();
  }, [loadClaims, refreshKey]);

  async function handleReview(claimId, status) {
    setBusyClaimId(claimId);
    setError('');
    try {
      await claimsApi.review(claimId, status);
      setConfirmApproveId(null);
      setConfirmRejectId(null);
      toast.success(
        status === 'approved'
          ? 'Claim approved. Contact emails unlocked for both parties.'
          : 'Claim rejected.'
      );
      await loadClaims();
      await onReviewed?.();
    } catch (err) {
      setError(err?.message || 'Unable to update claim.');
    } finally {
      setBusyClaimId(null);
    }
  }

  async function handleClarifySubmit(claimId) {
    const trimmed = clarifyText.trim();
    if (trimmed.length < 5 || trimmed.length > 200) {
      setError('Follow-up question must be between 5 and 200 characters.');
      return;
    }
    setBusyClaimId(claimId);
    setError('');
    try {
      await claimsApi.clarify(claimId, trimmed);
      setClarifyingId(null);
      setClarifyText('');
      toast.info('Follow-up question sent.');
      await loadClaims();
    } catch (err) {
      setError(err?.message || 'Unable to send follow-up question.');
    } finally {
      setBusyClaimId(null);
    }
  }

  const approvedClaim = claims.find((c) => c.status === 'approved');

  return (
    <section className="space-y-4">
      {approvedClaim && (itemStatus === 'claimed' || itemStatus === 'resolved') && (
        <HandoffPanel
          role="finder"
          itemId={itemId}
          verified={itemStatus === 'resolved' || Boolean(approvedClaim.handoffVerifiedAt)}
          onVerified={async () => {
            await loadClaims();
            await onReviewed?.();
          }}
        />
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-neutral-200">
          <h3 className="text-base font-bold tracking-tight text-neutral-900">
            Incoming Claim Review
          </h3>
          <span className="rounded-md border border-neutral-200 bg-neutral-100 px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-neutral-700">
            {claims.length}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <p className="font-mono-tabular text-xs text-neutral-600 py-2">
            Loading claims...
          </p>
        ) : claims.length === 0 ? (
          <p className="text-sm text-neutral-600 py-2">
            No claims submitted yet. You will be notified when someone answers your verification
            question.
          </p>
        ) : (
          <ul className="space-y-3">
            {claims.map((claim) => (
              <li
                key={claim.id}
                className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-neutral-900">
                      {claim.claimant?.name || 'Community member'}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-neutral-500 mt-0.5">
                      Submitted {formatShortDate(claim.createdAt)}
                    </p>
                  </div>
                  <StatusBadge value={claim.status} />
                </div>

                <div className="rounded-xl bg-white border border-neutral-200 px-3.5 py-2.5 space-y-1">
                  <p className="font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.06em] text-neutral-500">
                    Verification answer
                  </p>
                  <p className="text-sm text-neutral-800 whitespace-pre-wrap">
                    {claim.answer}
                  </p>
                </div>

                {claim.clarificationQuestion && (
                  <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 font-mono-tabular text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                        Needs info
                      </span>
                      <p className="font-semibold text-neutral-900">
                        {claim.clarificationQuestion}
                      </p>
                    </div>
                    {claim.clarificationAnswer ? (
                      <p className="text-neutral-800 pt-0.5">
                        Reply: {claim.clarificationAnswer}
                      </p>
                    ) : (
                      <p className="font-mono-tabular text-[11px] text-amber-800 dark:text-amber-300">
                        Waiting for claimant reply…
                      </p>
                    )}
                  </div>
                )}

                <ContactRevealCard
                  claimStatus={claim.status}
                  contact={claim.claimant}
                  label="Claimant email unlocked"
                  role="finder"
                />

                {claim.status === 'pending' && (
                  <div className="space-y-2.5 pt-1">
                    {confirmApproveId === claim.id ? (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-3">
                        <p className="text-xs sm:text-[0.8125rem] text-neutral-800">
                          Approving this claim will share your email with this claimant so you can
                          arrange a safe public meetup, issue them a 6-digit handoff PIN, and reject
                          other pending claims.
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyClaimId === claim.id}
                            onClick={() => handleReview(claim.id, 'approved')}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 transition-colors"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            {busyClaimId === claim.id ? 'Approving...' : 'Confirm approve'}
                          </button>
                          <button
                            type="button"
                            disabled={busyClaimId === claim.id}
                            onClick={() => setConfirmApproveId(null)}
                            className="rounded-xl border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : confirmRejectId === claim.id ? (
                      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 space-y-3">
                        <p className="text-xs sm:text-[0.8125rem] text-neutral-800">
                          Reject this claim? Contact details will stay hidden and the claimant will
                          be notified that their claim was rejected.
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyClaimId === claim.id}
                            onClick={() => handleReview(claim.id, 'rejected')}
                            className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 transition-colors"
                          >
                            {busyClaimId === claim.id ? 'Rejecting...' : 'Confirm reject'}
                          </button>
                          <button
                            type="button"
                            disabled={busyClaimId === claim.id}
                            onClick={() => setConfirmRejectId(null)}
                            className="rounded-xl border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : clarifyingId === claim.id ? (
                      <div className="rounded-xl border border-neutral-200 bg-white p-3.5 space-y-2.5">
                        <label
                          htmlFor={`clarify-${claim.id}`}
                          className="block text-xs font-semibold text-neutral-800"
                        >
                          Ask 1 follow-up question (emails stay hidden)
                        </label>
                        <input
                          id={`clarify-${claim.id}`}
                          type="text"
                          value={clarifyText}
                          onChange={(e) => setClarifyText(e.target.value)}
                          placeholder="e.g., What color is the inside tag?"
                          className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyClaimId === claim.id}
                            onClick={() => handleClarifySubmit(claim.id)}
                            className="rounded-xl bg-accent hover:bg-accent-hover text-white px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 transition-colors"
                          >
                            {busyClaimId === claim.id ? 'Sending...' : 'Send question'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setClarifyingId(null);
                              setClarifyText('');
                            }}
                            className="rounded-xl border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() => {
                            setConfirmRejectId(null);
                            setConfirmApproveId(claim.id);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Approve Claim
                        </button>
                        {!claim.clarificationQuestion && (
                          <button
                            type="button"
                            disabled={busyClaimId === claim.id}
                            onClick={() => {
                              setConfirmRejectId(null);
                              setClarifyingId(claim.id);
                              setClarifyText('');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-60 transition-colors"
                          >
                            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                            Ask 1 Follow-Up
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() => {
                            setConfirmApproveId(null);
                            setClarifyingId(null);
                            setConfirmRejectId(claim.id);
                          }}
                          className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-white px-3.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 disabled:opacity-60 transition-colors"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

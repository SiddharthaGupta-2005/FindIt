import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, MessageSquare } from 'lucide-react';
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
      toast.info('Blind clarification question sent.');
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

      <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-neutral-200">
          <h2 className="text-[1.125rem] font-semibold tracking-[-0.015em] text-neutral-900">
            Incoming claims
          </h2>
          <span className="rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 font-mono-tabular text-[0.75rem] font-semibold text-neutral-700">
            {claims.length}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[0.8125rem] text-rose-800"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <p className="mt-4 font-mono-tabular text-[0.8125rem] text-neutral-600">
            Loading claims...
          </p>
        ) : claims.length === 0 ? (
          <p className="mt-4 text-[0.875rem] text-neutral-600">
            No claims submitted yet. You will be notified when someone answers your verification
            question.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 mt-1">
            {claims.map((claim) => (
              <li key={claim.id} className="py-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[0.9375rem] font-semibold text-neutral-900">
                      {claim.claimant?.name || 'Campus member'}
                    </p>
                    <p className="font-mono-tabular text-[0.75rem] text-neutral-500 mt-0.5">
                      Submitted {formatShortDate(claim.createdAt)}
                    </p>
                  </div>
                  <StatusBadge value={claim.status} />
                </div>

                <div className="rounded-r-xl bg-neutral-50 border border-neutral-200 border-l-2 border-l-neutral-400 px-3.5 py-2.5 space-y-1">
                  <p className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
                    Verification answer
                  </p>
                  <p className="text-[0.875rem] text-neutral-800 whitespace-pre-wrap">
                    {claim.answer}
                  </p>
                </div>

                {claim.clarificationQuestion && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-1.5 text-[0.8125rem]">
                    <p className="font-semibold text-amber-900">
                      Follow-up question: {claim.clarificationQuestion}
                    </p>
                    {claim.clarificationAnswer ? (
                      <p className="text-neutral-800">
                        Reply: {claim.clarificationAnswer}
                      </p>
                    ) : (
                      <p className="font-mono-tabular text-[0.75rem] text-amber-800">
                        Waiting for claimant reply…
                      </p>
                    )}
                  </div>
                )}

                <ContactRevealCard
                  claimStatus={claim.status}
                  contact={claim.claimant}
                  label="Claimant email unlocked"
                />

                {claim.status === 'pending' && (
                  <div className="space-y-2.5">
                    {confirmApproveId === claim.id ? (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-3">
                        <p className="text-[0.8125rem] text-amber-900">
                          Approving this claim will share your campus email with this claimant,
                          issue them a 6-digit handoff PIN, and reject other pending claims.
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyClaimId === claim.id}
                            onClick={() => handleReview(claim.id, 'approved')}
                            className="rounded-xl bg-emerald-800 text-white px-3.5 py-1.5 text-[0.8125rem] font-medium hover:bg-emerald-900 disabled:opacity-60 transition-colors"
                          >
                            {busyClaimId === claim.id ? 'Approving...' : 'Confirm approve'}
                          </button>
                          <button
                            type="button"
                            disabled={busyClaimId === claim.id}
                            onClick={() => setConfirmApproveId(null)}
                            className="rounded-xl border border-neutral-300 bg-white px-3.5 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : clarifyingId === claim.id ? (
                      <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 space-y-2.5">
                        <label
                          htmlFor={`clarify-${claim.id}`}
                          className="block text-[0.8125rem] font-medium text-neutral-800"
                        >
                          Ask 1 blind follow-up question (emails stay hidden)
                        </label>
                        <input
                          id={`clarify-${claim.id}`}
                          type="text"
                          value={clarifyText}
                          onChange={(e) => setClarifyText(e.target.value)}
                          placeholder="e.g., What color is the inside tag?"
                          className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-[0.875rem] text-neutral-900 focus:border-accent"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyClaimId === claim.id}
                            onClick={() => handleClarifySubmit(claim.id)}
                            className="rounded-xl bg-accent text-white px-3.5 py-1.5 text-[0.8125rem] font-medium hover:bg-accent-hover disabled:opacity-60 transition-colors"
                          >
                            {busyClaimId === claim.id ? 'Sending...' : 'Send question'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setClarifyingId(null);
                              setClarifyText('');
                            }}
                            className="rounded-xl border border-neutral-300 bg-white px-3.5 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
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
                          onClick={() => setConfirmApproveId(claim.id)}
                          className="rounded-xl bg-emerald-800 text-white px-3.5 py-1.5 text-[0.8125rem] font-medium hover:bg-emerald-900 disabled:opacity-60 transition-colors"
                        >
                          Approve
                        </button>
                        {!claim.clarificationQuestion && (
                          <button
                            type="button"
                            disabled={busyClaimId === claim.id}
                            onClick={() => {
                              setClarifyingId(claim.id);
                              setClarifyText('');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-60 transition-colors"
                          >
                            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                            Ask 1 Follow-Up Question
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() => handleReview(claim.id, 'rejected')}
                          className="rounded-xl border border-neutral-300 bg-white px-3.5 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 disabled:opacity-60 transition-colors"
                        >
                          {busyClaimId === claim.id ? 'Rejecting...' : 'Reject'}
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

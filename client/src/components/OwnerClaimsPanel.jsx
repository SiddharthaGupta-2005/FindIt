import { useCallback, useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { claimsApi } from '../lib/api.js';
import { formatShortDate } from '../lib/constants.js';
import { ContactRevealCard } from './ContactRevealCard.jsx';
import { StatusBadge } from './StatusBadge.jsx';
import { useToast } from './ToastProvider.jsx';

export function OwnerClaimsPanel({ itemId, refreshKey = 0, onReviewed }) {
  const toast = useToast();
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmApproveId, setConfirmApproveId] = useState(null);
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

  return (
    <section className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2 pb-4 border-b border-neutral-200">
        <h2 className="text-[1.125rem] font-semibold text-neutral-900">
          Incoming claims
        </h2>
        <span className="font-mono-tabular text-[0.8125rem] text-neutral-600">
          {claims.length}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[0.8125rem] text-rose-800"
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
          No claims submitted yet. You will be notified by email when someone answers your
          verification question.
        </p>
      ) : (
        <ul className="divide-y divide-neutral-200 mt-2">
          {claims.map((claim) => (
            <li key={claim.id} className="py-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[0.9375rem] font-medium text-neutral-900">
                    {claim.claimant?.name || 'Campus member'}
                  </p>
                  <p className="font-mono-tabular text-[0.75rem] text-neutral-500 mt-0.5">
                    Submitted {formatShortDate(claim.createdAt)}
                  </p>
                </div>
                <StatusBadge value={claim.status} />
              </div>

              <div className="bg-neutral-50 border-l-2 border-neutral-300 pl-3.5 py-2 pr-3">
                <p className="text-[0.875rem] text-neutral-800 whitespace-pre-wrap">
                  {claim.answer}
                </p>
              </div>

              <ContactRevealCard
                claimStatus={claim.status}
                contact={claim.claimant}
                label="Claimant email unlocked"
              />

              {claim.status === 'pending' && (
                <div>
                  {confirmApproveId === claim.id ? (
                    <div className="border border-amber-300 bg-amber-50 p-3.5 space-y-3">
                      <p className="text-[0.8125rem] text-amber-900">
                        Approving this claim will share your campus email with this claimant and
                        auto-reject other pending claims.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() => handleReview(claim.id, 'approved')}
                          className="bg-emerald-800 text-white px-3.5 py-1.5 text-[0.8125rem] font-medium hover:bg-emerald-900 disabled:opacity-60 transition-colors"
                        >
                          {busyClaimId === claim.id ? 'Approving...' : 'Confirm approve'}
                        </button>
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() => setConfirmApproveId(null)}
                          className="border border-neutral-300 bg-white px-3.5 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyClaimId === claim.id}
                        onClick={() => setConfirmApproveId(claim.id)}
                        className="bg-emerald-800 text-white px-3.5 py-1.5 text-[0.8125rem] font-medium hover:bg-emerald-900 disabled:opacity-60 transition-colors"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyClaimId === claim.id}
                        onClick={() => handleReview(claim.id, 'rejected')}
                        className="border border-neutral-300 bg-white px-3.5 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 disabled:opacity-60 transition-colors"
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
    </section>
  );
}

import { useState } from 'react';
import { AlertCircle, CheckCircle2, Lock } from 'lucide-react';
import { claimsApi } from '../lib/api.js';
import { useToast } from './ToastProvider.jsx';

export function ClaimForm({ item, onSubmitted }) {
  const toast = useToast();
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = answer.trim();
    if (trimmed.length < 2 || trimmed.length > 500) {
      setError('Please enter an answer between 2 and 500 characters.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const data = await claimsApi.create(item.id, trimmed);
      setSubmitted(true);
      setAnswer('');
      toast.success('Claim submitted. The finder will review your answer.');
      onSubmitted?.(data.claim);
    } catch (err) {
      if (err?.status === 409) {
        setError(err.message || 'You have already claimed this item or it is no longer open.');
      } else if (err?.status === 429) {
        setError('Too many claim attempts. Please wait a bit before trying again.');
      } else {
        setError(err?.message || 'Unable to submit claim right now.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-5 flex items-start gap-3">
        <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <h3 className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
            Claim submitted
          </h3>
          <p className="mt-1 text-xs sm:text-[0.8125rem] text-neutral-600">
            Your verification answer has been sent to the finder. Check your dashboard to track
            approval and unlock contact details.
          </p>
        </div>
      </div>
    );
  }

  return (
    <section className="bg-neutral-50 border border-neutral-200 rounded-2xl p-5 space-y-4">
      <div className="flex items-start gap-2.5">
        <Lock className="w-4 h-4 text-accent mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <h3 className="text-base font-bold tracking-tight text-neutral-900">
            Claim this item
          </h3>
          <p className="text-xs sm:text-[0.8125rem] text-neutral-600 mt-0.5">
            Answer the finder's verification question. Contact emails stay hidden until your
            claim is approved.
          </p>
        </div>
      </div>

      <div className="bg-accent-subtle border border-blue-200 dark:border-blue-500/25 rounded-xl p-4 space-y-1">
        <p className="font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.08em] text-accent">
          Verification question
        </p>
        <p className="text-sm font-semibold text-neutral-900">
          {item.verificationQuestion}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor="claim-answer"
              className="block text-xs font-semibold text-neutral-800"
            >
              Your answer
            </label>
            <span className="font-mono-tabular text-[11px] text-neutral-500">
              {answer.trim().length}/500
            </span>
          </div>
          <textarea
            id="claim-answer"
            rows={3}
            value={answer}
            disabled={submitting}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Provide a specific detail only the owner would know..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 resize-y transition-colors"
          />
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

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center rounded-xl bg-accent hover:bg-accent-hover text-white px-4 py-2 text-xs sm:text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
        >
          {submitting ? 'Submitting claim...' : 'Submit claim'}
        </button>
      </form>
    </section>
  );
}

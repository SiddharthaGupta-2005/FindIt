import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, RefreshCw, ShieldAlert } from 'lucide-react';
import { adminApi } from '../lib/api.js';
import { formatShortDate } from '../lib/constants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function AdminPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [metrics, setMetrics] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const loadAll = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const [m, j, r] = await Promise.all([
        adminApi.metrics(signal),
        adminApi.jobs(signal),
        adminApi.reports(signal),
      ]);
      setMetrics(m);
      setJobs(j?.jobs || []);
      setReports(r?.reports || []);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setError(err?.message || 'Unable to load admin operations data.');
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (user?.role !== 'admin') {
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    loadAll(controller.signal);
    return () => controller.abort();
  }, [user, loadAll]);

  async function handleRetryJob(jobId) {
    setBusyId(jobId);
    try {
      await adminApi.retryJob(jobId);
      toast.success('Job queued for retry.');
      await loadAll();
    } catch (err) {
      toast.error(err?.message || 'Unable to retry job.');
    } finally {
      setBusyId('');
    }
  }

  async function handleReportAction(reportId, action) {
    setBusyId(reportId);
    try {
      await adminApi.resolveReport(reportId, action);
      toast.success(`Report action applied: ${action.replaceAll('_', ' ')}`);
      await loadAll();
    } catch (err) {
      toast.error(err?.message || 'Unable to apply report action.');
    } finally {
      setBusyId('');
    }
  }

  if (user?.role !== 'admin') {
    return (
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-neutral-200 rounded-2xl p-8 text-center space-y-2">
          <ShieldAlert className="w-8 h-8 text-rose-700 mx-auto" aria-hidden="true" />
          <h1 className="text-[1.25rem] font-semibold text-neutral-900">
            Admin access required
          </h1>
          <p className="text-[0.875rem] text-neutral-600">
            This console is restricted to campus administrators.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-neutral-200">
        <div>
          <h1 className="text-[2rem] font-bold tracking-[-0.03em] text-neutral-900">
            Admin operations
          </h1>
          <p className="mt-1 text-[0.9375rem] text-neutral-600">
            Monitor memory headroom, dead-letter jobs, moderation reports, and match feedback.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-100 transition-colors self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Refresh
        </button>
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
        <p className="font-mono-tabular text-[0.8125rem] text-neutral-600">
          Loading operations telemetry...
        </p>
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-neutral-200 rounded-2xl p-4">
              <p className="text-[0.75rem] text-neutral-500">Server RSS / Heap</p>
              <p className="mt-1 font-mono-tabular text-[1.25rem] font-bold text-neutral-900">
                {metrics?.memory?.rssMb ?? 0} / {metrics?.memory?.heapUsedMb ?? 0} MB
              </p>
            </div>
            <div className="bg-white border border-neutral-200 rounded-2xl p-4">
              <p className="text-[0.75rem] text-neutral-500">Items (Open / Resolved)</p>
              <p className="mt-1 font-mono-tabular text-[1.25rem] font-bold text-neutral-900">
                {metrics?.itemsByStatus?.open ?? 0} / {metrics?.itemsByStatus?.resolved ?? 0}
              </p>
            </div>
            <div className="bg-white border border-neutral-200 rounded-2xl p-4">
              <p className="text-[0.75rem] text-neutral-500">Queue (Pending / Dead)</p>
              <p className="mt-1 font-mono-tabular text-[1.25rem] font-bold text-neutral-900">
                {metrics?.jobsByStatus?.pending ?? 0} / {metrics?.jobsByStatus?.dead ?? 0}
              </p>
            </div>
            <div className="bg-white border border-neutral-200 rounded-2xl p-4">
              <p className="text-[0.75rem] text-neutral-500">Abuse Reports</p>
              <p className="mt-1 font-mono-tabular text-[1.25rem] font-bold text-neutral-900">
                {reports.length}
              </p>
            </div>
          </section>

          <section className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 space-y-4">
            <h2 className="text-[1.125rem] font-semibold text-neutral-900">
              Match dismissal feedback
            </h2>
            {Object.keys(metrics?.feedbackByReason || {}).length === 0 ? (
              <p className="text-[0.875rem] text-neutral-600">No dismissal feedback yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {Object.entries(metrics.feedbackByReason).map(([reason, count]) => (
                  <span
                    key={reason}
                    className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-1.5 font-mono-tabular text-[0.8125rem] text-neutral-800"
                  >
                    <span>{reason.replaceAll('_', ' ')}</span>
                    <strong>{count}</strong>
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 space-y-4">
            <h2 className="text-[1.125rem] font-semibold text-neutral-900">
              Failed &amp; dead-letter jobs
            </h2>
            {jobs.length === 0 ? (
              <p className="text-[0.875rem] text-neutral-600">Queue is healthy — zero dead jobs.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[0.8125rem]">
                  <thead className="border-b border-neutral-200 text-neutral-500">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Type</th>
                      <th className="py-2 pr-4 font-medium">Status</th>
                      <th className="py-2 pr-4 font-medium">Attempts</th>
                      <th className="py-2 pr-4 font-medium">Error</th>
                      <th className="py-2 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {jobs.map((job) => (
                      <tr key={job.id}>
                        <td className="py-3 pr-4 font-mono-tabular text-neutral-900">
                          {job.type}
                        </td>
                        <td className="py-3 pr-4">
                          <StatusBadge value={job.status} />
                        </td>
                        <td className="py-3 pr-4 font-mono-tabular text-neutral-700">
                          {job.attempts}/{job.maxAttempts}
                        </td>
                        <td className="py-3 pr-4 text-neutral-600 max-w-xs truncate">
                          {job.lastError || '—'}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            disabled={busyId === job.id}
                            onClick={() => handleRetryJob(job.id)}
                            className="rounded-xl bg-accent text-white px-3 py-1.5 text-[0.75rem] font-medium hover:bg-accent-hover disabled:opacity-60"
                          >
                            Retry
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 space-y-4">
            <h2 className="text-[1.125rem] font-semibold text-neutral-900">
              Abuse &amp; moderation reports
            </h2>
            {reports.length === 0 ? (
              <p className="text-[0.875rem] text-neutral-600">No reports to review.</p>
            ) : (
              <ul className="divide-y divide-neutral-200">
                {reports.map((report) => (
                  <li
                    key={report.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-[0.9375rem] font-semibold text-neutral-900 truncate">
                        {report.item?.title || report.itemId}
                      </p>
                      <p className="text-[0.8125rem] text-neutral-600">
                        Reason: <strong>{report.reason.replaceAll('_', ' ')}</strong>
                        {report.notes ? ` · "${report.notes}"` : ''}
                      </p>
                      <p className="font-mono-tabular text-[0.7rem] text-neutral-500">
                        Status: {report.status} · Quarantined:{' '}
                        {report.item?.quarantined ? 'Yes' : 'No'} ·{' '}
                        {formatShortDate(report.createdAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === report.id}
                        onClick={() => handleReportAction(report.id, 'dismiss')}
                        className="rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-[0.75rem] font-medium text-neutral-700 hover:bg-neutral-50"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        disabled={busyId === report.id}
                        onClick={() => handleReportAction(report.id, 'quarantine_item')}
                        className="rounded-xl bg-rose-700 text-white px-3 py-1.5 text-[0.75rem] font-medium hover:bg-rose-800"
                      >
                        Quarantine Item
                      </button>
                      <button
                        type="button"
                        disabled={busyId === report.id}
                        onClick={() => handleReportAction(report.id, 'restore_item')}
                        className="rounded-xl bg-emerald-800 text-white px-3 py-1.5 text-[0.75rem] font-medium hover:bg-emerald-900"
                      >
                        Restore
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}

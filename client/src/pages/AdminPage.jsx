import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertCircle, Cpu, Layers, RefreshCw, ShieldAlert } from 'lucide-react';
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
        <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-8 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-xl border border-rose-200 bg-rose-50 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-5 h-5 text-rose-800" aria-hidden="true" />
          </div>
          <h1 className="text-[1.25rem] font-semibold tracking-[-0.02em] text-neutral-900">
            Admin access required
          </h1>
          <p className="text-[0.875rem] text-neutral-600">
            This console is restricted to campus administrators.
          </p>
        </div>
      </main>
    );
  }

  const deadCount = metrics?.jobsByStatus?.dead ?? 0;
  const pendingJobs = metrics?.jobsByStatus?.pending ?? 0;
  const feedbackEntries = Object.entries(metrics?.feedbackByReason || {});
  const totalFeedback = feedbackEntries.reduce((sum, [, count]) => sum + Number(count || 0), 0);

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-neutral-200">
        <div>
          <p className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.08em] text-neutral-500">
            Operations console
          </p>
          <h1 className="mt-1 text-[2rem] font-bold tracking-[-0.03em] text-neutral-900">
            Admin operations
          </h1>
          <p className="mt-1 text-[0.9375rem] text-neutral-600">
            Monitor memory headroom, dead-letter jobs, moderation reports, and match feedback.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => loadAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-100 disabled:opacity-60 transition-colors self-start sm:self-auto"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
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
        <div className="space-y-6">
          <p className="font-mono-tabular text-[0.75rem] text-neutral-500">
            Loading operations telemetry...
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-hidden="true">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 space-y-3 animate-pulse"
              >
                <div className="h-3 w-28 rounded bg-neutral-200" />
                <div className="h-7 w-24 rounded bg-neutral-100" />
                <div className="h-3 w-20 rounded bg-neutral-100" />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
                  Server RSS / Heap
                </p>
                <Activity className="w-4 h-4 text-neutral-500 shrink-0" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono-tabular text-[1.375rem] font-bold tracking-[-0.02em] text-neutral-900">
                {metrics?.memory?.rssMb ?? 0} / {metrics?.memory?.heapUsedMb ?? 0}
              </p>
              <p className="mt-1 font-mono-tabular text-[0.75rem] text-neutral-500">
                MB allocated
              </p>
            </div>

            <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
                  Items Open / Resolved
                </p>
                <Layers className="w-4 h-4 text-neutral-500 shrink-0" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono-tabular text-[1.375rem] font-bold tracking-[-0.02em] text-neutral-900">
                {metrics?.itemsByStatus?.open ?? 0} / {metrics?.itemsByStatus?.resolved ?? 0}
              </p>
              <p className="mt-1 font-mono-tabular text-[0.75rem] text-neutral-500">
                Active vs closed
              </p>
            </div>

            <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
                  Queue Pending / Dead
                </p>
                <Cpu className="w-4 h-4 text-neutral-500 shrink-0" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono-tabular text-[1.375rem] font-bold tracking-[-0.02em] text-neutral-900">
                {pendingJobs} / {deadCount}
              </p>
              <p
                className={`mt-1 font-mono-tabular text-[0.75rem] ${
                  deadCount > 0 ? 'text-rose-800' : 'text-emerald-800'
                }`}
              >
                {deadCount > 0 ? 'Needs retry' : 'Queue healthy'}
              </p>
            </div>

            <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.06em] text-neutral-500">
                  Abuse Reports
                </p>
                <ShieldAlert className="w-4 h-4 text-neutral-500 shrink-0" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono-tabular text-[1.375rem] font-bold tracking-[-0.02em] text-neutral-900">
                {reports.length}
              </p>
              <p
                className={`mt-1 font-mono-tabular text-[0.75rem] ${
                  reports.length > 0 ? 'text-amber-800' : 'text-neutral-500'
                }`}
              >
                {reports.length > 0 ? 'Review queue' : 'All clear'}
              </p>
            </div>
          </section>

          <section className="bg-white border border-neutral-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-neutral-50 border-b border-neutral-200">
              <h2 className="text-[1rem] font-semibold tracking-[-0.01em] text-neutral-900">
                Match dismissal feedback
              </h2>
              <span className="inline-flex items-center rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 font-mono-tabular text-[0.7rem] font-medium text-neutral-600">
                {totalFeedback} total
              </span>
            </div>
            <div className="p-5">
              {feedbackEntries.length === 0 ? (
                <p className="text-[0.875rem] text-neutral-600">No dismissal feedback yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {feedbackEntries.map(([reason, count]) => (
                    <span
                      key={reason}
                      className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-neutral-50 pl-3 pr-1.5 py-1 font-mono-tabular text-[0.75rem] text-neutral-800"
                    >
                      <span className="capitalize">{reason.replaceAll('_', ' ')}</span>
                      <strong className="inline-flex items-center justify-center rounded-full border border-neutral-200 bg-white px-2 py-0.5 text-[0.7rem] font-semibold text-neutral-900">
                        {count}
                      </strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="bg-white border border-neutral-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-neutral-50 border-b border-neutral-200">
              <h2 className="text-[1rem] font-semibold tracking-[-0.01em] text-neutral-900">
                Failed &amp; dead-letter jobs
              </h2>
              <span className="inline-flex items-center rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 font-mono-tabular text-[0.7rem] font-medium text-neutral-600">
                {jobs.length}
              </span>
            </div>
            {jobs.length === 0 ? (
              <p className="p-5 text-[0.875rem] text-neutral-600">
                Queue is healthy — zero dead jobs.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[0.8125rem] border-collapse">
                  <thead className="bg-neutral-50 border-b border-neutral-200">
                    <tr>
                      <th className="py-2.5 px-5 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-neutral-500">
                        Type
                      </th>
                      <th className="py-2.5 px-4 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-neutral-500">
                        Status
                      </th>
                      <th className="py-2.5 px-4 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-neutral-500">
                        Attempts
                      </th>
                      <th className="py-2.5 px-4 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-neutral-500">
                        Error
                      </th>
                      <th className="py-2.5 px-5 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-neutral-500 text-right">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {jobs.map((job) => (
                      <tr key={job.id} className="hover:bg-neutral-50 transition-colors">
                        <td className="py-3 px-5 font-mono-tabular text-neutral-900 whitespace-nowrap">
                          {job.type}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusBadge value={job.status} />
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-neutral-700 whitespace-nowrap">
                          {job.attempts}/{job.maxAttempts}
                        </td>
                        <td className="py-3 px-4 text-neutral-600 max-w-xs truncate">
                          {job.lastError || '—'}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={busyId === job.id}
                            onClick={() => handleRetryJob(job.id)}
                            className="rounded-xl bg-accent text-white px-3 py-1.5 text-[0.75rem] font-medium hover:bg-accent-hover disabled:opacity-50 transition-colors"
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

          <section className="bg-white border border-neutral-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-neutral-50 border-b border-neutral-200">
              <h2 className="text-[1rem] font-semibold tracking-[-0.01em] text-neutral-900">
                Abuse &amp; moderation reports
              </h2>
              <span className="inline-flex items-center rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 font-mono-tabular text-[0.7rem] font-medium text-neutral-600">
                {reports.length}
              </span>
            </div>
            {reports.length === 0 ? (
              <p className="p-5 text-[0.875rem] text-neutral-600">No reports to review.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-[0.8125rem] border-collapse">
                  <thead className="bg-neutral-50 border-b border-neutral-200">
                    <tr>
                      <th className="py-2.5 px-5 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-neutral-500">
                        Item
                      </th>
                      <th className="py-2.5 px-4 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-neutral-500">
                        Reason &amp; notes
                      </th>
                      <th className="py-2.5 px-4 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-neutral-500">
                        Status
                      </th>
                      <th className="py-2.5 px-4 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-neutral-500">
                        Quarantined
                      </th>
                      <th className="py-2.5 px-4 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-neutral-500">
                        Reported
                      </th>
                      <th className="py-2.5 px-5 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-neutral-500 text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {reports.map((report) => (
                      <tr key={report.id} className="hover:bg-neutral-50 transition-colors">
                        <td className="py-3.5 px-5 max-w-[200px]">
                          <p className="font-semibold text-neutral-900 truncate">
                            {report.item?.title || report.itemId}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 max-w-[260px]">
                          <p className="font-medium text-neutral-800 capitalize">
                            {report.reason.replaceAll('_', ' ')}
                          </p>
                          {report.notes && (
                            <p className="text-[0.75rem] text-neutral-600 truncate mt-0.5">
                              {report.notes}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusBadge value={report.status} />
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono-tabular text-[0.7rem] font-medium ${
                              report.item?.quarantined
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-neutral-100 text-neutral-700 border-neutral-300'
                            }`}
                          >
                            {report.item?.quarantined ? 'Yes' : 'No'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono-tabular text-[0.75rem] text-neutral-600 whitespace-nowrap">
                          {formatShortDate(report.createdAt)}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === report.id}
                              onClick={() => handleReportAction(report.id, 'dismiss')}
                              className="rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-[0.75rem] font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 transition-colors"
                            >
                              Dismiss
                            </button>
                            <button
                              type="button"
                              disabled={busyId === report.id}
                              onClick={() => handleReportAction(report.id, 'quarantine_item')}
                              className="rounded-xl bg-rose-700 text-white px-2.5 py-1.5 text-[0.75rem] font-medium hover:bg-rose-800 disabled:opacity-50 transition-colors"
                            >
                              Quarantine Item
                            </button>
                            <button
                              type="button"
                              disabled={busyId === report.id}
                              onClick={() => handleReportAction(report.id, 'restore_item')}
                              className="rounded-xl bg-emerald-800 text-white px-2.5 py-1.5 text-[0.75rem] font-medium hover:bg-emerald-900 disabled:opacity-50 transition-colors"
                            >
                              Restore
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import { adminApi } from '../lib/api.js';
import { formatShortDate } from '../lib/constants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

const FEEDBACK_PILL_STYLES = {
  wrong_color:
    'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25',
  different_item:
    'bg-neutral-500/10 text-neutral-700 dark:text-neutral-300 border-neutral-500/25',
  wrong_location:
    'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25',
  other:
    'bg-neutral-500/10 text-neutral-700 dark:text-neutral-300 border-neutral-500/25',
};

function formatJobId(id) {
  const value = String(id || '');
  if (value.length <= 12) return value;
  return `${value.slice(0, 8)}…`;
}

export function AdminPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [metrics, setMetrics] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [confirmHideId, setConfirmHideId] = useState('');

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
      setError(err?.message || 'Unable to load admin dashboard data.');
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
    setConfirmHideId('');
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
        <div className="bg-white border border-neutral-200 rounded-2xl p-8 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-xl border border-rose-500/25 bg-rose-500/10 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-5 h-5 text-rose-700 dark:text-rose-300" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-900">
            Admin access required
          </h1>
          <p className="text-sm text-neutral-600">
            This dashboard is restricted to administrators.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              to="/dashboard"
              className="inline-flex items-center justify-center rounded-xl bg-accent hover:bg-accent-hover text-white px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Go to dashboard
            </Link>
            <Link
              to="/"
              className="inline-flex items-center justify-center rounded-xl border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 transition-colors whitespace-nowrap"
            >
              Browse items
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const deadCount = metrics?.jobsByStatus?.dead ?? 0;
  const pendingJobs = metrics?.jobsByStatus?.pending ?? 0;
  const openItems = metrics?.itemsByStatus?.open ?? 0;
  const resolvedItems = metrics?.itemsByStatus?.resolved ?? 0;
  const totalItems = openItems + resolvedItems;
  const returnRate = totalItems > 0 ? ((resolvedItems / totalItems) * 100).toFixed(1) : null;
  const feedbackEntries = Object.entries(metrics?.feedbackByReason || {});

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
            Admin Dashboard
          </h1>
          <p className="text-sm text-neutral-600 mt-0.5">
            Server health, background tasks, and report moderation.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => loadAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 disabled:opacity-60 transition-colors self-start sm:self-auto whitespace-nowrap"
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
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-6">
          <p className="font-mono-tabular text-xs text-neutral-500">
            Loading dashboard status...
          </p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-hidden="true">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-2.5 animate-pulse"
              >
                <div className="h-3 w-24 rounded bg-neutral-200" />
                <div className="h-7 w-28 rounded bg-neutral-100" />
                <div className="h-3 w-20 rounded bg-neutral-100" />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-neutral-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-neutral-500">
                Server memory
              </p>
              <p className="mt-1 text-base sm:text-lg font-bold font-mono-tabular text-neutral-900 leading-snug">
                RSS {metrics?.memory?.rssMb ?? 0} MB · Heap {metrics?.memory?.heapUsedMb ?? 0} MB
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                512 MB limit
              </p>
            </div>

            <div className="bg-white border border-neutral-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-neutral-500">
                Items Open / Resolved
              </p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-neutral-900">
                {openItems} / {resolvedItems}
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                {returnRate !== null ? `${returnRate}% return rate` : 'Active vs closed'}
              </p>
            </div>

            <div className="bg-white border border-neutral-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-neutral-500">
                Tasks Pending / Failed
              </p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-neutral-900">
                {pendingJobs} / {deadCount}
              </p>
              <p
                className={`mt-1 text-xs ${
                  deadCount > 0
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-neutral-500'
                }`}
              >
                {deadCount > 0 ? 'Needs retry' : 'All tasks healthy'}
              </p>
            </div>

            <div className="bg-white border border-neutral-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-neutral-500">
                Abuse Reports
              </p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-neutral-900">
                {reports.length}
              </p>
              <p
                className={`mt-1 text-xs ${
                  reports.length > 0
                    ? 'text-amber-800 dark:text-amber-300'
                    : 'text-neutral-500'
                }`}
              >
                {reports.length > 0 ? 'Auto-hidden after 3 reports' : 'All clear'}
              </p>
            </div>
          </section>

          <section className="bg-white border border-neutral-200 rounded-2xl px-5 py-3.5 flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-neutral-900">
              Match Dismissal Feedback:
            </span>
            {feedbackEntries.length === 0 ? (
              <span className="text-xs text-neutral-500">
                No dismissal feedback yet.
              </span>
            ) : (
              feedbackEntries.map(([reason, count]) => (
                <span
                  key={reason}
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono-tabular text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap ${
                    FEEDBACK_PILL_STYLES[reason] || FEEDBACK_PILL_STYLES.other
                  }`}
                >
                  {reason.replaceAll('_', ' ').toUpperCase()}: {count}
                </span>
              ))
            )}
          </section>

          <section className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200">
              <h2 className="text-base font-bold text-neutral-900">
                Failed background tasks
              </h2>
            </div>
            {jobs.length === 0 ? (
              <p className="px-5 py-5 text-sm text-neutral-600">
                All clear — no failed background tasks.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs border-collapse">
                  <thead className="border-b border-neutral-200">
                    <tr>
                      <th className="py-3 px-5 font-semibold text-neutral-500 whitespace-nowrap">
                        Job ID
                      </th>
                      <th className="py-3 px-4 font-semibold text-neutral-500 whitespace-nowrap">
                        Type
                      </th>
                      <th className="py-3 px-4 font-semibold text-neutral-500 whitespace-nowrap">
                        Status
                      </th>
                      <th className="py-3 px-4 font-semibold text-neutral-500">
                        Last Error
                      </th>
                      <th className="py-3 px-5 font-semibold text-neutral-500 text-right whitespace-nowrap">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {jobs.map((job) => (
                      <tr key={job.id} className="hover:bg-neutral-50 transition-colors">
                        <td
                          title={job.id}
                          className="py-3.5 px-5 font-mono-tabular font-medium text-neutral-900 whitespace-nowrap"
                        >
                          {formatJobId(job.id)}
                        </td>
                        <td className="py-3.5 px-4 font-mono-tabular font-medium text-neutral-900 whitespace-nowrap">
                          {job.type}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {String(job.status || '').toLowerCase() === 'dead' ? (
                            <span className="inline-flex items-center rounded-md border px-2 py-0.5 font-mono-tabular text-[11px] font-semibold uppercase tracking-wide bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25">
                              FAILED
                            </span>
                          ) : (
                            <StatusBadge value={job.status} />
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-neutral-600 max-w-md">
                          {job.lastError || '—'}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={busyId === job.id}
                            onClick={() => handleRetryJob(job.id)}
                            className="inline-flex items-center gap-1.5 bg-accent hover:bg-accent-hover text-white rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50 transition-colors"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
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

          <section className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <AlertTriangle
                className="w-4 h-4 text-amber-500 shrink-0"
                aria-hidden="true"
              />
              <h2 className="text-base font-bold text-neutral-900">
                Abuse &amp; Moderation Reports
              </h2>
            </div>

            {reports.length === 0 ? (
              <p className="text-sm text-neutral-600">No reports to review.</p>
            ) : (
              <div className="space-y-3">
                {reports.map((report) => {
                  const statusLower = String(report.status || '').toLowerCase();
                  const metaParts = [];
                  if (report.notes) metaParts.push(report.notes);
                  if (report.reporter?.name) {
                    metaParts.push(`Reported by ${report.reporter.name}`);
                  } else if (report.createdAt) {
                    metaParts.push(`Reported ${formatShortDate(report.createdAt)}`);
                  }

                  return (
                    <div
                      key={report.id}
                      className="rounded-xl border border-neutral-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/items/${report.item?.id || report.itemId}`}
                            className="text-sm font-bold text-neutral-900 hover:text-accent hover:underline truncate transition-colors"
                          >
                            {report.item?.title || report.itemId}
                          </Link>
                          <span className="inline-flex items-center rounded-md border px-2 py-0.5 font-mono-tabular text-[11px] font-semibold uppercase tracking-wide bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25 whitespace-nowrap">
                            {String(report.reason || '').replaceAll('_', ' ').toUpperCase()}
                          </span>
                          {statusLower === 'open' ? (
                            <span className="inline-flex items-center rounded-md border px-2 py-0.5 font-mono-tabular text-[11px] font-semibold uppercase tracking-wide bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25 whitespace-nowrap">
                              OPEN
                            </span>
                          ) : (
                            <StatusBadge value={report.status} />
                          )}
                          {report.item?.quarantined && (
                            <span className="inline-flex items-center rounded-md border px-2 py-0.5 font-mono-tabular text-[11px] font-semibold uppercase tracking-wide bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25 whitespace-nowrap">
                              HIDDEN
                            </span>
                          )}
                        </div>
                        {metaParts.length > 0 && (
                          <p className="text-xs text-neutral-600">
                            {metaParts.join(' — ')}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === report.id}
                          onClick={() => handleReportAction(report.id, 'dismiss')}
                          className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                        >
                          Dismiss
                        </button>
                        {report.item?.quarantined ? (
                          <button
                            type="button"
                            disabled={busyId === report.id}
                            onClick={() => handleReportAction(report.id, 'restore_item')}
                            className="rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap"
                          >
                            Restore
                          </button>
                        ) : confirmHideId === report.id ? (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === report.id}
                              onClick={() => handleReportAction(report.id, 'quarantine_item')}
                              className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap"
                            >
                              Confirm hide
                            </button>
                            <button
                              type="button"
                              disabled={busyId === report.id}
                              onClick={() => setConfirmHideId('')}
                              className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === report.id}
                            onClick={() => setConfirmHideId(report.id)}
                            className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap"
                          >
                            Hide Item
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

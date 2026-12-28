import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  EyeOff,
  Flag,
  ImagePlus,
  Loader2,
  MapPin,
  MessageSquare,
  Pencil,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { claimsApi, itemsApi, matchesApi } from '../lib/api.js';
import { getZoneLabel } from '../lib/campusZones.js';
import { compressAndStripExif, formatBytes } from '../lib/compressImage.js';
import {
  ALLOWED_IMAGE_TYPES,
  CATEGORIES,
  CATEGORY_LABELS,
  formatShortDate,
  MAX_IMAGE_BYTES,
  MAX_RAW_IMAGE_BYTES,
} from '../lib/constants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { ClaimForm } from '../components/ClaimForm.jsx';
import { ContactRevealCard } from '../components/ContactRevealCard.jsx';
import { HandoffPanel } from '../components/HandoffPanel.jsx';
import { ItemIllustration } from '../components/ItemIllustration.jsx';
import { MatchCard } from '../components/MatchCard.jsx';
import { Modal } from '../components/Modal.jsx';
import { OwnerClaimsPanel } from '../components/OwnerClaimsPanel.jsx';
import { PosterModal } from '../components/PosterModal.jsx';
import { RedactionCanvas } from '../components/RedactionCanvas.jsx';

const EVENT_LABELS = {
  POSTED: 'Report posted',
  EMBEDDED: 'Item ready for matching',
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
  const [editErrors, setEditErrors] = useState({});
  const [editSubmitError, setEditSubmitError] = useState('');
  const [editImageFile, setEditImageFile] = useState(null);
  const [editImagePreview, setEditImagePreview] = useState('');
  const [editRemoveImage, setEditRemoveImage] = useState(false);
  const [editImageError, setEditImageError] = useState('');
  const [editCompressing, setEditCompressing] = useState(false);
  const [editIsDragging, setEditIsDragging] = useState(false);
  const [editRedacted, setEditRedacted] = useState(false);
  const [showEditRedaction, setShowEditRedaction] = useState(false);
  const editFileInputRef = useRef(null);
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

  // Item activity history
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

  useEffect(() => {
    return () => {
      if (editImagePreview) {
        URL.revokeObjectURL(editImagePreview);
      }
    };
  }, [editImagePreview]);

  function resetEditImageState() {
    if (editImagePreview) {
      URL.revokeObjectURL(editImagePreview);
    }
    setEditImageFile(null);
    setEditImagePreview('');
    setEditRemoveImage(false);
    setEditImageError('');
    setEditIsDragging(false);
    setEditRedacted(false);
    setShowEditRedaction(false);
    if (editFileInputRef.current) {
      editFileInputRef.current.value = '';
    }
  }

  function closeEditModal() {
    resetEditImageState();
    setEditErrors({});
    setEditSubmitError('');
    setShowEdit(false);
  }

  function openEditModal() {
    resetEditImageState();
    setEditErrors({});
    setEditSubmitError('');
    setEditForm({
      title: item.title || '',
      description: item.description || '',
      category: item.category || 'other',
      location: item.location || '',
      verificationQuestion: item.verificationQuestion || '',
    });
    setShowEdit(true);
  }

  function validateEditForm() {
    const errors = {};
    const trimmedTitle = (editForm.title || '').trim();
    const trimmedLocation = (editForm.location || '').trim();
    const trimmedDescription = (editForm.description || '').trim();
    const trimmedQuestion = (editForm.verificationQuestion || '').trim();

    if (trimmedTitle.length < 3 || trimmedTitle.length > 120) {
      errors.title = 'Title must be between 3 and 120 characters.';
    }
    if (trimmedLocation.length < 2 || trimmedLocation.length > 160) {
      errors.location = 'Location must be between 2 and 160 characters.';
    }
    if (trimmedDescription.length < 5 || trimmedDescription.length > 1000) {
      errors.description = 'Description must be between 5 and 1000 characters.';
    }
    if (
      item.type === 'found' &&
      trimmedQuestion.length > 0 &&
      (trimmedQuestion.length < 5 || trimmedQuestion.length > 200)
    ) {
      errors.verificationQuestion =
        'Verification question must be between 5 and 200 characters.';
    }

    setEditErrors(errors);
    return Object.keys(errors).length === 0;
  }

  function updateEditField(field, value) {
    setEditForm((prev) => ({ ...prev, [field]: value }));
    setEditErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    if (editSubmitError) {
      setEditSubmitError('');
    }
  }

  async function processEditFile(rawFile) {
    if (!rawFile) return;

    if (!ALLOWED_IMAGE_TYPES.includes(rawFile.type)) {
      setEditImageError('Only JPEG, PNG, and WebP images are allowed.');
      return;
    }

    if (rawFile.size > MAX_RAW_IMAGE_BYTES) {
      setEditImageError('Image must be 15 MB or smaller before compression.');
      return;
    }

    setEditImageError('');
    setEditCompressing(true);
    try {
      const result = await compressAndStripExif(rawFile, {
        maxDimension: 1600,
        quality: 0.82,
      });

      if (result.compressedBytes > MAX_IMAGE_BYTES) {
        setEditImageError('Image must be 4 MB or smaller.');
        return;
      }

      if (editImagePreview) {
        URL.revokeObjectURL(editImagePreview);
      }
      setEditImageFile(result.file);
      setEditImagePreview(URL.createObjectURL(result.file));
      setEditRemoveImage(false);
      setEditRedacted(false);
    } finally {
      setEditCompressing(false);
    }
  }

  function handleApplyEditRedaction(redactedFile) {
    if (!redactedFile) return;
    if (redactedFile.size > MAX_IMAGE_BYTES) {
      setEditImageError('Redacted image is over 4 MB. Please use a smaller photo.');
      return;
    }
    if (editImagePreview) {
      URL.revokeObjectURL(editImagePreview);
    }
    setEditImageFile(redactedFile);
    setEditImagePreview(URL.createObjectURL(redactedFile));
    setEditRemoveImage(false);
    setEditRedacted(true);
    setEditImageError('');
  }

  async function handleSaveEdit(event) {
    event.preventDefault();
    setEditSubmitError('');
    if (!validateEditForm()) {
      return;
    }
    setBusyAction('edit');
    try {
      let data;
      const trimmedTitle = (editForm.title || '').trim();
      const trimmedDescription = (editForm.description || '').trim();
      const trimmedLocation = (editForm.location || '').trim();
      const trimmedQuestion = (editForm.verificationQuestion || '').trim();

      if (editImageFile) {
        const formData = new FormData();
        formData.append('title', trimmedTitle);
        formData.append('description', trimmedDescription);
        formData.append('category', editForm.category);
        formData.append('location', trimmedLocation);
        if (item.type === 'found' && trimmedQuestion) {
          formData.append('verificationQuestion', trimmedQuestion);
        }
        formData.append('image', editImageFile);
        data = await itemsApi.update(item.id, formData, true);
      } else {
        const payload = {
          title: trimmedTitle,
          description: trimmedDescription,
          category: editForm.category,
          location: trimmedLocation,
          ...(editRemoveImage ? { removeImage: true } : {}),
          ...(item.type === 'found' && trimmedQuestion
            ? { verificationQuestion: trimmedQuestion }
            : {}),
        };
        data = await itemsApi.update(item.id, payload);
      }
      setItem(data.item);
      closeEditModal();
      setRefreshKey((prev) => prev + 1);
      toast.success('Post updated. Re-running AI matching.');
    } catch (err) {
      if (err?.status === 502 || err?.status === 503 || err?.status === 504) {
        setEditSubmitError(
          'The server is waking up or temporarily unavailable. Please wait a few seconds and try again.'
        );
        return;
      }

      const fieldErrors = err?.details?.fieldErrors;
      const formErrors = err?.details?.formErrors;
      if (fieldErrors && typeof fieldErrors === 'object') {
        const mapped = {};
        let imageErr = '';
        for (const [key, messages] of Object.entries(fieldErrors)) {
          const firstMsg =
            Array.isArray(messages) && messages[0]
              ? String(messages[0])
              : typeof messages === 'string' && messages.trim()
                ? messages.trim()
                : '';
          if (!firstMsg) continue;
          if (key === 'image') {
            imageErr = firstMsg;
          } else {
            mapped[key] = firstMsg;
          }
        }
        if (imageErr) {
          setEditImageError(imageErr);
        }
        if (Object.keys(mapped).length > 0 || imageErr) {
          setEditErrors(mapped);
          const topMsg =
            Array.isArray(formErrors) && formErrors[0]
              ? String(formErrors[0])
              : err?.message && err.message !== 'Validation failed'
                ? err.message
                : 'Please fix the highlighted fields below and try again.';
          setEditSubmitError(topMsg);
          return;
        }
      }

      const formMsg =
        Array.isArray(formErrors) && formErrors[0] ? String(formErrors[0]) : '';
      setEditSubmitError(formMsg || err?.message || 'Unable to update post.');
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
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <p className="sr-only">Loading item details...</p>
        <div className="h-6 w-28 rounded-lg bg-neutral-200 animate-pulse" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="bg-white border border-neutral-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12"
        >
          <div className="lg:col-span-6 bg-neutral-100 aspect-[4/3] lg:min-h-[340px] animate-pulse" />
          <div className="lg:col-span-6 p-6 sm:p-7 space-y-4">
            <div className="flex gap-2">
              <div className="h-5 w-16 rounded-md bg-neutral-200 animate-pulse" />
              <div className="h-5 w-16 rounded-md bg-neutral-200 animate-pulse" />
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
          <div className="flex items-start gap-2.5 text-rose-700 dark:text-rose-400">
            <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h1 className="text-xl font-bold text-neutral-900">
                Item unavailable
              </h1>
              <p className="mt-1.5 text-sm text-neutral-600">
                {error || 'This item could not be found.'}
              </p>
            </div>
          </div>
          <Link
            to="/"
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 transition-colors"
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
  const aiReady = item.embeddingStatus === 'ready';
  const aiFailed = item.embeddingStatus === 'failed';
  const activeEditImageUrl = editImagePreview || (!editRemoveImage ? item.imageUrl : '');
  const isEditSensitiveCategory =
    editForm.category === 'id_card' || editForm.category === 'wallet';
  const locationDisplay = item.zoneId
    ? `${getZoneLabel(item.zoneId)} · ${item.location}`
    : item.location;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 hover:text-neutral-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to browse
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPoster(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-neutral-900 hover:bg-neutral-50 transition-colors"
          >
            <Share2 className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
            Share / Print Poster
          </button>

          {user && !isOwner && (
            <button
              type="button"
              onClick={() => setShowReport(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-neutral-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 transition-colors"
            >
              <Flag className="w-3.5 h-3.5" aria-hidden="true" />
              Report
            </button>
          )}
        </div>
      </div>

      {/* Hero Split Card */}
      <article className="bg-white border border-neutral-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-6 bg-neutral-100 border-b lg:border-b-0 lg:border-r border-neutral-200 aspect-[4/3] lg:aspect-auto lg:min-h-[340px] flex items-center justify-center overflow-hidden">
          {item.imageUrl ? (
            <img
              src={item.imageUrl}
              alt={item.title}
              className="w-full h-full object-cover"
            />
          ) : (
            <ItemIllustration category={item.category} title={item.title} />
          )}
        </div>

        <div className="lg:col-span-6 p-6 sm:p-7 flex flex-col gap-5">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`rounded-md border px-2 py-0.5 font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.04em] ${
                item.type === 'found'
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                  : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25'
              }`}
            >
              {item.type}
            </span>
            <span className="rounded-md border border-neutral-200 bg-neutral-100 px-2 py-0.5 font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-700">
              {item.status}
            </span>
            {aiProcessing ? (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-md bg-accent-subtle text-accent px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold"
              >
                <Loader2 className="w-3 h-3 animate-spin shrink-0" aria-hidden="true" />
                Preparing for matching...
              </span>
            ) : aiReady ? (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-accent-subtle text-accent px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold">
                <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                Ready for matching
              </span>
            ) : aiFailed ? (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold"
              >
                <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                Matching delayed — try saving again
              </span>
            ) : null}
          </div>

          <div className="space-y-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-neutral-900">
              {item.title}
            </h1>
            <p className="text-sm sm:text-[0.9375rem] text-neutral-600 leading-relaxed whitespace-pre-wrap">
              {item.description}
            </p>
          </div>

          <dl className="pt-4 border-t border-neutral-200 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-[0.8125rem]">
            <div>
              <dt className="text-neutral-500 font-medium">Location &amp; Zone</dt>
              <dd className="mt-1 font-medium text-neutral-900 flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                <span>{locationDisplay}</span>
              </dd>
            </div>
            <div>
              <dt className="text-neutral-500 font-medium">Reported By</dt>
              <dd className="mt-1 text-neutral-900 font-medium">
                {item.user?.name || 'Community member'}{' '}
                <span className="text-neutral-500 font-mono-tabular font-normal">
                  · {formatShortDate(item.createdAt)}
                </span>
              </dd>
            </div>
          </dl>

          {isOwner && (
            <div className="mt-auto pt-4 border-t border-neutral-200 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {((item.type === 'found' && item.status === 'claimed') ||
                  (item.type === 'lost' && item.status === 'open')) && (
                  <button
                    type="button"
                    disabled={busyAction !== ''}
                    onClick={handleResolve}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-accent hover:bg-accent-hover text-white px-4 py-2 text-xs font-semibold disabled:opacity-60 transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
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
                    className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-60 transition-colors"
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
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 disabled:opacity-60 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Delete post
                  </button>
                )}
              </div>

              {confirmDelete && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 space-y-2.5">
                  <p className="text-xs text-neutral-800">
                    Delete this post permanently? This also removes any uploaded photo and matches.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction === 'delete'}
                      onClick={handleDelete}
                      className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 transition-colors"
                    >
                      {busyAction === 'delete' ? 'Deleting...' : 'Confirm delete'}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === 'delete'}
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-xl border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors"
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

      {/* Verification & Handoff Workflow Card */}
      <section className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="pb-4 border-b border-neutral-200">
          <h2 className="text-lg font-bold tracking-tight text-neutral-900">
            Verification &amp; Handoff Workflow
          </h2>
          <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
            Contact details remain privacy-gated until ownership is verified and approved.
          </p>
        </div>

        {isOwner ? (
          item.type === 'found' ? (
            <OwnerClaimsPanel
              itemId={item.id}
              itemStatus={item.status}
              refreshKey={refreshKey}
              onReviewed={async () => {
                await loadItem(undefined, { silent: true });
                setRefreshKey((prev) => prev + 1);
              }}
            />
          ) : (
            <p className="text-sm text-neutral-600">
              When someone else finds this item, their report will appear in your AI matches below.
            </p>
          )
        ) : item.type === 'found' && user && myClaim?.status === 'approved' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ContactRevealCard
              claimStatus="approved"
              contact={myClaim.item?.user}
              label="Claim Approved · Verified Contact Unlocked"
            />
            <HandoffPanel
              role="claimant"
              itemId={item.id}
              handoffCode={myClaim.handoffCode}
              verified={item.status === 'resolved' || Boolean(myClaim.handoffVerifiedAt)}
            />
          </div>
        ) : item.status !== 'open' ? (
          <div className="rounded-xl border border-blue-200 dark:border-blue-500/25 bg-accent-subtle px-5 py-4 text-sm text-neutral-800">
            This item is currently marked{' '}
            <strong className="uppercase font-mono-tabular text-accent">{item.status}</strong> and is no
            longer accepting new claims.
          </div>
        ) : item.type === 'found' ? (
          user ? (
            claimsLoading ? (
              <p className="font-mono-tabular text-xs text-neutral-600">
                Checking your claim status...
              </p>
            ) : myClaim?.status === 'needs_info' ? (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-5 space-y-4">
                <div className="flex items-start gap-2.5">
                  <MessageSquare className="w-5 h-5 text-amber-700 dark:text-amber-300 mt-0.5 shrink-0" aria-hidden="true" />
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 font-mono-tabular text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                        Needs info
                      </span>
                      <h3 className="text-sm sm:text-base font-bold text-neutral-900">
                        Finder asked 1 follow-up question
                      </h3>
                    </div>
                    <p className="text-xs sm:text-[0.8125rem] text-neutral-600">
                      Reply once below. Contact emails stay hidden until approved.
                    </p>
                  </div>
                </div>
                <div className="bg-white border border-amber-500/25 rounded-xl p-4 text-sm text-neutral-900 font-medium">
                  {myClaim.clarificationQuestion}
                </div>
                <form onSubmit={handleReplyClarification} className="space-y-3">
                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write your clarification answer..."
                    className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'reply'}
                    className="rounded-xl bg-accent hover:bg-accent-hover text-white px-4 py-2 text-xs font-semibold disabled:opacity-60 transition-colors"
                  >
                    {busyAction === 'reply' ? 'Sending...' : 'Send reply'}
                  </button>
                </form>
              </div>
            ) : myClaim?.status === 'pending' ? (
              <div className="bg-amber-500/10 border border-amber-500/25 rounded-2xl p-5 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Clock className="w-5 h-5 text-amber-700 dark:text-amber-300 mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="text-base font-bold text-neutral-900">
                      Claim Pending Review
                    </h3>
                    <p className="text-xs sm:text-[0.8125rem] text-neutral-600 mt-0.5">
                      Your verification answer has been submitted to the finder. Contact details
                      will unlock once approved.
                    </p>
                  </div>
                </div>
                <div className="bg-white border border-neutral-200 rounded-xl p-4">
                  <p className="text-[11px] font-mono-tabular uppercase tracking-wide text-neutral-500 mb-1">
                    Your submitted answer
                  </p>
                  <p className="text-sm text-neutral-900">{myClaim.answer}</p>
                </div>
                {myClaim.clarificationAnswer && (
                  <div className="bg-white border border-neutral-200 rounded-xl p-4">
                    <p className="text-[11px] font-mono-tabular uppercase tracking-wide text-neutral-500 mb-1">
                      Your follow-up reply
                    </p>
                    <p className="text-sm text-neutral-900">
                      {myClaim.clarificationAnswer}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {myClaim?.status === 'rejected' && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-neutral-800"
                  >
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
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
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  Think this is yours?
                </h3>
                <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
                  Sign in with Google to answer the finder's verification question.
                </p>
              </div>
              <Link
                to="/login"
                state={{ from: { pathname: `/items/${item.id}` } }}
                className="inline-flex items-center justify-center rounded-xl bg-accent hover:bg-accent-hover text-white px-4 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
              >
                Sign in to claim
              </Link>
            </div>
          )
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-neutral-900">
                Found this item?
              </h3>
              <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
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
              className="inline-flex items-center justify-center rounded-xl bg-accent hover:bg-accent-hover text-white px-4 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
            >
              I found this
            </Link>
          </div>
        )}
      </section>

      {isOwner && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold tracking-tight text-neutral-900">
              AI matches for this item
            </h2>
            <span className="rounded-md border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 font-mono-tabular text-xs font-semibold text-neutral-700">
              {matches.length}
            </span>
          </div>
          {matches.length === 0 ? (
            <div className="bg-white border border-neutral-200 rounded-2xl p-6 text-sm text-neutral-600">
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
      )}

      {timeline.length > 0 && (
        <section
          aria-label="Item activity history"
          className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-neutral-200">
            <h2 className="text-lg font-bold tracking-tight text-neutral-900">
              Item activity history
            </h2>
            <span className="rounded-md border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 font-mono-tabular text-xs font-semibold text-neutral-700">
              {timeline.length} {timeline.length === 1 ? 'event' : 'events'}
            </span>
          </div>
          <ol className="relative border-l border-neutral-200 ml-1.5 space-y-4">
            {timeline.map((evt) => (
              <li key={evt.id} className="pl-5 relative">
                <span
                  className="absolute -left-[5.5px] top-1.5 w-2.5 h-2.5 rounded-full bg-accent border-2 border-white dark:border-[#14171d]"
                  aria-hidden="true"
                />
                <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-neutral-900">
                      {EVENT_LABELS[evt.eventType] || evt.eventType}
                    </p>
                    {evt.actor?.name && (
                      <p className="text-xs text-neutral-600 mt-0.5">
                        by {evt.actor.name}
                      </p>
                    )}
                  </div>
                  <p className="font-mono-tabular text-xs text-neutral-500 shrink-0">
                    {formatShortDate(evt.createdAt)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {showPoster && <PosterModal item={item} onClose={() => setShowPoster(false)} />}

      {showEdit && !showEditRedaction && (
        <Modal
          onClose={closeEditModal}
          ariaLabelledBy="edit-item-title"
          closeDisabled={busyAction === 'edit' || editCompressing}
        >
          <form
            onSubmit={handleSaveEdit}
            noValidate
            className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between shrink-0">
              <h2 id="edit-item-title" className="text-base font-bold tracking-tight text-neutral-900">
                Edit post
              </h2>
              <button
                type="button"
                onClick={closeEditModal}
                aria-label="Close edit dialog"
                className="p-1.5 rounded-lg text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 sm:p-6 space-y-3 overflow-y-auto flex-1">
              {editSubmitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs sm:text-sm text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{editSubmitError}</span>
                </div>
              )}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (editCompressing || busyAction === 'edit') return;
                  if (!editIsDragging) setEditIsDragging(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) setEditIsDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setEditIsDragging(false);
                  if (editCompressing || busyAction === 'edit') return;
                  processEditFile(e.dataTransfer?.files?.[0]);
                }}
                className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                  editIsDragging
                    ? 'border-accent bg-accent-subtle ring-2 ring-accent/25'
                    : 'border-neutral-200 bg-neutral-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label htmlFor="edit-item-image" className="text-xs font-semibold text-neutral-700">
                    Photo (optional)
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {activeEditImageUrl && (
                      <button
                        type="button"
                        disabled={busyAction === 'edit' || editCompressing}
                        onClick={() => setShowEditRedaction(true)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-60 transition-colors ${
                          isEditSensitiveCategory
                            ? 'bg-amber-700 hover:bg-amber-800 text-white'
                            : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100'
                        }`}
                      >
                        <EyeOff className="w-3 h-3" aria-hidden="true" />
                        Blur sensitive info
                      </button>
                    )}
                    {activeEditImageUrl && (
                      <button
                        type="button"
                        disabled={busyAction === 'edit' || editCompressing}
                        onClick={() => {
                          if (editImagePreview) {
                            URL.revokeObjectURL(editImagePreview);
                            setEditImagePreview('');
                            setEditImageFile(null);
                            setEditRedacted(false);
                            if (editFileInputRef.current) editFileInputRef.current.value = '';
                          } else {
                            setEditRemoveImage(true);
                          }
                          setEditImageError('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        Remove
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyAction === 'edit' || editCompressing}
                      onClick={() => editFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg bg-accent hover:bg-accent-hover text-white px-2.5 py-1 text-[11px] font-semibold disabled:opacity-60 transition-colors"
                    >
                      {editCompressing ? (
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <Upload className="w-3 h-3" aria-hidden="true" />
                      )}
                      {editCompressing
                        ? 'Processing...'
                        : activeEditImageUrl
                          ? 'Change photo'
                          : 'Upload photo'}
                    </button>
                  </div>
                </div>

                <input
                  ref={editFileInputRef}
                  id="edit-item-image"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busyAction === 'edit' || editCompressing}
                  onChange={(e) => processEditFile(e.target.files?.[0])}
                  className="sr-only"
                />

                {editImagePreview || (!editRemoveImage && item.imageUrl) ? (
                  <div className="flex items-center gap-3">
                    <img
                      src={editImagePreview || item.imageUrl}
                      alt={item.title}
                      className="w-20 h-16 object-cover rounded-lg border border-neutral-200 shrink-0"
                    />
                    <div className="min-w-0 text-xs text-neutral-600">
                      {editImageFile ? (
                        <>
                          <p className="font-semibold text-neutral-900 truncate">
                            {editImageFile.name}
                          </p>
                          <p className="font-mono-tabular text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5">
                            {editRedacted ? 'Redacted · ' : ''}
                            {formatBytes(editImageFile.size)} · location data removed
                          </p>
                        </>
                      ) : (
                        <p>Current photo — click Change photo or drop a new image here.</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <label
                    htmlFor="edit-item-image"
                    className="flex items-center gap-3 cursor-pointer"
                  >
                    <div className="w-16 h-12 rounded-lg border border-neutral-200 overflow-hidden shrink-0">
                      <ItemIllustration category={editForm.category || item.category} title={editForm.title || item.title} compact />
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs text-neutral-600">
                      <ImagePlus className="w-3.5 h-3.5 shrink-0 text-neutral-500" aria-hidden="true" />
                      {editIsDragging
                        ? 'Drop photo to attach'
                        : 'Drop a photo here or click Upload photo (JPEG, PNG, WebP)'}
                    </span>
                  </label>
                )}

                {isEditSensitiveCategory && (
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    Recommended: blur ID numbers, phone numbers, or personal details before saving.
                  </p>
                )}

                {editImageError && (
                  <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                    {editImageError}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="edit-title" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Title
                </label>
                <input
                  id="edit-title"
                  type="text"
                  value={editForm.title}
                  onChange={(e) => updateEditField('title', e.target.value)}
                  placeholder="Title"
                  aria-invalid={Boolean(editErrors.title)}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
                />
                {editErrors.title && (
                  <p role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                    {editErrors.title}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-category" className="block text-xs font-semibold text-neutral-700 mb-1">
                    Category
                  </label>
                  <select
                    id="edit-category"
                    value={editForm.category}
                    onChange={(e) => updateEditField('category', e.target.value)}
                    aria-invalid={Boolean(editErrors.category)}
                    className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  {editErrors.category && (
                    <p role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                      {editErrors.category}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="edit-location" className="block text-xs font-semibold text-neutral-700 mb-1">
                    Location
                  </label>
                  <input
                    id="edit-location"
                    type="text"
                    value={editForm.location}
                    onChange={(e) => updateEditField('location', e.target.value)}
                    placeholder="Location"
                    aria-invalid={Boolean(editErrors.location)}
                    className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
                  />
                  {editErrors.location && (
                    <p role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                      {editErrors.location}
                    </p>
                  )}
                </div>
              </div>
              <div>
                <label htmlFor="edit-description" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Description
                </label>
                <textarea
                  id="edit-description"
                  rows={3}
                  value={editForm.description}
                  onChange={(e) => updateEditField('description', e.target.value)}
                  placeholder="Description"
                  aria-invalid={Boolean(editErrors.description)}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
                />
                {editErrors.description && (
                  <p role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                    {editErrors.description}
                  </p>
                )}
              </div>
              {item.type === 'found' && (
                <div>
                  <label htmlFor="edit-question" className="block text-xs font-semibold text-neutral-700 mb-1">
                    Verification question
                  </label>
                  <input
                    id="edit-question"
                    type="text"
                    value={editForm.verificationQuestion}
                    onChange={(e) => updateEditField('verificationQuestion', e.target.value)}
                    placeholder="Verification question"
                    aria-invalid={Boolean(editErrors.verificationQuestion)}
                    className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
                  />
                  {editErrors.verificationQuestion && (
                    <p role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                      {editErrors.verificationQuestion}
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="px-5 py-4 border-t border-neutral-200 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={closeEditModal}
                className="rounded-xl border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === 'edit' || editCompressing}
                className="rounded-xl bg-accent hover:bg-accent-hover text-white px-4 py-2 text-xs font-semibold disabled:opacity-60 transition-colors"
              >
                {busyAction === 'edit' ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showEdit && showEditRedaction && activeEditImageUrl && (
        <RedactionCanvas
          imageUrl={activeEditImageUrl}
          fileName={editImageFile?.name || 'item-photo.webp'}
          onApply={handleApplyEditRedaction}
          onClose={() => setShowEditRedaction(false)}
        />
      )}

      {showReport && (
        <Modal
          onClose={() => setShowReport(false)}
          ariaLabelledBy="report-item-title"
          closeDisabled={busyAction === 'report'}
        >
          <form
            onSubmit={handleReportSubmit}
            className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h2 id="report-item-title" className="text-base font-bold tracking-tight text-neutral-900">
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
                <label htmlFor="report-reason" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Reason
                </label>
                <select
                  id="report-reason"
                  aria-label="Report reason"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
                >
                  {REPORT_REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="report-notes" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Details (optional)
                </label>
                <textarea
                  id="report-notes"
                  rows={3}
                  value={reportNotes}
                  onChange={(e) => setReportNotes(e.target.value)}
                  placeholder="Optional details for moderators..."
                  className="w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
                />
              </div>
            </div>
            <div className="px-5 py-4 border-t border-neutral-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReport(false)}
                className="rounded-xl border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === 'report'}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-semibold disabled:opacity-60 transition-colors"
              >
                {busyAction === 'report' ? 'Submitting...' : 'Submit report'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </main>
  );
}

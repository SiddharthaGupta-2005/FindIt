import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  EyeOff,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { itemsApi } from '../lib/api.js';
import { compressAndStripExif, formatBytes } from '../lib/compressImage.js';
import {
  ALLOWED_IMAGE_TYPES,
  CATEGORIES,
  MAX_IMAGE_BYTES,
  MAX_RAW_IMAGE_BYTES,
} from '../lib/constants.js';
import { RedactionCanvas } from '../components/RedactionCanvas.jsx';
import { useToast } from '../components/ToastProvider.jsx';

const DRAFT_STORAGE_KEY = 'findit_post_draft_v1';

function safeString(value) {
  return typeof value === 'string' ? value : '';
}

function isMeaningfulDraft(draft) {
  return Boolean(
    draft &&
      (safeString(draft.title).trim() ||
        safeString(draft.location).trim() ||
        safeString(draft.occurredAt).trim() ||
        safeString(draft.description).trim() ||
        safeString(draft.verificationQuestion).trim() ||
        draft.type === 'found' ||
        (draft.category && draft.category !== 'electronics'))
  );
}

function readSavedDraft() {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeSavedDraft(draft) {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota or access errors.
  }
}

function clearSavedDraft() {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

export function PostItemPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const fileInputRef = useRef(null);
  const skipDraftSaveRef = useRef(false);

  const paramType = searchParams.get('type');
  const paramCategory = searchParams.get('category');
  const paramLocation = searchParams.get('location');
  const paramLostItemId = searchParams.get('lostItemId');
  const hasQueryOverride = Boolean(
    paramType || paramCategory || paramLocation || paramLostItemId
  );

  const initialType = paramType === 'found' ? 'found' : 'lost';
  const initialCategory = CATEGORIES.some((c) => c.value === paramCategory)
    ? paramCategory
    : 'electronics';
  const initialLocation = paramLocation || '';

  const [initialDraft] = useState(() => {
    if (hasQueryOverride) return null;
    const draft = readSavedDraft();
    return isMeaningfulDraft(draft) ? draft : null;
  });
  const [draftRestored, setDraftRestored] = useState(() => Boolean(initialDraft));

  const [type, setType] = useState(() =>
    initialDraft ? (initialDraft.type === 'found' ? 'found' : 'lost') : initialType
  );
  const [linkedLostItemId, setLinkedLostItemId] = useState(
    () => paramLostItemId || ''
  );
  const [title, setTitle] = useState(() =>
    initialDraft ? safeString(initialDraft.title) : ''
  );
  const [category, setCategory] = useState(() =>
    initialDraft && CATEGORIES.some((c) => c.value === initialDraft.category)
      ? initialDraft.category
      : initialCategory
  );
  const [location, setLocation] = useState(() =>
    initialDraft ? safeString(initialDraft.location) : initialLocation
  );
  const [occurredAt, setOccurredAt] = useState(() =>
    initialDraft ? safeString(initialDraft.occurredAt) : ''
  );
  const [description, setDescription] = useState(() =>
    initialDraft ? safeString(initialDraft.description) : ''
  );
  const [verificationQuestion, setVerificationQuestion] = useState(() =>
    initialDraft ? safeString(initialDraft.verificationQuestion) : ''
  );
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [compressionStats, setCompressionStats] = useState(null);
  const [isRedacted, setIsRedacted] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [showRedaction, setShowRedaction] = useState(false);
  const [analyzingDraft, setAnalyzingDraft] = useState(false);
  const [detectedColors, setDetectedColors] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const isSensitiveCategory = category === 'id_card' || category === 'wallet';

  useEffect(() => {
    if (hasQueryOverride || skipDraftSaveRef.current) return;
    const draft = {
      type,
      title,
      category,
      location,
      occurredAt,
      description,
      verificationQuestion,
    };
    if (isMeaningfulDraft(draft)) {
      writeSavedDraft(draft);
    } else {
      clearSavedDraft();
    }
  }, [
    hasQueryOverride,
    type,
    title,
    category,
    location,
    occurredAt,
    description,
    verificationQuestion,
  ]);

  function handleClearDraft() {
    clearSavedDraft();
    setType('lost');
    setTitle('');
    setCategory('electronics');
    setLocation('');
    setOccurredAt('');
    setDescription('');
    setVerificationQuestion('');
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.title;
      delete next.location;
      delete next.description;
      delete next.verificationQuestion;
      return next;
    });
    setDraftRestored(false);
  }

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function clearImage() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setImageFile(null);
    setPreviewUrl('');
    setCompressionStats(null);
    setIsRedacted(false);
    setDetectedColors([]);
    setShowRedaction(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function processFile(rawFile) {
    if (!rawFile) return;

    if (!ALLOWED_IMAGE_TYPES.includes(rawFile.type)) {
      clearImage();
      setFieldErrors((prev) => ({
        ...prev,
        image: 'Only JPEG, PNG, and WebP images are allowed.',
      }));
      return;
    }

    if (rawFile.size > MAX_RAW_IMAGE_BYTES) {
      clearImage();
      setFieldErrors((prev) => ({
        ...prev,
        image: 'Image must be 15 MB or smaller before compression.',
      }));
      return;
    }

    setCompressing(true);
    setDetectedColors([]);
    try {
      const result = await compressAndStripExif(rawFile, {
        maxDimension: 1600,
        quality: 0.82,
      });

      if (result.compressedBytes > MAX_IMAGE_BYTES) {
        clearImage();
        setFieldErrors((prev) => ({
          ...prev,
          image: 'Image must be 4 MB or smaller.',
        }));
        return;
      }

      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }

      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.image;
        return next;
      });
      setImageFile(result.file);
      setPreviewUrl(URL.createObjectURL(result.file));
      setIsRedacted(false);
      setCompressionStats(
        result.stripped
          ? {
              originalBytes: result.originalBytes,
              compressedBytes: result.compressedBytes,
            }
          : null
      );
    } finally {
      setCompressing(false);
    }
  }

  async function handleFileChange(event) {
    const rawFile = event.target.files?.[0];
    await processFile(rawFile);
  }

  function handleDragOver(event) {
    event.preventDefault();
    if (compressing || submitting) {
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'none';
      }
      return;
    }
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    if (!isDragging) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setIsDragging(false);
    }
  }

  async function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    if (compressing || submitting) return;
    const rawFile = event.dataTransfer?.files?.[0];
    if (rawFile) {
      await processFile(rawFile);
    }
  }

  function handleApplyRedaction(redactedFile) {
    if (!redactedFile) return;

    if (redactedFile.size > MAX_IMAGE_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        image: 'Redacted image is over 4 MB. Please use a smaller photo.',
      }));
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.image;
      return next;
    });
    setCompressionStats(null);
    setIsRedacted(true);
    setImageFile(redactedFile);
    setPreviewUrl(URL.createObjectURL(redactedFile));
    toast.success('Redaction boxes applied locally.');
  }

  async function handleAutoFillDraft() {
    if (!imageFile) return;
    setAnalyzingDraft(true);
    try {
      const formData = new FormData();
      formData.append('image', imageFile);
      const data = await itemsApi.analyzeDraft(formData);
      if (data?.suggestedCategory && CATEGORIES.some((c) => c.value === data.suggestedCategory)) {
        setCategory(data.suggestedCategory);
      }
      if (Array.isArray(data?.dominantColors)) {
        setDetectedColors(data.dominantColors);
      }
      if (
        type === 'found' &&
        !verificationQuestion.trim() &&
        data?.suggestedVerificationQuestion
      ) {
        setVerificationQuestion(data.suggestedVerificationQuestion);
      }
      toast.success('Draft fields suggested from photo.');
    } catch (err) {
      toast.error(err?.message || 'Could not analyze photo right now.');
    } finally {
      setAnalyzingDraft(false);
    }
  }

  function validateForm() {
    const errors = {};
    const trimmedTitle = title.trim();
    const trimmedLocation = location.trim();
    const trimmedDescription = description.trim();
    const trimmedQuestion = verificationQuestion.trim();

    if (trimmedTitle.length < 3 || trimmedTitle.length > 120) {
      errors.title = 'Title must be between 3 and 120 characters.';
    }
    if (trimmedLocation.length < 2 || trimmedLocation.length > 160) {
      errors.location = 'Location must be between 2 and 160 characters.';
    }
    if (trimmedDescription.length < 5 || trimmedDescription.length > 1000) {
      errors.description = 'Description must be between 5 and 1000 characters.';
    }
    if (type === 'found') {
      if (trimmedQuestion.length < 5 || trimmedQuestion.length > 200) {
        errors.verificationQuestion =
          'Verification question is required for found items (5 to 200 characters).';
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitError('');

    if (!validateForm()) {
      return;
    }

    const formData = new FormData();
    formData.append('type', type);
    formData.append('title', title.trim());
    formData.append('category', category);
    formData.append('location', location.trim());
    if (occurredAt) {
      const parsed = new Date(occurredAt);
      if (!Number.isNaN(parsed.getTime())) {
        formData.append('occurredAt', parsed.toISOString());
      }
    }
    formData.append('description', description.trim());
    if (type === 'found') {
      formData.append('verificationQuestion', verificationQuestion.trim());
      if (linkedLostItemId) {
        formData.append('lostItemId', linkedLostItemId);
      }
    }
    if (imageFile) {
      formData.append('image', imageFile);
    }

    setSubmitting(true);
    try {
      const data = await itemsApi.create(formData);
      skipDraftSaveRef.current = true;
      clearSavedDraft();
      setDraftRestored(false);
      toast.success('Item posted. Checking for AI matches.');
      navigate(`/items/${data.item.id}`);
    } catch (err) {
      setSubmitError(err?.message || 'Unable to post item right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
            Post a lost or found item
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Photos are resized automatically with location data removed before upload.
          </p>
        </div>

        <div
          role="group"
          aria-label="Report type"
          className="inline-flex rounded-xl p-1 bg-neutral-100 border border-neutral-200 gap-1 self-start sm:self-auto shrink-0"
        >
          <button
            type="button"
            disabled={submitting}
            aria-pressed={type === 'lost'}
            onClick={() => {
              setType('lost');
              setFieldErrors((prev) => {
                const next = { ...prev };
                delete next.verificationQuestion;
                return next;
              });
            }}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              type === 'lost'
                ? 'bg-neutral-900 text-white'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Lost
          </button>
          <button
            type="button"
            disabled={submitting}
            aria-pressed={type === 'found'}
            onClick={() => setType('found')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              type === 'found'
                ? 'bg-neutral-900 text-white'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Found
          </button>
        </div>
      </div>

      {draftRestored && (
        <div
          role="status"
          className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-neutral-700"
        >
          <span>Draft restored</span>
          <button
            type="button"
            disabled={submitting}
            onClick={handleClearDraft}
            className="font-semibold text-accent hover:text-accent-hover underline-offset-2 hover:underline shrink-0"
          >
            Clear draft
          </button>
        </div>
      )}

      {linkedLostItemId && type === 'found' && (
        <div className="rounded-xl border border-blue-200 bg-accent-subtle px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.06em] text-accent">
              Linked report
            </p>
            <p className="mt-0.5 text-xs sm:text-[0.8125rem] text-neutral-800">
              This post will be linked directly to the selected lost item report.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={() => setLinkedLostItemId('')}
            className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-accent hover:bg-neutral-50 shrink-0 transition-colors"
          >
            Unlink
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        {/* Photo Privacy Studio Card */}
        <section
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          data-testid="photo-dropzone"
          className={`bg-white border rounded-2xl p-5 space-y-4 transition-colors ${
            isDragging
              ? 'border-accent bg-accent-subtle ring-2 ring-accent/25'
              : 'border-neutral-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <label
                htmlFor="item-image"
                className="block text-sm font-bold tracking-tight text-neutral-900"
              >
                Photo (optional)
              </label>
              <p className="text-xs text-neutral-600 mt-0.5">
                JPEG, PNG, or WebP up to 15 MB raw · auto-compressed under 4 MB.
              </p>
            </div>
            <button
              type="button"
              disabled={submitting || compressing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent hover:bg-accent-hover text-white px-3.5 py-2 text-xs font-semibold disabled:opacity-60 transition-colors shrink-0"
            >
              {compressing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {compressing ? 'Compressing...' : 'Upload Photo'}
            </button>
          </div>

          <input
            ref={fileInputRef}
            id="item-image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={submitting || compressing}
            onChange={handleFileChange}
            className="sr-only"
          />

          {previewUrl ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 flex flex-col sm:flex-row sm:items-center gap-4">
                <img
                  src={previewUrl}
                  alt="Selected item preview"
                  className="w-32 h-24 object-cover rounded-lg border border-neutral-200 shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <p className="text-sm font-semibold text-neutral-900 truncate">
                    {imageFile?.name}
                  </p>
                  {detectedColors.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {detectedColors.map((color, idx) => (
                        <span
                          key={`${color.hex}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-neutral-700"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-neutral-300 shrink-0"
                            style={{ backgroundColor: color.hex }}
                            aria-hidden="true"
                          />
                          {color.name}
                        </span>
                      ))}
                    </div>
                  )}
                  {isSensitiveCategory && (
                    <p className="text-xs text-amber-800 dark:text-amber-300">
                      Recommended: blur ID numbers, phone numbers, or personal details before posting.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={clearImage}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 transition-colors self-start sm:self-center shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <span className="inline-flex items-center bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 rounded-md px-2.5 py-1 font-mono-tabular text-[11px] font-semibold">
                  {isRedacted
                    ? `Redacted · ${formatBytes(imageFile?.size || 0)} · location data removed`
                    : compressionStats
                      ? `Compressed ${formatBytes(compressionStats.originalBytes)} → ${formatBytes(compressionStats.compressedBytes)} · location data removed`
                      : `${formatBytes(imageFile?.size || 0)} · location data removed`}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={submitting || analyzingDraft}
                    onClick={handleAutoFillDraft}
                    className="inline-flex items-center gap-1.5 bg-accent-subtle text-accent rounded-xl px-3 py-1.5 text-xs font-semibold hover:bg-accent/15 disabled:opacity-60 transition-colors"
                  >
                    {analyzingDraft ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {analyzingDraft ? 'Analyzing...' : 'Auto-fill from photo'}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setShowRedaction(true)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isSensitiveCategory
                        ? 'bg-amber-700 text-white hover:bg-amber-800'
                        : 'border border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-100'
                    }`}
                  >
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    Blur sensitive info
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <label
              htmlFor="item-image"
              className={`flex items-center justify-center gap-3 rounded-xl border border-dashed px-4 py-6 cursor-pointer transition-colors ${
                isDragging
                  ? 'border-accent bg-accent-subtle'
                  : 'border-neutral-300 bg-neutral-50 hover:border-accent hover:bg-accent-subtle/40'
              }`}
            >
              {compressing ? (
                <Loader2 className="w-5 h-5 animate-spin text-accent shrink-0" aria-hidden="true" />
              ) : (
                <ImagePlus
                  className={`w-5 h-5 shrink-0 ${isDragging ? 'text-accent' : 'text-neutral-500'}`}
                  aria-hidden="true"
                />
              )}
              <span className="text-xs sm:text-sm font-medium text-neutral-700">
                {compressing
                  ? 'Resizing & removing location data...'
                  : isDragging
                    ? 'Drop photo to attach'
                    : 'Drop a photo here or click Upload Photo to enable redaction & AI auto-fill'}
              </span>
            </label>
          )}

          {fieldErrors.image && (
            <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
              {fieldErrors.image}
            </p>
          )}
        </section>

        {/* Main Form Card */}
        <section className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
            <div>
              <label
                htmlFor="item-title"
                className="block text-xs font-semibold text-neutral-800 mb-1.5"
              >
                Item Title *
              </label>
              <input
                id="item-title"
                type="text"
                value={title}
                disabled={submitting}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  type === 'found'
                    ? 'e.g., Navy Hydroflask 32oz Bottle'
                    : 'e.g., Black Wireless Earbuds Case'
                }
                className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
              />
              {fieldErrors.title && (
                <p role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                  {fieldErrors.title}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="item-category"
                className="block text-xs font-semibold text-neutral-800 mb-1.5"
              >
                Category
              </label>
              <select
                id="item-category"
                value={category}
                disabled={submitting}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="item-location"
                className="block text-xs font-semibold text-neutral-800 mb-1.5"
              >
                Specific Location *
              </label>
              <input
                id="item-location"
                type="text"
                value={location}
                disabled={submitting}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., 2nd Floor Reading Table 14"
                className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
              />
              {fieldErrors.location && (
                <p role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                  {fieldErrors.location}
                </p>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="item-description"
                className="block text-xs font-semibold text-neutral-800"
              >
                Description
              </label>
              <span className="font-mono-tabular text-[11px] text-neutral-500">
                {description.trim().length}/1000
              </span>
            </div>
            <textarea
              id="item-description"
              rows={3}
              value={description}
              disabled={submitting}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Key visual details, brand, scratches, or accessories..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 resize-y transition-colors"
            />
            {fieldErrors.description && (
              <p role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div className="sm:w-1/2">
            <label
              htmlFor="item-occurred-at"
              className="block text-xs font-semibold text-neutral-800 mb-1.5"
            >
              When {type === 'found' ? 'found' : 'lost'} (optional)
            </label>
            <input
              id="item-occurred-at"
              type="datetime-local"
              value={occurredAt}
              disabled={submitting}
              onChange={(e) => setOccurredAt(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 font-mono-tabular transition-colors"
            />
          </div>

          {type === 'found' && (
            <div className="bg-accent-subtle border border-blue-200 dark:border-blue-500/25 rounded-xl p-4 space-y-2">
              <label
                htmlFor="item-verification"
                className="block text-sm font-semibold text-accent"
              >
                Verification Question (Required for Found Items) *
              </label>
              <p className="text-xs text-neutral-600">
                Only the real owner should know this answer. Your email stays hidden until you approve a claim.
              </p>
              <input
                id="item-verification"
                type="text"
                value={verificationQuestion}
                disabled={submitting}
                onChange={(e) => setVerificationQuestion(e.target.value)}
                placeholder="e.g., What sticker is on the back or what is inside the pocket?"
                className="w-full px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-500/30 bg-white text-sm text-neutral-900 focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/70 transition-colors"
              />
              {fieldErrors.verificationQuestion && (
                <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
                  {fieldErrors.verificationQuestion}
                </p>
              )}
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="pt-4 border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {submitting ? (
              <div className="flex items-center gap-2 text-xs sm:text-sm text-neutral-700">
                <Loader2 className="w-4 h-4 animate-spin text-accent" aria-hidden="true" />
                <span>Uploading photo and queuing AI visual matching...</span>
              </div>
            ) : (
              <p className="text-xs text-neutral-600">
                Your email stays private until a claim is approved.
              </p>
            )}

            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                to="/"
                aria-disabled={submitting}
                onClick={(event) => {
                  if (submitting) {
                    event.preventDefault();
                    return;
                  }
                  skipDraftSaveRef.current = true;
                  clearSavedDraft();
                }}
                className={`inline-flex items-center justify-center rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                  submitting ? 'pointer-events-none opacity-60' : ''
                }`}
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting || compressing}
                className="inline-flex items-center justify-center rounded-xl bg-accent hover:bg-accent-hover text-white px-5 py-2.5 text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {submitting ? 'Posting item...' : 'Post item'}
              </button>
            </div>
          </div>
        </section>
      </form>

      {showRedaction && previewUrl && (
        <RedactionCanvas
          imageUrl={previewUrl}
          fileName={imageFile?.name}
          onApply={handleApplyRedaction}
          onClose={() => setShowRedaction(false)}
        />
      )}
    </main>
  );
}

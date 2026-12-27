import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ImagePlus,
  Loader2,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { itemsApi } from '../lib/api.js';
import { CAMPUS_ZONES } from '../lib/campusZones.js';
import { compressAndStripExif, formatBytes } from '../lib/compressImage.js';
import {
  ALLOWED_IMAGE_TYPES,
  CATEGORIES,
  MAX_IMAGE_BYTES,
  MAX_RAW_IMAGE_BYTES,
} from '../lib/constants.js';
import { RedactionCanvas } from '../components/RedactionCanvas.jsx';
import { useToast } from '../components/ToastProvider.jsx';

export function PostItemPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const fileInputRef = useRef(null);

  const paramType = searchParams.get('type');
  const paramCategory = searchParams.get('category');
  const paramLocation = searchParams.get('location');
  const paramZoneId = searchParams.get('zoneId');

  const initialType = paramType === 'found' ? 'found' : 'lost';
  const initialCategory = CATEGORIES.some((c) => c.value === paramCategory)
    ? paramCategory
    : 'electronics';
  const initialLocation = paramLocation || '';
  const initialZoneId = CAMPUS_ZONES.some((z) => z.id === paramZoneId) ? paramZoneId : '';

  const [type, setType] = useState(initialType);
  const [linkedLostItemId, setLinkedLostItemId] = useState(
    () => searchParams.get('lostItemId') || ''
  );
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(initialCategory);
  const [zoneId, setZoneId] = useState(initialZoneId);
  const [location, setLocation] = useState(initialLocation);
  const [occurredAt, setOccurredAt] = useState('');
  const [description, setDescription] = useState('');
  const [verificationQuestion, setVerificationQuestion] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [compressionStats, setCompressionStats] = useState(null);
  const [compressing, setCompressing] = useState(false);
  const [showRedaction, setShowRedaction] = useState(false);
  const [analyzingDraft, setAnalyzingDraft] = useState(false);
  const [detectedColors, setDetectedColors] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isSensitiveCategory = category === 'id_card' || category === 'wallet';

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
    setDetectedColors([]);
    setShowRedaction(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleFileChange(event) {
    const rawFile = event.target.files?.[0];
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

  function handleApplyRedaction(redactedFile) {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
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
    if (zoneId) {
      formData.append('zoneId', zoneId);
    }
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
      toast.success('Item posted. Checking for AI matches.');
      navigate(`/items/${data.item.id}`);
    } catch (err) {
      setSubmitError(err?.message || 'Unable to post item right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
      <div className="pb-6 border-b border-neutral-200">
        <p className="font-mono-tabular text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-accent">
          Campus Report Intake
        </p>
        <h1 className="mt-1.5 text-[2rem] font-bold tracking-[-0.03em] leading-tight text-neutral-900">
          Post a lost or found item
        </h1>
        <p className="mt-1.5 text-[0.9375rem] text-neutral-600">
          Add clear details and an optional photo. Photos are compressed locally with EXIF GPS
          metadata stripped before upload.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-6 bg-white border border-neutral-200 rounded-2xl shadow-sm p-5 sm:p-8 space-y-6"
      >
        <div>
          <span className="block text-[0.8125rem] font-medium text-neutral-800 mb-2">
            Report type
          </span>
          <div
            role="group"
            aria-label="Report type"
            className="grid grid-cols-2 sm:inline-flex rounded-xl p-1 bg-neutral-100 border border-neutral-200 gap-1"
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
              className={`inline-flex items-center justify-center gap-2 px-6 py-2 rounded-lg text-[0.875rem] font-semibold border transition-colors ${
                type === 'lost'
                  ? 'bg-white text-neutral-900 border-neutral-200 shadow-sm'
                  : 'border-transparent text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full ${
                  type === 'lost' ? 'bg-rose-600' : 'bg-neutral-400'
                }`}
              />
              Lost
            </button>
            <button
              type="button"
              disabled={submitting}
              aria-pressed={type === 'found'}
              onClick={() => setType('found')}
              className={`inline-flex items-center justify-center gap-2 px-6 py-2 rounded-lg text-[0.875rem] font-semibold border transition-colors ${
                type === 'found'
                  ? 'bg-white text-neutral-900 border-neutral-200 shadow-sm'
                  : 'border-transparent text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full ${
                  type === 'found' ? 'bg-emerald-600' : 'bg-neutral-400'
                }`}
              />
              Found
            </button>
          </div>
        </div>

        {linkedLostItemId && type === 'found' && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono-tabular text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-blue-800">
                Linked report
              </p>
              <p className="mt-0.5 text-[0.8125rem] text-blue-900">
                This post will be linked directly to the selected lost item report.
              </p>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setLinkedLostItemId('')}
              className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[0.75rem] font-medium text-blue-900 hover:bg-blue-100/60 dark:hover:bg-blue-950/60 shrink-0 transition-colors"
            >
              Unlink
            </button>
          </div>
        )}

        <div className="pt-5 border-t border-neutral-200 grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="sm:col-span-2">
            <label
              htmlFor="item-title"
              className="block text-[0.8125rem] font-medium text-neutral-800 mb-1.5"
            >
              Title
            </label>
            <input
              id="item-title"
              type="text"
              value={title}
              disabled={submitting}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                type === 'found'
                  ? 'e.g., Blue Hydroflask Bottle'
                  : 'e.g., Black Wireless Earbuds Case'
              }
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
            />
            {fieldErrors.title && (
              <p role="alert" className="mt-1.5 text-[0.8125rem] text-rose-700">
                {fieldErrors.title}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="item-category"
              className="block text-[0.8125rem] font-medium text-neutral-800 mb-1.5"
            >
              Category
            </label>
            <select
              id="item-category"
              value={category}
              disabled={submitting}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="item-zone"
              className="block text-[0.8125rem] font-medium text-neutral-800 mb-1.5"
            >
              Campus zone
            </label>
            <select
              id="item-zone"
              value={zoneId}
              disabled={submitting}
              onChange={(e) => setZoneId(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
            >
              <option value="">Auto-detect from location</option>
              {CAMPUS_ZONES.map((zone) => (
                <option key={zone.id} value={zone.id}>
                  {zone.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="item-location"
              className="block text-[0.8125rem] font-medium text-neutral-800 mb-1.5"
            >
              Location
            </label>
            <input
              id="item-location"
              type="text"
              value={location}
              disabled={submitting}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Central Library, 2nd floor"
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
            />
            {fieldErrors.location && (
              <p role="alert" className="mt-1.5 text-[0.8125rem] text-rose-700">
                {fieldErrors.location}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="item-occurred-at"
              className="block text-[0.8125rem] font-medium text-neutral-800 mb-1.5"
            >
              When {type === 'found' ? 'found' : 'lost'} (optional)
            </label>
            <input
              id="item-occurred-at"
              type="datetime-local"
              value={occurredAt}
              disabled={submitting}
              onChange={(e) => setOccurredAt(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 font-mono-tabular transition-colors"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor="item-description"
              className="block text-[0.8125rem] font-medium text-neutral-800"
            >
              Description
            </label>
            <span className="font-mono-tabular text-[0.6875rem] text-neutral-500">
              {description.trim().length}/1000
            </span>
          </div>
          <textarea
            id="item-description"
            rows={4}
            value={description}
            disabled={submitting}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe distinguishing marks, color, brand, or when you noticed it."
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 resize-y transition-colors"
          />
          {fieldErrors.description && (
            <p role="alert" className="mt-1.5 text-[0.8125rem] text-rose-700">
              {fieldErrors.description}
            </p>
          )}
        </div>

        {type === 'found' && (
          <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label
                htmlFor="item-verification"
                className="block text-[0.8125rem] font-semibold text-neutral-900"
              >
                Verification question
              </label>
              <span className="rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 font-mono-tabular text-[0.6875rem] font-medium uppercase tracking-[0.04em] text-neutral-600">
                Required
              </span>
            </div>
            <p className="text-[0.8125rem] text-neutral-600">
              Ask something only the true owner knows. Your email stays hidden until you approve
              their answer.
            </p>
            <input
              id="item-verification"
              type="text"
              value={verificationQuestion}
              disabled={submitting}
              onChange={(e) => setVerificationQuestion(e.target.value)}
              placeholder="e.g., What sticker is on the back?"
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/25 transition-colors"
            />
            {fieldErrors.verificationQuestion && (
              <p role="alert" className="text-[0.8125rem] text-rose-700">
                {fieldErrors.verificationQuestion}
              </p>
            )}
          </div>
        )}

        <div className="pt-5 border-t border-neutral-200 space-y-3">
          <label
            htmlFor="item-image"
            className="block text-[0.8125rem] font-medium text-neutral-800"
          >
            Photo (optional)
          </label>
          {previewUrl ? (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                <img
                  src={previewUrl}
                  alt="Selected item preview"
                  className="w-32 h-24 object-cover rounded-lg border border-neutral-200 shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <p className="text-[0.875rem] font-medium text-neutral-900 truncate">
                    {imageFile?.name}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono-tabular text-[0.7rem] font-medium text-emerald-800">
                      {compressionStats
                        ? `Compressed ${formatBytes(compressionStats.originalBytes)} → ${formatBytes(compressionStats.compressedBytes)} · EXIF stripped`
                        : formatBytes(imageFile?.size || 0)}
                    </span>
                  </div>
                  {detectedColors.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                      <span className="font-mono-tabular text-[0.6875rem] uppercase tracking-[0.05em] text-neutral-500 mr-0.5">
                        Colors
                      </span>
                      {detectedColors.map((color, idx) => (
                        <span
                          key={`${color.hex}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-2.5 py-0.5 font-mono-tabular text-[0.7rem] text-neutral-800"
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
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={clearImage}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-100 transition-colors self-start shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-neutral-200">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowRedaction(true)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[0.8125rem] font-medium transition-colors ${
                    isSensitiveCategory
                      ? 'bg-amber-600 text-white hover:bg-amber-700'
                      : 'border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                  Blur sensitive info
                </button>
                <button
                  type="button"
                  disabled={submitting || analyzingDraft}
                  onClick={handleAutoFillDraft}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-subtle text-accent px-3.5 py-1.5 text-[0.8125rem] font-medium hover:bg-accent/10 disabled:opacity-60 transition-colors"
                >
                  {analyzingDraft ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {analyzingDraft ? 'Analyzing...' : 'Auto-fill from photo'}
                </button>
                {isSensitiveCategory && (
                  <span className="text-[0.75rem] text-amber-800">
                    Recommended: hide roll numbers or card details before posting.
                  </span>
                )}
              </div>
            </div>
          ) : (
            <label
              htmlFor="item-image"
              className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-4 py-8 cursor-pointer hover:border-accent hover:bg-accent-subtle/40 transition-colors"
            >
              {compressing ? (
                <Loader2 className="w-6 h-6 animate-spin text-accent" aria-hidden="true" />
              ) : (
                <ImagePlus className="w-6 h-6 text-neutral-500" aria-hidden="true" />
              )}
              <span className="text-[0.875rem] font-medium text-neutral-800">
                {compressing ? 'Compressing & stripping EXIF...' : 'Upload JPEG, PNG, or WebP'}
              </span>
              <span className="font-mono-tabular text-[0.75rem] text-neutral-600">
                Up to 15 MB raw · auto-compressed under 4 MB
              </span>
            </label>
          )}
          <input
            ref={fileInputRef}
            id="item-image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={submitting || compressing}
            onChange={handleFileChange}
            className="sr-only"
          />
          {fieldErrors.image && (
            <p role="alert" className="text-[0.8125rem] text-rose-700">
              {fieldErrors.image}
            </p>
          )}
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[0.875rem] text-rose-800"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="pt-4 border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {submitting ? (
            <div className="flex items-center gap-2 text-[0.875rem] text-neutral-700">
              <Loader2 className="w-4 h-4 animate-spin text-accent" aria-hidden="true" />
              <span>Uploading photo and queuing AI visual matching...</span>
            </div>
          ) : (
            <p className="text-[0.8125rem] text-neutral-600">
              Your email stays private until a claim is approved.
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || compressing}
            className="inline-flex items-center justify-center rounded-xl shadow-sm bg-accent text-white px-5 py-2.5 text-[0.875rem] font-medium hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            {submitting ? 'Posting item...' : 'Post item'}
          </button>
        </div>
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

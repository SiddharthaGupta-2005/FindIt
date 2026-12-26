import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { itemsApi } from '../lib/api.js';
import {
  ALLOWED_IMAGE_TYPES,
  CATEGORIES,
  MAX_IMAGE_BYTES,
} from '../lib/constants.js';
import { useToast } from '../components/ToastProvider.jsx';

export function PostItemPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const fileInputRef = useRef(null);

  const paramType = searchParams.get('type');
  const paramCategory = searchParams.get('category');
  const paramLocation = searchParams.get('location');

  const initialType = paramType === 'found' ? 'found' : 'lost';
  const initialCategory = CATEGORIES.some((c) => c.value === paramCategory)
    ? paramCategory
    : 'electronics';
  const initialLocation = paramLocation || '';

  const [type, setType] = useState(initialType);
  const [linkedLostItemId, setLinkedLostItemId] = useState(
    () => searchParams.get('lostItemId') || ''
  );
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(initialCategory);
  const [location, setLocation] = useState(initialLocation);
  const [description, setDescription] = useState('');
  const [verificationQuestion, setVerificationQuestion] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      clearImage();
      setFieldErrors((prev) => ({
        ...prev,
        image: 'Only JPEG, PNG, and WebP images are allowed.',
      }));
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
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
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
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
        <h1 className="text-[2rem] font-bold tracking-[-0.03em] text-neutral-900">
          Post a lost or found item
        </h1>
        <p className="mt-1.5 text-[0.9375rem] text-neutral-600">
          Add clear details and an optional photo so AI matching can pair lost and found reports
          faster.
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
            className="inline-flex rounded-xl p-1 bg-neutral-100 border border-neutral-200"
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
              className={`px-6 py-1.5 rounded-lg text-[0.875rem] font-medium transition-colors ${
                type === 'lost'
                  ? 'bg-neutral-900 text-white shadow-sm'
                  : 'text-neutral-700 hover:text-neutral-900'
              }`}
            >
              Lost
            </button>
            <button
              type="button"
              disabled={submitting}
              aria-pressed={type === 'found'}
              onClick={() => setType('found')}
              className={`px-6 py-1.5 rounded-lg text-[0.875rem] font-medium transition-colors ${
                type === 'found'
                  ? 'bg-neutral-900 text-white shadow-sm'
                  : 'text-neutral-700 hover:text-neutral-900'
              }`}
            >
              Found
            </button>
          </div>
        </div>

        {linkedLostItemId && type === 'found' && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 flex items-center justify-between gap-3">
            <p className="text-[0.8125rem] text-blue-900">
              This post will be linked directly to the selected lost item report.
            </p>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setLinkedLostItemId('')}
              className="text-[0.8125rem] font-medium text-blue-900 underline hover:no-underline shrink-0"
            >
              Unlink
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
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
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:border-accent"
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
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:border-accent"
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
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:border-accent"
            />
            {fieldErrors.location && (
              <p role="alert" className="mt-1.5 text-[0.8125rem] text-rose-700">
                {fieldErrors.location}
              </p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="item-description"
            className="block text-[0.8125rem] font-medium text-neutral-800 mb-1.5"
          >
            Description
          </label>
          <textarea
            id="item-description"
            rows={4}
            value={description}
            disabled={submitting}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe distinguishing marks, color, brand, or when you noticed it."
            className="w-full px-3 py-2 border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:border-accent resize-y"
          />
          {fieldErrors.description && (
            <p role="alert" className="mt-1.5 text-[0.8125rem] text-rose-700">
              {fieldErrors.description}
            </p>
          )}
        </div>

        {type === 'found' && (
          <div className="bg-neutral-50 border border-neutral-200 p-4">
            <label
              htmlFor="item-verification"
              className="block text-[0.8125rem] font-medium text-neutral-900 mb-1"
            >
              Verification question
            </label>
            <p className="text-[0.8125rem] text-neutral-600 mb-2.5">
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
              className="w-full px-3.5 py-2 rounded-xl border border-neutral-300 bg-white text-[0.9375rem] text-neutral-900 focus:border-accent"
            />
            {fieldErrors.verificationQuestion && (
              <p role="alert" className="mt-1.5 text-[0.8125rem] text-rose-700">
                {fieldErrors.verificationQuestion}
              </p>
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="item-image"
            className="block text-[0.8125rem] font-medium text-neutral-800 mb-1.5"
          >
            Photo (optional)
          </label>
          {previewUrl ? (
            <div className="border border-neutral-200 bg-neutral-50 p-3 flex flex-col sm:flex-row sm:items-center gap-4">
              <img
                src={previewUrl}
                alt="Selected item preview"
                className="w-32 h-24 object-cover border border-neutral-200"
              />
              <div className="flex-1 min-w-0">
                <p className="text-[0.875rem] font-medium text-neutral-900 truncate">
                  {imageFile?.name}
                </p>
                <p className="font-mono-tabular text-[0.75rem] text-neutral-600 mt-0.5">
                  {((imageFile?.size || 0) / 1024).toFixed(0)} KB
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={clearImage}
                className="inline-flex items-center gap-1.5 border border-neutral-300 bg-white px-3 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-100 transition-colors self-start sm:self-center"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Remove
              </button>
            </div>
          ) : (
            <label
              htmlFor="item-image"
              className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-4 py-8 cursor-pointer hover:border-accent hover:bg-accent-subtle/40 transition-colors"
            >
              <ImagePlus className="w-6 h-6 text-neutral-500" aria-hidden="true" />
              <span className="text-[0.875rem] font-medium text-neutral-800">
                Upload JPEG, PNG, or WebP
              </span>
              <span className="font-mono-tabular text-[0.75rem] text-neutral-600">
                Max size 4 MB
              </span>
            </label>
          )}
          <input
            ref={fileInputRef}
            id="item-image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={submitting}
            onChange={handleFileChange}
            className="sr-only"
          />
          {fieldErrors.image && (
            <p role="alert" className="mt-1.5 text-[0.8125rem] text-rose-700">
              {fieldErrors.image}
            </p>
          )}
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 border border-rose-200 bg-rose-50 px-4 py-3 text-[0.875rem] text-rose-800"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="pt-4 border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {submitting ? (
            <div className="flex items-center gap-2 text-[0.875rem] text-neutral-700">
              <Loader2 className="w-4 h-4 animate-spin text-accent" aria-hidden="true" />
              <span>Uploading photo and running AI visual matching...</span>
            </div>
          ) : (
            <p className="text-[0.8125rem] text-neutral-600">
              Your email stays private until a claim is approved.
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center rounded-xl shadow-sm bg-accent text-white px-5 py-2.5 text-[0.875rem] font-medium hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            {submitting ? 'Posting item...' : 'Post item'}
          </button>
        </div>
      </form>
    </main>
  );
}

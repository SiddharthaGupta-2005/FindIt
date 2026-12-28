import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Camera, Loader2, RotateCcw, X } from 'lucide-react';
import { itemsApi } from '../lib/api.js';
import { compressAndStripExif } from '../lib/compressImage.js';
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_RAW_IMAGE_BYTES } from '../lib/constants.js';
import { ItemIllustration } from './ItemIllustration.jsx';
import { Modal } from './Modal.jsx';
import { StatusBadge } from './StatusBadge.jsx';

export function VisualSearchModal({ onClose }) {
  const inputRef = useRef(null);
  const abortControllerRef = useRef(null);
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [searched, setSearched] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleClose() {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    onClose?.();
  }

  function handleReset() {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setResults([]);
    setSearched(false);
    setError('');
    setSearching(false);
    setPreviewUrl('');
    if (inputRef.current) inputRef.current.value = '';
  }

  async function processFile(file) {
    if (!file) return;

    abortControllerRef.current?.abort();
    abortControllerRef.current = null;

    setResults([]);
    setSearched(false);
    setError('');
    setPreviewUrl('');

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError('Only JPEG, PNG, and WebP images are supported.');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    if (file.size > MAX_RAW_IMAGE_BYTES) {
      setError('Please pick an image smaller than 15 MB.');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setSearching(true);

    try {
      const compressed = await compressAndStripExif(file, {
        maxDimension: 1200,
        quality: 0.82,
      });

      if (controller.signal.aborted || abortControllerRef.current !== controller) {
        return;
      }

      if (compressed.compressedBytes > MAX_IMAGE_BYTES) {
        setResults([]);
        setError('Compressed image still exceeds 4 MB.');
        return;
      }

      setPreviewUrl(URL.createObjectURL(compressed.file));

      const formData = new FormData();
      formData.append('image', compressed.file);
      const data = await itemsApi.visualSearch(formData, controller.signal);

      if (controller.signal.aborted || abortControllerRef.current !== controller) {
        return;
      }

      setResults(data?.items || []);
      setSearched(true);
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        return;
      }
      setResults([]);
      setSearched(false);
      setError(err?.message || 'Visual search failed. Please try again.');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setSearching(false);
      }
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function handleFileSelect(event) {
    processFile(event.target.files?.[0]);
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    if (searching) return;
    processFile(event.dataTransfer?.files?.[0]);
  }

  return (
    <Modal onClose={handleClose} ariaLabelledBy="visual-search-title" overlayClassName="p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-accent-subtle text-accent">
              <Camera className="w-4 h-4" aria-hidden="true" />
            </span>
            <h2
              id="visual-search-title"
              className="text-base font-semibold tracking-tight text-neutral-900"
            >
              Search by photo
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <kbd
              aria-hidden="true"
              className="hidden sm:inline-flex items-center rounded-md border border-neutral-200 bg-neutral-100 px-1.5 py-0.5 font-mono-tabular text-[11px] font-medium text-neutral-500"
            >
              ESC
            </kbd>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close visual search"
              className="p-1.5 rounded-lg text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-auto space-y-4">
          <label
            htmlFor="visual-search-input"
            onDragOver={(e) => {
              e.preventDefault();
              if (!searching) setIsDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) {
                setIsDragging(false);
              }
            }}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed px-4 py-8 cursor-pointer transition-colors ${
              isDragging
                ? 'border-accent bg-accent-subtle'
                : 'border-neutral-300 bg-neutral-100 hover:border-accent hover:bg-accent-subtle'
            }`}
          >
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Query preview"
                className="w-28 h-20 object-cover rounded-xl border border-neutral-200 shadow-sm"
              />
            ) : (
              <span className="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-neutral-200 bg-white text-accent">
                <Camera className="w-5 h-5" aria-hidden="true" />
              </span>
            )}
            <span className="text-sm font-semibold text-neutral-900">
              {searching
                ? 'Finding visually similar items...'
                : 'Drop or upload a photo to match open items'}
            </span>
            <span className="font-mono-tabular text-[11px] text-neutral-500 text-center">
              JPEG, PNG, or WebP · Used only to search — never saved.
            </span>
          </label>
          <input
            ref={inputRef}
            id="visual-search-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileSelect}
            disabled={searching}
            className="sr-only"
          />

          {!searching && (previewUrl || results.length > 0 || searched) && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Try another photo
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {searching && (
            <div
              role="status"
              className="flex items-center justify-center gap-2 py-4 text-sm text-neutral-600"
            >
              <Loader2 className="w-4 h-4 animate-spin text-accent" aria-hidden="true" />
              <span>Searching similar items...</span>
            </div>
          )}

          {!searching && searched && results.length === 0 && (
            <p className="text-center text-sm text-neutral-600 py-6">
              No visually similar open items found yet.
            </p>
          )}

          {!searching && results.length > 0 && (
            <ul className="divide-y divide-neutral-200 border border-neutral-200 rounded-2xl overflow-hidden bg-white">
              {results.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/items/${item.id}`}
                    onClick={handleClose}
                    className="flex items-center gap-3 p-3.5 hover:bg-neutral-50 transition-colors"
                  >
                    <div className="w-14 h-14 shrink-0 rounded-xl bg-neutral-100 border border-neutral-200 overflow-hidden flex items-center justify-center">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ItemIllustration category={item.category} title={item.title} compact />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-neutral-900 truncate">
                        {item.title}
                      </p>
                      <p className="font-mono-tabular text-xs text-neutral-500 truncate mt-0.5">
                        {item.location}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="inline-flex items-center rounded-md border border-blue-200 dark:border-blue-500/25 bg-accent-subtle text-accent px-2 py-0.5 font-mono-tabular text-[11px] font-semibold">
                        {Math.round((item.similarityScore || 0) * 100)}%
                      </span>
                      <StatusBadge value={item.type} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}

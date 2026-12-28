import { useRef, useState } from 'react';
import { AlertCircle, Check, Eraser, Shield, Undo2, X } from 'lucide-react';
import { Modal } from './Modal.jsx';

function normalizeRect(start, end) {
  const x = Math.max(0, Math.min(start.x, end.x));
  const y = Math.max(0, Math.min(start.y, end.y));
  const w = Math.min(1 - x, Math.abs(end.x - start.x));
  const h = Math.min(1 - y, Math.abs(end.y - start.y));
  return { x, y, w, h };
}

function getRelativePoint(event, rect) {
  const clientX = event.touches ? event.touches[0].clientX : event.clientX;
  const clientY = event.touches ? event.touches[0].clientY : event.clientY;
  return {
    x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
  };
}

export function RedactionCanvas({ imageUrl, fileName = 'redacted.webp', onApply, onClose }) {
  const stageRef = useRef(null);
  const imgRef = useRef(null);
  const [boxes, setBoxes] = useState([]);
  const [draftStart, setDraftStart] = useState(null);
  const [draftBox, setDraftBox] = useState(null);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');

  function handlePointerDown(event) {
    if (!stageRef.current) return;
    event.preventDefault();
    const bounds = stageRef.current.getBoundingClientRect();
    const pt = getRelativePoint(event, bounds);
    setDraftStart(pt);
    setDraftBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
  }

  function handlePointerMove(event) {
    if (!draftStart || !stageRef.current) return;
    event.preventDefault();
    const bounds = stageRef.current.getBoundingClientRect();
    const pt = getRelativePoint(event, bounds);
    setDraftBox(normalizeRect(draftStart, pt));
  }

  function handlePointerUp() {
    if (draftBox && draftBox.w >= 0.015 && draftBox.h >= 0.015) {
      setBoxes((prev) => [...prev, draftBox]);
      if (error) setError('');
    }
    setDraftStart(null);
    setDraftBox(null);
  }

  async function handleApply() {
    if (!imgRef.current || boxes.length === 0) {
      onClose?.();
      return;
    }

    setError('');
    setApplying(true);
    try {
      const img = imgRef.current;
      const width = img.naturalWidth || img.width || 800;
      const height = img.naturalHeight || img.height || 600;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not initialize image canvas. Please try again.');
      }
      ctx.drawImage(img, 0, 0, width, height);

      for (const box of boxes) {
        const bx = Math.round(box.x * width);
        const by = Math.round(box.y * height);
        const bw = Math.max(1, Math.round(box.w * width));
        const bh = Math.max(1, Math.round(box.h * height));

        // Pixelated mosaic pass followed by dark privacy mask
        const blockSize = Math.max(8, Math.round(Math.min(bw, bh) / 4));
        const sampleW = Math.max(1, Math.ceil(bw / blockSize));
        const sampleH = Math.max(1, Math.ceil(bh / blockSize));
        const temp = document.createElement('canvas');
        temp.width = sampleW;
        temp.height = sampleH;
        const tctx = temp.getContext('2d');
        if (!tctx) {
          throw new Error('Could not process redaction mask. Please try again.');
        }
        tctx.drawImage(canvas, bx, by, bw, bh, 0, 0, sampleW, sampleH);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(temp, 0, 0, sampleW, sampleH, bx, by, bw, bh);
        ctx.fillStyle = 'rgba(17, 19, 21, 0.88)';
        ctx.fillRect(bx, by, bw, bh);
      }

      const blob = await new Promise((resolve, reject) => {
        try {
          canvas.toBlob(
            (res) => {
              if (res) {
                resolve(res);
                return;
              }
              try {
                canvas.toBlob((jpeg) => resolve(jpeg), 'image/jpeg', 0.9);
              } catch (jpegErr) {
                reject(jpegErr);
              }
            },
            'image/webp',
            0.9
          );
        } catch (err) {
          reject(err);
        }
      });

      if (!blob) {
        setError('Could not export the redacted image. Please try another photo or try again.');
        return;
      }

      const outputType = blob.type || 'image/webp';
      const base = String(fileName).replace(/\.[^.]+$/, '');
      const ext = outputType === 'image/jpeg' ? 'jpg' : 'webp';
      const redactedFile = new File([blob], `${base}-redacted.${ext}`, {
        type: outputType,
        lastModified: Date.now(),
      });
      onApply?.(redactedFile);
      onClose?.();
    } catch (err) {
      setError(err?.message || 'Could not apply redactions. Please try again.');
    } finally {
      setApplying(false);
    }
  }

  return (
    <Modal
      onClose={onClose}
      ariaLabelledBy="redaction-dialog-title"
      closeDisabled={applying}
      overlayClassName="p-4"
    >
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Shield className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
            <h2
              id="redaction-dialog-title"
              className="text-base font-bold tracking-tight text-neutral-900 truncate"
            >
              Blur sensitive info
            </h2>
            {boxes.length > 0 && (
              <span className="rounded-md border border-neutral-200 bg-neutral-100 px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-neutral-700 shrink-0">
                {boxes.length} {boxes.length === 1 ? 'mask' : 'masks'}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={applying}
            onClick={onClose}
            aria-label="Close redaction tool"
            className="p-1.5 rounded-lg text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 disabled:opacity-40 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-auto flex-1 space-y-3">
          <p className="text-[0.8125rem] text-neutral-600">
            Drag rectangles over ID numbers, phone numbers, or personal details before uploading.
          </p>
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          <div className="flex justify-center bg-neutral-950/90 rounded-xl overflow-hidden border border-neutral-200">
            <div
              ref={stageRef}
              onMouseDown={handlePointerDown}
              onMouseMove={handlePointerMove}
              onMouseUp={handlePointerUp}
              onMouseLeave={handlePointerUp}
              onTouchStart={handlePointerDown}
              onTouchMove={handlePointerMove}
              onTouchEnd={handlePointerUp}
              className="relative inline-block select-none touch-none cursor-crosshair"
            >
              <img
                ref={imgRef}
                src={imageUrl}
                alt="Photo to redact"
                draggable={false}
                className="block max-h-[55vh] max-w-full w-auto h-auto pointer-events-none select-none"
              />
              {[...boxes, ...(draftBox ? [draftBox] : [])].map((box, idx) => (
                <div
                  key={idx}
                  className="absolute border border-white/75 pointer-events-none"
                  style={{
                    left: `${box.x * 100}%`,
                    top: `${box.y * 100}%`,
                    width: `${box.w * 100}%`,
                    height: `${box.h * 100}%`,
                    backgroundColor: 'rgba(11, 13, 17, 0.92)',
                    backgroundImage:
                      'repeating-conic-gradient(rgba(255,255,255,0.08) 0% 25%, transparent 0% 50%)',
                    backgroundSize: '10px 10px',
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={boxes.length === 0 || applying}
              onClick={() => {
                setBoxes((prev) => prev.slice(0, -1));
                if (error) setError('');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              Undo
            </button>
            <button
              type="button"
              disabled={boxes.length === 0 || applying}
              onClick={() => {
                setBoxes([]);
                if (error) setError('');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-[0.8125rem] font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 transition-colors"
            >
              <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
              Clear all
            </button>
          </div>
          <button
            type="button"
            disabled={applying}
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 rounded-xl shadow-sm bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover disabled:opacity-60 transition-colors"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            {applying ? 'Applying...' : 'Apply redactions'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

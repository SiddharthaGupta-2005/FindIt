import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Printer, Share2, X } from 'lucide-react';
import { getZoneLabel } from '../lib/campusZones.js';
import { formatShortDate } from '../lib/constants.js';
import { useToast } from './ToastProvider.jsx';

export function PosterModal({ item, onClose }) {
  const toast = useToast();
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/items/${item.id}`
      : `/items/${item.id}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 280,
      margin: 1,
      color: { dark: '#111315', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [shareUrl]);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function handleCopyOrShare() {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${item.type.toUpperCase()}: ${item.title}`,
          text: `Help reunite this campus item on FindIt: ${item.title}`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy if share cancelled/unavailable
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success('Poster link copied.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Unable to copy link.');
    }
  }

  async function handleDownloadPng() {
    setDownloading(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Swiss-grid white poster background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 1080, 1350);

      // Header accent bar
      ctx.fillStyle = item.type === 'lost' ? '#be123c' : '#047857';
      ctx.fillRect(0, 0, 1080, 180);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 88px Inter, system-ui, sans-serif';
      ctx.fillText(item.type === 'lost' ? 'LOST ITEM' : 'FOUND ITEM', 72, 118);

      ctx.font = '500 28px Inter, system-ui, sans-serif';
      ctx.fillText('FINDIT CAMPUS', 790, 112);

      // Photo area (best-effort CORS load)
      let photoDrawn = false;
      if (item.imageUrl) {
        try {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = item.imageUrl;
          });
          const scale = Math.min(936 / img.width, 520 / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          ctx.fillStyle = '#f3f4f6';
          ctx.fillRect(72, 224, 936, 520);
          ctx.drawImage(img, 72 + (936 - w) / 2, 224 + (520 - h) / 2, w, h);
          photoDrawn = true;
        } catch {
          photoDrawn = false;
        }
      }

      if (!photoDrawn) {
        ctx.fillStyle = '#f3f4f6';
        ctx.fillRect(72, 224, 936, 260);
        ctx.fillStyle = '#6b7280';
        ctx.font = '600 32px Inter, system-ui, sans-serif';
        ctx.fillText('No photo available — see description below', 72, 365);
      }

      const textStartY = photoDrawn ? 830 : 570;
      ctx.fillStyle = '#111315';
      ctx.font = '700 54px Inter, system-ui, sans-serif';
      ctx.fillText(String(item.title || '').slice(0, 32), 72, textStartY);

      ctx.fillStyle = '#4b5563';
      ctx.font = '500 30px Inter, system-ui, sans-serif';
      const zoneText = item.zoneId ? getZoneLabel(item.zoneId) : item.location;
      ctx.fillText(`Location: ${zoneText}`.slice(0, 48), 72, textStartY + 64);
      ctx.fillText(`Reported: ${formatShortDate(item.createdAt)}`, 72, textStartY + 114);

      // Divider
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(72, 1020);
      ctx.lineTo(1008, 1020);
      ctx.stroke();

      // QR code footer
      const qr = await QRCode.toDataURL(shareUrl, { width: 240, margin: 1 });
      const qrImg = new Image();
      await new Promise((resolve, reject) => {
        qrImg.onload = resolve;
        qrImg.onerror = reject;
        qrImg.src = qr;
      });
      ctx.drawImage(qrImg, 72, 1054, 220, 220);

      ctx.fillStyle = '#111315';
      ctx.font = '700 38px Inter, system-ui, sans-serif';
      ctx.fillText('Scan to claim on FindIt', 330, 1138);
      ctx.fillStyle = '#4b5563';
      ctx.font = '400 26px Inter, system-ui, sans-serif';
      ctx.fillText('Emails remain private until verified.', 330, 1190);
      ctx.fillStyle = '#1b4fd8';
      ctx.font = '500 22px monospace';
      ctx.fillText(shareUrl.slice(0, 52), 330, 1244);

      const link = document.createElement('a');
      link.download = `findit-${item.type}-${item.id.slice(0, 8)}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      toast.success('WhatsApp card downloaded.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="poster-modal-title"
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="no-print px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
          <h2 id="poster-modal-title" className="text-[1.0625rem] font-semibold text-neutral-900">
            Share &amp; print poster
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close poster modal"
            className="p-1.5 rounded-lg text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-auto flex-1">
          <div className="printable-poster border-2 border-neutral-900 dark:border-neutral-500 rounded-xl overflow-hidden bg-white text-neutral-900">
            <div
              className={`px-6 py-4 text-white flex items-center justify-between gap-3 ${
                item.type === 'lost' ? 'bg-rose-700' : 'bg-emerald-700'
              }`}
            >
              <span className="text-[1.5rem] font-bold tracking-[-0.03em] uppercase leading-none">
                {item.type === 'lost' ? 'Lost Item' : 'Found Item'}
              </span>
              <span className="font-mono-tabular text-[0.6875rem] font-semibold uppercase tracking-[0.08em] opacity-90 shrink-0">
                FindIt Campus
              </span>
            </div>

            {item.imageUrl && (
              <div className="bg-neutral-100 border-b border-neutral-200 h-52 flex items-center justify-center overflow-hidden">
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="p-6 space-y-4">
              <div>
                <h3 className="text-[1.375rem] font-bold tracking-[-0.025em] leading-snug text-neutral-900">
                  {item.title}
                </h3>
                <div className="mt-3 pt-3 border-t border-neutral-200 grid grid-cols-2 gap-3 text-[0.75rem]">
                  <div className="min-w-0">
                    <p className="font-mono-tabular text-[0.625rem] uppercase tracking-[0.06em] text-neutral-500">
                      Location
                    </p>
                    <p className="mt-0.5 font-mono-tabular font-medium text-neutral-800 truncate">
                      {item.zoneId ? getZoneLabel(item.zoneId) : item.location}
                    </p>
                  </div>
                  <div>
                    <p className="font-mono-tabular text-[0.625rem] uppercase tracking-[0.06em] text-neutral-500">
                      Reported
                    </p>
                    <p className="mt-0.5 font-mono-tabular font-medium text-neutral-800">
                      {formatShortDate(item.createdAt)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-neutral-200 flex items-center gap-4">
                {qrDataUrl ? (
                  <div
                    style={{ backgroundColor: '#ffffff' }}
                    className="p-1.5 border border-neutral-200 rounded-lg shrink-0"
                  >
                    <img
                      src={qrDataUrl}
                      alt="QR code to claim item on FindIt"
                      className="w-24 h-24 block rounded"
                    />
                  </div>
                ) : (
                  <div
                    className="w-24 h-24 bg-neutral-100 border border-neutral-200 rounded-lg shrink-0 flex items-center justify-center text-[0.7rem] text-neutral-500 font-mono-tabular"
                    aria-label="QR code loading"
                  >
                    QR
                  </div>
                )}
                <div className="min-w-0 space-y-1">
                  <p className="text-[0.9375rem] font-semibold tracking-[-0.01em] text-neutral-900">
                    Scan to claim on FindIt
                  </p>
                  <p className="text-[0.75rem] text-neutral-600">
                    Contact emails stay hidden until ownership is verified.
                  </p>
                  <p className="font-mono-tabular text-[0.7rem] text-accent truncate">
                    {shareUrl}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="no-print px-5 py-4 border-t border-neutral-200 flex flex-wrap items-center gap-2.5 justify-end">
          <button
            type="button"
            onClick={handleCopyOrShare}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-50 transition-colors"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            ) : typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {copied ? 'Copied' : 'Copy link'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-[0.8125rem] font-medium text-neutral-800 hover:bg-neutral-50 transition-colors"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Print flyer
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover disabled:opacity-60 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {downloading ? 'Rendering...' : 'Download WhatsApp card'}
          </button>
        </div>
      </div>
    </div>
  );
}

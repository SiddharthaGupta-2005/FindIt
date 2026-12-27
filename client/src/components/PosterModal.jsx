import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, MapPin, Package, Printer, Share2, X } from 'lucide-react';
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

  const locationSummary = item.zoneId
    ? `${getZoneLabel(item.zoneId)}${item.location ? ` · ${item.location}` : ''}`
    : item.location;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="poster-modal-title"
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-4"
    >
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="no-print px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-3 shrink-0">
          <h2 id="poster-modal-title" className="text-base font-bold tracking-tight text-neutral-900">
            Share / Print Campus Poster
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

        <div className="p-4 overflow-y-auto flex-1">
          <div
            style={{ backgroundColor: '#ffffff', color: '#111315' }}
            className="printable-poster border-2 border-neutral-900 dark:border-neutral-300 rounded-xl p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-3 pb-3" style={{ borderBottom: '1px solid #e2e5e9' }}>
              <span
                style={{ backgroundColor: '#111315', color: '#ffffff' }}
                className="rounded-md font-mono-tabular text-[11px] font-bold px-2.5 py-1 uppercase tracking-[0.06em] leading-none"
              >
                {item.type === 'lost' ? 'Lost on campus' : 'Found on campus'}
              </span>
              <span
                style={{ color: '#525860' }}
                className="font-mono-tabular text-[11px] font-medium shrink-0"
              >
                FindIt.campus
              </span>
            </div>

            <div
              className="h-36 sm:h-40 rounded-lg overflow-hidden flex items-center justify-center"
              style={{
                backgroundColor: '#f1f5f9',
                border: '1px solid #e2e5e9',
                backgroundImage:
                  'linear-gradient(to right, rgba(27,79,216,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(27,79,216,0.06) 1px, transparent 1px)',
                backgroundSize: '18px 18px',
              }}
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-1.5" style={{ color: '#525860' }}>
                  <Package className="w-10 h-10 stroke-[1.5]" aria-hidden="true" />
                  <span className="font-mono-tabular text-[10px] uppercase tracking-[0.06em]">
                    No photo attached
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <h3
                style={{ color: '#111315' }}
                className="text-lg font-bold tracking-tight leading-snug line-clamp-2"
              >
                {item.title}
              </h3>
              <p
                style={{ color: '#525860' }}
                className="flex items-center gap-1.5 text-xs font-medium"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{locationSummary}</span>
              </p>
            </div>

            <div
              className="pt-3.5 flex items-center justify-between gap-3"
              style={{ borderTop: '1px solid #e2e5e9' }}
            >
              <div className="min-w-0 space-y-0.5">
                <p style={{ color: '#111315' }} className="text-xs sm:text-[0.8125rem] font-bold">
                  Scan to claim on FindIt
                </p>
                <p style={{ color: '#525860' }} className="text-[11px] leading-snug">
                  Contact details stay hidden until verified.
                </p>
              </div>
              {qrDataUrl ? (
                <div
                  style={{ backgroundColor: '#ffffff', border: '1px solid #e2e5e9' }}
                  className="p-1.5 rounded-lg shrink-0"
                >
                  <img
                    src={qrDataUrl}
                    alt="QR code to claim item on FindIt"
                    className="w-20 h-20 block rounded-sm"
                  />
                </div>
              ) : (
                <div
                  style={{ backgroundColor: '#f3f4f6', border: '1px solid #e2e5e9', color: '#525860' }}
                  className="w-20 h-20 rounded-lg shrink-0 flex items-center justify-center text-[10px] font-mono-tabular"
                  aria-label="QR code loading"
                >
                  QR
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="no-print px-4 py-3 border-t border-neutral-200 grid grid-cols-3 gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyOrShare}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 transition-colors"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
            ) : typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {copied ? 'Copied' : 'Copy Link'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 transition-colors"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Print
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPng}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent hover:bg-accent-hover text-white px-3 py-2 text-xs font-semibold disabled:opacity-60 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {downloading ? 'Saving...' : 'PNG'}
          </button>
        </div>
      </div>
    </div>
  );
}

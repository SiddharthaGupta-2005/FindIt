import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Download, Link2, MapPin, Printer, Share2, X } from 'lucide-react';
import { getZoneLabel } from '../lib/campusZones.js';
import { formatShortDate } from '../lib/constants.js';
import { ItemIllustration } from './ItemIllustration.jsx';
import { Modal } from './Modal.jsx';
import { useToast } from './ToastProvider.jsx';

function truncateWithEllipsis(ctx, text, maxWidth) {
  const value = String(text || '');
  if (!value) return '';
  if (ctx.measureText(value).width <= maxWidth) return value;

  const ellipsis = '…';
  const ellipsisWidth = ctx.measureText(ellipsis).width;
  if (ellipsisWidth >= maxWidth) return '';

  let low = 0;
  let high = value.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const slice = value.slice(0, mid);
    if (ctx.measureText(slice).width + ellipsisWidth <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return `${value.slice(0, low).trimEnd()}${ellipsis}`;
}

function wrapTextLines(ctx, text, maxWidth, maxLines) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized || maxLines <= 0) return [];

  const words = normalized.split(' ');
  const lines = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;

    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (lines.length === maxLines - 1) {
      const remaining = [current, ...words.slice(i)].filter(Boolean).join(' ');
      lines.push(truncateWithEllipsis(ctx, remaining, maxWidth));
      return lines;
    }

    if (current) {
      lines.push(current);
      current = '';
    }

    if (ctx.measureText(word).width <= maxWidth) {
      current = word;
    } else {
      // Break an unusually long single token across lines
      let rest = word;
      while (rest && ctx.measureText(rest).width > maxWidth) {
        if (lines.length === maxLines - 1) {
          const remaining = [rest, ...words.slice(i + 1)].filter(Boolean).join(' ');
          lines.push(truncateWithEllipsis(ctx, remaining, maxWidth));
          return lines;
        }
        let fit = 1;
        while (fit < rest.length && ctx.measureText(rest.slice(0, fit + 1)).width <= maxWidth) {
          fit += 1;
        }
        lines.push(rest.slice(0, fit));
        rest = rest.slice(fit);
      }
      current = rest;
    }
  }

  if (current) {
    lines.push(
      lines.length === maxLines - 1 ? truncateWithEllipsis(ctx, current, maxWidth) : current
    );
  }
  return lines;
}

export function PosterModal({ item, onClose }) {
  const toast = useToast();
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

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

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success('Poster link copied.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Unable to copy link.');
    }
  }

  async function handleShare() {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: `${item.type.toUpperCase()}: ${item.title}`,
        text: `Help reunite this item on FindIt: ${item.title}`,
        url: shareUrl,
      });
    } catch (err) {
      if (err?.name !== 'AbortError') {
        toast.error('Unable to share link right now.');
      }
    }
  }

  async function handleDownloadPng() {
    setDownloading(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not initialize poster image canvas.');
      }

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
      ctx.textAlign = 'right';
      ctx.fillText('FINDIT', 1008, 112);
      ctx.textAlign = 'left';

      const contentWidth = 936;
      const leftX = 72;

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
          const scale = Math.min(contentWidth / img.width, 520 / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          ctx.fillStyle = '#f3f4f6';
          ctx.fillRect(leftX, 224, contentWidth, 520);
          ctx.drawImage(img, leftX + (contentWidth - w) / 2, 224 + (520 - h) / 2, w, h);
          photoDrawn = true;
        } catch {
          photoDrawn = false;
        }
      }

      if (!photoDrawn) {
        ctx.fillStyle = '#f3f4f6';
        ctx.fillRect(leftX, 224, contentWidth, 356);
        ctx.strokeStyle = '#e5e7eb';
        ctx.lineWidth = 2;
        ctx.strokeRect(leftX, 224, contentWidth, 356);

        const descText = String(item.description || '').trim();
        if (descText) {
          ctx.fillStyle = '#6b7280';
          ctx.font = '600 22px Inter, system-ui, sans-serif';
          ctx.fillText('DESCRIPTION', leftX + 44, 286);

          ctx.fillStyle = '#1f2937';
          ctx.font = '400 32px Inter, system-ui, sans-serif';
          const descLines = wrapTextLines(ctx, descText, contentWidth - 88, 5);
          descLines.forEach((line, idx) => {
            ctx.fillText(line, leftX + 44, 344 + idx * 46);
          });
        } else {
          ctx.fillStyle = '#6b7280';
          ctx.font = '600 30px Inter, system-ui, sans-serif';
          ctx.fillText('No photo provided for this report.', leftX + 44, 412);
        }
      }

      const textStartY = photoDrawn ? 820 : 668;
      ctx.fillStyle = '#111315';
      ctx.font = '700 50px Inter, system-ui, sans-serif';
      const titleLines = wrapTextLines(ctx, item.title || 'Untitled item', contentWidth, 2);
      titleLines.forEach((line, idx) => {
        ctx.fillText(line, leftX, textStartY + idx * 60);
      });

      const metaStartY = textStartY + Math.max(0, titleLines.length - 1) * 60 + 62;
      ctx.fillStyle = '#4b5563';
      ctx.font = '500 30px Inter, system-ui, sans-serif';
      const zoneText = item.zoneId
        ? `${getZoneLabel(item.zoneId)}${item.location ? ` · ${item.location}` : ''}`
        : item.location || 'Location not specified';
      ctx.fillText(truncateWithEllipsis(ctx, `Location: ${zoneText}`, contentWidth), leftX, metaStartY);
      ctx.fillText(
        truncateWithEllipsis(ctx, `Reported: ${formatShortDate(item.createdAt)}`, contentWidth),
        leftX,
        metaStartY + 48
      );

      // Divider
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(leftX, 1020);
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
      ctx.drawImage(qrImg, leftX, 1054, 220, 220);

      ctx.fillStyle = '#111315';
      ctx.font = '700 38px Inter, system-ui, sans-serif';
      ctx.fillText('Scan to claim on FindIt', 330, 1138);
      ctx.fillStyle = '#4b5563';
      ctx.font = '400 26px Inter, system-ui, sans-serif';
      ctx.fillText('Emails remain private until verified.', 330, 1190);
      ctx.fillStyle = '#1b4fd8';
      ctx.font = '500 22px monospace';
      ctx.fillText(truncateWithEllipsis(ctx, shareUrl, 678), 330, 1244);

      const link = document.createElement('a');
      link.download = `findit-${item.type}-${String(item.id || 'item').slice(0, 8)}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      toast.success('Poster image downloaded.');
    } catch (err) {
      toast.error(err?.message || 'Could not create poster image. Please try again.');
    } finally {
      setDownloading(false);
    }
  }

  const locationSummary = item.zoneId
    ? `${getZoneLabel(item.zoneId)}${item.location ? ` · ${item.location}` : ''}`
    : item.location;

  return (
    <Modal
      onClose={onClose}
      ariaLabelledBy="poster-modal-title"
      overlayClassName="p-3 sm:p-4 print-modal-root print:bg-transparent print:backdrop-blur-none print:p-0"
    >
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="no-print px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-3 shrink-0">
          <h2 id="poster-modal-title" className="text-base font-bold tracking-tight text-neutral-900">
            Share / Print Poster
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
                {item.type === 'lost' ? 'Lost item' : 'Found item'}
              </span>
              <span
                style={{ color: '#525860' }}
                className="font-mono-tabular text-[11px] font-medium shrink-0"
              >
                FindIt
              </span>
            </div>

            <div
              className="h-36 sm:h-40 rounded-lg overflow-hidden flex items-center justify-center"
              style={{
                border: '1px solid #e2e5e9',
              }}
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <ItemIllustration category={item.category} title={item.title} forceLight />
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

        <div
          className={`no-print px-4 py-3 border-t border-neutral-200 grid ${
            canNativeShare ? 'grid-cols-2' : 'grid-cols-3'
          } gap-2 shrink-0`}
        >
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 whitespace-nowrap transition-colors"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" aria-hidden="true" />
            ) : (
              <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            {copied ? 'Copied' : 'Copy link'}
          </button>
          {canNativeShare && (
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 whitespace-nowrap transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Share
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 whitespace-nowrap transition-colors"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Print
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPng}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent hover:bg-accent-hover text-white px-3 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {downloading ? 'Saving...' : 'Save image'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

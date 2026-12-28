import { useEffect } from 'react';

const INTERACTIVE_SELECTOR = [
  'button:not(:disabled)',
  '[role="button"]:not([aria-disabled="true"])',
  '[role="tab"]:not([aria-disabled="true"])',
  'a[class*="rounded-"]',
].join(',');

const SOLID_COLOR_CLASSES = [
  'bg-accent',
  'bg-emerald-600',
  'bg-emerald-700',
  'bg-rose-600',
  'bg-rose-700',
  'bg-amber-600',
  'bg-amber-700',
  'bg-neutral-900',
  'fi-pill-active',
];

function getRippleColor(el) {
  const isDark = document.documentElement.classList.contains('dark');
  const classList = el.classList;

  const isInvertedPill =
    isDark && (classList.contains('bg-neutral-900') || classList.contains('fi-pill-active'));
  if (isInvertedPill) {
    return 'rgba(17, 24, 39, 0.22)';
  }

  for (const cls of SOLID_COLOR_CLASSES) {
    if (classList.contains(cls)) {
      return 'rgba(255, 255, 255, 0.34)';
    }
  }

  return isDark ? 'rgba(126, 162, 255, 0.24)' : 'rgba(27, 79, 216, 0.16)';
}

export function ClickRipple() {
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return undefined;
    }

    let layer = document.querySelector('.fi-ripple-layer');
    let createdLayer = false;

    function ensureLayer() {
      if (!layer || !layer.isConnected) {
        layer = document.createElement('div');
        layer.className = 'fi-ripple-layer no-print';
        layer.setAttribute('aria-hidden', 'true');
        document.body.appendChild(layer);
        createdLayer = true;
      }
      return layer;
    }

    function handlePointerDown(event) {
      if (event.button !== 0) return;

      if (
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        return;
      }

      const origin = event.target;
      if (!(origin instanceof Element)) return;

      const target = origin.closest(INTERACTIVE_SELECTOR);
      if (!target || target.closest('.no-ripple')) return;

      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const host = ensureLayer();
      const computed = window.getComputedStyle(target);

      const clip = document.createElement('span');
      clip.className = 'fi-ripple-clip';
      clip.style.left = `${rect.left}px`;
      clip.style.top = `${rect.top}px`;
      clip.style.width = `${rect.width}px`;
      clip.style.height = `${rect.height}px`;
      clip.style.borderRadius = computed.borderRadius || '0px';

      const diameter = Math.max(rect.width, rect.height) * 2.2;
      const clientX =
        typeof event.clientX === 'number' ? event.clientX : rect.left + rect.width / 2;
      const clientY =
        typeof event.clientY === 'number' ? event.clientY : rect.top + rect.height / 2;

      const ripple = document.createElement('span');
      ripple.className = 'fi-click-ripple';
      ripple.style.width = `${diameter}px`;
      ripple.style.height = `${diameter}px`;
      ripple.style.left = `${clientX - rect.left - diameter / 2}px`;
      ripple.style.top = `${clientY - rect.top - diameter / 2}px`;
      ripple.style.backgroundColor = getRippleColor(target);

      clip.appendChild(ripple);
      host.appendChild(clip);

      let cleaned = false;
      function cleanup() {
        if (cleaned) return;
        cleaned = true;
        clip.remove();
      }

      ripple.addEventListener('animationend', cleanup, { once: true });
      window.setTimeout(cleanup, 520);
    }

    document.addEventListener('pointerdown', handlePointerDown, { passive: true });

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      if (createdLayer && layer && layer.isConnected) {
        layer.remove();
      }
    };
  }, []);

  return null;
}

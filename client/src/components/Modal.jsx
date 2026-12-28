import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable]:not([contenteditable="false"])',
].join(',');

const modalStack = [];
let savedBodyOverflow = null;

function isElementFocusable(el) {
  if (!el || el.disabled) return false;
  if (el.getAttribute('tabindex') === '-1') return false;
  if (el.closest('[hidden], [aria-hidden="true"]')) return false;
  if (el.style?.display === 'none' || el.style?.visibility === 'hidden') return false;
  return true;
}

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isElementFocusable);
}

export function Modal({
  onClose,
  ariaLabelledBy,
  ariaLabel,
  children,
  closeDisabled = false,
  overlayClassName = 'p-4',
}) {
  const overlayRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    closeDisabledRef.current = closeDisabled;
  }, [closeDisabled]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;

    const overlay = overlayRef.current;
    const previousActiveElement =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const modalToken = {};

    if (modalStack.length === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    modalStack.push(modalToken);

    if (overlay && !overlay.contains(document.activeElement)) {
      const focusables = getFocusableElements(overlay);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        overlay.focus();
      }
    }

    function handleKeyDown(event) {
      if (modalStack[modalStack.length - 1] !== modalToken) return;

      if (event.key === 'Escape') {
        if (!closeDisabledRef.current) {
          event.preventDefault();
          onCloseRef.current?.();
        }
        return;
      }

      if (event.key === 'Tab' && overlay) {
        const focusables = getFocusableElements(overlay);
        if (focusables.length === 0) {
          event.preventDefault();
          overlay.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (!overlay.contains(active)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey && (active === first || active === overlay)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);

      const stackIndex = modalStack.indexOf(modalToken);
      if (stackIndex !== -1) {
        modalStack.splice(stackIndex, 1);
      }

      if (modalStack.length === 0) {
        document.body.style.overflow = savedBodyOverflow ?? '';
        savedBodyOverflow = null;
      }

      if (previousActiveElement && previousActiveElement.isConnected) {
        previousActiveElement.focus();
      }
    };
  }, []);

  function handleBackdropClick(event) {
    if (event.target === event.currentTarget && !closeDisabled) {
      onClose?.();
    }
  }

  const dialog = (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      aria-label={ariaLabel}
      tabIndex={-1}
      onClick={handleBackdropClick}
      className={`fi-modal-backdrop fixed inset-0 z-50 !mt-0 bg-black/60 backdrop-blur-[2px] flex items-center justify-center outline-none ${overlayClassName}`}
    >
      {children}
    </div>
  );

  if (typeof document === 'undefined') {
    return dialog;
  }

  return createPortal(dialog, document.body);
}

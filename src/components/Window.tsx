import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { hasFingers } from '../app/useMedia';

interface WindowProps {
  title: string;
  wide?: boolean;
  /** Something is running that must not be interrupted. */
  busy?: boolean;
  /** Without it the window cannot be closed: the student must choose one of its buttons. */
  onClose?: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

/** Every dialog of the app: title bar, body that scrolls, buttons. Keeps the focus inside and gives it back at the end. */
export const Window: React.FC<WindowProps> = ({ title, wide, busy = false, onClose, footer, children, testId }) => {
  const box = useRef<HTMLDivElement | null>(null);
  const latest = useRef({ busy, onClose });
  latest.current = { busy, onClose };

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current!;
    const wanted = el.querySelector<HTMLElement & { value?: string }>('[data-autofocus]');
    // The keyboard of a phone hides half of the window. It only opens when there is something to type
    const isFilled = wanted?.matches('input, textarea') && wanted.value && hasFingers();
    (wanted && !isFilled ? wanted : el).focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!latest.current.busy) latest.current.onClose?.();
      }
      if (event.key !== 'Tab') return;
      const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => item.offsetParent !== null);
      const first = all[0];
      const last = all[all.length - 1];
      const at = document.activeElement;
      if (event.shiftKey ? at === first || at === el : at === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    el.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div className="window-back" onPointerDown={(event) => event.target === event.currentTarget && !busy && onClose?.()}>
      <div
        ref={box}
        className={`window ${wide ? 'is-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-testid={testId}
      >
        <div className="window-head">
          <h2>{title}</h2>
          {onClose && (
            <button type="button" className="btn is-icon is-small" disabled={busy} onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          )}
        </div>
        <div className="window-body">{children}</div>
        {footer && <div className="window-foot">{footer}</div>}
      </div>
    </div>,
    document.fullscreenElement ?? document.body
  );
};

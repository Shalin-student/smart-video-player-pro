import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const SMALL = '(max-width: 720px), (max-height: 500px)';

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches
  );
}

/** Menu above (or below) a button of the player. On a small screen it is a sheet that comes up from the bottom edge. */
export const Popover: React.FC<{
  label: string;
  wide?: boolean;
  below?: boolean;
  /** Always the sheet, also on a large tablet. */
  sheet?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ label, wide, below, sheet = false, onClose, children }) => {
  const small = useMedia(SMALL) || sheet;
  const [host] = useState(() => document.fullscreenElement ?? document.body);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  // Never higher than the space next to its button, and never outside the player
  const box = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const own = el.getBoundingClientRect();
    const room = below ? window.innerHeight - own.top : own.bottom;
    el.style.maxHeight = `${Math.max(160, Math.min(600, room - 10))}px`;
    const stage = el.closest('.stage')?.getBoundingClientRect();
    if (stage) el.style.translate = `${Math.max(0, stage.left + 8 - own.left) + Math.min(0, stage.right - 8 - own.right)}px 0`;
  }, [small, below]);

  if (!small) {
    return (
      <div ref={box} className={`popover ${wide ? 'is-wide' : ''} ${below ? 'is-below' : ''}`} data-own-scroll role="dialog" aria-label={label}>
        {children}
      </div>
    );
  }
  return createPortal(
    <div className="sheet-back" data-stage-menu data-own-scroll onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="popover is-sheet" role="dialog" aria-modal="true" aria-label={label}>
        <button type="button" className="btn is-icon is-small sheet-close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
        {children}
      </div>
    </div>,
    host
  );
};

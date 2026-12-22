import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export type TabNoticeKind = 'stale' | 'storage-error';

interface TabNoticeProps {
  kind: TabNoticeKind | null;
  onReload: () => void;
  onContinueAnyway?: () => void;
}

export const TabNotice: React.FC<TabNoticeProps> = ({ kind, onReload, onContinueAnyway }) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!kind) return;
    primaryBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !container.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !container.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
      // Blocking notice: never dismiss with Escape
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [kind]);

  if (!kind || typeof document === 'undefined') return null;

  const isStale = kind === 'stale';
  const titleId = 's1-tab-notice-title';
  const descId = 's1-tab-notice-desc';

  return createPortal(
    <div className="modal-backdrop s1-tab-notice-backdrop">
      <div
        ref={dialogRef}
        className="modal-card s1-modal-card s1-tab-notice-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className="s1-modal-header">
          <div className="s1-modal-title-row">
            <AlertTriangle size={20} className="s1-icon-warning" aria-hidden="true" />
            <h2 id={titleId} className="s1-modal-title">
              {isStale ? 'This tab is out of date' : 'Could not open your full library'}
            </h2>
          </div>
        </div>

        <p id={descId} className="s1-modal-body-text" role="alert">
          {isStale
            ? 'This tab is out of date. Your library was changed in another tab. Reload to continue. Nothing from this tab will be saved.'
            : 'Your full library could not be opened. Reload before you study. Saving is paused to protect your data.'}
        </p>

        <div className="s1-modal-actions">
          {!isStale && onContinueAnyway && (
            <button
              type="button"
              className="btn-secondary s1-focusable"
              onClick={onContinueAnyway}
            >
              Continue Anyway
            </button>
          )}
          <button
            ref={primaryBtnRef}
            type="button"
            className="btn-primary s1-focusable"
            onClick={onReload}
          >
            <RefreshCw size={15} aria-hidden="true" /> Reload This Tab
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

import React from 'react';
import { RefreshCw } from 'lucide-react';
import { Window } from './Window';

export type TabNoticeKind = 'stale' | 'storage-error' | 'other-tab' | 'moved';

interface TabNoticeProps {
  kind: TabNoticeKind | null;
  busy: boolean;
  onReload: () => void;
  onContinueAnyway?: () => void;
  onUseThisTab: () => void;
}

const TEXT: Record<TabNoticeKind, { title: string; body: string }> = {
  stale: {
    title: 'This tab is out of date',
    body: 'Your library was changed in another tab. Load this tab again to continue. Nothing from this tab is saved.',
  },
  'storage-error': {
    title: 'Your library could not be opened',
    body: 'Load the app again before you study. Saving is paused, so that nothing is lost.',
  },
  'other-tab': {
    title: 'The app is already open',
    body: 'Only one tab can save your progress. Go on in the other tab, or use this one. The other tab saves first and then stops.',
  },
  moved: {
    title: 'You use the app in another tab',
    body: 'This tab has stopped, so that the two tabs cannot overwrite each other. Close it, or go on here.',
  },
};

/** Blocks the app until the student chooses, because two tabs would overwrite each other. */
export const TabNotice: React.FC<TabNoticeProps> = ({ kind, busy, onReload, onContinueAnyway, onUseThisTab }) => {
  if (!kind) return null;
  const useHere = kind === 'other-tab' || kind === 'moved';
  return (
    <Window
      title={TEXT[kind].title}
      footer={
        <>
          {onContinueAnyway && (
            <button type="button" className="btn" onClick={onContinueAnyway}>
              Continue anyway
            </button>
          )}
          <button type="button" className="btn is-yellow" data-autofocus disabled={busy} onClick={useHere ? onUseThisTab : onReload}>
            <RefreshCw size={16} /> {useHere ? (busy ? 'One moment…' : 'Use this tab') : 'Load again'}
          </button>
        </>
      }
    >
      <p role="alert">{TEXT[kind].body}</p>
    </Window>
  );
};

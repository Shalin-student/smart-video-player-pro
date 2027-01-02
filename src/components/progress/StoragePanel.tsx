import React, { useCallback, useEffect, useState } from 'react';
import { HardDrive, Trash2 } from 'lucide-react';
import { getBrowserStorageEstimate } from '../../lib/idbStore';
import { clearMediaVault, getMediaVaultStats } from '../../lib/mediaVault';
import { HERE, isApp } from '../../phone/bridge';
import { OwnVersion } from '../../phone/NewVersion';
import { PlayerAppState } from '../../types/player';
import { formatBytes } from '../../utils/format';
import { count } from '../dates';
import { Window } from '../Window';

interface StoragePanelProps {
  state: PlayerAppState;
  onClearNotes: () => void;
  onClearHistory: () => void;
  onClearCopies: () => Promise<void>;
  onReset: () => Promise<boolean>;
}

type Question = 'notes' | 'history' | 'copies' | 'reset';
const TEXT: Record<Question, { title: string; body: string; yes: string }> = {
  notes: {
    title: 'Delete all notes?',
    body: 'This deletes the notes and saved drawings of all playlists. Your progress stays.',
    yes: 'Delete notes',
  },
  history: {
    title: 'Delete the study history?',
    body: 'This deletes study days, streaks and charts. Finished lectures stay finished.',
    yes: 'Delete history',
  },
  copies: {
    title: 'Delete old video copies?',
    body: 'An older version kept copies of videos in the browser. They are not needed: your videos play from your own folder. Playlists and progress stay.',
    yes: 'Delete copies',
  },
  reset: {
    title: 'Reset everything?',
    body: `This deletes all playlists, progress, notes and flashcards from this ${HERE}. Your video files are not touched. Save a backup first if you may need this again.`,
    yes: 'Reset everything',
  },
};

export const StoragePanel: React.FC<StoragePanelProps> = ({ state, onClearNotes, onClearHistory, onClearCopies, onReset }) => {
  const [used, setUsed] = useState<{ usage: number; quota: number } | null>(null);
  const [copies, setCopies] = useState({ count: 0, totalBytes: 0, persistent: false });
  const [question, setQuestion] = useState<Question | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(() => {
    void getBrowserStorageEstimate().then(setUsed);
    void getMediaVaultStats().then(setCopies);
  }, []);
  useEffect(refresh, [refresh, state.playlists.length, state.bookmarks.length, state.pdfQueue.length]);

  const local = state.playlists.flatMap((p) => p.videos).filter((v) => v.sourceType === 'local');
  const linked = local.reduce((sum, v) => sum + (v.fileSize ?? 0), 0);

  const run = async (what: Question) => {
    setBusy(true);
    if (what === 'notes') onClearNotes();
    if (what === 'history') onClearHistory();
    if (what === 'copies') await onClearCopies();
    if (what === 'reset' && (await onReset())) await clearMediaVault();
    setBusy(false);
    setQuestion(null);
    refresh();
  };

  return (
    <section className="card card-pad storage">
      <h2 className="card-title">
        <HardDrive size={20} /> Storage
      </h2>
      <dl>
        <div data-testid="browser-storage">
          <dt>{isApp ? 'Used by the app' : 'Used by the app in this browser'}</dt>
          <dd>{used ? formatBytes(used.usage) || '0 B' : '…'}</dd>
          <dd className="storage-note">
            Playlists, progress, notes and pictures{used && used.quota > 0 ? `. Free: ${formatBytes(used.quota - used.usage)}` : ''}
          </dd>
        </div>
        <div data-testid="linked-videos">
          <dt>{isApp ? 'Your videos on this phone' : 'Your videos on your own disk'}</dt>
          <dd>{formatBytes(linked) || '0 B'}</dd>
          <dd className="storage-note">{count(local.length, 'video')}. They stay where they are, nothing is copied.</dd>
        </div>
      </dl>
      {isApp ? (
        <p>
          Everything is only on this phone. A backup from time to time keeps you safe. This is version <OwnVersion /> of the app.
        </p>
      ) : (
        !copies.persistent && <p>Your browser may delete app data when the disk gets full. A backup from time to time keeps you safe.</p>
      )}
      <div className="btn-row">
        <button type="button" className="btn is-small" onClick={() => setQuestion('notes')}>
          <Trash2 size={15} /> Delete notes
        </button>
        <button type="button" className="btn is-small" onClick={() => setQuestion('history')}>
          <Trash2 size={15} /> Delete history
        </button>
        {copies.totalBytes > 0 && (
          <button type="button" className="btn is-small" onClick={() => setQuestion('copies')}>
            <Trash2 size={15} /> Delete old video copies ({formatBytes(copies.totalBytes)})
          </button>
        )}
        <button type="button" className="btn is-small is-danger" onClick={() => setQuestion('reset')}>
          <Trash2 size={15} /> Reset everything
        </button>
      </div>
      {question && (
        <Window
          title={TEXT[question].title}
          busy={busy}
          onClose={() => setQuestion(null)}
          footer={
            <>
              <button type="button" className="btn" data-autofocus disabled={busy} onClick={() => setQuestion(null)}>
                Cancel
              </button>
              <button type="button" className="btn is-danger" disabled={busy} onClick={() => void run(question)}>
                {busy ? 'One moment…' : TEXT[question].yes}
              </button>
            </>
          }
        >
          <p>{TEXT[question].body}</p>
        </Window>
      )}
    </section>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Info, RotateCcw, Upload } from 'lucide-react';
import type { CommitReplacementResult, RestoreNoticeInfo } from '../app/useLibrary';
import {
  BackupSummary,
  buildCandidateState,
  createBackupFile,
  LocalMediaSummary,
  parseBackupFile,
  ParseSuccess,
  summarizeBackup,
  toBackupData,
} from '../lib/backup';
import { downloadFile } from '../lib/download';
import { listDirectoryHandleIds } from '../lib/fsHandles';
import { loadLatestSafetyCopy, SafetyCopy } from '../lib/idbStore';
import { listStoredMediaIds } from '../lib/mediaVault';
import '../styles/windows.css';
import { PlayerAppState } from '../types/player';
import { formatBytes } from '../utils/format';
import { count, readableDate } from './dates';
import { Window } from './Window';

interface BackupRestorePanelProps {
  state: PlayerAppState;
  getLatestState: () => PlayerAppState;
  isHydrated: boolean;
  mediaCheckDone: boolean;
  emergencyMode: boolean;
  restoreNotice: RestoreNoticeInfo | null;
  onDismissRestoreNotice: () => void;
  onCommitRestore: (candidate: PlayerAppState) => Promise<CommitReplacementResult>;
  onCommitUndo: () => Promise<CommitReplacementResult>;
  onDialogOpenChange: (open: boolean) => void;
}

interface Preview {
  fileName: string;
  parsed: ParseSuccess;
  candidate: PlayerAppState;
  media: LocalMediaSummary;
}
interface Problem {
  message: string;
  details?: string[];
}

const ROWS: [keyof BackupSummary, string][] = [
  ['playlists', 'Playlists'],
  ['lectures', 'Lectures'],
  ['completedLectures', 'Finished'],
  ['bookmarks', 'Notes'],
  ['studyDays', 'Study days'],
  ['planItems', 'Planned lectures'],
];

const ProblemBox: React.FC<{ problem: Problem }> = ({ problem }) => (
  <div className="problem" role="alert">
    <AlertTriangle size={17} />
    <div>
      {problem.message}
      {problem.details && problem.details.length > 0 && (
        <details>
          <summary>Technical details ({problem.details.length})</summary>
          {problem.details.slice(0, 5).map((detail) => (
            <code key={detail}>{detail}</code>
          ))}
        </details>
      )}
    </div>
  </div>
);

function noticeText(notice: RestoreNoticeInfo): string {
  const size = `${count(notice.playlists, 'playlist')}, ${count(notice.lectures, 'lecture')}, ${count(notice.bookmarks, 'note')}`;
  if (notice.status === 'verified') return notice.kind === 'undo' ? `Your earlier library is back: ${size}.` : `Restored and checked: ${size}.`;
  if (notice.status === 'rolled-back') return 'The restored data did not pass the check, so your earlier library was put back. Nothing was lost.';
  return 'The restore finished, but it could not be checked. Please look through your playlists.';
}

export const BackupRestorePanel: React.FC<BackupRestorePanelProps> = (p) => {
  const { state, getLatestState, isHydrated, mediaCheckDone, restoreNotice, onDialogOpenChange } = p;
  const fileInput = useRef<HTMLInputElement | null>(null);
  const noticeBox = useRef<HTMLDivElement | null>(null);
  const [busy, setBusy] = useState<'save' | 'read' | 'restore' | 'undo' | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [windowProblem, setWindowProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [safetyCopy, setSafetyCopy] = useState<SafetyCopy | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);

  // While one of the windows is open, the keys of the player are off
  const windowOpen = preview !== null || undoOpen;
  useEffect(() => {
    onDialogOpenChange(windowOpen);
    return () => onDialogOpenChange(false);
  }, [windowOpen, onDialogOpenChange]);

  useEffect(() => {
    let current = true;
    void loadLatestSafetyCopy().then((found) => current && setSafetyCopy(found?.copy ?? null));
    return () => {
      current = false;
    };
  }, [isHydrated, restoreNotice]);

  const noticeEpoch = restoreNotice?.epoch;
  useEffect(() => {
    if (noticeEpoch !== undefined) noticeBox.current?.scrollIntoView({ block: 'nearest' });
  }, [noticeEpoch]);

  const now = useMemo(() => summarizeBackup(toBackupData(state)), [state]);
  const missing = useMemo(
    () =>
      mediaCheckDone
        ? state.playlists
            .map((pl) => ({
              id: pl.id,
              name: pl.name,
              titles: pl.videos.filter((v) => v.sourceType === 'local' && v.isEphemeral).map((v) => v.title),
            }))
            .filter((group) => group.titles.length > 0)
        : [],
    [mediaCheckDone, state.playlists]
  );
  const missingCount = missing.reduce((sum, group) => sum + group.titles.length, 0);

  const saveBackup = async () => {
    setBusy('save');
    setProblem(null);
    setSaved(null);
    try {
      const file = await createBackupFile(getLatestState(), { contents: p.emergencyMode ? 'emergency' : 'full' });
      if (!file.ok) {
        setProblem({ message: file.message });
        return;
      }
      downloadFile(file.text, file.fileName, 'application/json');
      setSaved(`Saved in your Downloads folder: ${file.fileName} (${formatBytes(file.byteSize)})`);
    } catch {
      setProblem({ message: 'The backup could not be made. Please try again.' });
    } finally {
      setBusy(null);
    }
  };

  const readBackup = async (file: File) => {
    setBusy('read');
    setProblem(null);
    setSaved(null);
    setWindowProblem(null);
    try {
      const parsed = await parseBackupFile(file);
      if (!parsed.ok) {
        setProblem(parsed);
        return;
      }
      const [media, directoryHandleIds] = await Promise.all([listStoredMediaIds(), listDirectoryHandleIds()]);
      const candidate = buildCandidateState(parsed.data, getLatestState(), {
        blobIds: media.blobIds,
        fileHandleIds: media.fileHandleIds,
        directoryHandleIds,
      });
      if (candidate.ok) setPreview({ fileName: file.name, parsed, candidate: candidate.state, media: candidate.localMediaSummary });
      else setProblem({ message: candidate.message });
    } catch {
      setProblem({ message: 'This file could not be read. Your library was not changed.' });
    } finally {
      setBusy(null);
    }
  };

  /** After success the page loads again, so the window stays busy until then. */
  const commit = async (kind: 'restore' | 'undo', run: () => Promise<CommitReplacementResult>) => {
    if (busy) return;
    setBusy(kind);
    setWindowProblem(null);
    const result = await run();
    if (result.ok) return;
    setBusy(null);
    setWindowProblem(result.message);
  };

  const undoWord = safetyCopy?.reason === 'crash-reset' ? 'reset' : 'restore';
  const canSave = isHydrated && state.playlists.length > 0 && busy === null;

  return (
    <section className="card card-pad backup" aria-labelledby="backup-title">
      <h2 id="backup-title" className="card-title">
        <Download size={20} /> Backup
      </h2>
      <p>A backup holds your playlists, progress, notes, flashcards and plan. It does not hold your video files.</p>

      {restoreNotice && (
        <div ref={noticeBox} className={restoreNotice.status === 'verified' ? 'good-news' : 'problem'} role="status">
          {restoreNotice.status === 'verified' ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
          <div>{noticeText(restoreNotice)}</div>
          <button type="button" className="btn is-small" onClick={p.onDismissRestoreNotice}>
            OK
          </button>
        </div>
      )}

      {missingCount > 0 && (
        <details className="more">
          <summary>
            {count(missingCount, 'lecture needs', 'lectures need')} the video file again. Open the playlist and press <b>Choose folder</b>. Your
            progress stays.
          </summary>
          {missing.map((group) => (
            <div key={group.id}>
              <b>{group.name}</b>
              <ul>
                {group.titles.map((title, i) => (
                  <li key={i}>{title}</li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      )}

      <div className="import-buttons">
        <button type="button" className="btn is-yellow" disabled={!canSave} onClick={() => void saveBackup()}>
          <Download size={16} /> {busy === 'save' ? 'One moment…' : 'Save a backup'}
        </button>
        <button type="button" className="btn" disabled={!isHydrated || busy !== null} onClick={() => fileInput.current?.click()}>
          <Upload size={16} /> {busy === 'read' ? 'Checking…' : 'Restore a backup'}
        </button>
        {safetyCopy && (
          <button
            type="button"
            className="btn"
            disabled={!isHydrated || busy !== null}
            onClick={() => {
              setWindowProblem(null);
              setUndoOpen(true);
            }}
          >
            <RotateCcw size={16} /> Undo the {undoWord} of {readableDate(safetyCopy.savedAt)}
          </button>
        )}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="backup-file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void readBackup(file);
        }}
      />

      {saved && (
        <div className="good-news" role="status">
          <CheckCircle2 size={17} /> <div>{saved}</div>
        </div>
      )}
      {problem && <ProblemBox problem={problem} />}

      <details className="more">
        <summary>Is a backup private?</summary>
        <p>Everybody who opens the file can read your notes and video links, so keep it for yourself. Your PIN and profile photo are never in it.</p>
      </details>

      {preview && (
        <Window
          title="Restore this backup?"
          busy={busy === 'restore'}
          onClose={() => setPreview(null)}
          footer={
            <>
              <button type="button" className="btn" data-autofocus disabled={busy === 'restore'} onClick={() => setPreview(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn is-danger"
                disabled={busy === 'restore'}
                onClick={() => void commit('restore', () => p.onCommitRestore(preview.candidate))}
              >
                {busy === 'restore' ? 'Restoring…' : 'Replace my library'}
              </button>
            </>
          }
        >
          <PreviewBody preview={preview} now={now} />
          {windowProblem && <ProblemBox problem={{ message: windowProblem }} />}
        </Window>
      )}

      {undoOpen && safetyCopy && (
        <Window
          title={`Undo the last ${undoWord}?`}
          busy={busy === 'undo'}
          onClose={() => setUndoOpen(false)}
          footer={
            <>
              <button type="button" className="btn" data-autofocus disabled={busy === 'undo'} onClick={() => setUndoOpen(false)}>
                Cancel
              </button>
              <button type="button" className="btn is-danger" disabled={busy === 'undo'} onClick={() => void commit('undo', p.onCommitUndo)}>
                {busy === 'undo' ? 'One moment…' : `Undo the ${undoWord}`}
              </button>
            </>
          }
        >
          <div className="import">
            <p>
              Your library of {readableDate(safetyCopy.savedAt)} comes back ({count(safetyCopy.state.playlists.length, 'playlist')},{' '}
              {count(
                safetyCopy.state.playlists.reduce((sum, pl) => sum + pl.videos.length, 0),
                'lecture'
              )}
              ). What you studied after that {undoWord} is removed. Save a backup first if you want to keep it.
            </p>
            <button type="button" className="btn" disabled={!canSave} onClick={() => void saveBackup()}>
              <Download size={16} /> Save a backup first
            </button>
            {saved && <div className="good-news">{saved}</div>}
            {windowProblem && <ProblemBox problem={{ message: windowProblem }} />}
          </div>
        </Window>
      )}
    </section>
  );
};

const PreviewBody: React.FC<{ preview: Preview; now: BackupSummary }> = ({ preview, now }) => {
  const { parsed, media } = preview;
  const names = parsed.data.playlists.map((pl) => pl.name);
  const moreNow = [
    now.completedLectures > parsed.summary.completedLectures && 'finished lectures',
    now.studyDays > parsed.summary.studyDays && 'study days',
  ].filter(Boolean);
  const files = [
    media.readyOnDevice > 0 && `${media.readyOnDevice} are ready`,
    media.mayNeedOneClick > 0 && `${media.mayNeedOneClick} need one click`,
    media.needVideoFile > 0 && `${media.needVideoFile} need their video file again`,
  ].filter(Boolean);
  return (
    <div className="import">
      <p>
        <b>{preview.fileName}</b>
        <br />
        {parsed.createdAt ? `Made on ${readableDate(parsed.createdAt, true)}` : 'Recovery file'}
      </p>
      <table className="compare">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">What</span>
            </th>
            <th scope="col">Backup</th>
            <th scope="col">Now</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([key, label]) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              <td className="num">{parsed.summary[key]}</td>
              <td className="num">{now[key]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {moreNow.length > 0 && (
        <div className="problem" role="alert">
          <AlertTriangle size={17} /> <div>Your library now has more {moreNow.join(' and more ')} than this backup.</div>
        </div>
      )}
      {parsed.notes.length > 0 && (
        <div className="good-news">
          <Info size={17} /> <div>{parsed.notes.join(' ')}</div>
        </div>
      )}
      <p>
        <b>Playlists:</b> {names.slice(0, 8).join(', ')}
        {names.length > 8 && ` and ${names.length - 8} more`}
      </p>
      {files.length > 0 && (
        <p>
          <b>Videos from your device:</b> {files.join(', ')}
        </p>
      )}
      {parsed.repairMessages.length > 0 && (
        <p>
          <b>Repaired while reading:</b> {parsed.repairMessages.join(' ')}
        </p>
      )}
      <p>This replaces your whole library. A copy of it is kept, so you can undo this.</p>
    </div>
  );
};

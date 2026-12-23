import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Info,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { PlayerAppState } from '../types/player';
import {
  LocalMediaSummary,
  ParseSuccess,
  buildCandidateState,
  createBackupFile,
  parseBackupFile,
  summarizeBackup,
  toBackupData,
} from '../lib/backup';
import { SafetyCopy, loadLatestSafetyCopy } from '../lib/idbStore';
import { listStoredMediaIds } from '../lib/mediaVault';
import { listDirectoryHandleIds } from '../lib/fsHandles';
import { formatBytes } from '../utils/format';
import type { CommitReplacementResult, RestoreNoticeInfo } from '../App';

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

interface PendingRestorePreview {
  fileName: string;
  parsed: ParseSuccess;
  candidate: PlayerAppState;
  localMediaSummary: LocalMediaSummary;
}

function formatReadableDate(iso: string | null): string {
  if (!iso) return 'Unknown date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  return d.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'earlier';
  return d.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function triggerJsonDownload(text: string, fileName: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function useDialogAccessibility(
  open: boolean,
  locked: boolean,
  onClose: () => void,
  containerRef: React.RefObject<HTMLDivElement | null>,
  initialFocusRef: React.RefObject<HTMLElement | null>,
  returnFocusRef: React.RefObject<HTMLElement | null>
): void {
  useEffect(() => {
    if (!open) return;
    const prevActive = document.activeElement as HTMLElement | null;
    window.requestAnimationFrame(() => {
      initialFocusRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!locked) onClose();
        return;
      }
      if (e.key === 'Tab') {
        const container = containerRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'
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
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      const returnTarget = returnFocusRef.current ?? prevActive;
      if (returnTarget && document.contains(returnTarget)) {
        returnTarget.focus();
      }
    };
  }, [open, locked, onClose, containerRef, initialFocusRef, returnFocusRef]);
}

export const BackupRestorePanel: React.FC<BackupRestorePanelProps> = ({
  state,
  getLatestState,
  isHydrated,
  mediaCheckDone,
  emergencyMode,
  restoreNotice,
  onDismissRestoreNotice,
  onCommitRestore,
  onCommitUndo,
  onDialogOpenChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const restoreBtnRef = useRef<HTMLButtonElement | null>(null);
  const undoBtnRef = useRef<HTMLButtonElement | null>(null);
  const noticeRef = useRef<HTMLDivElement | null>(null);
  const scrolledNoticeEpochRef = useRef<number | null>(null);

  const previewDialogRef = useRef<HTMLDivElement | null>(null);
  const previewCancelRef = useRef<HTMLButtonElement | null>(null);
  const undoDialogRef = useRef<HTMLDivElement | null>(null);
  const undoCancelRef = useRef<HTMLButtonElement | null>(null);

  const [busyAction, setBusyAction] = useState<'export' | 'parse' | 'restore' | 'undo' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<{ message: string; details?: string[] } | null>(null);
  const [preview, setPreview] = useState<PendingRestorePreview | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [safetyCopy, setSafetyCopy] = useState<{ key: string; copy: SafetyCopy } | null>(null);
  const [showUndoDialog, setShowUndoDialog] = useState(false);

  // Sync dialog open flag with App so player & global shortcuts are disabled while open
  useEffect(() => {
    onDialogOpenChange(Boolean(preview || showUndoDialog));
    return () => onDialogOpenChange(false);
  }, [preview, showUndoDialog, onDialogOpenChange]);

  // Load latest safety copy to show/hide Undo action
  useEffect(() => {
    let active = true;
    loadLatestSafetyCopy().then((found) => {
      if (active) setSafetyCopy(found);
    });
    return () => {
      active = false;
    };
  }, [isHydrated, restoreNotice]);

  // Scroll result notice into view once per epoch
  useEffect(() => {
    if (!restoreNotice) return;
    if (scrolledNoticeEpochRef.current === restoreNotice.epoch) return;
    scrolledNoticeEpochRef.current = restoreNotice.epoch;
    noticeRef.current?.scrollIntoView({ behavior: 'auto', block: 'nearest' });
  }, [restoreNotice]);

  const currentSummary = useMemo(() => summarizeBackup(toBackupData(state)), [state]);

  // Missing local lectures after media check finishes (Section 7 & 8.6)
  const missingLocalGroups = useMemo(() => {
    if (!mediaCheckDone) return [];
    const groups: { playlistId: string; playlistName: string; titles: string[] }[] = [];
    for (const pl of state.playlists) {
      const missing = pl.videos
        .filter((v) => v.sourceType === 'local' && Boolean(v.isEphemeral))
        .map((v) => v.title);
      if (missing.length > 0) {
        groups.push({ playlistId: pl.id, playlistName: pl.name, titles: missing });
      }
    }
    return groups;
  }, [mediaCheckDone, state.playlists]);

  const missingLocalTotal = useMemo(
    () => missingLocalGroups.reduce((acc, g) => acc + g.titles.length, 0),
    [missingLocalGroups]
  );

  const handleDownloadBackup = useCallback(async () => {
    const latest = getLatestState();
    if (!isHydrated || latest.playlists.length === 0) return;
    setBusyAction('export');
    setErrorBanner(null);
    setStatusMessage(null);
    try {
      const res = await createBackupFile(latest, {
        contents: emergencyMode ? 'emergency' : 'full',
      });
      if (!res.ok) {
        setErrorBanner({ message: res.message });
        return;
      }
      triggerJsonDownload(res.text, res.fileName);
      setStatusMessage(
        `Backup file created: ${res.fileName} (${formatBytes(res.byteSize)}). Check your Downloads folder.`
      );
    } catch {
      setErrorBanner({
        message: 'The backup could not be created. No file was downloaded. Please try again.',
      });
    } finally {
      setBusyAction(null);
    }
  }, [getLatestState, isHydrated, emergencyMode]);

  const handleFileSelected = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = ''; // allow choosing the same file again
      if (!file) return;

      setBusyAction('parse');
      setErrorBanner(null);
      setStatusMessage(null);
      setDialogError(null);

      try {
        const parsed = await parseBackupFile(file);
        if (!parsed.ok) {
          setErrorBanner({ message: parsed.message, details: parsed.details });
          return;
        }

        const [mediaIds, directoryHandleIds] = await Promise.all([
          listStoredMediaIds(),
          listDirectoryHandleIds(),
        ]);

        const candidateResult = buildCandidateState(parsed.data, getLatestState(), {
          blobIds: mediaIds.blobIds,
          fileHandleIds: mediaIds.fileHandleIds,
          directoryHandleIds,
        });

        if (!candidateResult.ok) {
          setErrorBanner({ message: candidateResult.message });
          return;
        }

        setPreview({
          fileName: file.name,
          parsed,
          candidate: candidateResult.state,
          localMediaSummary: candidateResult.localMediaSummary,
        });
      } catch {
        setErrorBanner({
          message: 'This file could not be read. Try choosing it again. Your library was not changed.',
        });
      } finally {
        setBusyAction(null);
      }
    },
    [getLatestState]
  );

  const closePreview = useCallback(() => {
    if (busyAction === 'restore') return;
    setPreview(null);
    setDialogError(null);
  }, [busyAction]);

  const closeUndoDialog = useCallback(() => {
    if (busyAction === 'undo') return;
    setShowUndoDialog(false);
    setDialogError(null);
  }, [busyAction]);

  useDialogAccessibility(
    Boolean(preview),
    busyAction === 'restore',
    closePreview,
    previewDialogRef,
    previewCancelRef,
    restoreBtnRef
  );

  useDialogAccessibility(
    showUndoDialog,
    busyAction === 'undo',
    closeUndoDialog,
    undoDialogRef,
    undoCancelRef,
    undoBtnRef
  );

  const handleConfirmReplace = useCallback(async () => {
    if (!preview || busyAction === 'restore') return;
    setBusyAction('restore');
    setDialogError(null);
    const result = await onCommitRestore(preview.candidate);
    if (!result.ok) {
      setBusyAction(null);
      setDialogError(result.message);
    }
    // On success the page reloads while locked; keep busy state visible until unload
  }, [preview, busyAction, onCommitRestore]);

  const handleConfirmUndo = useCallback(async () => {
    if (busyAction === 'undo') return;
    setBusyAction('undo');
    setDialogError(null);
    const result = await onCommitUndo();
    if (!result.ok) {
      setBusyAction(null);
      setDialogError(result.message);
    }
  }, [busyAction, onCommitUndo]);

  const undoSummary = useMemo(() => {
    if (!safetyCopy) return null;
    const pls = safetyCopy.copy.state.playlists ?? [];
    const lectures = pls.reduce((acc, p) => acc + (p.videos?.length ?? 0), 0);
    return { playlists: pls.length, lectures };
  }, [safetyCopy]);

  const hasPlaylists = state.playlists.length > 0;
  const downloadDisabled = !isHydrated || !hasPlaylists || busyAction !== null;
  const restoreDisabled = !isHydrated || busyAction !== null;

  // Comparison warning in preview dialog
  const previewWarning = useMemo(() => {
    if (!preview) return null;
    const moreCompleted = currentSummary.completedLectures > preview.parsed.summary.completedLectures;
    const moreDays = currentSummary.studyDays > preview.parsed.summary.studyDays;
    if (moreCompleted && moreDays) {
      return 'Your library now has more completed lectures and more study days than this backup.';
    }
    if (moreCompleted) {
      return 'Your library now has more completed lectures than this backup.';
    }
    if (moreDays) {
      return 'Your library now has more study days than this backup.';
    }
    return null;
  }, [preview, currentSummary]);

  const localSummaryParts = useMemo(() => {
    if (!preview) return [];
    const m = preview.localMediaSummary;
    const parts: string[] = [];
    if (m.readyOnDevice > 0) parts.push(`${m.readyOnDevice} ready on this device`);
    if (m.mayNeedOneClick > 0) parts.push(`${m.mayNeedOneClick} may need one click`);
    if (m.needVideoFile > 0) parts.push(`${m.needVideoFile} need their video file`);
    return parts;
  }, [preview]);

  const noticeText = useMemo(() => {
    if (!restoreNotice) return null;
    if (restoreNotice.status === 'verified') {
      if (restoreNotice.kind === 'undo') {
        return `Your earlier library is back: ${restoreNotice.playlists} playlists, ${restoreNotice.lectures} lectures.`;
      }
      return `Restore complete and checked: ${restoreNotice.playlists} playlists, ${restoreNotice.lectures} lectures, ${restoreNotice.bookmarks} bookmarks.`;
    }
    if (restoreNotice.status === 'rolled-back') {
      return 'The restored data did not pass the check, so your earlier library was put back. Nothing was lost.';
    }
    return 'The restore finished, but it could not be checked. Please look through your playlists.';
  }, [restoreNotice]);

  return (
    <section className="s1-backup-section" aria-labelledby="s1-backup-heading">
      <div className="s1-backup-header">
        <h3 id="s1-backup-heading" className="s1-backup-title">
          Backup &amp; Restore
        </h3>
        <p className="s1-backup-desc">
          Keep a copy of your progress. Video files are not included.
        </p>
      </div>

      {restoreNotice && noticeText && (
        <div
          ref={noticeRef}
          className={`s1-notice-box s1-notice-${restoreNotice.status}`}
          role={restoreNotice.status === 'verified' ? 'status' : 'alert'}
        >
          <div className="s1-notice-row">
            <div className="s1-notice-main">
              {restoreNotice.status === 'verified' ? (
                <CheckCircle2 size={16} aria-hidden="true" className="s1-icon-success" />
              ) : (
                <AlertTriangle size={16} aria-hidden="true" className="s1-icon-warning" />
              )}
              <span>{noticeText}</span>
            </div>
            <button
              type="button"
              className="btn-secondary s1-dismiss-btn s1-focusable"
              onClick={onDismissRestoreNotice}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {mediaCheckDone && missingLocalTotal > 0 && (
        <div className="s1-missing-media-box" role="status">
          <p className="s1-missing-media-text">
            <strong>
              {missingLocalTotal} lecture{missingLocalTotal === 1 ? '' : 's'} need
              {missingLocalTotal === 1 ? 's' : ''} their video file.
            </strong>{' '}
            Open the playlist, click a lecture marked <strong>NOT CONNECTED</strong>, then press{' '}
            <strong>Choose Folder…</strong> You can also use <strong>+ ADD</strong> →{' '}
            <strong>Pick Video Files</strong>. Your progress and order stay the same.
          </p>
          <details className="s1-details">
            <summary className="s1-details-summary s1-focusable">
              View missing video files ({missingLocalTotal})
            </summary>
            <div className="s1-missing-list">
              {missingLocalGroups.map((group) => (
                <div key={group.playlistId} className="s1-missing-group">
                  <div className="s1-missing-group-title">
                    {group.playlistName} ({group.titles.length})
                  </div>
                  <ul className="s1-missing-ul">
                    {group.titles.map((title, idx) => (
                      <li key={`${group.playlistId}-${idx}`}>{title}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </details>
        </div>
      )}

      <div className="s1-backup-actions">
        <button
          type="button"
          className="btn-primary s1-focusable"
          disabled={downloadDisabled}
          onClick={handleDownloadBackup}
        >
          <Download size={14} aria-hidden="true" />
          {busyAction === 'export' ? 'Creating Backup…' : 'Download Backup'}
        </button>

        <button
          ref={restoreBtnRef}
          type="button"
          className="btn-secondary s1-focusable"
          disabled={restoreDisabled}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={14} aria-hidden="true" />
          {busyAction === 'parse' ? 'Checking File…' : 'Restore from File…'}
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="s1-hidden-input"
          aria-hidden="true"
          tabIndex={-1}
          onChange={handleFileSelected}
        />

        {isHydrated && !hasPlaylists && (
          <span className="s1-inline-hint">Add a playlist first.</span>
        )}
      </div>

      <details className="s1-details">
        <summary className="s1-details-summary s1-focusable">What is in a backup?</summary>
        <div className="s1-details-body">
          <p>
            <strong>Included:</strong> playlists and lecture order, progress, notes and bookmarks,
            PDF captures, study history, study plan, app preferences, display name.
          </p>
          <p>
            <strong>Not included:</strong> video files, PIN, profile photo.
          </p>
          <p className="s1-privacy-note">
            Anyone who opens this file can read your notes and online video links. Keep it private.
          </p>
        </div>
      </details>

      {safetyCopy && (
        <div className="s1-undo-row">
          <button
            ref={undoBtnRef}
            type="button"
            className="btn-secondary s1-undo-btn s1-focusable"
            disabled={!isHydrated || busyAction !== null}
            onClick={() => {
              setDialogError(null);
              setShowUndoDialog(true);
            }}
          >
            <RotateCcw size={13} aria-hidden="true" />
            {safetyCopy.copy.reason === 'crash-reset'
              ? `Undo last reset (${formatShortDate(safetyCopy.copy.savedAt)})`
              : `Undo last restore (${formatShortDate(safetyCopy.copy.savedAt)})`}
          </button>
        </div>
      )}

      {statusMessage && (
        <div className="s1-status-msg" role="status">
          <CheckCircle2 size={14} aria-hidden="true" className="s1-icon-success" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorBanner && (
        <div className="s1-error-box" role="alert">
          <div className="s1-error-main">
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{errorBanner.message}</span>
          </div>
          {errorBanner.details && errorBanner.details.length > 0 && (
            <details className="s1-details s1-error-details">
              <summary className="s1-details-summary s1-focusable">
                Technical details ({errorBanner.details.length})
              </summary>
              <ul className="s1-error-list">
                {errorBanner.details.slice(0, 5).map((item, idx) => (
                  <li key={idx}>
                    <code>{item}</code>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {/* Restore Preview Dialog (Section 8.3) */}
      {preview &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="modal-backdrop s1-modal-backdrop"
            onClick={() => {
              if (busyAction !== 'restore') closePreview();
            }}
          >
            <div
              ref={previewDialogRef}
              className="modal-card s1-modal-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="s1-preview-title"
              aria-describedby="s1-preview-desc"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="s1-modal-header">
                <h2 id="s1-preview-title" className="s1-modal-title">
                  Restore this backup?
                </h2>
                <button
                  type="button"
                  className="sp-sidebar-icon-btn s1-focusable"
                  disabled={busyAction === 'restore'}
                  onClick={closePreview}
                  aria-label="Close restore preview"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>

              <div className="s1-preview-meta">
                <div className="s1-preview-filename">{preview.fileName}</div>
                <div className="s1-preview-submeta">
                  {preview.parsed.createdAt
                    ? `Created ${formatReadableDate(preview.parsed.createdAt)}`
                    : 'Recovery file'}
                  {preview.parsed.appVersion ? ` · app version ${preview.parsed.appVersion}` : ''}
                </div>
              </div>

              <table className="s1-compare-table">
                <thead>
                  <tr>
                    <th scope="col" />
                    <th scope="col">This backup</th>
                    <th scope="col">Your library now</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Playlists</th>
                    <td>{preview.parsed.summary.playlists}</td>
                    <td>{currentSummary.playlists}</td>
                  </tr>
                  <tr>
                    <th scope="row">Lectures</th>
                    <td>{preview.parsed.summary.lectures}</td>
                    <td>{currentSummary.lectures}</td>
                  </tr>
                  <tr>
                    <th scope="row">Completed</th>
                    <td>{preview.parsed.summary.completedLectures}</td>
                    <td>{currentSummary.completedLectures}</td>
                  </tr>
                  <tr>
                    <th scope="row">Bookmarks &amp; notes</th>
                    <td>{preview.parsed.summary.bookmarks}</td>
                    <td>{currentSummary.bookmarks}</td>
                  </tr>
                  <tr>
                    <th scope="row">Study days</th>
                    <td>{preview.parsed.summary.studyDays}</td>
                    <td>{currentSummary.studyDays}</td>
                  </tr>
                  <tr>
                    <th scope="row">Study plan items</th>
                    <td>{preview.parsed.summary.planItems}</td>
                    <td>{currentSummary.planItems}</td>
                  </tr>
                </tbody>
              </table>

              {previewWarning && (
                <div className="s1-preview-warning" role="alert">
                  <AlertTriangle size={15} aria-hidden="true" />
                  <span>{previewWarning}</span>
                </div>
              )}

              {preview.parsed.notes.length > 0 && (
                <div className="s1-preview-note">
                  <Info size={14} aria-hidden="true" />
                  <span>{preview.parsed.notes.join(' ')}</span>
                </div>
              )}

              <div className="s1-preview-info-lines">
                <div>
                  <strong>Playlists:</strong>{' '}
                  {preview.parsed.data.playlists
                    .slice(0, 8)
                    .map((p) => p.name)
                    .join(', ')}
                  {preview.parsed.data.playlists.length > 8
                    ? `, and ${preview.parsed.data.playlists.length - 8} more`
                    : ''}
                </div>

                {localSummaryParts.length > 0 && (
                  <div>
                    <strong>Local videos:</strong> {localSummaryParts.join(' · ')}
                  </div>
                )}

                {preview.parsed.repairMessages.length > 0 && (
                  <div>
                    <strong>Fixed while reading:</strong> {preview.parsed.repairMessages.join(' ')}
                  </div>
                )}
              </div>

              <p id="s1-preview-desc" className="s1-replace-disclaimer">
                This replaces your whole library. It does not merge. A safety copy of your current
                library is kept, so you can undo.
              </p>

              {dialogError && (
                <div className="s1-error-box" role="alert">
                  <div className="s1-error-main">
                    <AlertTriangle size={15} aria-hidden="true" />
                    <span>{dialogError}</span>
                  </div>
                </div>
              )}

              <div className="s1-modal-actions">
                <button
                  ref={previewCancelRef}
                  type="button"
                  className="btn-secondary s1-focusable"
                  disabled={busyAction === 'restore'}
                  onClick={closePreview}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="s1-danger-btn s1-focusable"
                  disabled={busyAction === 'restore'}
                  onClick={handleConfirmReplace}
                >
                  {busyAction === 'restore' ? 'Restoring…' : 'Replace My Library'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Undo Confirmation Dialog (Section 8.4) */}
      {showUndoDialog &&
        safetyCopy &&
        undoSummary &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="modal-backdrop s1-modal-backdrop"
            onClick={() => {
              if (busyAction !== 'undo') closeUndoDialog();
            }}
          >
            <div
              ref={undoDialogRef}
              className="modal-card s1-modal-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="s1-undo-title"
              aria-describedby="s1-undo-desc"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="s1-modal-header">
                <h2 id="s1-undo-title" className="s1-modal-title">
                  {safetyCopy.copy.reason === 'crash-reset'
                    ? 'Undo last reset?'
                    : 'Undo last restore?'}
                </h2>
                <button
                  type="button"
                  className="sp-sidebar-icon-btn s1-focusable"
                  disabled={busyAction === 'undo'}
                  onClick={closeUndoDialog}
                  aria-label="Close undo dialog"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>

              <p id="s1-undo-desc" className="s1-modal-body-text">
                Your library from {formatShortDate(safetyCopy.copy.savedAt)} will come back (
                {undoSummary.playlists} playlist{undoSummary.playlists === 1 ? '' : 's'},{' '}
                {undoSummary.lectures} lecture{undoSummary.lectures === 1 ? '' : 's'}). Study
                progress made after that{' '}
                {safetyCopy.copy.reason === 'crash-reset' ? 'reset' : 'restore'} will be removed.
                Download a backup first if you want to keep it.
              </p>

              {dialogError && (
                <div className="s1-error-box" role="alert">
                  <div className="s1-error-main">
                    <AlertTriangle size={15} aria-hidden="true" />
                    <span>{dialogError}</span>
                  </div>
                </div>
              )}

              <div className="s1-modal-actions">
                <button
                  ref={undoCancelRef}
                  type="button"
                  className="btn-secondary s1-focusable"
                  disabled={busyAction === 'undo'}
                  onClick={closeUndoDialog}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-secondary s1-focusable"
                  disabled={downloadDisabled}
                  onClick={handleDownloadBackup}
                >
                  <Download size={14} aria-hidden="true" /> Download Backup
                </button>
                <button
                  type="button"
                  className="s1-danger-btn s1-focusable"
                  disabled={busyAction === 'undo'}
                  onClick={handleConfirmUndo}
                >
                  {busyAction === 'undo' ? 'Restoring…' : 'Undo Restore'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};

import React from 'react';
import {
  createDefaultState,
  loadAppState,
  readLocalEpoch,
  sanitizeAppState,
  saveAppState,
  writeLocalEpoch,
} from '../lib/storage';
import {
  SafetyCopy,
  loadLatestSafetyCopy,
  loadStateFromIndexedDb,
  replaceStateAtomically,
} from '../lib/idbStore';
import {
  RAW_RECOVERY_FORMAT,
  createBackupFile,
  fingerprint,
  rawRecoveryFileName,
  stripPrivateFieldsDeep,
  toBackupData,
} from '../lib/backup';
import { PlayerAppState } from '../types/player';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  safetyCopy: { key: string; copy: SafetyCopy } | null;
  confirmMode: 'none' | 'undo' | 'reset' | 'reset-no-safety';
  busy: boolean;
  statusMessage: string | null;
  errorMessage: string | null;
}

function triggerDownload(text: string, fileName: string): void {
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

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'earlier';
  return d.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  private cancelBtnRef = React.createRef<HTMLButtonElement>();

  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
    safetyCopy: null,
    confirmMode: 'none',
    busy: false,
    statusMessage: null,
    errorMessage: null,
  };

  public static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error',
    };
  }

  public componentDidCatch(): void {
    loadLatestSafetyCopy()
      .then((found) => {
        if (found) this.setState({ safetyCopy: found });
      })
      .catch(() => {
        // ignore if IndexedDB is unavailable
      });
  }

  public componentDidUpdate(_prevProps: { children: React.ReactNode }, prevState: ErrorBoundaryState): void {
    if (prevState.confirmMode !== this.state.confirmMode && this.state.confirmMode !== 'none') {
      window.requestAnimationFrame(() => {
        this.cancelBtnRef.current?.focus();
      });
    }
  }

  private handleReload = () => {
    try {
      window.location.reload();
    } catch {
      this.setState({ errorMessage: 'Could not reload automatically. Please refresh this tab.' });
    }
  };

  private handleDownloadBackup = async () => {
    this.setState({ busy: true, statusMessage: null, errorMessage: null });
    try {
      let rawFallbackSource: unknown = null;

      // 1. Try full IndexedDB copy first
      const loaded = await loadStateFromIndexedDb();
      if (loaded.status === 'ok') {
        rawFallbackSource = loaded.state;
        const fullCandidate = sanitizeAppState(loaded.state, true);
        const fullRes = await createBackupFile(fullCandidate, { contents: 'full' });
        if (fullRes.ok) {
          triggerDownload(fullRes.text, fullRes.fileName);
          this.setState({
            busy: false,
            statusMessage: `Backup file created: ${fullRes.fileName}. Check your Downloads folder.`,
          });
          return;
        }
      }

      // 2. Fallback to small localStorage copy (emergency backup)
      try {
        const rawMirror = localStorage.getItem('smart-video-player-pro:v2');
        if (rawMirror && !rawFallbackSource) {
          rawFallbackSource = JSON.parse(rawMirror);
        }
      } catch {
        // ignore parse failure
      }

      const mirrorState = loadAppState();
      const emergencyRes = await createBackupFile(mirrorState, { contents: 'emergency' });
      if (emergencyRes.ok) {
        triggerDownload(emergencyRes.text, emergencyRes.fileName);
        this.setState({
          busy: false,
          statusMessage: `Emergency backup created: ${emergencyRes.fileName}. Images and PDF captures may be missing.`,
        });
        return;
      }

      // 3. Both failed export check -> download stripped raw recovery file (NEVER includes PIN, photo, or blob: URLs)
      const cleanedState = stripPrivateFieldsDeep(rawFallbackSource ?? {});
      const rawPayload = {
        format: RAW_RECOVERY_FORMAT,
        createdAt: new Date().toISOString(),
        state: cleanedState,
      };
      const fileName = rawRecoveryFileName();
      triggerDownload(JSON.stringify(rawPayload), fileName);
      this.setState({
        busy: false,
        statusMessage: `Raw recovery file created: ${fileName}. This file may need repair before it can be restored.`,
      });
    } catch {
      this.setState({
        busy: false,
        errorMessage: 'The backup could not be created. No file was downloaded. Please try again.',
      });
    }
  };

  private handleConfirmUndo = async () => {
    const { safetyCopy } = this.state;
    if (!safetyCopy) return;
    this.setState({ busy: true, statusMessage: null, errorMessage: null });
    try {
      const loaded = await loadStateFromIndexedDb();
      const metaEpoch = loaded.status === 'ok' || loaded.status === 'empty' ? loaded.meta?.epoch ?? 0 : 0;
      const sessionEpoch = Math.max(readLocalEpoch(), metaEpoch);
      const nextState = sanitizeAppState(safetyCopy.copy.state, true);
      const expectedFingerprint = await fingerprint(toBackupData(nextState));

      const res = await replaceStateAtomically({
        next: nextState,
        sessionEpoch,
        safetyCopy: null,
        journal: {
          status: 'awaiting-verification',
          kind: 'undo',
          startedAt: new Date().toISOString(),
          expectedFingerprint,
        },
        consumeSafetyKey: safetyCopy.key,
      });

      if (!res.ok) {
        this.setState({
          busy: false,
          errorMessage:
            res.reason === 'storage-full'
              ? 'There is not enough storage space. Your library was not changed.'
              : 'Undo did not work. Your library was not changed.',
        });
        return;
      }

      writeLocalEpoch(res.epoch);
      saveAppState(nextState, res.epoch);
      window.history.replaceState(null, '', '#analytics');
      window.location.reload();
    } catch {
      this.setState({
        busy: false,
        errorMessage: 'Undo did not work. Your library was not changed.',
      });
    }
  };

  private handleConfirmReset = async (allowWithoutSafetyCopy = false) => {
    this.setState({ busy: true, statusMessage: null, errorMessage: null });
    try {
      const loaded = await loadStateFromIndexedDb();
      let currentForSafety: PlayerAppState | null = null;
      let metaEpoch = 0;

      if (loaded.status === 'ok') {
        metaEpoch = loaded.meta?.epoch ?? 0;
        currentForSafety = sanitizeAppState(loaded.state, true);
      } else if (loaded.status === 'empty') {
        metaEpoch = loaded.meta?.epoch ?? 0;
        const mirrorRaw = localStorage.getItem('smart-video-player-pro:v2');
        currentForSafety = mirrorRaw ? loadAppState() : createDefaultState();
      } else if (loaded.status === 'unavailable') {
        currentForSafety = loadAppState();
      } else {
        // loaded.status === 'error': current record could not be read
        if (!allowWithoutSafetyCopy) {
          this.setState({
            busy: false,
            confirmMode: 'reset-no-safety',
            errorMessage: null,
          });
          return;
        }
      }

      const fresh = createDefaultState();
      const sessionEpoch = Math.max(readLocalEpoch(), metaEpoch);

      const res = await replaceStateAtomically({
        next: fresh,
        sessionEpoch,
        safetyCopy: currentForSafety
          ? {
              savedAt: new Date().toISOString(),
              reason: 'crash-reset',
              state: currentForSafety,
            }
          : null,
        journal: null,
      });

      if (!res.ok) {
        this.setState({
          busy: false,
          errorMessage:
            res.reason === 'storage-full'
              ? 'There is not enough storage space to save a safety copy and reset. Your data was not changed.'
              : 'Reset did not work. Your saved data was not changed.',
        });
        return;
      }

      writeLocalEpoch(res.epoch);
      saveAppState(fresh, res.epoch);
      window.history.replaceState(null, '', '#home');
      window.location.reload();
    } catch {
      this.setState({
        busy: false,
        errorMessage: 'Reset did not work. Your saved data was not changed.',
      });
    }
  };

  public render() {
    if (!this.state.hasError) return this.props.children;
    const { safetyCopy, confirmMode, busy, statusMessage, errorMessage } = this.state;

    const undoPlaylists = safetyCopy?.copy.state.playlists?.length ?? 0;
    const undoLectures =
      safetyCopy?.copy.state.playlists?.reduce((acc, p) => acc + (p.videos?.length ?? 0), 0) ?? 0;

    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: 'var(--bg-canvas, #0b0c10)',
          color: 'var(--text-bright, #f8fafc)',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div
          role="region"
          aria-labelledby="s1-crash-title"
          style={{
            maxWidth: 540,
            width: '100%',
            padding: 24,
            borderRadius: 14,
            background: 'var(--bg-surface, #131620)',
            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <h1 id="s1-crash-title" style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
            Something went wrong
          </h1>

          <p
            style={{
              margin: 0,
              fontSize: 13.5,
              color: 'var(--text-primary, #d4d7e3)',
              lineHeight: 1.55,
            }}
          >
            Something went wrong. Your saved data has not been changed. Try reloading first. If the
            problem returns, download a backup before you reset.
          </p>

          <details className="s1-details">
            <summary className="s1-details-summary s1-focusable">Technical error details</summary>
            <div className="s1-details-body">
              <code style={{ wordBreak: 'break-word' }}>{this.state.message}</code>
            </div>
          </details>

          {statusMessage && (
            <div className="s1-status-msg" role="status">
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="s1-error-box" role="alert">
              <div className="s1-error-main">
                <span>{errorMessage}</span>
              </div>
            </div>
          )}

          {confirmMode === 'none' && (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 4 }}>
              <button
                type="button"
                className="btn-primary s1-focusable"
                disabled={busy}
                onClick={this.handleReload}
              >
                Reload App
              </button>
              <button
                type="button"
                className="btn-secondary s1-focusable"
                disabled={busy}
                onClick={this.handleDownloadBackup}
              >
                {busy ? 'Working…' : 'Download Backup'}
              </button>
              {safetyCopy && (
                <button
                  type="button"
                  className="btn-secondary s1-focusable"
                  disabled={busy}
                  onClick={() =>
                    this.setState({ confirmMode: 'undo', errorMessage: null, statusMessage: null })
                  }
                >
                  Undo Last Restore
                </button>
              )}
              <button
                type="button"
                className="s1-danger-btn s1-focusable"
                disabled={busy}
                onClick={() =>
                  this.setState({ confirmMode: 'reset', errorMessage: null, statusMessage: null })
                }
              >
                Reset Everything…
              </button>
            </div>
          )}

          {confirmMode === 'undo' && safetyCopy && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="s1-crash-undo-title"
              style={{
                padding: 14,
                borderRadius: 10,
                background: 'var(--bg-subtle, #10121a)',
                border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <h2 id="s1-crash-undo-title" style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
                Undo last restore?
              </h2>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
                Your library from {formatDateShort(safetyCopy.copy.savedAt)} will come back (
                {undoPlaylists} playlist{undoPlaylists === 1 ? '' : 's'}, {undoLectures} lecture
                {undoLectures === 1 ? '' : 's'}). Study progress made after that restore will be
                removed. Download a backup first if you want to keep it.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <button
                  ref={this.cancelBtnRef}
                  type="button"
                  className="btn-secondary s1-focusable"
                  disabled={busy}
                  onClick={() => this.setState({ confirmMode: 'none', errorMessage: null })}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-secondary s1-focusable"
                  disabled={busy}
                  onClick={this.handleDownloadBackup}
                >
                  Download Backup
                </button>
                <button
                  type="button"
                  className="s1-danger-btn s1-focusable"
                  disabled={busy}
                  onClick={this.handleConfirmUndo}
                >
                  {busy ? 'Restoring…' : 'Undo Restore'}
                </button>
              </div>
            </div>
          )}

          {confirmMode === 'reset' && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="s1-crash-reset-title"
              style={{
                padding: 14,
                borderRadius: 10,
                background: 'var(--bg-subtle, #10121a)',
                border: '1px solid var(--danger, #fb7185)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <h2 id="s1-crash-reset-title" style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
                Reset everything?
              </h2>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
                This removes all playlists, progress and notes from the app. A safety copy is kept
                in this browser, but download a backup first.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <button
                  ref={this.cancelBtnRef}
                  type="button"
                  className="btn-secondary s1-focusable"
                  disabled={busy}
                  onClick={() => this.setState({ confirmMode: 'none', errorMessage: null })}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-secondary s1-focusable"
                  disabled={busy}
                  onClick={this.handleDownloadBackup}
                >
                  Download Backup
                </button>
                <button
                  type="button"
                  className="s1-danger-btn s1-focusable"
                  disabled={busy}
                  onClick={() => this.handleConfirmReset(false)}
                >
                  {busy ? 'Resetting…' : 'Yes, Reset'}
                </button>
              </div>
            </div>
          )}

          {confirmMode === 'reset-no-safety' && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="s1-crash-reset-nosafety-title"
              style={{
                padding: 14,
                borderRadius: 10,
                background: 'var(--bg-subtle, #10121a)',
                border: '1px solid var(--danger, #fb7185)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <h2
                id="s1-crash-reset-nosafety-title"
                style={{ margin: 0, fontSize: 15, fontWeight: 800 }}
              >
                No safety copy can be saved
              </h2>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
                Your current library could not be read from storage, so a safety copy cannot be kept
                before resetting. Download a backup first if possible, or cancel.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <button
                  ref={this.cancelBtnRef}
                  type="button"
                  className="btn-secondary s1-focusable"
                  disabled={busy}
                  onClick={() => this.setState({ confirmMode: 'none', errorMessage: null })}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-secondary s1-focusable"
                  disabled={busy}
                  onClick={this.handleDownloadBackup}
                >
                  Download Backup
                </button>
                <button
                  type="button"
                  className="s1-danger-btn s1-focusable"
                  disabled={busy}
                  onClick={() => this.handleConfirmReset(true)}
                >
                  {busy ? 'Resetting…' : 'Reset Without Safety Copy'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
}

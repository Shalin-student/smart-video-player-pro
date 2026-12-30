import React from 'react';
import { createDefaultState, loadAppState, readLocalEpoch, sanitizeAppState, saveAppState, writeLocalEpoch } from '../lib/storage';
import { SafetyCopy, loadLatestSafetyCopy, loadStateFromIndexedDb, replaceStateAtomically } from '../lib/idbStore';
import { RAW_RECOVERY_FORMAT, createBackupFile, fingerprint, rawRecoveryFileName, stripPrivateFieldsDeep, toBackupData } from '../lib/backup';
import { downloadFile } from '../lib/download';
import { PlayerAppState } from '../types/player';
import { count, readableDate } from './dates';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  safetyCopy: { key: string; copy: SafetyCopy } | null;
  confirmMode: 'none' | 'undo' | 'reset' | 'reset-no-safety';
  busy: boolean;
  statusMessage: string | null;
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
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
          downloadFile(fullRes.text, fullRes.fileName, 'application/json');
          this.setState({
            busy: false,
            statusMessage: `Saved in your Downloads folder: ${fullRes.fileName}`,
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
        downloadFile(emergencyRes.text, emergencyRes.fileName, 'application/json');
        this.setState({
          busy: false,
          statusMessage: `Saved in your Downloads folder: ${emergencyRes.fileName}. Pictures may be missing.`,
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
      downloadFile(JSON.stringify(rawPayload), fileName, 'application/json');
      this.setState({
        busy: false,
        statusMessage: `Saved in your Downloads folder: ${fileName}. This file needs repair before it can be restored.`,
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
      const metaEpoch = loaded.status === 'ok' || loaded.status === 'empty' ? (loaded.meta?.epoch ?? 0) : 0;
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
    const ask = (mode: ErrorBoundaryState['confirmMode']) => this.setState({ confirmMode: mode, errorMessage: null, statusMessage: null });
    const playlists = safetyCopy?.copy.state.playlists ?? [];
    const lectures = playlists.reduce((sum, pl) => sum + pl.videos.length, 0);

    const questions = {
      undo: {
        title: 'Undo the last restore?',
        text: `Your library of ${readableDate(safetyCopy?.copy.savedAt ?? null)} comes back (${count(playlists.length, 'playlist')}, ${count(lectures, 'lecture')}). What you studied after that restore is removed.`,
        yes: 'Undo the restore',
        run: this.handleConfirmUndo,
      },
      reset: {
        title: 'Reset everything?',
        text: 'This removes all playlists, progress and notes from the app. A copy is kept in this browser, but save a backup first.',
        yes: 'Yes, reset',
        run: () => this.handleConfirmReset(false),
      },
      'reset-no-safety': {
        title: 'No copy can be kept',
        text: 'Your library could not be read, so no copy of it can be kept. Save a backup first if you can, or cancel.',
        yes: 'Reset without a copy',
        run: () => this.handleConfirmReset(true),
      },
    };
    const question = confirmMode === 'none' ? null : questions[confirmMode];

    return (
      <main className="lock">
        <div className="card card-pad crash">
          <h1>{question ? question.title : 'Something went wrong'}</h1>
          <p>
            {question
              ? question.text
              : 'Your saved data did not change. Please load the app again. If the problem comes back, save a backup before you reset.'}
          </p>
          {statusMessage && (
            <p className="good-news" role="status">
              {statusMessage}
            </p>
          )}
          {errorMessage && (
            <p className="problem" role="alert">
              {errorMessage}
            </p>
          )}
          <div className="crash-buttons">
            {question ? (
              <button type="button" className="btn" autoFocus disabled={busy} onClick={() => ask('none')}>
                Cancel
              </button>
            ) : (
              <button type="button" className="btn is-yellow" disabled={busy} onClick={this.handleReload}>
                Load again
              </button>
            )}
            <button type="button" className="btn" disabled={busy} onClick={() => void this.handleDownloadBackup()}>
              {busy ? 'One moment…' : 'Save a backup'}
            </button>
            {!question && safetyCopy && (
              <button type="button" className="btn" disabled={busy} onClick={() => ask('undo')}>
                Undo the last restore
              </button>
            )}
            <button type="button" className="btn is-danger" disabled={busy} onClick={() => (question ? void question.run() : ask('reset'))}>
              {question ? question.yes : 'Reset everything'}
            </button>
          </div>
          <details className="more">
            <summary>Technical details</summary>
            <code>{this.state.message}</code>
          </details>
        </div>
      </main>
    );
  }
}

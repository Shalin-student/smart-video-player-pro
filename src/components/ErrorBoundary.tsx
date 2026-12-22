import React from 'react';
import { createDefaultState, readLocalEpoch, saveAppState } from '../lib/storage';
import { saveStateToIndexedDb } from '../lib/idbStore';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  private handleReset = async () => {
    const fresh = createDefaultState();
    const epoch = readLocalEpoch();
    saveAppState(fresh, epoch);
    await saveStateToIndexedDb(fresh, epoch);
    window.location.reload();
  };

  private handleDownloadRaw = () => {
    try {
      const raw = localStorage.getItem('smart-video-player-pro:v2') || '{}';
      const blob = new Blob([raw], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'smart-video-player-recovery.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // ignore
    }
  };

  public render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: '#0b0c10',
          color: '#f8fafc',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div
          style={{
            maxWidth: 480,
            width: '100%',
            padding: 24,
            borderRadius: 14,
            background: '#131620',
            border: '1px solid rgba(255,255,255,0.14)',
          }}
        >
          <h1 style={{ margin: '0 0 8px', fontSize: 20 }}>Something went wrong</h1>
          <p style={{ margin: '0 0 16px', fontSize: 13.5, color: '#94a3b8', lineHeight: 1.55 }}>
            Smart Video Player Pro caught an unexpected error ({this.state.message}). Your local data can be exported or cleanly reset below.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn-secondary" onClick={this.handleDownloadRaw}>
              Download Recovery JSON
            </button>
            <button className="btn-primary" onClick={this.handleReset}>
              Reset & Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}

// OS-level Media Session API bridge for hardware media keys, Windows/macOS lock screen & taskbar controls.

import { isApp } from '../phone/bridge';
import { onMediaKeys, tellLecture, tellPosition } from '../phone/playing';

export interface MediaSessionHandlers {
  onPlay: () => void;
  onPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeekRelative: (delta: number) => void;
  onSeekTo: (time: number) => void;
}

export function updateMediaSessionMetadata(
  title: string,
  artist: string,
  album: string,
  artworkUrl = `${import.meta.env.BASE_URL}logo.svg`
): void {
  if (isApp) return tellLecture(title, artist);
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      album,
      artwork: [
        { src: artworkUrl, sizes: '128x128', type: 'image/svg+xml' },
        { src: artworkUrl, sizes: '512x512', type: 'image/svg+xml' },
      ],
    });
  } catch {
    // Ignore unsupported browser implementations
  }
}

export function bindMediaSessionHandlers(handlers: MediaSessionHandlers): () => void {
  if (isApp) return onMediaKeys(handlers);
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return () => {};
  const ms = navigator.mediaSession;
  const safeSet = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(action, fn);
    } catch {
      // Action not supported on this browser
    }
  };

  safeSet('play', () => handlers.onPlay());
  safeSet('pause', () => handlers.onPause());
  safeSet('previoustrack', () => handlers.onPrev());
  safeSet('nexttrack', () => handlers.onNext());
  safeSet('seekbackward', (details) => handlers.onSeekRelative(-(details.seekOffset ?? 10)));
  safeSet('seekforward', (details) => handlers.onSeekRelative(details.seekOffset ?? 10));
  safeSet('seekto', (details) => {
    if (typeof details.seekTime === 'number') {
      handlers.onSeekTo(details.seekTime);
    }
  });

  return () => {
    const actions: MediaSessionAction[] = [
      'play',
      'pause',
      'previoustrack',
      'nexttrack',
      'seekbackward',
      'seekforward',
      'seekto',
    ];
    actions.forEach((a) => safeSet(a, null));
  };
}

export function updateMediaSessionPosition(
  duration: number,
  position: number,
  playbackRate: number,
  isPlaying: boolean
): void {
  if (isApp) return tellPosition(duration, position, playbackRate, isPlaying);
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    if (
      typeof navigator.mediaSession.setPositionState === 'function' &&
      Number.isFinite(duration) &&
      duration > 0
    ) {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: Math.max(0.25, Math.min(4, playbackRate || 1)),
        position: Math.max(0, Math.min(duration, position || 0)),
      });
    }
  } catch {
    // Ignore transient invalid position state
  }
}

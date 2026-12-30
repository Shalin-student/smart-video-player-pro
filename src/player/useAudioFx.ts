import { RefObject, useCallback, useEffect, useRef } from 'react';
import { VideoAudioEngine } from '../lib/audioEngine';
import { AudioEqSettings } from '../types/player';

export function usesAudioFx(eq: AudioEqSettings): boolean {
  return eq.volumeBoost !== 100 || eq.mono || eq.bands.some((band) => band !== 0);
}

/**
 * Equalizer, volume boost and mono mix. The video's sound is only led through the audio engine
 * when one of them is really used: untouched sound stays on the browser's own fast path.
 */
export function useAudioFx(
  video: RefObject<HTMLVideoElement | null>,
  videoKey: string,
  eq: AudioEqSettings,
  allowed: boolean
): { getBars: () => number[] } {
  const engine = useRef<VideoAudioEngine | null>(null);

  useEffect(
    () => () => {
      engine.current?.dispose();
      engine.current = null;
    },
    []
  );

  useEffect(() => {
    const el = video.current;
    if (!el || !allowed) return;
    const connect = () => {
      if (usesAudioFx(eq)) {
        engine.current ??= new VideoAudioEngine();
        engine.current.attach(el);
      }
      engine.current?.applySettings(eq);
      engine.current?.resume();
    };
    // The sound system may only start after a click or a key, and playing is one
    if (!el.paused) connect();
    el.addEventListener('play', connect);
    return () => el.removeEventListener('play', connect);
  }, [video, videoKey, eq, allowed]);

  useEffect(() => {
    const wake = () => engine.current?.resume();
    window.addEventListener('pointerdown', wake, { passive: true });
    window.addEventListener('keydown', wake, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, []);

  return { getBars: useCallback(() => engine.current?.getSpectrumBars(16) ?? Array<number>(16).fill(0.05), []) };
}

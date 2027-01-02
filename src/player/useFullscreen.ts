import { RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isApp, onPhone, tell } from '../phone/bridge';

type SafariElement = HTMLElement & { webkitRequestFullscreen?: () => void };

export interface Fullscreen {
  /** Fills the screen, with or without the help of the system. */
  active: boolean;
  /** Real system fullscreen. */
  native: boolean;
  enter: () => void;
  exit: () => void;
  /** While this is on and the browser ends system fullscreen (Esc, file window, Alt+Tab), the app goes on filling the window. */
  setSticky: (sticky: boolean) => void;
}

const ON_ITS_SIDE = '(orientation: landscape) and (max-height: 540px)';

/**
 * System fullscreen where it exists, otherwise the player fills the window (iPhone). The Android app fills the window too, and
 * hides the bars of Android. There, turning the phone on its side is enough. `canTurn`: a lecture is open on this screen.
 */
export function useFullscreen(stage: RefObject<HTMLElement | null>, canTurn: boolean): Fullscreen {
  const [native, setNative] = useState(false);
  const [fill, setFill] = useState(false);
  const sticky = useRef(false);
  /** The student has turned his phone, and did not press the button. */
  const turned = useRef(false);

  useEffect(() => {
    if (isApp) tell('fill', { on: fill, wide: !turned.current });
  }, [fill]);
  useEffect(() => {
    if (!isApp || !canTurn) return;
    const side = matchMedia(ON_ITS_SIDE);
    const onTurn = () => {
      // The small window over other apps is always on its side
      if (document.documentElement.classList.contains('is-small')) return;
      if (side.matches) setFill((on) => on || (turned.current = true));
      else if (turned.current) {
        turned.current = false;
        setFill(false);
      }
    };
    onTurn();
    side.addEventListener('change', onTurn);
    // The screen may get its old size before Android says that the small window is gone
    const stop = onPhone('small', onTurn);
    return () => {
      side.removeEventListener('change', onTurn);
      stop();
    };
  }, [canTurn]);

  // At once, like the keys: F may be pressed as soon as the player is there, and the answer comes only once
  useLayoutEffect(() => {
    const onChange = () => {
      const now = Boolean(document.fullscreenElement);
      setNative(now);
      setFill(!now && sticky.current);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const enter = useCallback(() => {
    const el = stage.current as SafariElement | null;
    if (!el || document.fullscreenElement) return;
    if (isApp || !el.requestFullscreen) {
      setFill(true);
      return;
    }
    el.requestFullscreen({ navigationUI: 'hide' }).then(
      () => {
        // On a phone, a video is meant to be watched sideways
        const orientation = screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> };
        if (matchMedia('(pointer: coarse)').matches) orientation.lock?.('landscape').catch(() => {});
      },
      () => setFill(true)
    );
  }, [stage]);

  const exit = useCallback(() => {
    turned.current = false;
    setFill(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);

  const active = native || fill;
  const setSticky = useCallback((on: boolean) => {
    sticky.current = on;
  }, []);

  // The page behind must not scroll while the player fills the window
  useEffect(() => {
    if (!fill) return;
    document.documentElement.classList.add('is-player-filling');
    return () => document.documentElement.classList.remove('is-player-filling');
  }, [fill]);

  return { active, native, enter, exit, setSticky };
}

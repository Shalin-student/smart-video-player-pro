import { RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

type SafariElement = HTMLElement & { webkitRequestFullscreen?: () => void };

export interface Fullscreen {
  /** Fills the screen, with or without the help of the system. */
  active: boolean;
  /** Real system fullscreen. */
  native: boolean;
  enter: () => void;
  exit: () => void;
  toggle: () => void;
  /** While this is on, leaving system fullscreen (file window, Alt+Tab) keeps the app filling the window. */
  setSticky: (sticky: boolean) => void;
}

/** System fullscreen where it exists, otherwise the player fills the window (iPhone). */
export function useFullscreen(stage: RefObject<HTMLElement | null>): Fullscreen {
  const [native, setNative] = useState(false);
  const [fill, setFill] = useState(false);
  const sticky = useRef(false);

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
    if (!el.requestFullscreen) {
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
    setFill(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);

  const active = native || fill;
  const toggle = useCallback(() => (active ? exit() : enter()), [active, enter, exit]);
  const setSticky = useCallback((on: boolean) => {
    sticky.current = on;
  }, []);

  // The page behind must not scroll while the player fills the window
  useEffect(() => {
    if (!fill) return;
    document.documentElement.classList.add('is-player-filling');
    return () => document.documentElement.classList.remove('is-player-filling');
  }, [fill]);

  return { active, native, enter, exit, toggle, setSticky };
}

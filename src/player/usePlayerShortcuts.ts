import { useLayoutEffect, useRef } from 'react';
import { isKeyboardFocused, isTyping, releaseClickedControls } from './keys';

export interface PlayerActions {
  togglePlay: () => void;
  /** Hold Space (or a finger): 2x until it is released. */
  setHold: (on: boolean) => void;
  seekBy: (seconds: number) => void;
  seekToPart: (part: number) => void;
  stepFrame: (direction: 1 | -1) => void;
  stepSpeed: (direction: 1 | -1) => void;
  changeVolume: (step: number) => void;
  changeBrightness: (step: number) => void;
  toggleMute: () => void;
  toggleFullscreen: () => void;
  toggleTheater: () => void;
  togglePip: () => void;
  toggleCaptions: () => void;
  openQuickNote: () => void;
  cutToNotebook: () => void;
  takeSnapshot: () => void;
  setLoopStart: () => void;
  setLoopEnd: () => void;
  clearLoop: () => void;
  next: () => void;
  previous: () => void;
  toggleComplete: () => void;
  toggleStats: () => void;
  openShortcuts: () => void;
  /** Closes whatever is open. Returns false when there was nothing to close. */
  escape: () => boolean;
}

/** Another part of the player (Pause Studio) that takes all keys while it is open. */
export interface KeyOwner {
  keyDown: (event: KeyboardEvent) => void;
  keyUp: (event: KeyboardEvent) => void;
  release: () => void;
}

const HOLD_AFTER_MS = 450;

export function usePlayerShortcuts(enabled: boolean, actions: PlayerActions, owner: () => KeyOwner | null): void {
  const latest = useRef({ actions, owner });
  latest.current = { actions, owner };

  // Not a normal effect: that one may come a moment after the picture, and the first key of a fast student would be lost
  useLayoutEffect(() => {
    if (!enabled) return;
    const space = { down: false, held: false, timer: 0 };
    const act = () => latest.current.actions;

    const letGo = () => {
      window.clearTimeout(space.timer);
      if (space.held) act().setHold(false);
      space.down = false;
      space.held = false;
      latest.current.owner()?.release();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event)) return;
      const keyOwner = latest.current.owner();
      if (keyOwner && !space.down) {
        keyOwner.keyDown(event);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.key === ' ') {
        if (space.down) {
          event.preventDefault();
          return;
        }
        if (event.repeat || isKeyboardFocused(event.target)) return;
        event.preventDefault();
        space.down = true;
        space.timer = window.setTimeout(() => {
          space.held = true;
          act().setHold(true);
        }, HOLD_AFTER_MS);
        return;
      }

      const run = commandFor(event, act());
      if (!run) return;
      if (isKeyboardFocused(event.target) && event.key.startsWith('Arrow')) return;
      // Only Escape can find nothing to do
      if (run() !== false) event.preventDefault();
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== ' ' || !space.down) {
        latest.current.owner()?.keyUp(event);
        return;
      }
      // Wherever the focus is now: letting go of Space always ends what Space started
      event.preventDefault();
      const { held } = space;
      window.clearTimeout(space.timer);
      space.down = false;
      space.held = false;
      if (held) act().setHold(false);
      else act().togglePlay();
    };

    const onHidden = () => document.hidden && letGo();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', letGo);
    document.addEventListener('visibilitychange', onHidden);
    const stopReleasing = releaseClickedControls();
    return () => {
      letGo();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', letGo);
      document.removeEventListener('visibilitychange', onHidden);
      stopReleasing();
    };
  }, [enabled]);
}

/** What a key does in the player. The guide shows the same keys, see `shortcutList.ts`. */
export function commandFor(event: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey'>, act: PlayerActions): (() => unknown) | null {
  const { key, code, shiftKey } = event;
  // Also with a Hindi or Gujarati keyboard, where these keys give other letters
  if (key === '<' || (shiftKey && code === 'Comma')) return () => act.stepSpeed(-1);
  if (key === '>' || (shiftKey && code === 'Period')) return () => act.stepSpeed(1);
  switch (key) {
    case 'ArrowLeft':
      return () => act.seekBy(-5);
    case 'ArrowRight':
      return () => act.seekBy(5);
    case 'ArrowUp':
      return () => (shiftKey ? act.changeBrightness(5) : act.changeVolume(0.05));
    case 'ArrowDown':
      return () => (shiftKey ? act.changeBrightness(-5) : act.changeVolume(-0.05));
    case ',':
      return () => act.stepFrame(-1);
    case '.':
      return () => act.stepFrame(1);
    case '[':
      return act.setLoopStart;
    case ']':
      return act.setLoopEnd;
    case '\\':
      return act.clearLoop;
    case '?':
      return act.openShortcuts;
    case 'Escape':
      return act.escape;
  }
  if (/^[0-9]$/.test(key)) return () => act.seekToPart(Number(key) / 10);
  switch (key.toLowerCase()) {
    case 'k':
      return act.togglePlay;
    case 'j':
      return () => act.seekBy(-10);
    case 'l':
      return () => act.seekBy(10);
    case 'm':
      return act.toggleMute;
    case 'f':
      return act.toggleFullscreen;
    case 't':
      return act.toggleTheater;
    case 'i':
      return act.togglePip;
    case 'c':
      return act.toggleCaptions;
    case 'b':
      return act.openQuickNote;
    case 's':
      return shiftKey ? act.takeSnapshot : act.cutToNotebook;
    case 'n':
      return act.next;
    case 'p':
      return act.previous;
    case 'x':
      return act.toggleComplete;
    case 'd':
      return act.toggleStats;
  }
  return null;
}

import { useEffect, useMemo, useRef } from 'react';
import { isKeyboardFocused } from '../player/keys';
import { KeyOwner } from '../player/usePlayerShortcuts';
import { DrawStore } from './DrawStore';

interface DrawKeys {
  /** Tab opens a text at the pointer. */
  onTab: () => void;
  onSpaceTap?: () => void;
  /** Further keys. Returns true when the key was used. */
  onKey: (event: KeyboardEvent) => boolean;
}

const HOLD_MS = 240;

/** The marker of our own drawings on the clipboard of the system. */
export const CLIP_TYPE = 'application/x-smart-video-player';

/**
 * Keys that work wherever something is drawn: undo, copy, delete, move. Holding Space turns the pointer into a hand
 * that pulls copies out of everything.
 */
export function useDrawKeys(store: DrawStore, keys: DrawKeys): KeyOwner {
  const latest = useRef(keys);
  latest.current = keys;
  const space = useRef({ down: false, timer: 0 });

  const owner = useMemo<KeyOwner>(() => {
    const endSpace = (): boolean => {
      const { down, timer } = space.current;
      window.clearTimeout(timer);
      space.current = { down: false, timer: 0 };
      if (store.get().copying) store.set({ copying: false });
      return down && timer !== 0;
    };
    const used = (event: KeyboardEvent): boolean => {
      const { selected, copying } = store.get();
      const chosen = selected.length > 0;
      const command = (event.ctrlKey || event.metaKey) && !event.altKey;
      if (event.key === ' ') {
        if (isKeyboardFocused(event.target)) return false;
        if (event.repeat || space.current.down || copying) return true;
        space.current = {
          down: true,
          timer: window.setTimeout(() => {
            space.current.timer = 0;
            store.set({ copying: true });
          }, HOLD_MS),
        };
        return true;
      }
      if (command) {
        // Copy, cut and paste come as real clipboard events
        const run = { z: event.shiftKey ? store.redo : store.undo, y: store.redo, a: store.selectAll, d: store.duplicateChosen }[
          event.key.toLowerCase()
        ];
        if (run) run();
        return Boolean(run) || latest.current.onKey(event);
      }
      if (event.key === 'Tab') {
        if (isKeyboardFocused(event.target)) return false;
        latest.current.onTab();
        return true;
      }
      if (chosen) {
        if (event.key === 'Delete' || event.key === 'Backspace') {
          store.removeChosen();
          return true;
        }
        if (event.key === 'Escape') {
          store.set({ selected: [] });
          return true;
        }
        const step = event.shiftKey ? 16 : 4;
        const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
        if (move) {
          store.nudge(move[0], move[1]);
          return true;
        }
      }
      return latest.current.onKey(event);
    };
    return {
      keyDown: (event) => {
        if (used(event)) event.preventDefault();
      },
      keyUp: (event) => {
        if (event.key === ' ' && endSpace() && !store.get().typing) latest.current.onSpaceTap?.();
      },
      release: () => void endSpace(),
    };
  }, [store]);

  useEffect(() => () => owner.release(), [owner]);
  return owner;
}

/** Copy, cut and paste of drawings. Text and pictures from other programs go to `onPaste`. */
export function useDrawClipboard(store: DrawStore, on: boolean, onPaste: (data: DataTransfer) => boolean): void {
  const latest = useRef(onPaste);
  latest.current = onPaste;
  useEffect(() => {
    if (!on) return;
    const isField = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input, textarea, select');
    const copy = (event: ClipboardEvent) => {
      if (isField(event.target)) return;
      const text = store.copy();
      if (text === null || !event.clipboardData) return;
      event.clipboardData.setData(CLIP_TYPE, '1');
      event.clipboardData.setData('text/plain', text);
      event.preventDefault();
      if (event.type === 'cut') store.removeChosen();
    };
    const paste = (event: ClipboardEvent) => {
      const data = event.clipboardData;
      if (!data) return;
      const own = data.types.includes(CLIP_TYPE);
      if (own && !isField(event.target)) store.paste();
      else if (own || !latest.current(data)) return;
      event.preventDefault();
    };
    window.addEventListener('copy', copy);
    window.addEventListener('cut', copy);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('copy', copy);
      window.removeEventListener('cut', copy);
      window.removeEventListener('paste', paste);
    };
  }, [store, on]);
}

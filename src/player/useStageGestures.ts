import { RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { ownTouch } from '../app/ownTouch';
import { isApp } from '../phone/bridge';
import { refreshLevels } from '../phone/levels';

interface Gestures {
  /** Up / down swipes change brightness (left) and volume (right). Only while the player fills the screen. */
  swipes: boolean;
  onTap: () => void;
  onClick: () => void;
  onDoubleTap: (side: 'left' | 'center' | 'right') => void;
  onHold: (on: boolean) => void;
  getLevel: (kind: 'volume' | 'brightness') => number;
  setLevel: (kind: 'volume' | 'brightness', value: number) => void;
  onWheelSeek: (direction: 1 | -1) => void;
}

const DOUBLE_MS = 260;
const HOLD_MS = 420;
/** In the browser, only the picture can be made brighter or darker. The Android app changes the screen itself. */
const RANGE = { volume: [0, 1], brightness: isApp ? [1, 100] : [35, 180] } as const;

const sideOf = (x: number, box: DOMRect) => {
  const part = (x - box.left) / box.width;
  return part < 0.33 ? 'left' : part > 0.67 ? 'right' : 'center';
};

/** Mouse, wheel and finger gestures on the picture itself. */
export function useStageGestures(area: RefObject<HTMLElement | null>, enabled: boolean, gestures: Gestures): void {
  const latest = useRef(gestures);
  latest.current = gestures;
  const { swipes } = gestures;
  useEffect(() => (enabled && swipes ? ownTouch(area.current) : undefined), [area, enabled, swipes]);

  // From the moment that the picture is there, like the keys
  useLayoutEffect(() => {
    const el = area.current;
    if (!el || !enabled) return;
    let tapTimer = 0;
    let holdTimer = 0;
    let lastTap = { at: 0, x: 0, side: '' };
    let touch: { id: number; x: number; y: number; held: boolean; swipe: 'volume' | 'brightness' | null; level: number; moved: boolean } | null =
      null;

    const onPicture = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest('[data-picture]'));

    const tap = (x: number, single: () => void) => {
      const side = sideOf(x, el.getBoundingClientRect());
      const now = performance.now();
      window.clearTimeout(tapTimer);
      if (now - lastTap.at < DOUBLE_MS && lastTap.side === side) {
        // Further quick taps on the same side keep jumping
        lastTap = { at: side === 'center' ? 0 : now, x, side };
        latest.current.onDoubleTap(side);
        return;
      }
      lastTap = { at: now, x, side };
      tapTimer = window.setTimeout(single, DOUBLE_MS - 60);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || !onPicture(event.target)) return;
      if (touch) {
        endTouch(); // a second finger is never a tap
        return;
      }
      if (isApp && latest.current.swipes) refreshLevels();
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY, held: false, swipe: null, level: 0, moved: false };
      holdTimer = window.setTimeout(() => {
        if (!touch || touch.moved) return;
        touch.held = true;
        latest.current.onHold(true);
      }, HOLD_MS);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!touch || event.pointerId !== touch.id || touch.held) return;
      const dx = event.clientX - touch.x;
      const dy = event.clientY - touch.y;
      if (!touch.moved && Math.hypot(dx, dy) > 12) {
        touch.moved = true;
        window.clearTimeout(holdTimer);
        if (latest.current.swipes && Math.abs(dy) > Math.abs(dx) * 1.4) {
          const box = el.getBoundingClientRect();
          touch.swipe = touch.x - box.left > box.width / 2 ? 'volume' : 'brightness';
          touch.level = latest.current.getLevel(touch.swipe);
          touch.y = event.clientY;
        }
      }
      if (touch.swipe) {
        const [min, max] = RANGE[touch.swipe];
        const change = ((touch.y - event.clientY) / (el.clientHeight * 0.75)) * (max - min);
        latest.current.setLevel(touch.swipe, Math.max(min, Math.min(max, touch.level + change)));
      }
    };

    const endTouch = () => {
      window.clearTimeout(holdTimer);
      if (touch?.held) latest.current.onHold(false);
      touch = null;
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!touch || event.pointerId !== touch.id) return;
      const wasTap = !touch.held && !touch.moved && onPicture(event.target);
      endTouch();
      if (wasTap) tap(event.clientX, () => latest.current.onTap());
    };

    const onClick = (event: MouseEvent) => {
      const kind = (event as PointerEvent).pointerType;
      if ((kind && kind !== 'mouse') || !onPicture(event.target)) return;
      tap(event.clientX, () => latest.current.onClick());
    };

    // Also over the buttons below the picture, above all over the volume
    const wheelArea = el.closest<HTMLElement>('.stage') ?? el;
    const onWheel = (event: WheelEvent) => {
      if (!(event.target instanceof Element) || event.target.closest('[data-own-scroll], .popover')) return;
      if (!event.target.closest('.controls') && !el.contains(event.target)) return;
      if (event.ctrlKey || Math.abs(event.deltaY) < 2) return;
      event.preventDefault();
      const direction = event.deltaY < 0 ? 1 : -1;
      if (event.shiftKey) {
        latest.current.onWheelSeek(direction);
        return;
      }
      const box = el.getBoundingClientRect();
      const kind = event.target.closest('.volume') || event.clientX > box.left + box.width / 2 ? 'volume' : 'brightness';
      const [min, max] = RANGE[kind];
      const step = kind === 'volume' ? 0.05 : 5;
      latest.current.setLevel(kind, Math.max(min, Math.min(max, latest.current.getLevel(kind) + direction * step)));
    };

    const noMenu = (event: Event) => {
      if (touch) event.preventDefault(); // a long press must not open the browser's menu
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', endTouch);
    el.addEventListener('click', onClick);
    el.addEventListener('contextmenu', noMenu);
    wheelArea.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.clearTimeout(tapTimer);
      endTouch();
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', endTouch);
      el.removeEventListener('click', onClick);
      el.removeEventListener('contextmenu', noMenu);
      wheelArea.removeEventListener('wheel', onWheel);
    };
  }, [area, enabled]);
}

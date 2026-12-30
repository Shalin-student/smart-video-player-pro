import { RefObject, useEffect, useRef } from 'react';
import { DrawStore } from './DrawStore';

/** A touch this short after the pen is the hand that holds it. */
const HAND_MS = 500;
let penAt = -Infinity;
let penIsDown = false;

function watchPen(event: PointerEvent): void {
  if (event.pointerType !== 'pen') return;
  penAt = event.timeStamp;
  if (event.type === 'pointerdown') penIsDown = true;
  else if (event.type !== 'pointermove') penIsDown = false;
}

/** The hand that rests on the screen while the student writes with a pen. It must do nothing. */
export const isHand = (event: PointerEvent) => event.pointerType === 'touch' && (penIsDown || event.timeStamp - penAt < HAND_MS);

interface FingerMoves {
  /** One finger moves the page. Otherwise it draws, and two fingers are needed. */
  oneFinger: () => boolean;
  move: (dx: number, dy: number) => void;
  zoom: (factor: number, x: number, y: number) => void;
  /** All fingers are off the screen. */
  end?: () => void;
}

const START_PX = 9;
const PINCH_PX = 26;
const PEN_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;

/** Fingers move and zoom the page. The page goes on for a moment after a quick swipe, like in every other app. */
export function useFingers(area: RefObject<HTMLElement | null>, on: boolean, store: DrawStore, moves: FingerMoves): void {
  const latest = useRef(moves);
  latest.current = moves;

  useEffect(() => {
    const el = area.current;
    if (!el || !on) return;
    const fingers = new Map<number, { x: number; y: number }>();
    /** `wait`: one finger, not moved yet. `off`: these fingers draw or are ignored. */
    let mode: 'wait' | 'pan' | 'two' | 'off' = 'off';
    let start = { x: 0, y: 0, apart: 0 };
    let last = start;
    let pinching = false;
    let speed = { x: 0, y: 0, at: 0 };
    let frame = 0;

    const middle = () => {
      const [a, b = a] = [...fingers.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) };
    };

    const down = (event: PointerEvent) => {
      if (event.pointerType === 'pen') {
        // The hand touched the screen first
        fingers.clear();
        mode = 'off';
      }
      if (event.pointerType !== 'touch') return;
      cancelAnimationFrame(frame);
      if (isHand(event) || (event.target as Element).closest('[data-sheet-ui]')) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      // A finger on the frame around something selected moves only this
      const onSelection = (event.target as Element).closest('[data-handle]') !== null;
      if (fingers.size === 1) mode = !onSelection && latest.current.oneFinger() ? 'wait' : 'off';
      else if (fingers.size === 2) mode = store.cancelDrawing() ? 'two' : 'off';
      pinching = false;
      start = last = middle();
      speed = { x: 0, y: 0, at: event.timeStamp };
    };

    const move = (event: PointerEvent) => {
      const finger = fingers.get(event.pointerId);
      if (!finger) return;
      finger.x = event.clientX;
      finger.y = event.clientY;
      if (mode === 'off') return;
      const now = middle();
      if (mode === 'wait') {
        if (Math.hypot(now.x - start.x, now.y - start.y) < START_PX) return;
        store.cancelDrawing(); // it is not a tap
        mode = 'pan';
        last = now;
        return;
      }
      const dx = now.x - last.x;
      const dy = now.y - last.y;
      latest.current.move(dx, dy);
      if (mode === 'two') {
        if (Math.abs(now.apart - start.apart) > PINCH_PX) pinching = true;
        if (pinching && last.apart > 0) latest.current.zoom(now.apart / last.apart, now.x, now.y);
      }
      const ms = Math.max(1, event.timeStamp - speed.at);
      const part = Math.min(1, ms / 60);
      speed = { x: speed.x * (1 - part) + (dx / ms) * part, y: speed.y * (1 - part) + (dy / ms) * part, at: event.timeStamp };
      last = now;
    };

    const glide = (time: number) => {
      const ms = Math.min(34, Math.max(0, time - speed.at));
      latest.current.move(speed.x * ms, speed.y * ms);
      const rest = Math.exp(-ms / 320);
      speed = { x: speed.x * rest, y: speed.y * rest, at: time };
      if (Math.hypot(speed.x, speed.y) > 0.03) frame = requestAnimationFrame(glide);
    };

    const up = (event: PointerEvent) => {
      if (!fingers.delete(event.pointerId)) return;
      if (fingers.size > 0) {
        mode = 'off';
        return;
      }
      const quick = event.timeStamp - speed.at < 70 && Math.hypot(speed.x, speed.y) > 0.25;
      if (mode === 'pan' && quick && event.type === 'pointerup') {
        speed.at = performance.now();
        frame = requestAnimationFrame(glide);
      }
      if (mode !== 'off') latest.current.end?.();
      mode = 'off';
    };

    PEN_EVENTS.forEach((type) => window.addEventListener(type, watchPen, true));
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      cancelAnimationFrame(frame);
      PEN_EVENTS.forEach((type) => window.removeEventListener(type, watchPen, true));
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [area, on, store]);
}

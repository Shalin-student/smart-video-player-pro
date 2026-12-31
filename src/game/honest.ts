/** A part of a lecture that was really watched, in seconds from its start. */
export type Stretch = [from: number, to: number];

/** Smaller holes than this are not worth a further entry. */
const SMALL_HOLE = 3;
const MOST_STRETCHES = 40;
/** So much of a lecture must have been watched before it counts as finished. */
export const HONEST_PART = 0.8;

/** Adds newly watched parts to the ones that are known already. The list stays short and in order. */
export function addStretches(known: readonly Stretch[], more: readonly Stretch[]): Stretch[] {
  const all = [...known, ...more].filter(([from, to]) => to > from).sort((a, b) => a[0] - b[0]);
  const out: Stretch[] = [];
  for (const [from, to] of all) {
    const last = out[out.length - 1];
    if (last && from <= last[1] + SMALL_HOLE) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  while (out.length > MOST_STRETCHES) {
    let at = 1;
    for (let i = 2; i < out.length; i++) if (out[i][0] - out[i - 1][1] < out[at][0] - out[at - 1][1]) at = i;
    out[at - 1][1] = out[at][1];
    out.splice(at, 1);
  }
  return out.map(([from, to]) => [Math.round(from), Math.round(to)]);
}

/** How much of a lecture was watched, from 0 to 1. */
export function coverage(seen: readonly Stretch[] | undefined, duration: number): number {
  if (!seen || !(duration > 0)) return 0;
  return Math.min(1, seen.reduce((sum, [from, to]) => sum + Math.min(duration, to) - Math.min(duration, from), 0) / duration);
}

/** Above this speed nobody follows a whole lecture. Such a lecture is worth less. */
const FAST = 2.5;

/** How well a finished lecture was watched, from 0 to 1. `watched` are real seconds in front of it. */
export function qualityOf(part: number, watched: number, duration: number): number {
  const needed = (duration * part) / FAST;
  return part * Math.max(0.3, Math.min(1, needed > 0 ? watched / needed : 1));
}

/** The same ten seconds of a lecture count three times. After that, it is only a loop that runs. */
const PIECE_SEC = 10;
const TIMES = 3;
/** Nobody has touched anything for so long: probably nobody is there. */
const ALONE_MS = 90 * 60_000;

/**
 * Looks whether playing is studying. Time counts when the lecture is on the screen, moves on by itself, and does not
 * run in an endless loop. What was watched is written down, so that jumping to the end finishes nothing.
 */
export class HonestWatch {
  private focusMs = 0;
  private stretches: Stretch[] = [];
  private last: number | null = null;
  private pieces = new Map<number, number>();

  /** `isThere`: the lecture can be seen, and somebody was at the computer lately. */
  constructor(private readonly isThere: () => boolean = () => true) {}

  open(): void {
    this.focusMs = 0;
    this.stretches = [];
    this.last = null;
    this.pieces.clear();
  }

  /** `gap`: milliseconds that it has been playing since the last call, 0 after a pause. */
  tick(position: number, speed: number, gap: number): void {
    const from = this.last;
    this.last = position;
    if (from === null || gap <= 0) return;
    const moved = position - from;
    const possible = (gap / 1000) * Math.max(0.25, speed) * 1.5 + 1.5;
    if (moved <= 0 || moved > possible) return; // a jump, or it stands still
    const open = this.stretches[this.stretches.length - 1];
    if (open && Math.abs(open[1] - from) < 0.5) open[1] = position;
    else this.stretches.push([from, position]);
    if (!this.isThere()) return;
    const piece = Math.floor(position / PIECE_SEC);
    const had = this.pieces.get(piece) ?? 0;
    this.pieces.set(piece, had + gap);
    if (had < (TIMES * PIECE_SEC * 1000) / Math.min(1, speed)) this.focusMs += gap;
  }

  /** What was collected since the last call. */
  take(): { focus: number; stretches: Stretch[] } {
    const taken = { focus: this.focusMs / 1000, stretches: this.stretches };
    this.focusMs = 0;
    this.stretches = [];
    return taken;
  }
}

let lastSign: number | null = null;

/** Is somebody in front of the lecture? A small window over other programs also counts. */
export function isSomebodyThere(): boolean {
  if (lastSign === null) {
    const onSign = () => {
      lastSign = performance.now();
    };
    onSign();
    for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'])
      window.addEventListener(type, onSign, { passive: true, capture: true });
  }
  const isShown = document.visibilityState === 'visible' || document.pictureInPictureElement !== null;
  return isShown && performance.now() - lastSign! < ALONE_MS;
}

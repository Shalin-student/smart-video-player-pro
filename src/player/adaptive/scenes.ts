import { BoardReader } from './board';
import { ADAPTIVE_MAX, type SpeedSpan, tidySpans } from './speedMap';

/**
 * What the teacher does: writes on the board, looks at the class, or something else. In a lecture without a teacher in
 * the picture, it is only writing or something else.
 */
export type Scene = 'writing' | 'facing' | 'other';

export interface SceneSpan {
  start: number;
  end: number;
  scene: Scene;
}

/** Somebody who writes adds more dots per second than this to the board. */
const WRITING = 8;
/** A break in the writing that is not longer than this belongs to it: the teacher only lifts the pen. */
const LIFT_SEC = 6;
/** So long before and after writing, a teacher who is turned to the board is busy with it. */
const AT_BOARD_SEC = 8;
/** So long ago somebody looked at us, if there is a teacher in the picture at all. */
const TEACHER_SEC = 180;

interface Look {
  time: number;
  face: boolean;
  /** Dots per second that were written since the look before. Unknown until the next look. */
  ink: number;
}

/** Turns looks at the picture, a few seconds apart, into what the teacher does in between. */
export class SceneReader {
  private readonly board = new BoardReader();
  private readonly looks: Look[] = [];
  /** The last time somebody looked at us. */
  private seenAt = -Infinity;
  /** The last time somebody wrote with his back to us. */
  private wroteAt = -Infinity;

  constructor(private readonly looksAtUs: (grey: Uint8Array) => boolean) {}

  /** Adds the next picture. Returns what is certain now: the time until three looks ago. */
  add(time: number, grey: Uint8Array): SceneSpan[] {
    const { looks } = this;
    const written = this.board.look(grey);
    const last = looks[looks.length - 1];
    const before = looks[looks.length - 2];
    if (last && before) last.ink = written / Math.max(0.5, last.time - before.time);
    looks.push({ time, face: this.looksAtUs(grey), ink: 0 });
    if (looks.length > 7) looks.shift();
    return this.between(looks.length - 4);
  }

  /** The end of the lecture: what is still open is decided without another look. */
  finish(): SceneSpan[] {
    const { length } = this.looks;
    return [...this.between(length - 3), ...this.between(length - 2), ...this.between(length - 1)];
  }

  /** The scene between look `i - 1` and look `i`. */
  private between(i: number): SceneSpan[] {
    const { looks } = this;
    const from = looks[i - 1];
    const to = looks[i];
    if (!from || !to) return [];
    if (from.face) this.seenAt = from.time;
    if (to.face) this.seenAt = to.time;
    const writes = (k: number) => (looks[k]?.ink ?? 0) >= WRITING;
    const middle = (from.time + to.time) / 2;
    const halves = (first: Scene, second: Scene): SceneSpan[] => [
      { start: from.time, end: middle, scene: first },
      { start: middle, end: to.time, scene: second },
    ];

    if (from.face && to.face) {
      // Right after writing, somebody who turns to us only uncovers what he has written. Otherwise he writes and looks
      // at us at the same time, for example on a tablet
      const isWriting = writes(i) && from.time - this.wroteAt > AT_BOARD_SEC;
      return halves(isWriting ? 'writing' : 'facing', isWriting ? 'writing' : 'facing');
    }

    const hasTeacher = to.time - this.seenAt <= TEACHER_SEC;
    const isTurned = (k: number) => looks[k - 1] !== undefined && looks[k] !== undefined && !(looks[k - 1].face && looks[k].face);
    const isNear = (k: number) => Math.abs((looks[k]?.time ?? Infinity) - to.time) <= AT_BOARD_SEC;
    const lifted = to.time - from.time <= LIFT_SEC && writes(i - 1) && writes(i + 1);
    const busy = hasTeacher && [i - 2, i - 1, i + 1, i + 2].some((k) => writes(k) && isTurned(k) && isNear(k));
    if (writes(i) || lifted || busy) {
      if (writes(i)) this.wroteAt = to.time;
      return halves(from.face && !writes(i) ? 'facing' : 'writing', to.face ? 'facing' : 'writing');
    }
    return halves(from.face ? 'facing' : 'other', to.face ? 'facing' : 'other');
  }
}

/** Adds newly seen parts to what is known already. Later news wins. */
export function addScenes(known: SceneSpan[], news: SceneSpan[]): SceneSpan[] {
  if (news.length === 0) return known;
  const from = news[0].start;
  const to = news[news.length - 1].end;
  const all = [
    ...known.filter((span) => span.start < from).map((span) => ({ ...span, end: Math.min(span.end, from) })),
    ...news,
    ...known.filter((span) => span.end > to).map((span) => ({ ...span, start: Math.max(span.start, to) })),
  ];
  const out: SceneSpan[] = [];
  for (const span of all) {
    if (span.end - span.start < 0.01) continue;
    const last = out[out.length - 1];
    if (last && last.scene === span.scene && span.start - last.end < 0.05) last.end = span.end;
    else out.push({ ...span });
  }
  return out;
}

/** The first moment from `time` on that nobody has looked at yet. */
export function firstUnseen(known: SceneSpan[], time: number): number {
  let at = time;
  for (const span of known) if (span.start <= at + 0.5 && span.end > at) at = span.end;
  return at;
}

/** Somebody writes and nobody talks: quicker than talking, but there is time to copy. */
const WRITING_QUIET = 1.15;
/** He looks at the class: even a teacher who talks fast plays at this speed, one who talks slowly still faster. */
const FACING_MIN = 1.25;
const FACING_MAX = 1.75;

/** Writing makes it a little slower. A teacher who has finished writing and looks at the class makes it faster. */
export function speedDuring(scene: Scene, rate: number): number {
  const quiet = rate >= ADAPTIVE_MAX;
  if (scene === 'writing') return quiet ? WRITING_QUIET : 1 + (rate - 1) * 0.3;
  if (scene === 'facing' && !quiet) return Math.min(FACING_MAX, FACING_MIN + (rate - 1) * 0.8);
  return rate;
}

/** The speed plan of the sound, together with what the teacher does. */
export function mixScenes(spans: SpeedSpan[], scenes: SceneSpan[]): SpeedSpan[] {
  if (scenes.length === 0) return spans;
  const out: SpeedSpan[] = [];
  let next = 0;
  for (const { start, end, rate } of spans) {
    while (next > 0 && scenes[next - 1].end > start) next--;
    while (next < scenes.length && scenes[next].end <= start) next++;
    let at = start;
    for (let i = next; i < scenes.length && scenes[i].start < end; i++) {
      const from = Math.max(at, scenes[i].start);
      const to = Math.min(end, scenes[i].end);
      if (from > at) out.push({ start: at, end: from, rate });
      out.push({ start: from, end: to, rate: Math.round(speedDuring(scenes[i].scene, rate) * 100) / 100 });
      at = to;
    }
    if (at < end) out.push({ start: at, end, rate });
  }
  return tidySpans(out);
}

/** What the teacher does at one moment, or null where nobody has looked yet. */
export function sceneAt(scenes: SceneSpan[], time: number): Scene | null {
  let low = 0;
  let high = scenes.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (time < scenes[middle].start) high = middle - 1;
    else if (time >= scenes[middle].end) low = middle + 1;
    else return scenes[middle].scene;
  }
  return null;
}

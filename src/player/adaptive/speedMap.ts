export const ADAPTIVE_MIN = 1;
export const ADAPTIVE_MAX = 1.8;

/** One stretch of the lecture that plays at one speed. Times are seconds of video. */
export interface SpeedSpan {
  start: number;
  end: number;
  rate: number;
}

/** The speed plan of a lecture. Spans are sorted and never overlap. */
export interface SpeedMap {
  spans: SpeedSpan[];
}

/** Place of the span that holds this moment, or -1. */
function placeOf(spans: SpeedSpan[], time: number): number {
  let low = 0;
  let high = spans.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (time < spans[middle].start) high = middle - 1;
    else if (time >= spans[middle].end) low = middle + 1;
    else return middle;
  }
  return -1;
}

/** Speed planned for this moment, or null where nothing is planned yet. */
export function speedAt(map: SpeedMap | null, time: number): number | null {
  return map?.spans[placeOf(map.spans, time)]?.rate ?? null;
}

/*
 * The speed never jumps, it fades. This is the change per tick (100 ms): from the fastest to the slowest
 * speed takes less than two seconds, the way back a little longer.
 */
const FADE_DOWN = 0.05;
const FADE_UP = 0.03;
const TICKS_PER_SEC = 10;
/** Until a new speed is heard, the player still plays what it has prepared already. */
const DELAY_SEC = 0.15;

/** The speed for this moment: as planned, but early enough on the way down for every slower part ahead. */
export function goalAt(map: SpeedMap | null, time: number, current: number): number | null {
  const place = map ? placeOf(map.spans, time) : -1;
  if (!map || place < 0) return null;
  let goal = map.spans[place].rate;
  const perSecond = FADE_DOWN * TICKS_PER_SEC;
  const reach = time + ((ADAPTIVE_MAX - ADAPTIVE_MIN) / perSecond + DELAY_SEC) * current;
  for (let i = place + 1; i < map.spans.length && map.spans[i].start < reach; i++) {
    const seconds = Math.max(0, (map.spans[i].start - time) / current - DELAY_SEC);
    goal = Math.min(goal, map.spans[i].rate + seconds * perSecond);
  }
  return goal;
}

/** Next speed for the player, one tick closer to the plan, but never faster than `top`. */
export function nextAdaptiveRate(map: SpeedMap | null, time: number, current: number, top = ADAPTIVE_MAX): number | null {
  const planned = goalAt(map, time, current);
  if (planned === null) return null;
  const goal = Math.min(planned, top);
  const next = goal < current ? Math.max(goal, current - FADE_DOWN) : Math.min(goal, current + FADE_UP);
  return Math.round(next * 100) / 100;
}

/*
 * Where every change of the speed costs a moment (see `isApple`), nothing fades. There is one speed until the next slow part
 * begins, and a new one only when it is worth it. In pretended lessons, that means two or three changes in a minute, and just
 * as much time is won.
 */
const CALM = { ahead: 15, near: 1.5, least: 6, ticks: 60, step: 0.18 };
const SLOWER = { from: 0.8, ahead: 3.5, ticks: 40, step: 0.13 };

/** One speed that takes as long for these seconds as the plan does, and the fastest part of them. */
function meanOf({ spans }: SpeedMap, from: number, to: number, top: number): { mean: number; most: number } | null {
  let [seconds, clock, most] = [0, 0, 0];
  for (let i = placeOf(spans, from); i >= 0 && i < spans.length && spans[i].start < to; i++) {
    const { start, end, rate } = spans[i];
    const part = Math.min(end, to) - Math.max(start, from);
    seconds += part;
    clock += part / Math.min(rate, top);
    if (part > 0.3) most = Math.max(most, Math.min(rate, top));
  }
  return seconds > 0 ? { mean: Math.round((seconds / clock) * 20) / 20, most } : null;
}

/** Where the next slow part begins, but not further away than `CALM.ahead` seconds. */
function nextSlowPart(map: SpeedMap, time: number, top: number): number {
  const far = time + CALM.ahead;
  for (let i = placeOf(map.spans, time) + 1; i > 0 && i < map.spans.length && map.spans[i].start < far; i++) {
    const { start } = map.spans[i];
    const before = meanOf(map, time, start, top);
    const after = meanOf(map, start, start + SLOWER.ahead, top);
    if (before && after && after.most <= before.mean - SLOWER.step) return start;
  }
  return far;
}

/** Few and large changes. `current` is 0 at the start and after a jump, `ticks` tells how long the last change is ago. */
export function calmRate(map: SpeedMap | null, time: number, current: number, ticks: number, top = ADAPTIVE_MAX): number | null {
  const until = map ? nextSlowPart(map, time, top) : 0;
  const best = map && meanOf(map, time, until, top);
  const near = map && meanOf(map, time, time + CALM.near, top);
  if (!best || !near) return null;
  if (current === 0) return Math.min(best.mean, near.mean);
  if (ticks < SLOWER.ticks) return current;
  // He starts to write, or to talk fast, and goes on with it
  const soon = meanOf(map, time + SLOWER.from, time + SLOWER.from + SLOWER.ahead, top);
  if (soon && soon.most <= current - SLOWER.step) return soon.mean;
  if (ticks < CALM.ticks || Math.abs(best.mean - current) < CALM.step) return current;
  if (best.mean > current && until - time < CALM.least) return current;
  // Only when it is really time for it: not faster before a slow part is over
  const half = (current + best.mean) / 2;
  return best.mean > current === near.mean > half ? best.mean : current;
}

/** Joins neighbours with the same speed and drops empty spans. */
export function tidySpans(spans: SpeedSpan[]): SpeedSpan[] {
  const out: SpeedSpan[] = [];
  for (const span of spans) {
    if (span.end <= span.start) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.rate - span.rate) < 0.005 && Math.abs(last.end - span.start) < 0.02) last.end = span.end;
    else out.push({ ...span });
  }
  return out;
}

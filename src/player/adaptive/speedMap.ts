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

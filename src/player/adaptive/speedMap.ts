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

/** Speed planned for this moment, or null where nothing is planned yet. */
export function speedAt(map: SpeedMap | null, time: number): number | null {
  if (!map) return null;
  const { spans } = map;
  let lo = 0;
  let hi = spans.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const span = spans[mid];
    if (time < span.start) hi = mid - 1;
    else if (time >= span.end) lo = mid + 1;
    else return span.rate;
  }
  return null;
}

/** Slowest planned speed between two moments. This is how the player brakes before the next word. */
export function slowestBetween(map: SpeedMap | null, from: number, to: number): number | null {
  let slowest = speedAt(map, from);
  if (!map || slowest === null) return slowest;
  for (const span of map.spans) {
    if (span.end <= from) continue;
    if (span.start > to) break;
    slowest = Math.min(slowest, span.rate);
  }
  return slowest;
}

/** Biggest step for one tick (100 ms): braking takes at most two ticks, speeding up is gentle. */
const STEP_DOWN = 0.4;
const STEP_UP = 0.15;
/** The player looks this far ahead (real seconds) so that it is already slow when the voice starts. */
const LOOK_AHEAD_SEC = 0.25;

/** Next speed for the player, one tick closer to the plan. */
export function nextAdaptiveRate(map: SpeedMap | null, time: number, current: number): number | null {
  const goal = slowestBetween(map, time, time + LOOK_AHEAD_SEC * current);
  if (goal === null) return null;
  const next = goal < current ? Math.max(goal, current - STEP_DOWN) : Math.min(goal, current + STEP_UP);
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

import { SubtitleCue } from '../../types/player';
import { analyzeCueDensity, isDenseCue } from './cueDensity';
import { ADAPTIVE_MAX, ADAPTIVE_MIN, SpeedSpan, tidySpans } from './speedMap';

/** Captions often stay on screen a little after the voice, so only longer gaps count as a pause. */
const PAUSE_SEC = 1.2;
const HOLD_SEC = 0.3;

function cueSpeed(cue: SubtitleCue): number | null {
  const density = analyzeCueDensity(cue);
  if (density.wps === 0) return null; // [Music], [Applause]
  if (isDenseCue(density)) return ADAPTIVE_MIN;
  const load = Math.max(0, Math.min(1, (density.wps - 1) / 1.9)) * 0.75 + density.technicalDensity * 0.7;
  return Math.round(Math.max(ADAPTIVE_MIN, Math.min(1.6, 1.6 - 0.6 * load)) * 20) / 20;
}

/** Speed plan from captions alone. YouTube gives no access to the sound, so this is the only way there. */
export function planFromCues(cues: SubtitleCue[], duration: number, timeOffset = 0): SpeedSpan[] {
  const spans: SpeedSpan[] = [];
  let at = 0;
  let last = 0;
  const add = (end: number, rate: number) => {
    if (end > at) spans.push({ start: at, end, rate });
    at = Math.max(at, end);
  };
  for (const cue of cues) {
    const rate = cueSpeed(cue);
    if (rate === null) continue;
    const start = Math.max(0, cue.start + timeOffset);
    const end = cue.end + timeOffset;
    if (end <= at) continue;
    if (start - at >= PAUSE_SEC) {
      if (last) add(at + HOLD_SEC, last);
      add(start, ADAPTIVE_MAX);
    } else {
      add(start, last || rate);
    }
    const keep = last && Math.abs(last - rate) < 0.12 && rate !== ADAPTIVE_MIN;
    last = keep ? last : rate;
    add(end, last);
  }
  if (duration > at && last) {
    if (duration - at >= PAUSE_SEC) add(at + HOLD_SEC, last);
    add(duration, duration - at >= PAUSE_SEC ? ADAPTIVE_MAX : last);
  }
  return tidySpans(spans);
}

/** The sound decides, but formula-heavy captions always win: they are never rushed. */
export function slowDownForDenseCues(spans: SpeedSpan[], cues: SubtitleCue[], timeOffset = 0): SpeedSpan[] {
  const dense = cues.filter((cue) => isDenseCue(analyzeCueDensity(cue))).map((cue) => ({ start: cue.start + timeOffset, end: cue.end + timeOffset }));
  if (dense.length === 0) return spans;
  const out: SpeedSpan[] = [];
  let d = 0;
  for (const span of spans) {
    // A real pause stays fast even while an old caption is still on screen
    if (span.rate >= ADAPTIVE_MAX || span.rate <= ADAPTIVE_MIN) {
      out.push(span);
      continue;
    }
    let at = span.start;
    while (d > 0 && dense[d - 1].end > span.start) d--;
    while (d < dense.length && dense[d].start < span.end) {
      const start = Math.max(at, dense[d].start);
      const end = Math.min(span.end, dense[d].end);
      if (end > start) {
        out.push({ start: at, end: start, rate: span.rate }, { start, end, rate: ADAPTIVE_MIN });
        at = end;
      }
      d++;
    }
    out.push({ start: at, end: span.end, rate: span.rate });
  }
  return tidySpans(out);
}

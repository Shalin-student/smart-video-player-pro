import { FRAMES_PER_SEC } from './frames';
import { ADAPTIVE_MAX, ADAPTIVE_MIN, SpeedSpan, tidySpans } from './speedMap';

type Range = [start: number, end: number]; // frames, end not included

const FPS = FRAMES_PER_SEC;
const sec = (s: number) => Math.round(s * FPS);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

function percentile(values: ArrayLike<number>, p: number): number {
  if (values.length === 0) return 0;
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.floor(p * (sorted.length - 1))];
}

/** Loudness limit between "room" and "voice", measured again every few seconds. */
function voiceLimit(level: Float32Array): Float32Array {
  const n = level.length;
  const sample = (from: number, to: number) => {
    const out: number[] = [];
    for (let i = Math.max(0, from); i < Math.min(n, to); i += 4) out.push(level[i]);
    return out;
  };
  const whole = sample(0, n);
  const wholeRoom = percentile(whole, 0.1);
  const wholeVoice = percentile(whole, 0.92);
  const limit = new Float32Array(n);
  const hop = sec(2);
  const reach = sec(30);
  for (let from = 0; from < n; from += hop) {
    const near = sample(from - reach, from + reach);
    let room = percentile(near, 0.1);
    let voice = percentile(near, 0.92);
    // One long silence or one long talk: this minute alone cannot tell voice from room
    if (voice - room < 12) {
      room = Math.min(room, Math.max(wholeRoom, room - 6));
      voice = Math.max(voice, wholeVoice - 6, room + 12);
    }
    limit.fill(room + Math.max(5, 0.4 * (voice - room)), from, Math.min(n, from + hop));
  }
  return limit;
}

function join(ranges: Range[], gap: number): Range[] {
  const out: Range[] = [];
  for (const [start, end] of ranges) {
    const last = out[out.length - 1];
    if (last && start - last[1] < gap) last[1] = end;
    else out.push([start, end]);
  }
  return out;
}

/** Finds the stretches where the teacher talks. Taps, chalk, coughs and knocks are left out. */
export function findPhrases(voice: Float32Array, hiss: Float32Array): Range[] {
  const n = voice.length;
  const db = (x: number) => 20 * Math.log10(x + 1e-7);
  const level = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) {
      sum += voice[k];
      count++;
    }
    level[i] = db(sum / count);
  }
  const limit = voiceLimit(level);
  const loud: Range[] = [];
  for (let i = 0, start = -1; i <= n; i++) {
    const on = i < n && level[i] > limit[i];
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      if (i - start >= sec(0.05)) loud.push([start, i]);
      start = -1;
    }
  }
  const isVoice = ([start, end]: Range): boolean => {
    let v = 0;
    let h = 0;
    let frames = 0;
    for (let i = start; i < end; i++) {
      if (level[i] <= limit[i]) continue;
      v += voice[i];
      h += hiss[i];
      frames++;
    }
    return frames >= sec(0.12) && db(v) - db(h) > 1;
  };
  return join(loud, sec(0.35)).filter((r) => r[1] - r[0] >= sec(0.2) && isVoice(r));
}

/** Marks every syllable beat inside the phrases. */
function findBeats(voice: Float32Array, phrases: Range[]): Uint8Array {
  const n = voice.length;
  const beats = new Uint8Array(n);
  const soft = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let weight = 0;
    for (let k = -3; k <= 3; k++) {
      const w = 4 - Math.abs(k);
      if (i + k < 0 || i + k >= n) continue;
      sum += voice[i + k] * w;
      weight += w;
    }
    soft[i] = sum / weight;
  }
  for (const [start, end] of phrases) {
    for (let block = start; block < end; block += sec(3)) {
      const stop = Math.min(end, block + sec(3));
      const loudness = percentile(soft.subarray(block, stop), 0.9);
      let valley = Infinity;
      let last = -sec(1);
      for (let i = Math.max(1, block); i < Math.min(n - 1, stop); i++) {
        valley = Math.min(valley, soft[i]);
        const top = soft[i] > soft[i - 1] && soft[i] >= soft[i + 1];
        if (top && soft[i] > 0.15 * loudness && soft[i] - valley > 0.08 * loudness && i - last >= sec(0.08)) {
          beats[i] = 1;
          last = i;
          valley = soft[i];
        }
      }
    }
  }
  return beats;
}

/** A pause of at least this long is a real pause, not a breath. */
const REAL_PAUSE = sec(0.7);
/** Talking this fast (beats per second) is never sped up, and a slow teacher is not treated as fast. */
const FAST_MIN = 4;
const FAST_MAX = 5;

/** Speed for one stretch of talk. `x` = how close the teacher is to their own fast pace. */
function talkSpeed(x: number): number {
  const points: [number, number][] = [
    [0.4, 1.6],
    [0.55, 1.5],
    [0.68, 1.32],
    [0.8, 1.15],
    [0.92, 1],
  ];
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x0, y0] = points[i - 1];
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return ADAPTIVE_MIN;
}

/**
 * Plans the speed of a lecture (or of the part that was already scanned).
 * It calibrates itself to the room, the microphone and the teacher's own pace.
 */
export function planFromFrames(voice: Float32Array, hiss: Float32Array, startSec = 0): SpeedSpan[] {
  const n = voice.length;
  if (n < sec(1)) return [];
  const phrases = findPhrases(voice, hiss);
  if (phrases.length === 0) return [{ start: startSec, end: startSec + n / FPS, rate: ADAPTIVE_MAX }];

  const beats = findBeats(voice, phrases);
  const beatsUpTo = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) beatsUpTo[i + 1] = beatsUpTo[i] + beats[i];
  const beatsPerSec = (from: number, to: number) => ((beatsUpTo[to] - beatsUpTo[from]) / Math.max(1, to - from)) * FPS;

  // Talk = phrases with only short breaths between them, cut into pieces of about 4 seconds.
  // A zone also includes pauses of up to 3 seconds: that is how relaxed talk is recognised.
  const runs = join(phrases, REAL_PAUSE);
  const zones = join(phrases, sec(3));
  const pieces: { start: number; end: number; load: number; relaxed: boolean; firstOfRun: boolean }[] = [];
  let z = 0;
  for (const [start, end] of runs) {
    while (zones[z][1] < end) z++;
    const [zoneStart, zoneEnd] = zones[z];
    const count = Math.max(1, Math.round((end - start) / sec(4)));
    for (let k = 0; k < count; k++) {
      const a = start + Math.round(((end - start) * k) / count);
      const b = start + Math.round(((end - start) * (k + 1)) / count);
      const mid = (a + b) >> 1;
      const near = beatsPerSec(Math.max(start, a - sec(1)), Math.min(end, b + sec(1)));
      const wide = beatsPerSec(Math.max(zoneStart, mid - sec(8)), Math.min(zoneEnd, mid + sec(8)));
      pieces.push({ start: a, end: b, load: 0.4 * near + 0.6 * wide, relaxed: wide < 0.72 * near, firstOfRun: k === 0 });
    }
  }

  // The teacher's own fast pace, weighted by how long each piece is
  const loads: number[] = [];
  for (const p of pieces) for (let i = p.start; i < p.end; i += sec(0.5)) loads.push(p.load);
  const fast = clamp(percentile(loads, 0.85), FAST_MIN, FAST_MAX);

  const spans: SpeedSpan[] = [];
  let at = 0;
  let talk = 0;
  let wasRelaxed = false;
  const add = (end: number, rate: number) => {
    if (end > at) spans.push({ start: startSec + at / FPS, end: startSec + end / FPS, rate });
    at = Math.max(at, end);
  };
  pieces.forEach((p) => {
    let rate = Math.round(talkSpeed(p.load / fast) * 20) / 20;
    if (rate <= 1.05) rate = ADAPTIVE_MIN;
    // Small differences are not worth a change
    if (talk && Math.abs(rate - talk) < 0.12 && rate !== ADAPTIVE_MIN) rate = talk;
    if (p.firstOfRun) {
      const pause = p.start - at;
      // Slow, relaxed talk with short pauses keeps one speed, so it never sounds choppy
      const hold = Math.min(sec(0.2), pause);
      if (talk && p.relaxed && wasRelaxed && pause < sec(3)) add(p.start, Math.min(talk, rate));
      else {
        if (talk) add(at + hold, talk);
        add(p.start, ADAPTIVE_MAX);
      }
    }
    add(p.end, rate);
    talk = rate;
    wasRelaxed = p.relaxed;
  });
  if (n > at) {
    add(Math.min(n, at + sec(0.2)), talk);
    add(n, ADAPTIVE_MAX);
  }
  return tidySpans(spans);
}

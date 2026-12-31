import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdaptiveDriver, ScanWorker } from '../player/adaptive/AdaptiveDriver';
import { analyzeCueDensity, isDenseCue } from '../player/adaptive/cueDensity';
import { planFromCues, slowDownForDenseCues } from '../player/adaptive/cuePlanner';
import { FRAMES_PER_SEC, FrameMeter } from '../player/adaptive/frames';
import { findPhrases, planFromFrames } from '../player/adaptive/planner';
import { ScanReply, ScanRequest } from '../player/adaptive/scanTypes';
import { calmRate, goalAt, nextAdaptiveRate, speedAt, SpeedMap, SpeedSpan } from '../player/adaptive/speedMap';
import type { LecturePlan } from '../player/adaptive/speedMapStore';
import { SpeedController } from '../player/speed/SpeedController';
import { SubtitleCue } from '../types/player';

/* ---------- A lecture made of numbers: how loud the voice and the hiss are, 100 times per second ---------- */

type Part = ['fast' | 'normal' | 'slow' | 'silent' | 'writing', number];
const SYLLABLES = { fast: 5.6, normal: 3.8, slow: 2.2 };

function lecture(parts: Part[], { voiceLevel = 0.1, room = 0.0008, seed = 5 } = {}) {
  let state = seed;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const voice: number[] = [];
  const hiss: number[] = [];
  for (const [kind, seconds] of parts) {
    let phase = 0;
    for (let i = 0; i < seconds * FRAMES_PER_SEC; i++) {
      let v = room * (0.8 + 0.4 * random());
      let h = room * 0.5;
      if (kind === 'writing' && i % 47 < 2) h = 0.05; // marker taps
      if (kind === 'fast' || kind === 'normal' || kind === 'slow') {
        // A short breath after every sentence
        const breath = i % 400 > 370;
        phase += (2 * Math.PI * SYLLABLES[kind]) / FRAMES_PER_SEC;
        if (!breath) v += voiceLevel * (0.55 - 0.45 * Math.cos(phase)) * (0.85 + 0.3 * random());
        h += v * 0.1;
      }
      voice.push(v);
      hiss.push(h);
    }
  }
  return [Float32Array.from(voice), Float32Array.from(hiss)] as const;
}

const average = (spans: SpeedSpan[], from: number, to: number) => {
  let sum = 0;
  for (let t = from; t < to; t += 0.05) sum += speedAt({ spans }, t) ?? 0;
  return sum / ((to - from) / 0.05);
};

describe('speed plan from the sound', () => {
  const parts: Part[] = [
    ['fast', 20],
    ['silent', 8],
    ['normal', 20],
    ['writing', 8],
    ['fast', 20],
  ];
  const spans = planFromFrames(...lecture(parts));

  it('plays fast speech at 1.0x and silence at 1.8x', () => {
    expect(average(spans, 1, 19)).toBeLessThanOrEqual(1.02);
    expect(average(spans, 57, 75)).toBeLessThanOrEqual(1.02);
    expect(speedAt({ spans }, 24)).toBe(1.8);
  });

  it('plays normal speech in between', () => {
    expect(average(spans, 30, 46)).toBeGreaterThan(1.1);
    expect(average(spans, 30, 46)).toBeLessThan(1.6);
  });

  it('does not take marker taps for a voice', () => {
    expect(speedAt({ spans }, 52)).toBe(1.8);
    const [voice, hiss] = lecture([['writing', 20]]);
    expect(findPhrases(voice, hiss)).toEqual([]);
  });

  it('is slow again before the first word after a pause', () => {
    // The voice starts again at 28 s and at 56 s
    expect(speedAt({ spans }, 28.1)).toBeLessThan(1.6);
    expect(speedAt({ spans }, 56.1)).toBe(1);
  });

  it('works the same for a quiet microphone and a noisy room', () => {
    for (const options of [
      { voiceLevel: 0.006, room: 0.00006 },
      { voiceLevel: 0.1, room: 0.012 },
    ]) {
      const other = planFromFrames(...lecture(parts, options));
      expect(average(other, 1, 19)).toBeLessThanOrEqual(1.05);
      expect(average(other, 22, 27)).toBeGreaterThan(1.7);
    }
  });

  it('covers every moment once, in order', () => {
    expect(spans[0].start).toBe(0);
    expect(spans[spans.length - 1].end).toBeCloseTo(76, 1);
    spans.slice(1).forEach((span, i) => expect(span.start).toBeCloseTo(spans[i].end, 5));
    expect(spans.every((span) => span.rate >= 1 && span.rate <= 1.8)).toBe(true);
  });

  it('a part of a lecture gets the times of the lecture', () => {
    const part = planFromFrames(
      ...lecture([
        ['silent', 5],
        ['fast', 10],
      ]),
      100
    );
    expect(part[0].start).toBe(100);
    expect(speedAt({ spans: part }, 102)).toBe(1.8);
  });
});

describe('measuring the sound', () => {
  const tone = (hz: number, rate: number, seconds: number) =>
    Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
  const measure = (hz: number, rate: number, seconds = 2) => {
    const out: [number, number][] = [];
    const meter = new FrameMeter(rate, (voice, hiss) => out.push([voice, hiss]));
    const samples = tone(hz, rate, seconds);
    for (let i = 0; i < samples.length; i += 1000) meter.push(samples.subarray(i, i + 1000));
    return out;
  };

  it('separates a voice from a tap', () => {
    const [voice, hiss] = measure(600, 48_000)[50];
    expect(voice).toBeGreaterThan(hiss * 20);
    const [low, high] = measure(6000, 48_000)[50];
    expect(high).toBeGreaterThan(low * 5);
  });

  it('never drifts, whatever the sample rate is', () => {
    for (const rate of [8000, 22_050, 44_100, 48_000]) expect(Math.abs(measure(600, rate, 60).length - 6000)).toBeLessThanOrEqual(1);
  });
});

describe('following the plan', () => {
  const map: SpeedMap = {
    spans: [
      { start: 0, end: 10, rate: 1.8 },
      { start: 10, end: 20, rate: 1 },
      { start: 20, end: 30, rate: 1.8 },
    ],
  };

  /** Plays from `from` to `to` and returns [time, speed] for every tick. */
  const follow = (from: number, to: number, first: number) => {
    let rate = first;
    const ticks: [number, number][] = [];
    for (let time = from; time < to; time += 0.1 * rate) {
      rate = nextAdaptiveRate(map, time, rate) ?? rate;
      ticks.push([time, rate]);
    }
    return ticks;
  };

  it('fades: slower in time before the voice starts, faster softly after it', () => {
    const ticks = follow(5, 29, 1.8);
    const at = (time: number) => ticks.find(([t]) => t >= time)![1];
    expect(at(6)).toBe(1.8);
    expect(at(8.5)).toBeLessThan(1.65);
    expect(at(8.5)).toBeGreaterThan(1.15);
    expect(at(10)).toBeLessThanOrEqual(1.04);
    expect(at(15)).toBe(1);
    expect(at(27)).toBe(1.8);
    // Never a jump that somebody could hear
    ticks.slice(1).forEach(([, rate], i) => {
      expect(rate - ticks[i][1]).toBeLessThanOrEqual(0.031);
      expect(ticks[i][1] - rate).toBeLessThanOrEqual(0.051);
    });
  });

  it('a short breath changes the speed only a little', () => {
    const spans = [
      { start: 0, end: 10, rate: 1.2 },
      { start: 10, end: 11, rate: 1.8 },
      { start: 11, end: 20, rate: 1.2 },
    ];
    let rate = 1.2;
    let top = 0;
    for (let time = 8; time < 13; time += 0.1 * rate) {
      rate = nextAdaptiveRate({ spans }, time, rate) ?? rate;
      top = Math.max(top, rate);
    }
    expect(top).toBeLessThan(1.45);
    expect(rate).toBe(1.2);
  });

  describe('in Safari, where the video stands still at every change', () => {
    /** An hour like in a real class: he explains, takes a breath, writes on the board, is silent. */
    const lesson = Array.from({ length: 90 }, (_, i) => i * 40).flatMap((at) => [
      { start: at, end: at + 9, rate: 1.5 },
      { start: at + 9, end: at + 10.5, rate: 1.8 },
      { start: at + 10.5, end: at + 18, rate: 1.45 },
      { start: at + 18, end: at + 32, rate: 1 },
      { start: at + 32, end: at + 34, rate: 1.8 },
      { start: at + 34, end: at + 40, rate: 1.6 },
    ]);
    const watch = (spans: SpeedSpan[], until: number) => {
      let [rate, changed, tick, time] = [1.5, 0, 0, 0];
      const seen: { time: number; rate: number }[] = [];
      for (; time < until; tick++, time += 0.1 * rate) {
        const next = calmRate({ spans }, time, rate, tick - changed)!;
        if (next !== rate) [rate, changed] = [next, tick];
        seen.push({ time, rate });
      }
      return { seen, minutes: tick / 600, changes: seen.filter(({ rate: now }, i) => i > 0 && now !== seen[i - 1].rate).length };
    };

    it('changes the speed only a few times in a minute, and wins as much time', () => {
      const { minutes, changes } = watch(lesson, 3590);
      expect(changes / minutes).toBeLessThan(4.5);
      const planned = lesson.reduce((sum, { start, end, rate }) => sum + (end - start) / rate, 0) / 60;
      expect(minutes / planned).toBeGreaterThan(0.9);
      expect(minutes / planned).toBeLessThan(1.12);
    });

    it('is slow while he writes, until he is done', () => {
      const { seen } = watch(lesson, 1200);
      const writing = seen.filter(({ time }) => time % 40 > 19 && time % 40 < 31);
      expect(Math.max(...writing.map(({ rate }) => rate))).toBeLessThanOrEqual(1.05);
      expect(seen.find(({ time }) => time > 35)!.rate).toBeGreaterThan(1.4);
    });

    it('stays as it is for a short breath, and knows nothing outside of the plan', () => {
      const spans = [
        { start: 0, end: 20, rate: 1.2 },
        { start: 20, end: 21, rate: 1.8 },
        { start: 21, end: 60, rate: 1.2 },
      ];
      const later = watch(spans, 55).seen.filter(({ time }) => time > 10);
      expect(new Set(later.map(({ rate }) => rate))).toEqual(new Set([1.2]));
      expect(calmRate({ spans }, 61, 1.2, 999)).toBeNull();
      expect(calmRate(null, 1, 1.2, 999)).toBeNull();
      // What is heard again is never fast
      expect(calmRate({ spans }, 1, 0, Infinity, 1)).toBe(1);
    });
  });

  it('knows nothing outside of the plan', () => {
    expect(speedAt(map, 31)).toBeNull();
    expect(speedAt(null, 1)).toBeNull();
    expect(goalAt(map, 9.9, 1.8)).toBeLessThan(1.1);
    expect(goalAt(map, 40, 1)).toBeNull();
    expect(nextAdaptiveRate(map, 40, 1.2)).toBeNull();
  });
});

const cue = (start: number, end: number, text: string): SubtitleCue => ({ id: `${start}`, start, end, text });
const FORMULA = 'Apply trigonometry theorem sin^2(theta) + cos^2(theta) = 1 for hypotenuse calculation';

describe('captions', () => {
  it('formula-heavy and fast captions are dense, small talk is not', () => {
    const dense = analyzeCueDensity(cue(0, 3, FORMULA));
    const casual = analyzeCueDensity(cue(5, 10, 'Okay friends now let us look [music]'));
    expect(dense.wps).toBeGreaterThan(2.5);
    expect(dense.technicalDensity).toBeGreaterThan(0.25);
    expect(casual.wps).toBeLessThan(1.5);
    expect(isDenseCue(dense)).toBe(true);
    expect(isDenseCue(casual)).toBe(false);
  });

  it('understands Hindi and Gujarati exam words', () => {
    expect(analyzeCueDensity(cue(0, 3, 'चक्रवृद्धि ब्याज का सूत्र')).technicalDensity).toBeGreaterThanOrEqual(0.5);
    expect(analyzeCueDensity(cue(0, 3, 'ગુણોત્તર અને ટકાવારી')).technicalDensity).toBeGreaterThanOrEqual(0.5);
  });

  it('are enough for a plan when the sound cannot be read (YouTube)', () => {
    const spans = planFromCues([cue(0, 4, FORMULA), cue(12, 18, 'So friends, look here now')], 30);
    expect(speedAt({ spans }, 2)).toBe(1);
    expect(speedAt({ spans }, 8)).toBe(1.8);
    expect(speedAt({ spans }, 15)).toBeGreaterThan(1.2);
    expect(speedAt({ spans }, 25)).toBe(1.8);
    expect(planFromCues([cue(0, 4, '[Music]')], 30)).toEqual([]);
  });

  it('slow a formula down, but never a real pause', () => {
    const spans = slowDownForDenseCues(
      [
        { start: 0, end: 10, rate: 1.4 },
        { start: 10, end: 20, rate: 1.8 },
      ],
      [cue(4, 7, FORMULA), cue(12, 15, FORMULA)]
    );
    expect([2, 5, 8, 13].map((t) => speedAt({ spans }, t))).toEqual([1.4, 1, 1.4, 1.8]);
  });
});

/* ---------- The part that talks to the player ---------- */

class FakeWorker implements ScanWorker {
  onmessage: ScanWorker['onmessage'] = null;
  onerror: ScanWorker['onerror'] = null;
  sent: ScanRequest[] = [];
  gone = false;
  postMessage = (message: ScanRequest) => void this.sent.push(message);
  terminate = () => void (this.gone = true);
  say(reply: ScanReply) {
    this.onmessage?.({ data: reply } as MessageEvent<ScanReply>);
  }
}

function setup({ known = null as LecturePlan | null, file = new Blob(['sound']) as Blob | null, isCalm = false } = {}) {
  const speed = new SpeedController(1.25);
  const workers: FakeWorker[] = [];
  let time = 0;
  const savePlan = vi.fn(async () => {});
  const driver = new AdaptiveDriver({
    speed,
    getTime: () => time,
    createWorker: () => {
      workers.push(new FakeWorker());
      return workers[workers.length - 1];
    },
    loadPlan: async () => known,
    savePlan,
    isCalm,
  });
  return {
    driver,
    speed,
    savePlan,
    worker: () => workers[workers.length - 1],
    workers,
    open: (cues: SubtitleCue[] = []) => driver.open({ videoId: 'v1', duration: 100, getFile: file ? async () => file : async () => null }, cues, 0),
    goTo: (t: number, ticks = 1) => {
      time = t;
      for (let i = 0; i < ticks; i++) workers[workers.length - 1].say({ type: 'tick' });
      return speed.getSnapshot().rate;
    },
    jump: (to: number) => {
      const from = time;
      time = to;
      driver.seeked(from, to);
      return speed.getSnapshot().rate;
    },
  };
}
const PLAN: SpeedSpan[] = [
  { start: 0, end: 20, rate: 1.4 },
  { start: 20, end: 30, rate: 1.8 },
  { start: 30, end: 100, rate: 1 },
];

describe('AdaptiveDriver', () => {
  it('keeps the chosen speed until a plan is there, then follows it', async () => {
    const t = setup();
    await t.open();
    expect(t.driver.getStatus()).toEqual({ state: 'reading', percent: 0 });
    expect(t.goTo(1)).toBe(1.25);
    t.worker().say({ type: 'plan', spans: PLAN, done: false, progress: 0.3 });
    expect(t.driver.getStatus()).toEqual({ state: 'reading', percent: 30 });
    expect(t.goTo(2, 8)).toBe(1.4);
    expect(t.goTo(25, 20)).toBe(1.8);
    expect(t.goTo(40, 20)).toBe(1);
  });

  it('saves the finished plan and uses it the next time without reading again', async () => {
    const t = setup();
    await t.open();
    t.worker().say({ type: 'plan', spans: PLAN, done: true, progress: 1 });
    expect(t.savePlan).toHaveBeenCalledWith('v1', 5, { spans: PLAN, scenes: [] });
    expect(t.driver.getStatus()).toEqual({ state: 'ready' });

    const again = setup({ known: { spans: PLAN, scenes: [] } });
    await again.open();
    expect(again.driver.getStatus()).toEqual({ state: 'ready' });
    expect(again.worker().sent.some((m) => m.type === 'scan')).toBe(false);
  });

  it('has the right speed at once after a jump', async () => {
    const t = setup({ known: { spans: PLAN, scenes: [] } });
    await t.open();
    t.goTo(25, 5);
    expect(t.jump(50)).toBe(1);
    expect(t.jump(22)).toBe(1.8);
  });

  it('plays a repeated explanation at 1.0x until the place where the student went back', async () => {
    const t = setup({ known: { spans: PLAN, scenes: [] } });
    await t.open();
    t.goTo(15, 5);
    expect(t.jump(8)).toBe(1);
    expect(t.goTo(12, 5)).toBe(1);
    expect(t.goTo(15.5, 20)).toBe(1.4);
  });

  it('makes one change instead of many in Safari', async () => {
    const spans = [
      { start: 0, end: 60, rate: 1.3 },
      { start: 60, end: 100, rate: 1.09 },
    ];
    const t = setup({ known: { spans, scenes: [] }, isCalm: true });
    await t.open();
    const rates: number[] = [];
    for (let time = 30; time < 75; time += 0.13) rates.push(t.goTo(time));
    // 1.25x is what the student had chosen, and near enough to 1.3x
    expect([...new Set(rates)]).toEqual([1.25, 1.1]);
    // Just before the teacher begins to write
    expect(30 + rates.indexOf(1.1) * 0.13).toBeGreaterThan(58);
    expect(30 + rates.indexOf(1.1) * 0.13).toBeLessThan(60);
    // Once more: 1.0x at once, and not a second longer than until the place where he went back
    expect(t.jump(30)).toBe(1);
    expect(t.goTo(40, 200)).toBe(1);
    expect(t.jump(35)).toBe(1);
    expect(t.goTo(39.9, 5)).toBe(1);
    expect(t.goTo(40.1)).toBe(1.3);
    // Forward: the right speed at once
    expect(t.jump(80)).toBe(1.1);
  });

  it('looks at the picture too: slower while the teacher writes, faster when he looks at the class', async () => {
    const t = setup();
    await t.open();
    expect(t.worker().sent).toContainEqual(expect.objectContaining({ type: 'look', from: 0, seen: [] }));
    t.worker().say({ type: 'plan', spans: [{ start: 0, end: 100, rate: 1.3 }], done: true, progress: 1 });
    t.worker().say({
      type: 'scenes',
      spans: [
        { start: 0, end: 40, scene: 'writing' },
        { start: 40, end: 70, scene: 'facing' },
      ],
    });
    expect(t.goTo(20, 20)).toBe(1.09);
    expect(t.driver.getStatus()).toEqual({ state: 'ready', now: 'writing' });
    expect(t.goTo(60, 40)).toBe(1.49);
    expect(t.driver.getStatus()).toEqual({ state: 'ready', now: 'facing' });
    expect(t.goTo(90, 40)).toBe(1.3);
    expect(t.worker().sent).toContainEqual({ type: 'at', time: 90 });
    // What was seen is kept for the next time
    t.driver.close();
    expect(t.savePlan).toHaveBeenLastCalledWith(
      'v1',
      5,
      expect.objectContaining({ scenes: expect.arrayContaining([{ start: 40, end: 70, scene: 'facing' }]) })
    );
  });

  it('reads the picture at a new place after a jump, but only when it is not known there', async () => {
    vi.useFakeTimers();
    try {
      const t = setup({ known: { spans: PLAN, scenes: [{ start: 0, end: 50, scene: 'other' }] } });
      await t.open();
      const looks = () => t.worker().sent.filter((m) => m.type === 'look').length;
      expect(looks()).toBe(1);
      t.jump(80);
      t.jump(85);
      vi.advanceTimersByTime(600);
      expect(looks()).toBe(2);
      t.worker().say({ type: 'scenes', spans: [{ start: 85, end: 95, scene: 'other' }] });
      t.jump(92);
      vi.advanceTimersByTime(600);
      expect(looks()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses captions when the sound cannot be read, and says so when there are none', async () => {
    const without = setup({ file: null });
    await without.open();
    expect(without.driver.getStatus()).toEqual({ state: 'unavailable', why: 'cannot-read' });
    expect(without.goTo(5)).toBe(1.25);
    without.driver.setCaptions([cue(0, 4, FORMULA)], 0);
    expect(without.driver.getStatus()).toEqual({ state: 'captions' });
    expect(without.goTo(20, 30)).toBe(1.8);

    const silent = setup();
    await silent.open();
    silent.worker().say({ type: 'failed', reason: 'silent' });
    expect(silent.driver.getStatus()).toEqual({ state: 'unavailable', why: 'no-sound' });
  });

  it('stops everything when it is switched off', async () => {
    const t = setup({ known: { spans: PLAN, scenes: [] } });
    await t.open();
    t.goTo(25, 5);
    t.driver.close();
    expect(t.speed.getSnapshot()).toMatchObject({ mode: 'manual', rate: 1.25 });
    expect(t.workers[0].gone).toBe(true);
  });

  it('a slow answer for the last lecture never reaches the next one', async () => {
    const t = setup({ known: { spans: PLAN, scenes: [] } });
    const first = t.driver.open(
      { videoId: 'old', duration: 100, getFile: () => new Promise((done) => setTimeout(() => done(new Blob(['x'])), 20)) },
      [],
      0
    );
    await t.driver.open({ videoId: 'new', duration: 100, getFile: null }, [], 0);
    await first;
    expect(t.driver.getStatus()).toEqual({ state: 'unavailable', why: 'needs-captions' });
  });
});

describe('saved plans', () => {
  beforeEach(() => {
    vi.resetModules();
    globalThis.indexedDB = new IDBFactory();
  });
  afterEach(() => vi.restoreAllMocks());

  it('come back for the same file only', async () => {
    const { loadPlan, savePlan, clearPlans } = await import('../player/adaptive/speedMapStore');
    const plan: LecturePlan = { spans: PLAN, scenes: [{ start: 0, end: 12.5, scene: 'writing' }] };
    await savePlan('v1', 500, plan);
    expect(await loadPlan('v1', 500)).toEqual(plan);
    expect(await loadPlan('v1', 501)).toBeNull(); // another file with the same name
    expect(await loadPlan('v2', 500)).toBeNull();
    await clearPlans();
    expect(await loadPlan('v1', 500)).toBeNull();
  });
});

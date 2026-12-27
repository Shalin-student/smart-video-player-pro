import { describe, expect, it } from 'vitest';
import {
  AdaptivePaceTracker,
  analyzeCueDensity,
  snapYouTubePlaybackRate,
} from '../lib/adaptivePace';

describe('snapYouTubePlaybackRate', () => {
  it('snaps arbitrary rates like 1.4x and 2.05x to valid YouTube discrete rates and ignores single-[1] pre-buffer arrays', () => {
    expect(snapYouTubePlaybackRate(1.4)).toBe(1.5);
    expect(snapYouTubePlaybackRate(1.1)).toBe(1);
    expect(snapYouTubePlaybackRate(2.05)).toBe(2);
    expect(snapYouTubePlaybackRate(4)).toBe(2);
    expect(snapYouTubePlaybackRate(0.1)).toBe(0.25);
    expect(snapYouTubePlaybackRate(1.3, [0.5, 1, 1.5, 2])).toBe(1.5);
    // YouTube often returns [1] before playback starts — must NOT trap 2x at 1x!
    expect(snapYouTubePlaybackRate(2, [1])).toBe(2);
    expect(snapYouTubePlaybackRate(1.5, [1])).toBe(1.5);
  });
});

describe('analyzeCueDensity', () => {
  it('detects fast / technical cues vs casual slow cues', () => {
    const dense = analyzeCueDensity({
      id: '1',
      start: 0,
      end: 3,
      text: 'Apply trigonometry theorem sin^2(theta) + cos^2(theta) = 1 for hypotenuse calculation',
    });
    const casual = analyzeCueDensity({
      id: '2',
      start: 5,
      end: 10,
      text: 'Okay friends now let us look [music]',
    });
    expect(dense.wps).toBeGreaterThan(2.5);
    expect(dense.technicalDensity).toBeGreaterThan(0.25);
    expect(casual.wps).toBeLessThan(1.5);
    expect(casual.technicalDensity).toBe(0);
  });
});

describe('AdaptivePaceTracker', () => {
  it('slows down to 1.0x during dense/fast speech and speeds up to 2.0x during casual speech without flickering', () => {
    const tracker = new AdaptivePaceTracker();
    tracker.reset(1.0);

    // Casual / relaxed speech -> smoothly ramps up to 2.0x
    let snap = tracker.update(1000, { rms: 0.01, speechEnergy: 0.01, spectralFlux: 0.02, isMusicLike: false }, null);
    for (let t = 1250; t <= 7000; t += 250) {
      snap = tracker.update(t, { rms: 0.015, speechEnergy: 0.02, spectralFlux: 0.03, isMusicLike: false }, null);
    }
    expect(snap.zone).toBe('relaxed');
    expect(snap.targetRate).toBe(2.0);

    // Single brief 250ms spike does NOT immediately flicker out of relaxed because of confirmation debounce
    const briefSpike = tracker.update(
      7250,
      { rms: 0.2, speechEnergy: 0.3, spectralFlux: 0.25, isMusicLike: false },
      { id: 'c1', start: 0, end: 2, text: 'trigonometry quadratic equation 42x + 19 = 0 theorem' }
    );
    expect(briefSpike.zone).toBe('relaxed');

    // Sustained dense technical explanation -> switches smoothly down to 1.0x
    let denseSnap = briefSpike;
    for (let t = 7500; t <= 12500; t += 250) {
      denseSnap = tracker.update(
        t,
        { rms: 0.22, speechEnergy: 0.28, spectralFlux: 0.24, isMusicLike: false },
        { id: 'c2', start: 6, end: 9, text: 'Apply trigonometry quadratic equation theorem hypotenuse sin^2 + cos^2 = 1' }
      );
    }
    expect(denseSnap.zone).toBe('dense');
    expect(denseSnap.targetRate).toBe(1.0);
  });

  it('slows down to 1.0x from real-time fast audio speech metrics alone even without any .SRT subtitle cues', () => {
    const tracker = new AdaptivePaceTracker();
    tracker.reset(1.4);

    let snap = tracker.update(0, { rms: 0.18, speechEnergy: 0.12, spectralFlux: 0.09, isMusicLike: false }, null);
    for (let i = 1; i <= 40; i++) {
      const t = i * 100;
      // Alternating syllable bursts mimicking fast spoken technical lecture without captions
      const speech = i % 2 === 0 ? 0.24 : 0.16;
      const flux = i % 2 === 0 ? 0.11 : 0.07;
      snap = tracker.update(t, { rms: 0.2, speechEnergy: speech, spectralFlux: flux, isMusicLike: false }, null);
    }
    expect(snap.zone).toBe('dense');
    expect(snap.targetRate).toBe(1.0);
  });

  it('adapts dynamically across steady (1.4x), casual (2.0x), and dense (1.0x) on continuous normalized lecture audio', () => {
    const tracker = new AdaptivePaceTracker();
    tracker.reset(1.0);

    // 1. Steady moderate teaching speech with subtle room noise -> settles to 1.4x (normal) instead of getting stuck at 1.0x!
    let steadySnap = tracker.update(0, { rms: 0.08, speechEnergy: 0.14, spectralFlux: 0.038, isMusicLike: false }, null);
    for (let i = 1; i <= 35; i++) {
      const t = i * 100;
      const voiced = i % 5 !== 0; // natural short breath pauses (~80% voiced, moderate flux)
      steadySnap = tracker.update(
        t,
        {
          rms: voiced ? 0.085 : 0.01,
          speechEnergy: voiced ? 0.13 : 0.02,
          spectralFlux: voiced ? 0.036 : 0.01,
          isMusicLike: false,
        },
        null
      );
    }
    expect(steadySnap.zone).toBe('normal');
    expect(steadySnap.targetRate).toBe(1.4);
    expect(steadySnap.label).toContain('1.4×');

    // 2. Writing on board / slow casual talk -> ramps smoothly to 2.0x!
    let casualSnap = steadySnap;
    for (let i = 36; i <= 115; i++) {
      const t = i * 100;
      const briefWord = i % 6 === 0;
      casualSnap = tracker.update(
        t,
        {
          rms: briefWord ? 0.05 : 0.008,
          speechEnergy: briefWord ? 0.08 : 0.015,
          spectralFlux: briefWord ? 0.025 : 0.008,
          isMusicLike: false,
        },
        null
      );
    }
    expect(casualSnap.zone).toBe('relaxed');
    expect(casualSnap.targetRate).toBe(2.0);
    expect(casualSnap.label).toContain('2.0×');
  });

  it('accelerates smoothly to 2.0x when teacher writes silently on board even with loud studio AC/mic hum (P15/P90 calibration)', () => {
    const tracker = new AdaptivePaceTracker();
    tracker.reset(1.0);

    // 1. Teacher speaks actively (speech ~0.54, rms ~0.22) with brief breath gaps at mic hum floor (speech ~0.22, rms ~0.04)
    let snap = tracker.update(0, { rms: 0.22, speechEnergy: 0.54, spectralFlux: 0.09, isMusicLike: false }, null, {
      playbackRate: 1.0,
    });
    for (let i = 1; i <= 40; i++) {
      const t = i * 100;
      const isBreathGap = i % 5 === 0;
      snap = tracker.update(
        t,
        {
          rms: isBreathGap ? 0.04 : 0.22,
          speechEnergy: isBreathGap ? 0.22 : 0.54,
          spectralFlux: isBreathGap ? 0.015 : 0.095,
          isMusicLike: false,
        },
        null,
        { playbackRate: 1.0 }
      );
    }

    // 2. Now teacher stops talking to write formulas on the board — loud studio mic hum (~0.22–0.24) + stylus jitter remains!
    for (let i = 41; i <= 75; i++) {
      const t = i * 100;
      const jitter = (i % 2 === 0 ? 0.012 : -0.008);
      snap = tracker.update(
        t,
        {
          rms: 0.042,
          speechEnergy: 0.225 + jitter,
          spectralFlux: 0.018,
          isMusicLike: false,
        },
        null,
        { playbackRate: snap.targetRate }
      );
    }
    expect(snap.zone).toBe('relaxed');
    expect(snap.targetRate).toBe(2.0);
    expect(snap.label).toContain('Writing / Pause');
  });

  it('prevents 2.0x playback-rate feedback loops from falsely slamming slow speech back down to 1.0x', () => {
    const tracker = new AdaptivePaceTracker();
    tracker.reset(2.0);

    // Casual slow talk (~1.5 syllables per VIDEO second) played at 2.0x arrives at 3.0 wall-clock peaks/sec!
    // Rate compensation MUST divide by playbackRate = 2.0 so it stays relaxed/steady instead of braking to 1.0x.
    let snap = tracker.update(0, { rms: 0.02, speechEnergy: 0.03, spectralFlux: 0.01, isMusicLike: false }, null, {
      playbackRate: 2.0,
    });
    for (let i = 1; i <= 45; i++) {
      const t = i * 100;
      // Peak every 330ms wall-clock (= 3.0/s wall-clock, which is only 1.5/s in video time at 2.0x!)
      const isPeak = i % 3 === 0;
      snap = tracker.update(
        t,
        {
          rms: isPeak ? 0.09 : 0.012,
          speechEnergy: isPeak ? 0.16 : 0.02,
          spectralFlux: isPeak ? 0.045 : 0.01,
          isMusicLike: false,
        },
        null,
        { playbackRate: 2.0 }
      );
    }
    expect(snap.zone).not.toBe('dense');
    expect(snap.targetRate).toBeGreaterThanOrEqual(1.4);
  });

  it('brakes immediately on genuine 2-frame voice onset out of 2.0x silence while ignoring 1-frame smartboard stylus clicks', () => {
    const tracker = new AdaptivePaceTracker();
    tracker.reset(1.4);

    // Establish calibration with speech + quiet board pause -> surges to 2.0x
    let snap = tracker.update(0, { rms: 0.18, speechEnergy: 0.34, spectralFlux: 0.08, voicePresence: 0.78, isMusicLike: false }, null);
    for (let i = 1; i <= 10; i++) {
      snap = tracker.update(i * 100, { rms: 0.18, speechEnergy: 0.34, spectralFlux: 0.08, voicePresence: 0.78, isMusicLike: false }, null);
    }
    for (let i = 11; i <= 32; i++) {
      snap = tracker.update(i * 100, { rms: 0.008, speechEnergy: 0.01, spectralFlux: 0.005, voicePresence: 0.2, isMusicLike: false }, null);
    }
    expect(snap.targetRate).toBe(2.0);

    // Single impulsive smartboard stylus click does NOT break 2.0x!
    const afterClick = tracker.update(
      3300,
      { rms: 0.14, speechEnergy: 0.19, spectralFlux: 0.15, voicePresence: 0.25, isTransientClick: true, isMusicLike: false },
      null,
      { playbackRate: 2.0 }
    );
    expect(afterClick.targetRate).toBe(2.0);

    // Teacher resumes speaking: 2 consecutive real voiced frames trigger zero-clip instant brake <= 1.35x!
    tracker.update(
      3400,
      { rms: 0.19, speechEnergy: 0.35, spectralFlux: 0.09, voicePresence: 0.82, isTransientClick: false, isMusicLike: false },
      null,
      { playbackRate: 2.0 }
    );
    const afterVoiceWake = tracker.update(
      3500,
      { rms: 0.21, speechEnergy: 0.38, spectralFlux: 0.1, voicePresence: 0.84, isTransientClick: false, isMusicLike: false },
      null,
      { playbackRate: 2.0 }
    );
    expect(afterVoiceWake.targetRate).toBeLessThanOrEqual(1.35);
  });

  it('pre-decelerates via predictive .VTT/.SRT lookahead before an upcoming dense Hindi/Gujarati/Math cue begins', () => {
    const tracker = new AdaptivePaceTracker();
    tracker.reset(1.4);

    // Cruising through silent gap at 2.0x
    let snap = tracker.update(0, { rms: 0.006, speechEnergy: 0.008, spectralFlux: 0.004, isMusicLike: false }, null);
    for (let i = 1; i <= 25; i++) {
      snap = tracker.update(
        i * 100,
        { rms: 0.006, speechEnergy: 0.008, spectralFlux: 0.004, isMusicLike: false },
        null,
        {
          playbackRate: snap.targetRate,
          currentVideoTime: 5.0 + i * 0.15,
          nextCue: {
            id: 'next-dense',
            start: 10.0,
            end: 12.2,
            text: 'त्रिकोणमिति सूत्र sin^2(θ) + cos^2(θ) = 1 અને સમીકરણ 25% = 1/4',
          },
        }
      );
    }
    expect(snap.targetRate).toBe(2.0);

    // At 9.75s (0.25s before 10.0s cue starts!), lookahead pre-brakes BEFORE the teacher even speaks!
    for (let i = 26; i <= 30; i++) {
      snap = tracker.update(
        i * 100,
        { rms: 0.006, speechEnergy: 0.008, spectralFlux: 0.004, isMusicLike: false },
        null,
        {
          playbackRate: snap.targetRate,
          currentVideoTime: 9.75,
          nextCue: {
            id: 'next-dense',
            start: 10.0,
            end: 12.2,
            text: 'त्रिकोणमिति सूत्र sin^2(θ) + cos^2(θ) = 1 અને સમીકરણ 25% = 1/4',
          },
        }
      );
    }
    expect(snap.targetRate).toBeLessThanOrEqual(1.1);
  });

  it('anchors clarity speed (Focus Replay <= 1.05x) for 7.5s when student rewinds', () => {
    const tracker = new AdaptivePaceTracker();
    tracker.reset(1.65);
    tracker.notifyRewind(5000);

    const snap = tracker.update(
      5200,
      { rms: 0.14, speechEnergy: 0.22, spectralFlux: 0.04, isMusicLike: false },
      null
    );
    expect(snap.targetRate).toBeLessThanOrEqual(1.05);
    expect(snap.label).toContain('Focus Replay');
  });
});

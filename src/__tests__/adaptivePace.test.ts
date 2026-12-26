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
});

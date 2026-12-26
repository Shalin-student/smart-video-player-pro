import { SubtitleCue } from '../types/player';

export type AdaptivePaceZone = 'dense' | 'normal' | 'relaxed';

export interface AdaptiveAudioSample {
  rms: number;
  /** Energy concentrated in 300Hz–3400Hz human speech band (0..1) */
  speechEnergy: number;
  /** Spectral flux indicating rapid syllable / consonant transitions (0..1) */
  spectralFlux: number;
  /** True when audio looks tonal/harmonic like background music */
  isMusicLike: boolean;
}

export interface AdaptivePaceSnapshot {
  targetRate: number;
  zone: AdaptivePaceZone;
  label: string;
  syllableRate: number;
  captionWps: number;
}

/**
 * YouTube IFrame API only honors discrete playback rates returned by `getAvailablePlaybackRates()`.
 * IMPORTANT: Before playback buffers (or on live-archive VODs), YouTube often returns `[1]`
 * temporarily. We only trust `availableRates` when it has >= 2 distinct rates; otherwise we
 * fall back to YouTube's standard discrete speed ladder so speeds like 1.5x or 2x never get trapped at 1x.
 */
export function snapYouTubePlaybackRate(rate: number, availableRates?: number[]): number {
  const validAvailable =
    availableRates && availableRates.length >= 2
      ? availableRates.filter((r) => Number.isFinite(r) && r > 0)
      : [];
  const allowed =
    validAvailable.length >= 2
      ? validAvailable
      : [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const clamped = Math.max(allowed[0], Math.min(allowed[allowed.length - 1], rate));
  let best = allowed[0];
  let bestDist = Math.abs(clamped - best);
  for (const r of allowed) {
    const d = Math.abs(clamped - r);
    if (d < bestDist) {
      best = r;
      bestDist = d;
    }
  }
  return best;
}

const TECHNICAL_TOKEN_RE =
  /[=+\-*/^%<>√∑πθΔ±×÷]|(?:\d+(?:\.\d+)?)|(?:article|section|theorem|formula|equation|ratio|percentage|trigonometry|geometry|algebra|syllogism|constitution|amendment|photosynthesis|velocity|acceleration|algorithm|polynomial|quadratic|probability|sin|cos|tan|log|lcm|hcf)/i;

/** Analyzes an active subtitle cue for speaking speed (words/sec) and technical density. */
export function analyzeCueDensity(cue: SubtitleCue | null): { wps: number; technicalDensity: number } {
  if (!cue) return { wps: 0, technicalDensity: 0 };
  const cleaned = cue.text.replace(/\[[^\]]+\]|\([^)]+\)|♪[^♪]*♪/g, ' ').trim();
  if (!cleaned) return { wps: 0, technicalDensity: 0 };
  const words = cleaned.split(/\s+/).filter(Boolean);
  const duration = Math.max(0.6, cue.end - cue.start);
  const wps = words.length / duration;
  const techHits = words.filter((w) => w.length >= 9 || TECHNICAL_TOKEN_RE.test(w)).length;
  const technicalDensity = words.length > 0 ? techHits / words.length : 0;
  return { wps, technicalDensity };
}

/**
 * Smooth, mathematically calibrated Smart Adaptive Speech-Pace Controller.
 *
 * DSP Invariants:
 * 1. Percentile Self-Calibration (P15 noise floor / P90 voice peak over a 12s rolling window)
 *    makes voice detection invariant to studio mic gain, AC hum, and compression.
 * 2. Playback-Rate-Compensated Syllable Peak Detector (with refractory hysteresis) measures
 *    syllables per VIDEO second (not wall-clock second), preventing 2x playback from falsely
 *    triggering "fast speech" feedback loops.
 * 3. Fast-Attack Board-Writing / Silence Acceleration: pauses >= 550ms while teacher writes
 *    on the board smoothly accelerate straight to 2.0x, and decelerate crisply back to 1.0x
 *    the moment rapid technical explanation resumes.
 */
export class AdaptivePaceTracker {
  private windowSamples: {
    t: number;
    onset: boolean;
    speech: number;
    flux: number;
    rms: number;
    voiced: boolean;
    rate: number;
  }[] = [];
  private calibrationSamples: { t: number; speech: number; rms: number }[] = [];
  private prevSpeech = 0;
  private prevSampleMs = 0;
  private envelopeArmed = true;
  private lastOnsetMs = -1000;
  private quietStreakMs = 0;
  private currentZone: AdaptivePaceZone = 'normal';
  private pendingZone: AdaptivePaceZone | null = null;
  private pendingSinceMs = 0;
  private lastZoneChangeMs = 0;
  private currentRate = 1.0;

  public reset(initialRate = 1.0): void {
    this.windowSamples = [];
    this.calibrationSamples = [];
    this.prevSpeech = 0;
    this.prevSampleMs = 0;
    this.envelopeArmed = true;
    this.lastOnsetMs = -1000;
    this.quietStreakMs = 0;
    this.currentZone = 'normal';
    this.pendingZone = null;
    this.pendingSinceMs = 0;
    this.lastZoneChangeMs = 0;
    this.currentRate = initialRate;
  }

  public update(
    nowMs: number,
    audio: AdaptiveAudioSample | null,
    activeCue: SubtitleCue | null,
    options: { minDwellMs?: number; confirmMs?: number; windowMs?: number; playbackRate?: number } = {}
  ): AdaptivePaceSnapshot {
    const windowMs = options.windowMs ?? 2600;
    const baseMinDwellMs = options.minDwellMs ?? 1400;
    const baseConfirmMs = options.confirmMs ?? 600;
    const effectiveRate = Math.max(0.5, options.playbackRate ?? this.currentRate);

    if (audio) {
      const dtMs = this.prevSampleMs > 0 ? Math.max(0, Math.min(500, nowMs - this.prevSampleMs)) : 100;
      this.prevSampleMs = nowMs;

      // 1. Update 12-second percentile calibration history (P15 noise floor, P90 voice peak)
      this.calibrationSamples.push({ t: nowMs, speech: audio.speechEnergy, rms: audio.rms });
      const calCutoff = nowMs - 12000;
      while (this.calibrationSamples.length > 0 && this.calibrationSamples[0].t < calCutoff) {
        this.calibrationSamples.shift();
      }

      let p15 = 0.015;
      let p90 = 0.22;
      let p15Rms = 0.01;
      let spread = 0;
      if (this.calibrationSamples.length >= 8) {
        const sortedSpeech = this.calibrationSamples.map((s) => s.speech).sort((a, b) => a - b);
        const sortedRms = this.calibrationSamples.map((s) => s.rms).sort((a, b) => a - b);
        const idx15 = Math.floor((sortedSpeech.length - 1) * 0.15);
        p15 = sortedSpeech[idx15];
        p90 = sortedSpeech[Math.floor((sortedSpeech.length - 1) * 0.9)];
        p15Rms = sortedRms[idx15];
        spread = p90 - p15;
      }

      // 2. Compute noise-invariant normalized voice envelope z(t) in [0, 1]
      //    Only treat P15 as a background noise/hum floor when P15 RMS is actually low (< 0.08);
      //    during non-stop loud rapid speech with zero gaps, syllable troughs are STILL active voice!
      const hasQuietFloor = p15Rms < 0.08;
      let z = 0;
      let voiced = false;
      if (audio.rms < 0.02 || audio.speechEnergy < 0.032) {
        z = 0;
        voiced = false;
      } else if (hasQuietFloor && spread >= 0.045) {
        z = Math.max(0, Math.min(1, (audio.speechEnergy - p15) / Math.max(spread, 0.05)));
        // Voice must rise meaningfully above the studio noise floor P15
        voiced = z >= 0.34 && audio.rms >= 0.022;
      } else {
        z = Math.max(0, Math.min(1, audio.speechEnergy / 0.24));
        voiced = audio.rms >= 0.045 && audio.speechEnergy >= 0.075;
      }

      if (voiced) {
        this.quietStreakMs = 0;
      } else {
        // Track pause duration in VIDEO time so a 0.5s board-writing pause is caught even when already at 1.4x/2.0x
        this.quietStreakMs = Math.min(6000, this.quietStreakMs + dtMs * Math.max(1, effectiveRate));
      }

      // 3. Local-maxima syllable peak detector with refractory gate (works during BOTH spaced speech & non-stop fast speech!)
      if (!voiced || audio.speechEnergy < this.prevSpeech - 0.005) {
        this.envelopeArmed = true;
      }
      const refractoryMs = Math.round(135 / Math.max(1, effectiveRate));
      const risingSlope = audio.speechEnergy - this.prevSpeech > 0.008;
      const onset =
        voiced &&
        this.envelopeArmed &&
        nowMs - this.lastOnsetMs >= refractoryMs &&
        (risingSlope || audio.spectralFlux > 0.08);
      if (onset) {
        this.envelopeArmed = false;
        this.lastOnsetMs = nowMs;
      }

      this.prevSpeech = audio.speechEnergy;
      this.windowSamples.push({
        t: nowMs,
        onset,
        speech: audio.speechEnergy,
        flux: audio.spectralFlux,
        rms: audio.rms,
        voiced,
        rate: effectiveRate,
      });
      const cutoff = nowMs - windowMs;
      while (this.windowSamples.length > 0 && this.windowSamples[0].t < cutoff) {
        this.windowSamples.shift();
      }
    }

    // 4. Compute playback-rate-compensated syllable rate, calibrated voice duty cycle & pace score S
    let syllableRate = 0;
    let activeRatio = 0;
    let avgFlux = 0;
    let avgSpeech = 0;
    if (this.windowSamples.length >= 3) {
      const wallSpanSec = Math.max(0.6, (nowMs - this.windowSamples[0].t) / 1000);
      const avgRateInWindow =
        this.windowSamples.reduce((acc, s) => acc + s.rate, 0) / this.windowSamples.length;
      // Normalize syllables to VIDEO seconds so 2.0x playback never triggers a false "fast speech" loop!
      const videoSpanSec = wallSpanSec * Math.max(1, avgRateInWindow);
      const onsetCount = this.windowSamples.filter((s) => s.onset).length;
      syllableRate = onsetCount / videoSpanSec;
      activeRatio =
        this.windowSamples.filter((s) => s.voiced).length / this.windowSamples.length;
      avgFlux =
        this.windowSamples.reduce((acc, s) => acc + s.flux, 0) / this.windowSamples.length;
      avgSpeech =
        this.windowSamples.reduce((acc, s) => acc + s.speech, 0) / this.windowSamples.length;
    }

    const { wps, technicalDensity } = analyzeCueDensity(activeCue);

    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
    const paceScore =
      0.42 * clamp01(syllableRate / 3.6) +
      0.42 * activeRatio +
      0.16 * clamp01(avgFlux / 0.08);

    // 5. Classify desired zone (calibrated against real lecture speech + board writing)
    let desiredZone: AdaptivePaceZone;

    const isCueDense =
      wps >= 2.6 || technicalDensity >= 0.25 || (wps >= 1.5 && technicalDensity >= 0.18);
    const isCueRelaxed = activeCue !== null && wps > 0 && wps <= 1.65 && technicalDensity < 0.15;

    const hasAudioHistory = this.windowSamples.length >= 4;
    const isBoardWritingOrPause = hasAudioHistory && this.quietStreakMs >= 480;
    const isAudioFastDense =
      hasAudioHistory &&
      !isBoardWritingOrPause &&
      activeRatio >= 0.76 &&
      (syllableRate >= 2.2 || paceScore >= 0.62 || (activeRatio >= 0.88 && avgSpeech >= 0.14));
    const isAudioRelaxed =
      hasAudioHistory &&
      (isBoardWritingOrPause || activeRatio < 0.58 || paceScore < 0.42);

    if (isCueDense || isAudioFastDense) {
      desiredZone = 'dense';
    } else if (isCueRelaxed || isAudioRelaxed || (!hasAudioHistory && activeCue === null)) {
      desiredZone = 'relaxed';
    } else {
      desiredZone = 'normal';
    }

    // 6. Fast-attack confirmation for silent board writing (snappy 2.0x!) + smooth hysteresis for speech transitions
    const confirmMs = isBoardWritingOrPause ? Math.min(baseConfirmMs, 220) : Math.min(baseConfirmMs, 480);
    const minDwellMs = isBoardWritingOrPause ? Math.min(baseMinDwellMs, 600) : Math.min(baseMinDwellMs, 1100);

    if (desiredZone === this.currentZone) {
      this.pendingZone = null;
      this.pendingSinceMs = 0;
    } else {
      if (this.pendingZone !== desiredZone) {
        this.pendingZone = desiredZone;
        this.pendingSinceMs = nowMs;
      }
      const sustainedEnough = nowMs - this.pendingSinceMs >= confirmMs;
      const dweltEnough = this.lastZoneChangeMs === 0 || nowMs - this.lastZoneChangeMs >= minDwellMs;
      if (sustainedEnough && dweltEnough) {
        this.currentZone = desiredZone;
        this.lastZoneChangeMs = nowMs;
        this.pendingZone = null;
        this.pendingSinceMs = 0;
      }
    }

    const targetRate =
      this.currentZone === 'dense' ? 1.0 : this.currentZone === 'normal' ? 1.4 : 2.0;

    // Asymmetric smooth ramp: crisp deceleration on dense speech (-0.20x), snappy boost during silent board writing (+0.20x), gentle +0.10x otherwise
    const diff = targetRate - this.currentRate;
    const step = diff < 0 ? 0.2 : isBoardWritingOrPause ? 0.2 : 0.1;
    if (Math.abs(diff) <= step) {
      this.currentRate = targetRate;
    } else {
      this.currentRate = Math.round((this.currentRate + Math.sign(diff) * step) * 20) / 20;
    }

    const liveRateStr = `${this.currentRate.toFixed(1)}×`;
    const label =
      this.currentZone === 'dense'
        ? `Dense / Fast · ${liveRateStr}`
        : this.currentZone === 'normal'
          ? `Steady · ${liveRateStr}`
          : isBoardWritingOrPause
            ? `Writing / Pause · ${liveRateStr}`
            : `Casual · ${liveRateStr}`;

    return {
      targetRate: this.currentRate,
      zone: this.currentZone,
      label,
      syllableRate: Number(syllableRate.toFixed(2)),
      captionWps: Number(wps.toFixed(2)),
    };
  }

  getCurrentRate(): number {
    return this.currentRate;
  }
}

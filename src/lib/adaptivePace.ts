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
 * Smooth, hysteresis-stabilized Smart Adaptive Speech-Pace Controller.
 *
 * Behavior:
 * - Fast or dense technical explanation -> slows down smoothly to 1.0x
 * - Standard steady teaching pace -> 1.4x
 * - Relaxed conversation, slow delivery, or short pauses -> speeds up smoothly up to 2.0x
 *
 * Uses a rolling 2.6s window + 700ms confirmation debounce + 1.6s minimum dwell time
 * so speed and UI NEVER flicker every second.
 */
export class AdaptivePaceTracker {
  private windowSamples: { t: number; onset: boolean; speech: number; flux: number; rms: number }[] = [];
  private prevSpeech = 0;
  private rollingNoiseFloor = 0.015;
  private currentZone: AdaptivePaceZone = 'normal';
  private pendingZone: AdaptivePaceZone | null = null;
  private pendingSinceMs = 0;
  private lastZoneChangeMs = 0;
  private currentRate = 1.0;

  public reset(initialRate = 1.0): void {
    this.windowSamples = [];
    this.prevSpeech = 0;
    this.rollingNoiseFloor = 0.015;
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
    options: { minDwellMs?: number; confirmMs?: number; windowMs?: number } = {}
  ): AdaptivePaceSnapshot {
    const windowMs = options.windowMs ?? 2600;
    const minDwellMs = options.minDwellMs ?? 1500;
    const confirmMs = options.confirmMs ?? 650;

    if (audio) {
      // Self-calibrating noise floor adapts smoothly to quiet mics and loud normalized tracks alike
      if (audio.speechEnergy < this.rollingNoiseFloor) {
        this.rollingNoiseFloor = this.rollingNoiseFloor * 0.88 + audio.speechEnergy * 0.12;
      } else {
        this.rollingNoiseFloor = this.rollingNoiseFloor * 0.992 + audio.speechEnergy * 0.008;
      }
      const dynamicOnsetFloor = Math.max(0.045, this.rollingNoiseFloor * 1.9);
      const risingEdge =
        audio.speechEnergy > dynamicOnsetFloor &&
        (audio.speechEnergy - this.prevSpeech > 0.02 || audio.spectralFlux > 0.13);
      this.prevSpeech = audio.speechEnergy;
      this.windowSamples.push({
        t: nowMs,
        onset: risingEdge,
        speech: audio.speechEnergy,
        flux: audio.spectralFlux,
        rms: audio.rms,
      });
      const cutoff = nowMs - windowMs;
      while (this.windowSamples.length > 0 && this.windowSamples[0].t < cutoff) {
        this.windowSamples.shift();
      }
    }

    // Compute audio syllable rate (onsets per second), sustained speech energy, and spectral flux over rolling window
    let syllableRate = 0;
    let activeRatio = 0;
    let avgFlux = 0;
    let avgSpeech = 0;
    if (this.windowSamples.length >= 3) {
      const spanSec = Math.max(0.6, (nowMs - this.windowSamples[0].t) / 1000);
      const onsetCount = this.windowSamples.filter((s) => s.onset).length;
      syllableRate = onsetCount / spanSec;
      const speechThreshold = Math.max(0.032, this.rollingNoiseFloor * 1.75);
      activeRatio =
        this.windowSamples.filter((s) => s.speech > speechThreshold && s.rms > 0.014).length /
        this.windowSamples.length;
      avgFlux =
        this.windowSamples.reduce((acc, s) => acc + s.flux, 0) / this.windowSamples.length;
      avgSpeech =
        this.windowSamples.reduce((acc, s) => acc + s.speech, 0) / this.windowSamples.length;
    }

    const { wps, technicalDensity } = analyzeCueDensity(activeCue);

    // Determine desired zone from combined caption + real-time audio speech-pace signals
    let desiredZone: AdaptivePaceZone;

    const isCueDense =
      wps >= 2.6 || technicalDensity >= 0.25 || (wps >= 1.5 && technicalDensity >= 0.18);
    const isCueRelaxed = activeCue !== null && wps > 0 && wps <= 1.65 && technicalDensity < 0.15;

    const hasAudioHistory = this.windowSamples.length >= 4;
    const isAudioFastDense =
      hasAudioHistory &&
      (syllableRate >= 2.6 ||
        (activeRatio >= 0.8 && avgFlux >= 0.08) ||
        (activeRatio >= 0.85 && avgSpeech >= 0.18 && avgFlux >= 0.065));
    const isAudioRelaxed =
      hasAudioHistory &&
      (activeRatio < 0.45 || (syllableRate <= 1.35 && avgFlux < 0.05 && avgSpeech < 0.11));

    if (isCueDense || isAudioFastDense) {
      desiredZone = 'dense';
    } else if (isCueRelaxed || isAudioRelaxed || (!hasAudioHistory && activeCue === null)) {
      desiredZone = 'relaxed';
    } else {
      desiredZone = 'normal';
    }

    // Apply confirmation debounce + dwell-time hysteresis so single spikes or rapid syllable dips never flicker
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

    // Smooth step towards target rate (faster safe deceleration -0.15x on dense topics, smooth +0.10x ramp up to 2.0x)
    const diff = targetRate - this.currentRate;
    const step = diff < 0 ? 0.15 : 0.1;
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

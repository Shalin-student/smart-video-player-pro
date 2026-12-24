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
 * Snapping ensures speeds like 1.4x or 2.05x never get silently ignored by YouTube.
 */
export function snapYouTubePlaybackRate(rate: number, availableRates?: number[]): number {
  const allowed =
    availableRates && availableRates.length > 0
      ? availableRates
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
 * - Standard steady teaching pace -> 1.2x
 * - Relaxed conversation, slow delivery, or short pauses -> speeds up smoothly to 1.4x
 *
 * Uses a rolling 2.5s window + 1.6s minimum dwell time so speed and UI NEVER flicker every second.
 */
export class AdaptivePaceTracker {
  private windowSamples: { t: number; onset: boolean; speech: number; flux: number }[] = [];
  private prevSpeech = 0;
  private currentZone: AdaptivePaceZone = 'normal';
  private pendingZone: AdaptivePaceZone | null = null;
  private pendingSinceMs = 0;
  private lastZoneChangeMs = 0;
  private currentRate = 1.0;

  public reset(initialRate = 1.0): void {
    this.windowSamples = [];
    this.prevSpeech = 0;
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
    const minDwellMs = options.minDwellMs ?? 1600;
    const confirmMs = options.confirmMs ?? 700;

    if (audio) {
      const risingEdge =
        audio.speechEnergy > 0.045 &&
        (audio.speechEnergy - this.prevSpeech > 0.018 || audio.spectralFlux > 0.14);
      this.prevSpeech = audio.speechEnergy;
      this.windowSamples.push({
        t: nowMs,
        onset: risingEdge,
        speech: audio.speechEnergy,
        flux: audio.spectralFlux,
      });
      const cutoff = nowMs - windowMs;
      while (this.windowSamples.length > 0 && this.windowSamples[0].t < cutoff) {
        this.windowSamples.shift();
      }
    }

    // Compute audio syllable rate (onsets per second) and speech activity ratio over rolling window
    let syllableRate = 0;
    let activeRatio = 0;
    let avgFlux = 0;
    if (this.windowSamples.length >= 3) {
      const spanSec = Math.max(0.8, (nowMs - this.windowSamples[0].t) / 1000);
      const onsetCount = this.windowSamples.filter((s) => s.onset).length;
      syllableRate = onsetCount / spanSec;
      activeRatio =
        this.windowSamples.filter((s) => s.speech > 0.032).length / this.windowSamples.length;
      avgFlux =
        this.windowSamples.reduce((acc, s) => acc + s.flux, 0) / this.windowSamples.length;
    }

    const { wps, technicalDensity } = analyzeCueDensity(activeCue);

    // Determine desired zone from combined caption + audio speech-pace signals
    let desiredZone: AdaptivePaceZone;

    const isCueDense =
      wps >= 2.6 || technicalDensity >= 0.25 || (wps >= 1.5 && technicalDensity >= 0.18);
    const isCueRelaxed = activeCue !== null && wps > 0 && wps <= 1.65 && technicalDensity < 0.15;

    const hasAudioHistory = this.windowSamples.length >= 4;
    const isAudioFastDense =
      hasAudioHistory &&
      (syllableRate >= 3.4 || (activeRatio >= 0.78 && avgFlux >= 0.13));
    const isAudioRelaxed =
      hasAudioHistory &&
      (activeRatio < 0.45 || (syllableRate <= 1.6 && avgFlux < 0.085));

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
      this.currentZone === 'dense' ? 1.0 : this.currentZone === 'normal' ? 1.2 : 1.4;

    // Smooth step towards target rate (0.05x per call) so pitch & audio feel natural
    const diff = targetRate - this.currentRate;
    if (Math.abs(diff) <= 0.05) {
      this.currentRate = targetRate;
    } else {
      this.currentRate = Math.round((this.currentRate + Math.sign(diff) * 0.05) * 20) / 20;
    }

    const label =
      this.currentZone === 'dense'
        ? 'Dense / Fast · 1.0×'
        : this.currentZone === 'normal'
          ? 'Steady · 1.2×'
          : 'Casual · 1.4×';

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

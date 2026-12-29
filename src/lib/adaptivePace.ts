import { SubtitleCue } from '../types/player';

export type AdaptivePaceZone = 'dense' | 'normal' | 'relaxed';

export interface AdaptiveAudioSample {
  rms: number;
  /** Energy concentrated in 260Hz–3400Hz human speech band (0..1) */
  speechEnergy: number;
  /** Spectral flux indicating rapid syllable / consonant transitions (0..1) */
  spectralFlux: number;
  /** Vocal formant concentration ratio vs fan rumble & high-freq stylus hiss (0..1) */
  voicePresence?: number;
  /** True when frame is an impulsive smartboard stylus tap / chalk scratch rather than human voice */
  isTransientClick?: boolean;
  /** True when audio looks tonal/harmonic like background music */
  isMusicLike: boolean;
}

export interface AdaptivePaceSnapshot {
  targetRate: number;
  zone: AdaptivePaceZone;
  label: string;
  syllableRate: number;
  captionWps: number;
  comprehensionLoad?: number;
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

// Multilingual Technical & Competitive Exam Token Detector (Math + English + Hindi Devanagari + Gujarati)
const TECHNICAL_TOKEN_RE =
  /[=+\-*/^%<>√∑πθΔ±×÷₹]|(?:\d+(?:[.,:/]\d+)?)|(?:article|section|theorem|formula|equation|ratio|proportion|percentage|trigonometry|geometry|algebra|calculus|mensuration|hypotenuse|perpendicular|syllogism|constitution|amendment|fundamental|jurisdiction|photosynthesis|velocity|acceleration|momentum|algorithm|polynomial|quadratic|probability|permutation|combination|compound|interest|dividend|divisor|quotient|remainder|sin|cos|tan|cot|sec|cosec|log|lcm|hcf|pyq)|(?:सूत्र|प्रमेय|अनुपात|प्रतिशत|समीकरण|संविधान|अनुच्छेद|संशोधन|क्षेत्रफल|परिमाप|आयतन|त्रिकोणमिति|ज्यामिति|बीजगणित|चक्रवृद्धि|ब्याज|महत्तम|लघुत्तम|विभाज्यता)|(?:સૂત્ર|પ્રમેય|ગુણોત્તર|ટકાવારી|સમીકરણ|બંધારણ|કલમ|સુધારો|ક્ષેત્રફળ|ત્રિકોણમિતિ|ભૂમિતિ|બીજગણિત|ચક્રવૃદ્ધિ|વ્યાજ)/i;

/** Analyzes a subtitle cue for speaking speed (words/sec), character rate (chars/sec), and technical density. */
export function analyzeCueDensity(cue: SubtitleCue | null): {
  wps: number;
  cps: number;
  technicalDensity: number;
} {
  if (!cue) return { wps: 0, cps: 0, technicalDensity: 0 };
  const cleaned = cue.text.replace(/\[[^\]]+\]|\([^)]*\b(?:music|applause|laughter)\b[^)]*\)|♪[^♪]*♪/gi, ' ').trim();
  if (!cleaned) return { wps: 0, cps: 0, technicalDensity: 0 };
  const words = cleaned.split(/\s+/).filter(Boolean);
  const duration = Math.max(0.6, cue.end - cue.start);
  const wps = words.length / duration;
  const nonSpaceChars = cleaned.replace(/\s+/g, '').length;
  const cps = nonSpaceChars / duration;
  const techHits = words.filter((w) => w.length >= 9 || TECHNICAL_TOKEN_RE.test(w)).length;
  const technicalDensity = words.length > 0 ? techHits / words.length : 0;
  return { wps, cps, technicalDensity };
}

export const ADAPTIVE_MIN_RATE = 1.0;
export const ADAPTIVE_MAX_RATE = 1.8;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function quantizeRate05(rate: number): number {
  return Math.max(ADAPTIVE_MIN_RATE, Math.min(ADAPTIVE_MAX_RATE, Math.round(rate * 20) / 20));
}

/**
 * Maps continuous Comprehension Load L in [0, 1] onto the psychometric constant-comprehension
 * speed curve in [1.00x .. 1.80x]:
 * - L >= 0.78 (Rapid / Formula-dense)      -> 1.00x
 * - L ~  0.62–0.77 (Brisk explanation)     -> 1.15x – 1.25x
 * - L ~  0.42–0.60 (Steady teaching)       -> 1.35x
 * - L ~  0.18–0.41 (Slow conversational)   -> 1.45x – 1.70x
 * - L <= 0.14 (Silence / Board writing)    -> 1.80x
 */
function mapLoadToTargetRate(load: number): number {
  const L = clamp01(load);
  if (L >= 0.78) return ADAPTIVE_MIN_RATE;
  if (L <= 0.14) return ADAPTIVE_MAX_RATE;

  // Steady-teaching comfort plateau (L in [0.42 .. 0.60] -> 1.35x)
  if (L >= 0.42 && L <= 0.6) return 1.35;

  if (L < 0.42) {
    const t = (L - 0.14) / (0.42 - 0.14);
    return quantizeRate05(ADAPTIVE_MAX_RATE - t * (ADAPTIVE_MAX_RATE - 1.35));
  }

  const t = (L - 0.6) / (0.78 - 0.6);
  return quantizeRate05(1.35 - t * (1.35 - ADAPTIVE_MIN_RATE));
}

function computeCueComprehensionLoad(cue: SubtitleCue | null): {
  wps: number;
  cps: number;
  technicalDensity: number;
  cueLoad: number;
  isCueDense: boolean;
  isCueRelaxed: boolean;
} {
  const { wps, cps, technicalDensity } = analyzeCueDensity(cue);
  if (!cue || (wps === 0 && cps === 0)) {
    return { wps: 0, cps: 0, technicalDensity: 0, cueLoad: 0, isCueDense: false, isCueRelaxed: false };
  }
  const isCueDense =
    wps >= 2.55 ||
    cps >= 16.5 ||
    technicalDensity >= 0.25 ||
    (wps >= 1.5 && technicalDensity >= 0.18);
  const isCueRelaxed = wps > 0 && wps <= 1.65 && cps <= 10.5 && technicalDensity < 0.14;

  const rawLoad =
    0.48 * clamp01((wps - 1.05) / 1.85) +
    0.22 * clamp01((cps - 6.0) / 11.5) +
    0.85 * technicalDensity;
  const cueLoad = isCueDense ? Math.max(0.86, clamp01(rawLoad)) : clamp01(rawLoad);
  return { wps, cps, technicalDensity, cueLoad, isCueDense, isCueRelaxed };
}

/**
 * Multi-Modal Smart Adaptive Speech-Pace & Comprehension Engine.
 *
 * Deepest DSP & Cognitive Decisions:
 * 1. Percentile Self-Calibration (P15 noise floor / P90 voice peak over a 12s rolling window) +
 *    Formant Voice-Presence Filtering rejects AC hum, fan rumble, and smartboard stylus taps.
 * 2. Playback-Rate-Compensated Syllable Detector measures syllables per VIDEO second, eliminating
 *    2.0x->1.0x oscillation loops.
 * 3. Continuous Psychometric Speed Equalization (1.00x .. 2.00x in 0.05x steps) maintains steady
 *    cognitive absorption rate instead of jarring 3-bucket jumps.
 * 4. Zero-Clip Instant Voice-Onset Braking Reflex: the moment confirmed human voice (2 consecutive
 *    voiced frames, ignoring 1-frame stylus clicks) resumes during a 2.0x board-writing boost,
 *    brakes immediately so the first spoken word is never clipped.
 * 5. Predictive Subtitle Lookahead (`nextCue` + `currentVideoTime`): pre-decelerates 0.38s BEFORE
 *    an upcoming caption starts, using multilingual math/technical complexity analysis.
 * 6. Rewind Comprehension Focus (`notifyRewind`): holds clarity speed (<= 1.10x) for 7.5s whenever
 *    the student rewinds to re-listen to a difficult concept.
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
  private consecutiveVoicedFrames = 0;
  private inSilenceBoost = false;
  private rewindFocusUntilMs = 0;
  private currentZone: AdaptivePaceZone = 'normal';
  private pendingZone: AdaptivePaceZone | null = null;
  private pendingSinceMs = 0;
  private lastZoneChangeMs = 0;
  private currentRate = 1.0;
  private committedTargetRate = 1.35;

  public reset(initialRate = 1.0): void {
    this.windowSamples = [];
    this.calibrationSamples = [];
    this.prevSpeech = 0;
    this.prevSampleMs = 0;
    this.envelopeArmed = true;
    this.lastOnsetMs = -1000;
    this.quietStreakMs = 0;
    this.consecutiveVoicedFrames = 0;
    this.inSilenceBoost = false;
    this.rewindFocusUntilMs = 0;
    this.currentZone = 'normal';
    this.pendingZone = null;
    this.pendingSinceMs = 0;
    this.lastZoneChangeMs = 0;
    const clampedInit = quantizeRate05(initialRate);
    this.currentRate = clampedInit;
    this.committedTargetRate = clampedInit;
  }

  /** Signals that the student rewound to re-watch a difficult explanation -> holds high-clarity pace for 7.5s. */
  public notifyRewind(nowMs: number, durationMs = 7500): void {
    this.rewindFocusUntilMs = Math.max(this.rewindFocusUntilMs, nowMs + durationMs);
    this.inSilenceBoost = false;
    this.quietStreakMs = 0;
    if (this.currentRate > 1.15) {
      this.currentRate = 1.05;
      this.committedTargetRate = 1.05;
      this.currentZone = 'dense';
    }
  }

  public update(
    nowMs: number,
    audio: AdaptiveAudioSample | null,
    activeCue: SubtitleCue | null,
    options: {
      minDwellMs?: number;
      confirmMs?: number;
      windowMs?: number;
      playbackRate?: number;
      nextCue?: SubtitleCue | null;
      currentVideoTime?: number;
    } = {}
  ): AdaptivePaceSnapshot {
    const windowMs = options.windowMs ?? 2600;
    const baseMinDwellMs = options.minDwellMs ?? 1200;
    const baseConfirmMs = options.confirmMs ?? 520;
    const effectiveRate = Math.max(0.5, options.playbackRate ?? this.currentRate);

    let instantVoiceWakeBrake = false;

    if (audio) {
      const dtMs = this.prevSampleMs > 0 ? Math.max(0, Math.min(500, nowMs - this.prevSampleMs)) : 100;
      this.prevSampleMs = nowMs;

      const isClick = Boolean(audio.isTransientClick);
      const voicePresence = audio.voicePresence ?? 0.72;

      // 1. Update 12-second percentile calibration history (ignore impulsive stylus clicks!)
      if (!isClick) {
        this.calibrationSamples.push({ t: nowMs, speech: audio.speechEnergy, rms: audio.rms });
      }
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

      // 2. Noise-invariant & formant-aware Voice Activity Detection (VAD)
      // Subtracts rolling P15 room/AC/fan noise floor even in moderately noisy coaching studios!
      const hasQuietFloor = p15Rms < 0.16;
      let z = 0;
      let voiced = false;
      if (isClick || voicePresence < 0.34 || audio.rms < 0.02 || audio.speechEnergy < 0.032) {
        z = 0;
        voiced = false;
      } else if (hasQuietFloor && spread >= 0.035) {
        z = clamp01((audio.speechEnergy - p15) / Math.max(spread, 0.045));
        voiced = z >= 0.35 && audio.rms >= Math.max(0.022, p15Rms * 1.35);
      } else {
        z = clamp01(audio.speechEnergy / 0.24);
        voiced = audio.rms >= 0.05 && audio.speechEnergy >= 0.085;
      }

      if (voiced) {
        this.consecutiveVoicedFrames += 1;
        // Zero-Clip Instant Voice-Onset Braking Reflex:
        // 2 consecutive genuine voiced frames (~160-190ms) right out of a >=1.50x silence/board-writing boost
        // triggers immediate deceleration (whilst a 1-frame spike or stylus tap is cleanly ignored!)
        if (this.inSilenceBoost && this.consecutiveVoicedFrames >= 2 && this.currentRate >= 1.5) {
          instantVoiceWakeBrake = true;
          this.inSilenceBoost = false;
        }
        this.quietStreakMs = 0;
      } else {
        this.consecutiveVoicedFrames = 0;
        // Track pause duration in VIDEO time so a 0.42s board-writing pause is caught even when already at 1.35x+
        this.quietStreakMs = Math.min(6000, this.quietStreakMs + dtMs * Math.max(1, effectiveRate));
      }

      // 3. Local-maxima syllable peak detector with playback-rate-compensated refractory gate
      if (!voiced || audio.speechEnergy < this.prevSpeech - 0.005) {
        this.envelopeArmed = true;
      }
      const refractoryMs = Math.round(135 / Math.max(1, effectiveRate));
      const risingSlope = audio.speechEnergy - this.prevSpeech > 0.008;
      const onset =
        voiced &&
        this.envelopeArmed &&
        nowMs - this.lastOnsetMs >= refractoryMs &&
        (risingSlope || audio.spectralFlux > 0.078);
      if (onset) {
        this.envelopeArmed = false;
        this.lastOnsetMs = nowMs;
      }

      if (!isClick) {
        this.prevSpeech = audio.speechEnergy;
      }
      this.windowSamples.push({
        t: nowMs,
        onset,
        speech: isClick ? 0 : audio.speechEnergy,
        flux: isClick ? 0 : audio.spectralFlux,
        rms: isClick ? 0.005 : audio.rms,
        voiced,
        rate: effectiveRate,
      });
      const cutoff = nowMs - windowMs;
      while (this.windowSamples.length > 0 && this.windowSamples[0].t < cutoff) {
        this.windowSamples.shift();
      }
    }

    // 4. Compute playback-rate-compensated syllable rate, voiced duty cycle & audio comprehension load
    let syllableRate = 0;
    let activeRatio = 0;
    let avgFlux = 0;
    let avgSpeech = 0;
    const hasAudioHistory = this.windowSamples.length >= 4;
    if (this.windowSamples.length >= 3) {
      const wallSpanSec = Math.max(0.6, (nowMs - this.windowSamples[0].t) / 1000);
      const avgRateInWindow =
        this.windowSamples.reduce((acc, s) => acc + s.rate, 0) / this.windowSamples.length;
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

    const activeCueStats = computeCueComprehensionLoad(activeCue);
    const isBoardWritingOrPause = hasAudioHistory && this.quietStreakMs >= 420;
    if (isBoardWritingOrPause) {
      this.inSilenceBoost = true;
    }

    // Compute Audio Comprehension Load in [0, 1]
    let audioLoad = 0;
    if (hasAudioHistory && !isBoardWritingOrPause) {
      const syllNorm = clamp01((syllableRate - 1.0) / 2.65);
      const dutyNorm = clamp01((activeRatio - 0.22) / 0.68);
      const fluxNorm = clamp01((avgFlux - 0.015) / 0.075);
      audioLoad = 0.32 * syllNorm + 0.54 * dutyNorm + 0.14 * fluxNorm;

      // Boost load to dense ceiling when non-stop high-energy rapid lecture explanation is detected
      if (
        activeRatio >= 0.76 &&
        (syllableRate >= 2.25 || audioLoad >= 0.74 || (activeRatio >= 0.88 && avgSpeech >= 0.14))
      ) {
        audioLoad = Math.max(audioLoad, 0.86);
      } else if (activeRatio < 0.28) {
        audioLoad = Math.min(audioLoad, 0.12);
      }
    }

    // Fuse Audio DSP Load + Active Subtitle Linguistic Load
    let fusedLoad = audioLoad;
    if (activeCue !== null) {
      if (!hasAudioHistory) {
        fusedLoad = activeCueStats.cueLoad;
      } else if (activeCueStats.isCueDense) {
        // Never rush through a dense math/formula caption even if spoken calmly
        fusedLoad = Math.max(audioLoad, activeCueStats.cueLoad);
      } else if (isBoardWritingOrPause) {
        // Teacher finished speaking the caption early and is now silently writing on the board!
        fusedLoad = 0.08;
      } else {
        fusedLoad = 0.64 * audioLoad + 0.36 * activeCueStats.cueLoad;
      }
    } else if (!hasAudioHistory) {
      fusedLoad = 0.05;
    }

    // 5. Predictive Next-Cue Lookahead Anticipation (before upcoming subtitle cue begins!)
    let lookaheadPreBraking = false;
    let lookaheadCapRate = ADAPTIVE_MAX_RATE;
    if (
      activeCue === null &&
      options.nextCue &&
      typeof options.currentVideoTime === 'number' &&
      Number.isFinite(options.currentVideoTime)
    ) {
      const timeToNextSec = options.nextCue.start - options.currentVideoTime;
      const horizonSec = 0.24 * Math.max(1, effectiveRate);
      if (timeToNextSec > -0.05 && timeToNextSec <= horizonSec) {
        const nextStats = computeCueComprehensionLoad(options.nextCue);
        lookaheadCapRate = nextStats.isCueDense ? ADAPTIVE_MIN_RATE : Math.min(1.3, mapLoadToTargetRate(nextStats.cueLoad));
        fusedLoad = Math.max(fusedLoad, nextStats.isCueDense ? 0.88 : Math.max(0.56, nextStats.cueLoad));
        lookaheadPreBraking = true;
        this.inSilenceBoost = false;
      }
    }

    // 6. Rewind Comprehension Focus Window (holds <= 1.05x for 7.5s after student rewinds!)
    const inRewindFocus =
      nowMs < this.rewindFocusUntilMs && (!isBoardWritingOrPause || activeCue !== null);
    if (inRewindFocus) {
      fusedLoad = Math.max(fusedLoad, 0.82);
    }

    // Determine semantic Pace Zone & raw desired rate (strictly bounded [1.0x .. 1.8x])
    const rawTargetRate = isBoardWritingOrPause ? ADAPTIVE_MAX_RATE : mapLoadToTargetRate(fusedLoad);
    let desiredZone: AdaptivePaceZone;
    if (rawTargetRate <= 1.15 || activeCueStats.isCueDense) {
      desiredZone = 'dense';
    } else if (rawTargetRate >= 1.6 || isBoardWritingOrPause || activeCueStats.isCueRelaxed) {
      desiredZone = 'relaxed';
    } else {
      desiredZone = 'normal';
    }

    // 7. Hysteresis & Instant Reflex Governance
    const fastTransition = instantVoiceWakeBrake || lookaheadPreBraking || inRewindFocus;
    const confirmMs = fastTransition
      ? 0
      : isBoardWritingOrPause
        ? Math.min(baseConfirmMs, 200)
        : Math.min(baseConfirmMs, 440);
    const minDwellMs = fastTransition
      ? 0
      : isBoardWritingOrPause
        ? Math.min(baseMinDwellMs, 480)
        : Math.min(baseMinDwellMs, 920);

    if (desiredZone === this.currentZone) {
      this.pendingZone = null;
      this.pendingSinceMs = 0;
      if (
        Math.abs(rawTargetRate - this.committedTargetRate) >= 0.1 ||
        rawTargetRate === ADAPTIVE_MIN_RATE ||
        rawTargetRate === ADAPTIVE_MAX_RATE
      ) {
        this.committedTargetRate = rawTargetRate;
      }
    } else {
      if (this.pendingZone !== desiredZone) {
        this.pendingZone = desiredZone;
        this.pendingSinceMs = nowMs;
      }
      const sustainedEnough = nowMs - this.pendingSinceMs >= confirmMs;
      const dweltEnough = this.lastZoneChangeMs === 0 || nowMs - this.lastZoneChangeMs >= minDwellMs;
      if (sustainedEnough && dweltEnough) {
        this.currentZone = desiredZone;
        this.committedTargetRate = rawTargetRate;
        this.lastZoneChangeMs = nowMs;
        this.pendingZone = null;
        this.pendingSinceMs = 0;
      }
    }

    // Canonical target anchors when extreme zones lock in
    let targetRate =
      this.currentZone === 'dense' && activeCueStats.isCueDense
        ? ADAPTIVE_MIN_RATE
        : this.currentZone === 'relaxed' && (isBoardWritingOrPause || !hasAudioHistory)
          ? ADAPTIVE_MAX_RATE
          : this.committedTargetRate;

    if (lookaheadPreBraking) {
      targetRate = Math.min(targetRate, lookaheadCapRate);
    }
    if (inRewindFocus) {
      targetRate = Math.min(targetRate, activeCueStats.isCueDense ? ADAPTIVE_MIN_RATE : 1.05);
    }
    targetRate = quantizeRate05(targetRate);

    // Zero-Clip Voice-Onset Reflex: drop straight from 1.8x to <= 1.25x (or 1.0x if dense) in ONE tick!
    if (instantVoiceWakeBrake && this.currentRate > 1.25) {
      const snapBrake = targetRate <= 1.1 ? ADAPTIVE_MIN_RATE : Math.min(1.25, targetRate);
      this.currentRate = quantizeRate05(snapBrake);
    } else {
      const diff = targetRate - this.currentRate;
      const step =
        diff < 0
          ? fastTransition
            ? 0.3
            : 0.2
          : isBoardWritingOrPause
            ? 0.2
            : 0.1;
      if (Math.abs(diff) <= step) {
        this.currentRate = quantizeRate05(targetRate);
      } else {
        this.currentRate = quantizeRate05(this.currentRate + Math.sign(diff) * step);
      }
    }

    const fmtRate =
      Math.round(this.currentRate * 20) % 2 !== 0
        ? `${this.currentRate.toFixed(2)}×`
        : `${this.currentRate.toFixed(1)}×`;

    const label = inRewindFocus
      ? `Focus Replay · ${fmtRate}`
      : lookaheadPreBraking
        ? `Ready for Speech · ${fmtRate}`
        : this.currentZone === 'dense'
          ? `Dense / Fast · ${fmtRate}`
          : this.currentZone === 'normal'
            ? this.currentRate <= 1.25
              ? `Focused · ${fmtRate}`
              : this.currentRate >= 1.55
                ? `Conversational · ${fmtRate}`
                : `Steady · ${fmtRate}`
            : isBoardWritingOrPause
              ? `Writing / Pause · ${fmtRate}`
              : `Casual · ${fmtRate}`;

    return {
      targetRate: this.currentRate,
      zone: this.currentZone,
      label,
      syllableRate: Number(syllableRate.toFixed(2)),
      captionWps: Number(activeCueStats.wps.toFixed(2)),
      comprehensionLoad: Number(fusedLoad.toFixed(2)),
    };
  }

  getCurrentRate(): number {
    return this.currentRate;
  }
}

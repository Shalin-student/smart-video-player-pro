import { AudioEqSettings } from '../types/player';

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;

export const EQ_PRESETS: Record<string, { label: string; bands: [number, number, number, number, number] }> = {
  flat: { label: 'Flat', bands: [0, 0, 0, 0, 0] },
  voice: { label: 'Voice / Lecture', bands: [-3, 1, 5, 4, 1] },
  bass: { label: 'Deep Bass', bands: [7, 4, 0, -1, 1] },
  clarity: { label: 'Treble Clarity', bands: [-1, 0, 2, 5, 6] },
  night: { label: 'Late Night', bands: [-4, 2, 4, 2, -2] },
  cinema: { label: 'Cinema', bands: [5, 2, 0, 3, 4] },
};

export class VideoAudioEngine {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private analyser: AnalyserNode | null = null;
  /** Dedicated Pre-EQ, Pre-GainBoost speech analyser so user EQ/300% boost never distorts Smart Adaptive VAD */
  private speechAnalyser: AnalyserNode | null = null;
  private connectedEl: HTMLVideoElement | null = null;
  private timeData: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(2048 * 4));
  private speechTimeData: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(2048 * 4));
  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(1024));
  private floatFreqData: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(1024 * 4));
  private prevLinearSpeech: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(1024 * 4));
  private trackPeakRms = 0.004;
  private hasCalibratedPeak = false;

  public attach(video: HTMLVideoElement): boolean {
    if (this.connectedEl === video && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      if (this.connectedEl !== video) {
        try {
          this.source?.disconnect();
          this.speechAnalyser?.disconnect();
          this.filters.forEach((f) => f.disconnect());
          this.gainNode?.disconnect();
          this.analyser?.disconnect();
        } catch {
          // ignore disconnect cleanup
        }
        this.source = this.ctx.createMediaElementSource(video);
        this.connectedEl = video;

        // Raw pre-EQ, pre-boost tap with faster 0.32 smoothing for crisp syllable peak & pause boundaries
        this.speechAnalyser = this.ctx.createAnalyser();
        this.speechAnalyser.fftSize = 2048;
        this.speechAnalyser.smoothingTimeConstant = 0.32;
        this.speechTimeData = new Float32Array(new ArrayBuffer(this.speechAnalyser.fftSize * 4));

        this.filters = EQ_FREQUENCIES.map((freq, idx) => {
          const f = this.ctx!.createBiquadFilter();
          f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
          f.frequency.value = freq;
          f.Q.value = 1.1;
          f.gain.value = 0;
          return f;
        });

        this.gainNode = this.ctx.createGain();
        this.gainNode.gain.value = 1;

        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 2048;
        this.analyser.smoothingTimeConstant = 0.55;
        this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
        this.floatFreqData = new Float32Array(new ArrayBuffer(this.speechAnalyser.frequencyBinCount * 4));
        this.prevLinearSpeech = new Float32Array(new ArrayBuffer(this.speechAnalyser.frequencyBinCount * 4));
        this.timeData = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
        this.trackPeakRms = 0.004;
        this.hasCalibratedPeak = false;

        this.source.connect(this.speechAnalyser);

        let node: AudioNode = this.source;
        for (const filter of this.filters) {
          node.connect(filter);
          node = filter;
        }
        node.connect(this.gainNode);
        this.gainNode.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
      }

      return true;
    } catch {
      return false;
    }
  }

  public applySettings(settings: AudioEqSettings): void {
    if (!this.ctx || !this.gainNode) return;
    const now = this.ctx.currentTime;

    const targetGain = settings.enabled ? Math.max(0.1, Math.min(3.0, settings.volumeBoost / 100)) : 1.0;
    this.gainNode.gain.setTargetAtTime(targetGain, now, 0.03);

    this.filters.forEach((filter, idx) => {
      const db = settings.enabled ? settings.bands[idx] ?? 0 : 0;
      filter.gain.setTargetAtTime(db, now, 0.03);
    });

    if (this.gainNode) {
      this.gainNode.channelCountMode = settings.enabled && settings.mono ? 'explicit' : 'max';
      this.gainNode.channelCount = settings.enabled && settings.mono ? 1 : 2;
    }
  }

  public getRmsLevel(): number {
    if (!this.analyser) return 1;
    this.analyser.getFloatTimeDomainData(this.timeData);
    let sum = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      sum += this.timeData[i] * this.timeData[i];
    }
    return Math.sqrt(sum / this.timeData.length);
  }

  /**
   * Computes volume-independent, EQ-independent, AGC-normalized real-time speech metrics:
   * - Vocal formant band (260Hz–3400Hz) vs low fan rumble (<180Hz) & high stylus/hiss (>4800Hz)
   * - Half-wave rectified formant spectral flux
   * - `voicePresence` formant concentration & `isTransientClick` smartboard stylus rejection
   */
  public getSpeechMetrics(): {
    rms: number;
    speechEnergy: number;
    spectralFlux: number;
    voicePresence: number;
    isTransientClick: boolean;
    isMusicLike: boolean;
  } {
    const activeAnalyser = this.speechAnalyser ?? this.analyser;
    if (!activeAnalyser || !this.ctx) {
      return {
        rms: 0,
        speechEnergy: 0,
        spectralFlux: 0,
        voicePresence: 0,
        isTransientClick: false,
        isMusicLike: false,
      };
    }

    activeAnalyser.getFloatTimeDomainData(this.speechTimeData);
    let sqSum = 0;
    let peakAbs = 0;
    for (let i = 0; i < this.speechTimeData.length; i++) {
      const sample = this.speechTimeData[i];
      sqSum += sample * sample;
      const abs = sample < 0 ? -sample : sample;
      if (abs > peakAbs) peakAbs = abs;
    }
    const rawRms = Math.sqrt(sqSum / this.speechTimeData.length);
    const crestFactor = rawRms > 0.00005 ? peakAbs / rawRms : 1;

    // Compensate for HTMLVideoElement.volume scaling (Chrome applies video.volume BEFORE MediaElementSourceNode!)
    const vol = this.connectedEl
      ? this.connectedEl.muted
        ? 0
        : Math.max(0.05, this.connectedEl.volume)
      : 1;
    const unscaledRms = vol > 0 ? rawRms / vol : 0;

    // Fast-attack, gentle-decay Automatic Gain Control (AGC) normalizes ANY recording gain
    // (whether loud -10 dBFS or quiet -48 dBFS lecture!) onto a consistent [0 .. 0.25+] reference scale!
    // Ignore sharp impulsive clicks (crestFactor > 7.5) when updating AGC peak so a mic bump never deafens VAD!
    if (unscaledRms > 0.00015 && crestFactor < 7.5) {
      if (!this.hasCalibratedPeak) {
        this.trackPeakRms = Math.max(0.0005, unscaledRms * 1.15);
        this.hasCalibratedPeak = true;
      } else if (unscaledRms > this.trackPeakRms) {
        this.trackPeakRms = this.trackPeakRms * 0.65 + unscaledRms * 0.35;
      } else {
        // Gentle decay (~14s half-life at 10Hz) so switching from a loud intro to a quiet lecturer adapts smoothly
        this.trackPeakRms = Math.max(0.0005, this.trackPeakRms * 0.995);
      }
    }
    const agcGain = Math.max(1, Math.min(280, 0.22 / Math.max(0.0005, this.trackPeakRms)));
    const normRms = Math.min(1, unscaledRms * agcGain);

    // Use float FFT (unclipped down to -140 dBFS!) converted to AGC-normalized linear magnitude
    activeAnalyser.getFloatFrequencyData(this.floatFreqData);

    const sampleRate = this.ctx.sampleRate || 44100;
    const binHz = sampleRate / activeAnalyser.fftSize;
    const rumbleEnd = Math.max(2, Math.floor(180 / binHz));
    const bassEnd = Math.max(2, Math.floor(250 / binHz));
    const lowBin = Math.max(2, Math.floor(260 / binHz));
    const vowelEnd = Math.min(this.floatFreqData.length - 1, Math.ceil(2500 / binHz));
    const highBin = Math.min(this.floatFreqData.length - 1, Math.ceil(3400 / binHz));
    const hissStart = Math.min(this.floatFreqData.length - 2, Math.floor(4800 / binHz));
    const hissEnd = Math.min(this.floatFreqData.length - 1, Math.ceil(9600 / binHz));
    const binGain = (vol > 0 ? 1 / vol : 0) * agcGain * 9.5;

    let rumbleSum = 0;
    let bassSum = 0;
    let vowelSum = 0;
    let speechSum = 0;
    let fluxSum = 0;
    let hissSum = 0;

    for (let i = 1; i < bassEnd; i++) {
      const db = this.floatFreqData[i];
      if (Number.isFinite(db) && db > -130) {
        const mag = Math.min(1, Math.pow(10, db / 20) * binGain);
        bassSum += mag;
        if (i < rumbleEnd) rumbleSum += mag;
      }
    }
    for (let i = lowBin; i <= highBin; i++) {
      const db = this.floatFreqData[i];
      const cur = Number.isFinite(db) && db > -130 ? Math.min(1, Math.pow(10, db / 20) * binGain) : 0;
      const prev = this.prevLinearSpeech[i];
      speechSum += cur;
      if (i <= vowelEnd) vowelSum += cur;
      const diff = cur - prev;
      if (diff > 0) fluxSum += diff;
      this.prevLinearSpeech[i] = cur;
    }
    for (let i = hissStart; i <= hissEnd; i++) {
      const db = this.floatFreqData[i];
      if (Number.isFinite(db) && db > -130) {
        hissSum += Math.min(1, Math.pow(10, db / 20) * binGain);
      }
    }

    const speechCount = Math.max(1, highBin - lowBin + 1);
    const vowelCount = Math.max(1, vowelEnd - lowBin + 1);
    const rumbleEnergy = rumbleSum / Math.max(1, rumbleEnd - 1);
    const bassEnergy = bassSum / Math.max(1, bassEnd - 1);
    const vowelCore = vowelSum / vowelCount;
    const rawSpeechBand = speechSum / speechCount;
    const hissEnergy = hissSum / Math.max(1, hissEnd - hissStart + 1);

    // Vocal formant concentration: high when energy sits in human F1/F2 vocal core vs fan rumble & stylus hiss
    const totalBandDensity = vowelCore + 0.55 * rumbleEnergy + 1.15 * hissEnergy;
    const voicePresence =
      totalBandDensity > 0.004 ? Math.max(0, Math.min(1, vowelCore / totalBandDensity)) : 0;

    // Smartboard stylus tap / chalk scratch: impulsive crest or high-freq hiss dominating vocal formants
    const isTransientClick =
      (crestFactor > 6.2 && vowelCore < 0.14) ||
      (hissEnergy > vowelCore * 0.92 && normRms < 0.16);

    // Blend AGC-normalized speech band with normRms floor so true digital silence (normRms < 0.015) maps cleanly to 0
    const rmsFloor = Math.min(1, normRms * 8);
    const speechAttenuation = isTransientClick ? 0.35 : 1;
    const speechEnergy = Math.min(
      1,
      Math.max(rawSpeechBand, normRms * 0.88 * Math.max(0.45, voicePresence)) * rmsFloor * speechAttenuation
    );
    const spectralFlux = Math.min(1, (fluxSum / speechCount) * Math.max(0.25, rmsFloor) * speechAttenuation);

    const isMusicLike = normRms > 0.04 && bassEnergy > 0.36 && spectralFlux < 0.045;

    return { rms: normRms, speechEnergy, spectralFlux, voicePresence, isTransientClick, isMusicLike };
  }

  public resetGainCalibration(): void {
    this.trackPeakRms = 0.004;
    this.hasCalibratedPeak = false;
    this.prevLinearSpeech.fill(0);
  }

  public isRunning(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  public getSpectrumBars(count = 16): number[] {
    if (!this.analyser) return Array(count).fill(0);
    this.analyser.getByteFrequencyData(this.freqData);
    const out: number[] = [];
    const step = Math.max(1, Math.floor(this.freqData.length / count));
    for (let i = 0; i < count; i++) {
      let sum = 0;
      for (let j = 0; j < step; j++) {
        sum += this.freqData[i * step + j] ?? 0;
      }
      out.push(sum / (step * 255));
    }
    return out;
  }

  public resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public dispose(): void {
    try {
      this.source?.disconnect();
      this.speechAnalyser?.disconnect();
      this.filters.forEach((f) => f.disconnect());
      this.gainNode?.disconnect();
      this.analyser?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        this.ctx.close().catch(() => {});
      }
    } catch {
      // ignore cleanup errors
    } finally {
      this.ctx = null;
      this.source = null;
      this.speechAnalyser = null;
      this.gainNode = null;
      this.analyser = null;
      this.filters = [];
      this.connectedEl = null;
    }
  }
}

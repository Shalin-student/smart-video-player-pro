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
  private connectedEl: HTMLVideoElement | null = null;
  private timeData: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(2048 * 4));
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
          this.filters.forEach((f) => f.disconnect());
          this.gainNode?.disconnect();
          this.analyser?.disconnect();
        } catch {
          // ignore disconnect cleanup
        }
        this.source = this.ctx.createMediaElementSource(video);
        this.connectedEl = video;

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
        this.floatFreqData = new Float32Array(new ArrayBuffer(this.analyser.frequencyBinCount * 4));
        this.prevLinearSpeech = new Float32Array(new ArrayBuffer(this.analyser.frequencyBinCount * 4));
        this.timeData = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
        this.trackPeakRms = 0.004;
        this.hasCalibratedPeak = false;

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
   * Computes volume-independent, AGC-normalized real-time speech metrics (300Hz–3400Hz),
   * linear spectral flux, and music-vs-speech detection using IEEE-754 float FFT so quiet
   * lectures (even -45 dBFS / low volume slider!) NEVER clip to zero.
   */
  public getSpeechMetrics(): {
    rms: number;
    speechEnergy: number;
    spectralFlux: number;
    isMusicLike: boolean;
  } {
    if (!this.analyser || !this.ctx) {
      return { rms: 0, speechEnergy: 0, spectralFlux: 0, isMusicLike: false };
    }
    const rawRms = this.getRmsLevel();

    // Compensate for HTMLVideoElement.volume scaling (Chrome applies video.volume BEFORE MediaElementSourceNode!)
    const vol = this.connectedEl
      ? this.connectedEl.muted
        ? 0
        : Math.max(0.05, this.connectedEl.volume)
      : 1;
    const unscaledRms = vol > 0 ? rawRms / vol : 0;

    // Fast-attack, gentle-decay Automatic Gain Control (AGC) normalizes ANY recording gain
    // (whether loud -10 dBFS or quiet -48 dBFS lecture!) onto a consistent [0 .. 0.25+] reference scale!
    if (unscaledRms > 0.00015) {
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
    this.analyser.getFloatFrequencyData(this.floatFreqData);

    const sampleRate = this.ctx.sampleRate || 44100;
    const binHz = sampleRate / this.analyser.fftSize;
    const lowBin = Math.max(1, Math.floor(300 / binHz));
    const highBin = Math.min(this.floatFreqData.length - 1, Math.ceil(3400 / binHz));
    const bassEnd = Math.max(1, Math.floor(240 / binHz));
    const binGain = (vol > 0 ? 1 / vol : 0) * agcGain * 9.5;

    let speechSum = 0;
    let fluxSum = 0;
    let bassSum = 0;
    for (let i = 1; i < bassEnd; i++) {
      const db = this.floatFreqData[i];
      if (Number.isFinite(db) && db > -130) {
        bassSum += Math.min(1, Math.pow(10, db / 20) * binGain);
      }
    }
    for (let i = lowBin; i <= highBin; i++) {
      const db = this.floatFreqData[i];
      const cur = Number.isFinite(db) && db > -130 ? Math.min(1, Math.pow(10, db / 20) * binGain) : 0;
      const prev = this.prevLinearSpeech[i];
      speechSum += cur;
      const diff = cur - prev;
      if (diff > 0) fluxSum += diff;
      this.prevLinearSpeech[i] = cur;
    }

    const speechCount = Math.max(1, highBin - lowBin + 1);
    const rawSpeechBand = speechSum / speechCount;
    // Blend AGC-normalized speech band with normRms floor so true digital silence (normRms < 0.015) maps cleanly to 0
    const rmsFloor = Math.min(1, normRms * 8);
    const speechEnergy = Math.min(1, Math.max(rawSpeechBand, normRms * 0.95) * rmsFloor);
    const spectralFlux = Math.min(1, (fluxSum / speechCount) * Math.max(0.25, rmsFloor));
    const bassEnergy = bassSum / Math.max(1, bassEnd - 1);

    const isMusicLike = normRms > 0.04 && bassEnergy > 0.36 && spectralFlux < 0.045;

    return { rms: normRms, speechEnergy, spectralFlux, isMusicLike };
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
      this.gainNode = null;
      this.analyser = null;
      this.filters = [];
      this.connectedEl = null;
    }
  }
}

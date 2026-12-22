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
  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(64));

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
        this.analyser.fftSize = 128;
        this.analyser.smoothingTimeConstant = 0.78;
        this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
        this.timeData = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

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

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

interface Chain {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  filters: BiquadFilterNode[];
  gain: GainNode;
  analyser: AnalyserNode;
}

/** Equalizer, volume boost and mono mix: video → five filters → gain → what the bars show → loudspeaker. */
export class VideoAudioEngine {
  private chain: Chain | null = null;
  private video: HTMLVideoElement | null = null;
  private levels = new Uint8Array(0);

  /** Leads the sound of this video through the engine. A browser allows that only once for each video element. */
  public attach(video: HTMLVideoElement): boolean {
    if (this.video !== video) {
      try {
        const ctx = this.chain?.ctx ?? new AudioContext();
        this.disconnect();
        const source = ctx.createMediaElementSource(video);
        const filters = EQ_FREQUENCIES.map((frequency, i) => {
          const filter = ctx.createBiquadFilter();
          filter.type = i === 0 ? 'lowshelf' : i === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
          filter.frequency.value = frequency;
          filter.Q.value = 1.1;
          filter.gain.value = 0;
          return filter;
        });
        const gain = ctx.createGain();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.55;
        this.levels = new Uint8Array(analyser.frequencyBinCount);
        [...filters, gain, analyser, ctx.destination].reduce<AudioNode>((from, to) => from.connect(to), source);
        this.chain = { ctx, source, filters, gain, analyser };
        this.video = video;
      } catch {
        return false;
      }
    }
    this.resume();
    return true;
  }

  public applySettings(settings: AudioEqSettings): void {
    if (!this.chain) return;
    const { ctx, filters, gain } = this.chain;
    const boost = settings.enabled ? Math.max(0.1, Math.min(3, settings.volumeBoost / 100)) : 1;
    gain.gain.setTargetAtTime(boost, ctx.currentTime, 0.03);
    filters.forEach((filter, i) => filter.gain.setTargetAtTime(settings.enabled ? (settings.bands[i] ?? 0) : 0, ctx.currentTime, 0.03));
    const mono = settings.enabled && settings.mono;
    gain.channelCountMode = mono ? 'explicit' : 'max';
    gain.channelCount = mono ? 1 : 2;
  }

  /** How loud the sound is from low to high, each 0 to 1. */
  public getSpectrumBars(count = 16): number[] {
    if (!this.chain) return Array<number>(count).fill(0);
    this.chain.analyser.getByteFrequencyData(this.levels);
    const step = Math.max(1, Math.floor(this.levels.length / count));
    return Array.from(
      { length: count },
      (_, i) => this.levels.subarray(i * step, (i + 1) * step).reduce((sum, level) => sum + level, 0) / (step * 255)
    );
  }

  public resume(): void {
    if (this.chain?.ctx.state === 'suspended') void this.chain.ctx.resume().catch(() => undefined);
  }

  public dispose(): void {
    const ctx = this.chain?.ctx;
    this.disconnect();
    void ctx?.close().catch(() => undefined);
  }

  private disconnect(): void {
    if (this.chain) for (const node of [this.chain.source, ...this.chain.filters, this.chain.gain, this.chain.analyser]) node.disconnect();
    this.chain = null;
    this.video = null;
  }
}

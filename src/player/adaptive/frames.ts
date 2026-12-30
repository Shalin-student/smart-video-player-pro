/** The lecture's sound is measured 100 times per second of video. */
export const FRAMES_PER_SEC = 100;

/** Second-order filter. */
class Biquad {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  private constructor(
    private readonly b0: number,
    private readonly b1: number,
    private readonly b2: number,
    private readonly a1: number,
    private readonly a2: number
  ) {}

  static make(kind: 'low' | 'high', freq: number, sampleRate: number): Biquad {
    const w = (2 * Math.PI * Math.min(freq, sampleRate * 0.45)) / sampleRate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / Math.SQRT2;
    const a0 = 1 + alpha;
    const edge = kind === 'low' ? 1 - cos : 1 + cos;
    const b1 = kind === 'low' ? edge : -edge;
    return new Biquad(edge / 2 / a0, b1 / a0, edge / 2 / a0, (-2 * cos) / a0, (1 - alpha) / a0);
  }

  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/**
 * Turns samples into two loudness curves:
 * - `voice`: 250-1500 Hz, where a human voice is strongest
 * - `hiss`: above 3500 Hz, where marker taps, chalk and paper are strongest
 */
export class FrameMeter {
  private readonly voiceHigh: Biquad;
  private readonly voiceLow: Biquad;
  private readonly hissHigh: Biquad;
  private readonly hasHiss: boolean;
  private sumVoice = 0;
  private sumHiss = 0;
  private count = 0;
  private frame = 0;
  private edge: number;

  constructor(
    private readonly sampleRate: number,
    private readonly emit: (voice: number, hiss: number) => void
  ) {
    this.edge = Math.round(sampleRate / FRAMES_PER_SEC);
    this.voiceHigh = Biquad.make('high', 250, sampleRate);
    this.voiceLow = Biquad.make('low', 1500, sampleRate);
    this.hissHigh = Biquad.make('high', 3500, sampleRate);
    this.hasHiss = sampleRate >= 11_000;
  }

  push(samples: Float32Array, length = samples.length): void {
    for (let i = 0; i < length; i++) {
      const x = samples[i];
      const v = this.voiceLow.run(this.voiceHigh.run(x));
      this.sumVoice += v * v;
      if (this.hasHiss) {
        const h = this.hissHigh.run(x);
        this.sumHiss += h * h;
      }
      if (++this.count === this.edge) {
        this.emit(Math.sqrt(this.sumVoice / this.count), Math.sqrt(this.sumHiss / this.count));
        // Frame borders follow the real time, so sample rates like 22050 Hz never drift
        this.frame += 1;
        this.edge = Math.round(((this.frame + 1) * this.sampleRate) / FRAMES_PER_SEC) - Math.round((this.frame * this.sampleRate) / FRAMES_PER_SEC);
        this.count = 0;
        this.sumVoice = 0;
        this.sumHiss = 0;
      }
    }
  }
}

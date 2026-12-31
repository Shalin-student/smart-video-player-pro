/** Too short to say anything about the real speed. */
const SHORT_SEC = 2;
/** After this long, a good result is certain and the measurement starts again. */
const LONG_SEC = 8;
/** Without news for this long (sleeping laptop, busy page) nothing can be said about the time between. */
const GAP_SEC = 1.5;
/** Where a change of the speed costs a moment (see `isApple`), the time right after it says nothing. */
const SETTLE_SEC = 1.2;

/**
 * Measures how fast the video really runs: the time in the video against the time on the clock.
 * What the player answers when it is asked for its speed can be wrong, this cannot.
 */
export class SpeedWatch {
  private last: { time: number; at: number; wanted: number } | null = null;
  private moved = 0;
  private expected = 0;
  private seconds = 0;
  private from = 0;

  /** `result` gets the real speed, or null when the video runs as it should. */
  constructor(
    private readonly result: (real: number | null) => void,
    private readonly hasToSettle = false
  ) {}

  /** Paused, loading or jumped: measure from the beginning. */
  restart(): void {
    this.last = null;
    this.moved = 0;
    this.expected = 0;
    this.seconds = 0;
  }

  /** Call this a few times per second while the video plays. */
  sample(time: number, atMs: number, wanted: number): void {
    const at = atMs / 1000;
    if (this.hasToSettle && this.last?.wanted !== wanted) {
      this.restart();
      this.from = at + SETTLE_SEC;
    }
    const { last } = this;
    if (last && (time < last.time || at - last.at > GAP_SEC)) this.restart();
    if (last && this.last) {
      const passed = at - last.at;
      this.moved += time - last.time;
      this.expected += (passed * (last.wanted + wanted)) / 2;
      this.seconds += passed;
    }
    this.last = { time, at, wanted };
    if (at < this.from) {
      this.moved = this.expected = this.seconds = 0;
      return;
    }
    if (this.seconds < SHORT_SEC) return;
    const wrong = Math.abs(this.moved - this.expected) > 0.12 * this.expected + 0.35;
    if (!wrong && this.seconds < LONG_SEC) return;
    const real = Math.round((this.moved / this.seconds) * 20) / 20;
    this.restart();
    this.last = { time, at, wanted };
    this.result(wrong ? real : null);
  }
}

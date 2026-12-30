export interface WatchProgress {
  videoId: string;
  position: number;
  duration: number;
  /** Seconds really watched since the last report. */
  watched: number;
  /** Mean speed during those seconds. */
  speed: number;
}

/** While a lecture plays, progress is reported this often. Pausing, jumping and leaving report at once. */
export const REPORT_EVERY_MS = 5000;
/** A longer gap between two ticks means that the computer was asleep, not that someone studied. */
const MAX_GAP_MS = 3000;

/** Collects the watched seconds of the open lecture, so the library is not changed on every tick. */
export class WatchRecorder {
  private videoId: string | null = null;
  private position = 0;
  private duration = 0;
  private watchedMs = 0;
  private speedSum = 0;
  private lastTick: number | null = null;
  private lastReport = 0;
  private changed = false;

  constructor(
    private readonly report: (progress: WatchProgress) => void,
    private readonly now: () => number = () => performance.now()
  ) {}

  /** Another lecture is open. The old one is reported first. */
  open(videoId: string | null): void {
    this.flush();
    this.videoId = videoId;
    this.position = 0;
    this.duration = 0;
    this.lastTick = null;
    this.lastReport = this.now();
  }

  tick(position: number, duration: number, speed: number, playing: boolean): void {
    if (this.videoId === null) return;
    const now = this.now();
    if (position !== this.position || duration !== this.duration) this.changed = true;
    this.position = position;
    this.duration = duration;
    if (playing) {
      if (this.lastTick !== null) {
        const gap = Math.min(MAX_GAP_MS, now - this.lastTick);
        this.watchedMs += gap;
        this.speedSum += gap * speed;
      }
      this.lastTick = now;
    } else {
      this.lastTick = null;
    }
    if (now - this.lastReport >= REPORT_EVERY_MS) this.flush();
  }

  flush(): void {
    const { videoId, position, duration, watchedMs } = this;
    if (videoId === null || (!this.changed && watchedMs === 0)) return;
    const speed = watchedMs > 0 ? this.speedSum / watchedMs : 1;
    this.watchedMs = 0;
    this.speedSum = 0;
    this.changed = false;
    this.lastReport = this.now();
    this.report({ videoId, position, duration, watched: watchedMs / 1000, speed });
  }
}

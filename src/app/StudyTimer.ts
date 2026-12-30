import { useSyncExternalStore } from 'react';

export interface TimerSnapshot {
  durationMin: number;
  remainingSec: number;
  running: boolean;
  /** Off: only a short message at the end, the video goes on. */
  pauseOnEnd: boolean;
  /** Minutes of the session that just ended, while its break message is open. */
  breakMinutes: number | null;
}

/** Focus / sleep timer. It follows the real clock, so a sleeping tab or a busy page cannot make it late. */
export class StudyTimer {
  private snapshot: TimerSnapshot = { durationMin: 25, remainingSec: 25 * 60, running: false, pauseOnEnd: true, breakMinutes: null };
  private endsAt = 0;
  private ticker = 0;
  private readonly listeners = new Set<() => void>();

  /** `onEnd` pauses the video, or only says that the time is over when the student chose that. */
  constructor(private readonly onEnd: (minutes: number, pause: boolean) => void) {}

  get = (): TimerSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  toggle = (): void => {
    const { running, remainingSec, durationMin } = this.snapshot;
    if (running) {
      this.stop();
      this.set({ running: false });
    } else this.start(remainingSec > 0 ? remainingSec : durationMin * 60);
  };

  reset = (): void => {
    this.stop();
    this.set({ running: false, remainingSec: this.snapshot.durationMin * 60 });
  };

  setMinutes = (minutes: number): void => {
    this.stop();
    this.set({ durationMin: minutes, remainingSec: minutes * 60, running: false });
  };

  setPauseOnEnd = (pauseOnEnd: boolean): void => this.set({ pauseOnEnd });

  closeBreak = (): void => {
    this.set({ breakMinutes: null });
    this.reset();
  };

  extend = (minutes: number): void => {
    this.set({ breakMinutes: null, durationMin: minutes });
    this.start(minutes * 60);
  };

  private start(seconds: number): void {
    this.stop();
    this.endsAt = Date.now() + seconds * 1000;
    this.set({ running: true, remainingSec: seconds });
    this.ticker = window.setInterval(() => this.tick(), 250);
  }

  private stop(): void {
    window.clearInterval(this.ticker);
  }

  private tick(): void {
    const left = Math.max(0, Math.ceil((this.endsAt - Date.now()) / 1000));
    if (left > 0) {
      this.set({ remainingSec: left });
      return;
    }
    this.stop();
    const { durationMin, pauseOnEnd } = this.snapshot;
    this.onEnd(durationMin, pauseOnEnd);
    this.set({ running: false, remainingSec: pauseOnEnd ? 0 : durationMin * 60, breakMinutes: pauseOnEnd ? durationMin : null });
  }

  private set(patch: Partial<TimerSnapshot>): void {
    const keys = Object.keys(patch) as (keyof TimerSnapshot)[];
    if (keys.every((key) => this.snapshot[key] === patch[key])) return;
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }
}

/** Reads one value of the timer. The component renders again only when that value changes. */
export function useTimer<T>(timer: StudyTimer, pick: (timer: TimerSnapshot) => T): T {
  return useSyncExternalStore(timer.subscribe, () => pick(timer.get()));
}

import { useSyncExternalStore } from 'react';
import { SHORT_PAUSE_MS } from './xp';

export const MONK_MINUTES = [25, 50, 90] as const;
/** So long somebody may look at something else. */
const AWAY_MS = 10_000;
/** Breaking a session that has just begun costs nothing. */
const BEGUN_SEC = 60;

export interface MonkSnapshot {
  on: boolean;
  minutes: number;
  /** Honest seconds of the session that runs. */
  done: number;
}

export type MonkEnd = 'pure' | 'away' | 'pause' | 'stopped';

/**
 * Monk Mode: one session of pure focus after the other, until it is switched off. Leaving the lecture, or a long pause,
 * breaks a session. Only a pure one is worth double. While it runs, the app is silent.
 */
export class MonkMode {
  private snapshot: MonkSnapshot = { on: false, minutes: MONK_MINUTES[0], done: 0 };
  private awaySince: number | null = null;
  private pausedSince: number | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly onEnd: (minutes: number, how: MonkEnd) => void,
    private readonly now: () => number = () => performance.now()
  ) {}

  get = (): MonkSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  start = (minutes = this.snapshot.minutes): void => {
    this.awaySince = null;
    this.pausedSince = this.now();
    this.set({ on: true, minutes, done: 0 });
  };
  stop = (): void => {
    if (!this.snapshot.on) return;
    this.close('stopped');
    this.set({ on: false });
  };

  /** Some more seconds of honest study. */
  add(seconds: number): void {
    if (!this.snapshot.on || seconds <= 0) return;
    const done = this.snapshot.done + seconds;
    const all = this.snapshot.minutes * 60;
    if (done < all) this.set({ done });
    else {
      this.set({ done: done - all });
      this.onEnd(this.snapshot.minutes, 'pure');
    }
  }

  /** The student looks at another program, tab or page of the app, or is back. */
  setAway(isAway: boolean): void {
    if (isAway) this.awaySince ??= this.now();
    else {
      if (this.awaySince !== null && this.now() - this.awaySince > AWAY_MS) this.close('away');
      this.awaySince = null;
    }
  }
  setPlaying(isPlaying: boolean): void {
    if (!isPlaying) this.pausedSince ??= this.now();
    else {
      if (this.pausedSince !== null && this.now() - this.pausedSince > SHORT_PAUSE_MS) this.close('pause');
      this.pausedSince = null;
    }
  }

  private close(how: MonkEnd): void {
    const { on, done, minutes } = this.snapshot;
    if (!on) return;
    this.set({ done: 0 });
    if (done >= BEGUN_SEC) this.onEnd(minutes, how);
  }
  private set(patch: Partial<MonkSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }
}

/** Reads one value. The component renders again only when that value changes. */
export function useMonk<T>(monk: MonkMode, pick: (monk: MonkSnapshot) => T): T {
  return useSyncExternalStore(monk.subscribe, () => pick(monk.get()));
}

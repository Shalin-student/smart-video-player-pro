import { useRef, useSyncExternalStore } from 'react';

/**
 * Time of the running video. It changes several times per second, so it lives outside of React:
 * only the few parts that show it are updated, never the whole app.
 */
export class PlaybackClock {
  time = 0;
  duration = 0;
  buffered = 0;
  private readonly listeners = new Set<() => void>();

  set(next: { time?: number; duration?: number; buffered?: number }): void {
    const time = next.time ?? this.time;
    const duration = next.duration ?? this.duration;
    const buffered = next.buffered ?? this.buffered;
    if (time === this.time && duration === this.duration && buffered === this.buffered) return;
    this.time = time;
    this.duration = duration;
    this.buffered = buffered;
    this.listeners.forEach((listener) => listener());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}

/**
 * `pick` must return a number, text or the same object: the component renders only when it changes.
 * With `asleep`, the last value stays: what nobody can see needs no update.
 */
export function useClock<T>(clock: PlaybackClock, pick: (clock: PlaybackClock) => T, asleep = false): T {
  const last = useRef<{ value: T } | null>(null);
  const value = useSyncExternalStore(clock.subscribe, () => (asleep && last.current ? last.current.value : pick(clock)));
  last.current = { value };
  return value;
}

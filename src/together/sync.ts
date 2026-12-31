import type { PlayState } from './wire';

/** Where the lecture of the room is now. `now` is on the clock of the host. */
export const positionAt = ({ playing, position, at, rate }: PlayState, now: number): number =>
  playing ? position + (Math.max(0, now - at) / 1000) * rate : position;

/**
 * How exactly a player can be led. `fine`: a very small change of its speed is possible, and nobody hears it.
 * `jumps`: it stands still for a moment whenever its speed changes, so it only jumps (Safari).
 * `rough`: it knows a few speeds, and tells its time only roughly (YouTube).
 */
export type Reins = 'fine' | 'jumps' | 'rough';

/** Beyond `far` seconds, the player jumps, but not again before `pause` milliseconds. */
const JUMPS: Record<Reins, { far: number; pause: number }> = {
  fine: { far: 1.2, pause: 1500 },
  jumps: { far: 0.25, pause: 4000 },
  rough: { far: 0.7, pause: 5000 },
};
const START_S = 0.03;
const STOP_S = 0.01;
const CATCH_UP_S = 2.5;
const MOST_NUDGE = 0.06;

export interface Correction {
  /** The player should jump to the right second. */
  isJump: boolean;
  /** The speed is multiplied by this. */
  nudge: number;
}

/**
 * What a guest does about the difference to the host. `drift` is in seconds, positive when the guest is ahead.
 * `last` is the nudge of the last time: it goes on until the difference is really gone, so the speed does not flicker.
 */
export function correct(drift: number, last: number, reins: Reins, sinceJump: number): Correction {
  const far = Math.abs(drift);
  if (far > JUMPS[reins].far) return { isJump: sinceJump > JUMPS[reins].pause, nudge: 1 };
  if (reins !== 'fine' || far < (last === 1 ? START_S : STOP_S)) return { isJump: false, nudge: 1 };
  const nudge = Math.max(0.01, Math.min(MOST_NUDGE, far / CATCH_UP_S));
  return { isJump: false, nudge: 1 - (Math.sign(drift) * Math.round(nudge * 100)) / 100 };
}

const SAMPLES = 14;
const OLD_MS = 45_000;

/** Two devices have two clocks. This finds out what the clock of the host says now. */
export class HostClock {
  private samples: { at: number; trip: number; ahead: number }[] = [];

  /** A ping left at `sent`, the host answered with its time `host`, and the answer came back at `received`. */
  add(sent: number, host: number, received: number): void {
    const trip = received - sent;
    if (trip < 0 || trip > 8000) return;
    this.samples = [...this.samples, { at: received, trip, ahead: host - (sent + received) / 2 }]
      .filter(({ at }) => received - at < OLD_MS)
      .slice(-SAMPLES);
  }
  get isKnown(): boolean {
    return this.samples.length > 0;
  }
  /** The quickest answer knows it best: slow ones waited somewhere on their way. */
  private get best() {
    return this.samples.reduce((best, sample) => (sample.trip < best.trip ? sample : best));
  }
  get trip(): number {
    return this.isKnown ? this.best.trip : 0;
  }
  at(own: number): number {
    return this.isKnown ? own + this.best.ahead : own;
  }
  forget(): void {
    this.samples = [];
  }
}

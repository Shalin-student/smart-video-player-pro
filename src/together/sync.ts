import type { PlayState } from './wire';

/** Where the lecture of the room is now. `now` is on the clock of the host. */
export const positionAt = ({ playing, position, at, rate }: PlayState, now: number): number =>
  playing ? position + (Math.max(0, now - at) / 1000) * rate : position;

/** Beyond this, the player jumps. Below it, it only runs a bit slower or faster, which nobody hears. */
const JUMP_S = 1.2;
const JUMP_ROUGH_S = 0.7;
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
export function correct(drift: number, last: number, canNudge: boolean, sinceJump: number): Correction {
  const far = Math.abs(drift);
  if (far > (canNudge ? JUMP_S : JUMP_ROUGH_S)) return { isJump: sinceJump > (canNudge ? 1500 : 5000), nudge: 1 };
  if (!canNudge || far < (last === 1 ? START_S : STOP_S)) return { isJump: false, nudge: 1 };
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

import type { Spot } from './layout';
import type { Journey } from './journey';
import type { Cluster, Star } from './sky';
import { Pose, SECONDS, Stance } from './taara';

/** She sits a moment longer, so that everybody sees her first. */
const BEAT_MS = 850;
const HOP_MS = SECONDS.hop * 1000;
const SIT_DOWN_MS = SECONDS.settle * 1000;
/** Two jumps for joy at the end of a playlist. */
const JOY_MS = SECONDS.victory * 2 * 1000;
const EASY_MS = 430;
/** A long way takes no longer than this. */
const LONGEST_RUN_MS = 7000;
/** Time to get faster, and to slow down again. */
const START_MS = 320;
const CONFETTI_S = 2.8;
/** How long the words stand over her. */
const WORDS_MS = 4200;

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** How tall Taara is on the screen, in pixels. From far away she stays large enough to be seen. */
export const tallAt = (zoom: number) => Math.max(48, 74 * zoom);

/** Where she can sit on a star, measured from its middle. */
export const seatOf = ({ state, radius }: Star) => radius * (state === 'dim' ? 0.86 : state === 'going' ? 1.62 : 0.98);

/** Taara lives on the way of the playlist. She sits on her star, or she runs over the lectures that were finished since the last time. */
export class Traveller {
  /** Only time that was really seen counts. So nothing is missed while the page is hidden. */
  private clock = 0;
  private isSaid = false;
  private readonly stepMs: number;
  private readonly runMs: number;

  constructor(
    public cluster: Cluster,
    readonly journey: Journey,
    /** She sits on her new star. */
    private readonly onArrive: () => void
  ) {
    const steps = journey.path.length - 1;
    this.stepMs = steps > 0 ? Math.min(EASY_MS, LONGEST_RUN_MS / steps) : 0;
    this.runMs = steps > 0 ? steps * this.stepMs + START_MS : 0;
  }

  get isResting(): boolean {
    return this.journey.path.length < 2 && !this.journey.isWon;
  }
  get isBusy(): boolean {
    return this.clock < this.end;
  }
  /** When she is there. At the end of a playlist she gets up also without a way. */
  private get arrival(): number {
    return this.isResting ? 0 : BEAT_MS + HOP_MS + this.runMs;
  }
  /** When she sits again. */
  private get end(): number {
    return this.isResting ? 0 : this.arrival + (this.journey.isWon ? JOY_MS : 0) + SIT_DOWN_MS;
  }
  /** She sits there, or she is on her way to it. */
  get home(): Star {
    return this.starAt(this.journey.path.length - 1);
  }
  private starAt(step: number): Star {
    return this.cluster.stars[this.journey.path[step]];
  }

  tick(ms: number): void {
    this.clock += ms;
    if (this.isSaid || this.clock < this.end) return;
    this.isSaid = true;
    this.onArrive();
  }
  /** Straight to the end, for students who do not want things to move. */
  finish(): void {
    this.clock = this.end + WORDS_MS;
    this.tick(0);
  }

  /** How many stars of her way are behind her, with a part of the next one. */
  private stepsAt(clock: number): number {
    const steps = this.journey.path.length - 1;
    if (steps < 1) return 0;
    const t = Math.max(0, Math.min(this.runMs, clock - BEAT_MS - HOP_MS));
    // Even speed, with a soft start and a soft end
    const speed = 1 / this.stepMs;
    const last = this.runMs - START_MS;
    if (t < START_MS) return (speed * t * t) / (2 * START_MS);
    if (t < last) return speed * (t - START_MS / 2);
    return steps - (speed * (this.runMs - t) ** 2) / (2 * START_MS);
  }

  private placeOn(steps: number): Spot & { dx: number } {
    const k = Math.min(Math.floor(steps), this.journey.path.length - 2);
    const a = this.starAt(k);
    const b = this.starAt(k + 1);
    const part = steps - k;
    const x = a.x + (b.x - a.x) * part;
    const y = a.y + (b.y - a.y) * part;
    // Over every star she runs up and down again
    const bump = (star: Star) => seatOf(star) * Math.exp(-(((star.x - x) ** 2 + (star.y - y) ** 2) / (star.radius * 1.15) ** 2));
    return { x, y: y - 3.5 - Math.max(bump(a), bump(b)), dx: b.x - a.x };
  }

  /** Where she is now, and what she does. */
  get now(): Spot & { stance: Stance } {
    const { clock, journey } = this;
    const on = (star: Star, pose: Pose, since = 0, isFromStanding = false) => ({
      x: star.x,
      y: star.y - seatOf(star),
      stance: { pose, time: (clock - since) / 1000, clock: clock / 1000, facing: this.facing, isFromStanding },
    });
    if (clock >= this.end) return on(this.home, 'sit');
    if (clock < BEAT_MS) return on(this.starAt(0), 'sit');
    if (clock < BEAT_MS + HOP_MS) return on(this.starAt(0), 'hop', BEAT_MS);
    if (clock < this.arrival) {
      const { x, y, dx } = this.placeOn(this.stepsAt(clock));
      const facing = Math.abs(dx) < 6 ? this.facing : dx > 0 ? 1 : -1;
      return { x, y, stance: { pose: 'run', time: (clock - BEAT_MS - HOP_MS) / 1000, clock: clock / 1000, facing } };
    }
    if (!journey.isWon) return on(this.home, 'settle', this.arrival);
    const joy = clock - this.arrival;
    if (joy < JOY_MS) return on(this.home, 'victory', this.arrival + (joy < JOY_MS / 2 ? 0 : JOY_MS / 2));
    return on(this.home, 'settle', this.arrival + JOY_MS, true);
  }
  /** She looks to where she goes. At the end she looks back at the way that she has come. */
  private get facing(): 1 | -1 {
    const { path } = this.journey;
    if (path.length < 2) return this.home.x > this.cluster.x ? -1 : 1;
    if (this.clock < this.arrival) return this.starAt(1).x >= this.starAt(0).x ? 1 : -1;
    return this.starAt(path.length - 2).x > this.home.x ? 1 : -1;
  }

  /** How bright a lecture on her way is already, from 0 to 1. Null for all others. */
  lightOf(index: number, ms = 350): number | null {
    if (this.isResting || !this.journey.fresh.includes(index)) return null;
    const at = this.journey.path.indexOf(index);
    // The star where she sat is lit by her hop, the others by her boots
    if (at === 0) return clamp((this.clock - BEAT_MS - HOP_MS / 2) / ms);
    const since = (this.stepsAt(this.clock) - at) * this.stepMs + Math.max(0, this.clock - this.arrival);
    return clamp(since / ms);
  }
  /** How far the flash of a star is that she has just lit. */
  flashOf = (index: number): number | null => this.lightOf(index, 1000);
  /** How much of the line behind a lecture is lit already. Null when she does not change it. */
  lineOf(index: number): number | null {
    if (this.isResting || this.clock >= this.arrival) return null;
    const { path, fresh } = this.journey;
    if (!fresh.includes(index) && !fresh.includes(index + 1)) return null;
    const [a, b] = [path.indexOf(index), path.indexOf(index + 1)];
    if (a < 0 || b < 0) return null;
    const passed = clamp(this.stepsAt(this.clock) - Math.min(a, b));
    return b > a || passed >= 1 ? passed : 0;
  }

  /** The sparks behind her: where she was a moment ago. */
  get sparks(): (Spot & { age: number })[] {
    if (this.runMs === 0 || this.clock < BEAT_MS + HOP_MS || this.clock > this.arrival + 500) return [];
    const sparks = [];
    for (let i = 1; i <= 13; i++) {
      const then = this.clock - i * 42;
      if (then < BEAT_MS + HOP_MS || then > this.arrival) continue;
      const { x, y } = this.placeOn(this.stepsAt(then));
      const drift = Math.sin(i * 2.4 + Math.floor(then / 42)) * (3 + i * 0.7);
      sparks.push({ x: x + drift * 0.5, y: y - 5 + drift, age: i / 13 });
    }
    return sparks;
  }

  /** Paper that flies around her when the playlist is finished. */
  get confetti(): (Spot & { turn: number; color: number; age: number })[] {
    const since = (this.clock - this.arrival) / 1000;
    if (!this.journey.isWon || since < 0 || since > CONFETTI_S) return [];
    return Array.from({ length: 34 }, (_, i) => {
      const angle = -Math.PI / 2 + (((i * 0.618) % 1) - 0.5) * 2.7;
      const speed = 70 + ((i * 37) % 90);
      const drag = 1 - Math.exp(-2.1 * since);
      return {
        x: this.home.x + (Math.cos(angle) * speed * drag) / 1.5,
        y: this.home.y - 40 + (Math.sin(angle) * speed * drag) / 1.5 + 24 * since * since,
        turn: i + since * (3 + (i % 5)),
        color: i % 5,
        age: since / CONFETTI_S,
      };
    });
  }

  /** What stands over her after a run. */
  get words(): string | null {
    const since = this.clock - this.arrival;
    const count = this.journey.fresh.length;
    if (this.isResting || since < 0 || since > WORDS_MS || count === 0) return null;
    return this.journey.isWon ? 'Playlist finished!' : count === 1 ? 'One more star!' : `${count} new stars!`;
  }
}

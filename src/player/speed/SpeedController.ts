/** What decides the speed right now. The first one that applies wins. */
export type SpeedMode = 'recording' | 'room' | 'hold' | 'adaptive' | 'manual';

export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
export const HOLD_SPEED = 2;

interface SpeedInputs {
  /** The speed the student picked. Nothing else ever changes it. */
  manual: number;
  adaptiveOn: boolean;
  /** Speed wanted by Smart Adaptive, or null while it has no plan for this moment. */
  adaptiveRate: number | null;
  hold: boolean;
  recording: boolean;
  /** The speed of the friend who leads, while several students watch together. */
  room: number | null;
}

export interface SpeedSnapshot {
  mode: SpeedMode;
  rate: number;
  manual: number;
  adaptiveOn: boolean;
  /** Something in the browser holds the video at this speed instead. Null: the video runs as it should. */
  heldAt: number | null;
}

/** A player whose speed can be set: a <video> element or the YouTube player. */
export interface SpeedTarget {
  /** Speed the player really has, or null while it is not ready. */
  read(): number | null;
  write(rate: number): void;
  /** The last try when the video runs at another speed than it says. */
  force?(rate: number): void;
  /** Nearest speed this player can do. */
  fit(rate: number): number;
}

export function cleanSpeed(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(MIN_SPEED, Math.min(MAX_SPEED, Math.round(rate * 100) / 100));
}

export function decideSpeed(s: SpeedInputs): { mode: SpeedMode; rate: number } {
  if (s.recording) return { mode: 'recording', rate: 1 };
  if (s.room !== null) return { mode: 'room', rate: s.room };
  if (s.hold) return { mode: 'hold', rate: HOLD_SPEED };
  if (s.adaptiveOn && s.adaptiveRate !== null) return { mode: 'adaptive', rate: s.adaptiveRate };
  return { mode: 'manual', rate: s.manual };
}

const FIGHT_WINDOW_MS = 2000;
const FIGHT_LIMIT = 6;
/** So many measurements in a row must be wrong before the student hears about it. */
const MISS_LIMIT = 2;

/**
 * The only place in the app that sets the speed of a video.
 *
 * Everything else only says what it wants (`setManual`, `setHold`, ...). The controller decides,
 * writes the result to the player, and puts it back when the browser or anything else changes it.
 */
export class SpeedController {
  private inputs: SpeedInputs;
  private target: SpeedTarget | null = null;
  private snapshot: SpeedSnapshot;
  private readonly listeners = new Set<() => void>();
  private corrections: number[] = [];
  private givenUp = false;
  private misses = 0;
  private heldAt: number | null = null;

  constructor(
    manual = 1,
    private readonly now: () => number = () => performance.now()
  ) {
    this.inputs = { manual: cleanSpeed(manual), adaptiveOn: false, adaptiveRate: null, hold: false, recording: false, room: null };
    this.snapshot = this.makeSnapshot();
  }

  attach(target: SpeedTarget): void {
    this.target = target;
    this.corrections = [];
    this.givenUp = false;
    this.misses = 0;
    this.setHeldAt(null);
    this.write();
  }

  detach(target: SpeedTarget): void {
    if (this.target === target) this.target = null;
  }

  setManual(rate: number): void {
    this.change({ manual: cleanSpeed(rate) });
  }

  setAdaptive(on: boolean): void {
    if (on !== this.inputs.adaptiveOn) this.change({ adaptiveOn: on, adaptiveRate: null });
  }

  setAdaptiveRate(rate: number | null): void {
    this.change({ adaptiveRate: rate === null ? null : cleanSpeed(rate) });
  }

  setHold(hold: boolean): void {
    this.change({ hold });
  }

  setRecording(recording: boolean): void {
    this.change({ recording });
  }

  /** Finer steps than a student can choose: a bit slower or faster brings two players to the same second. */
  setRoom(rate: number | null): void {
    this.change({ room: rate === null ? null : Math.max(MIN_SPEED, Math.min(MAX_SPEED, Math.round(rate * 1000) / 1000)) });
  }

  /** Call when the player reports a new speed or starts something new. Puts the wanted speed back. */
  check(): void {
    const actual = this.target?.read() ?? null;
    if (!this.target || actual === null || this.givenUp) return;
    if (Math.abs(actual - this.wanted()) < 0.005) return;
    const now = this.now();
    this.corrections = [...this.corrections.filter((t) => now - t < FIGHT_WINDOW_MS), now];
    if (this.corrections.length > FIGHT_LIMIT) {
      // A browser extension keeps changing the speed. Tell the student instead of flickering.
      this.givenUp = true;
      this.setHeldAt(actual);
      return;
    }
    this.write();
  }

  /** The measured speed of the video when it is not the wanted one, or null when everything is right. */
  measured(real: number | null): void {
    if (real === null) {
      this.misses = 0;
      this.setHeldAt(null);
      return;
    }
    this.misses += 1;
    if (this.misses >= MISS_LIMIT) this.setHeldAt(real);
    else this.target?.force?.(this.wanted());
  }

  /** Speed the player should have now. */
  wanted(): number {
    return this.fitting(this.inputs);
  }
  /** The speed that this student wants, whatever the others do. */
  own(): number {
    return this.fitting({ ...this.inputs, room: null });
  }
  private fitting(inputs: SpeedInputs): number {
    const { rate } = decideSpeed(inputs);
    return this.target ? this.target.fit(rate) : rate;
  }

  getSnapshot = (): SpeedSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private change(patch: Partial<SpeedInputs>): void {
    const keys = Object.keys(patch) as (keyof SpeedInputs)[];
    if (keys.every((key) => this.inputs[key] === patch[key])) return;
    this.inputs = { ...this.inputs, ...patch };
    this.givenUp = false;
    this.write();
    this.publish();
  }

  private setHeldAt(real: number | null): void {
    if (real === this.heldAt) return;
    this.heldAt = real;
    this.publish();
  }

  private publish(): void {
    const next = this.makeSnapshot();
    const last = this.snapshot;
    if ((Object.keys(next) as (keyof SpeedSnapshot)[]).every((key) => next[key] === last[key])) return;
    this.snapshot = next;
    this.listeners.forEach((listener) => listener());
  }

  private makeSnapshot(): SpeedSnapshot {
    const { manual, adaptiveOn } = this.inputs;
    return { ...decideSpeed(this.inputs), manual, adaptiveOn, heldAt: this.heldAt };
  }

  private write(): void {
    if (!this.target) return;
    const wanted = this.wanted();
    const actual = this.target.read();
    if (actual !== null && Math.abs(actual - wanted) >= 0.005) this.target.write(wanted);
  }
}

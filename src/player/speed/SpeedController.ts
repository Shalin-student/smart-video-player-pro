/** What decides the speed right now. The first one that applies wins. */
export type SpeedMode = 'recording' | 'hold' | 'adaptive' | 'manual';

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
}

export interface SpeedSnapshot {
  mode: SpeedMode;
  rate: number;
  manual: number;
  adaptiveOn: boolean;
}

/** A player whose speed can be set: a <video> element or the YouTube player. */
export interface SpeedTarget {
  /** Speed the player really has, or null while it is not ready. */
  read(): number | null;
  write(rate: number): void;
  /** Nearest speed this player can do. */
  fit(rate: number): number;
}

export function cleanSpeed(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(MIN_SPEED, Math.min(MAX_SPEED, Math.round(rate * 100) / 100));
}

export function decideSpeed(s: SpeedInputs): { mode: SpeedMode; rate: number } {
  if (s.recording) return { mode: 'recording', rate: 1 };
  if (s.hold) return { mode: 'hold', rate: HOLD_SPEED };
  if (s.adaptiveOn && s.adaptiveRate !== null) return { mode: 'adaptive', rate: s.adaptiveRate };
  return { mode: 'manual', rate: s.manual };
}

const FIGHT_WINDOW_MS = 2000;
const FIGHT_LIMIT = 6;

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

  constructor(
    manual = 1,
    private readonly onOutsideControl: () => void = () => {},
    private readonly now: () => number = () => performance.now()
  ) {
    this.inputs = { manual: cleanSpeed(manual), adaptiveOn: false, adaptiveRate: null, hold: false, recording: false };
    this.snapshot = this.makeSnapshot();
  }

  attach(target: SpeedTarget): void {
    this.target = target;
    this.corrections = [];
    this.givenUp = false;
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
      this.onOutsideControl();
      return;
    }
    this.write();
  }

  /** Speed the player should have now. */
  wanted(): number {
    const { rate } = decideSpeed(this.inputs);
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
    const next = this.makeSnapshot();
    const last = this.snapshot;
    if (next.mode === last.mode && next.rate === last.rate && next.manual === last.manual && next.adaptiveOn === last.adaptiveOn) return;
    this.snapshot = next;
    this.listeners.forEach((listener) => listener());
  }

  private makeSnapshot(): SpeedSnapshot {
    return { ...decideSpeed(this.inputs), manual: this.inputs.manual, adaptiveOn: this.inputs.adaptiveOn };
  }

  private write(): void {
    if (!this.target) return;
    const wanted = this.wanted();
    const actual = this.target.read();
    if (actual !== null && Math.abs(actual - wanted) >= 0.005) this.target.write(wanted);
  }
}

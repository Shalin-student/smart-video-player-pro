import type { Spot } from './layout';

export const LEAST_ZOOM = 0.05;
export const MOST_ZOOM = 3.2;

export interface View extends Spot {
  /** Pixels for one unit. `x` and `y` are in the middle of the screen. */
  zoom: number;
}

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value));
const FLIGHT_MS = 750;

/** Where the student looks. It glides on after a pull, and flies to a place when it is told to. */
export class Camera {
  view: View = { x: 0, y: 0, zoom: 1 };
  width = 1;
  height = 1;
  private speed = { x: 0, y: 0 };
  private flight: { from: View; to: View; start: number; ms: number } | null = null;
  /** The mouse wheel only says where the zoom should end. The view gets there softly. */
  private wheel: { zoom: number; at: Spot } | null = null;

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  toScreen = ({ x, y }: Spot): Spot => ({
    x: (x - this.view.x) * this.view.zoom + this.width / 2,
    y: (y - this.view.y) * this.view.zoom + this.height / 2,
  });
  toSky = ({ x, y }: Spot): Spot => ({
    x: (x - this.width / 2) / this.view.zoom + this.view.x,
    y: (y - this.height / 2) / this.view.zoom + this.view.y,
  });

  get isMoving(): boolean {
    return this.flight !== null || this.wheel !== null || Math.hypot(this.speed.x, this.speed.y) > 0.02;
  }

  get isFlying(): boolean {
    return this.flight !== null;
  }

  /** Goes softly after something that moves. */
  follow({ x, y }: Spot, ms: number): void {
    const share = 1 - Math.exp(-ms / 190);
    this.view = { ...this.view, x: this.view.x + (x - this.view.x) * share, y: this.view.y + (y - this.view.y) * share };
  }

  /** Moves the sky by some pixels. */
  pan(dx: number, dy: number): void {
    this.flight = this.wheel = null;
    this.view = { ...this.view, x: this.view.x - dx / this.view.zoom, y: this.view.y - dy / this.view.zoom };
  }
  /** Makes it larger or smaller. The point under the pointer stays where it is. */
  zoomBy(factor: number, at: Spot): void {
    this.flight = this.wheel = null;
    this.zoomTo(this.view.zoom * factor, at);
  }
  /** The same, but softly: for one step of a mouse wheel or a button. */
  zoomSoftly(factor: number, at: Spot): void {
    this.flight = null;
    this.speed = { x: 0, y: 0 };
    this.wheel = { zoom: clamp((this.wheel?.zoom ?? this.view.zoom) * factor, LEAST_ZOOM, MOST_ZOOM), at };
  }
  private zoomTo(wanted: number, at: Spot): void {
    const fixed = this.toSky(at);
    const zoom = clamp(wanted, LEAST_ZOOM, MOST_ZOOM);
    this.view = { x: fixed.x - (at.x - this.width / 2) / zoom, y: fixed.y - (at.y - this.height / 2) / zoom, zoom };
  }
  /** Glides on with this speed, in pixels for each millisecond. */
  glide(x: number, y: number): void {
    this.speed = { x, y };
  }
  stop(): void {
    this.speed = { x: 0, y: 0 };
    this.flight = this.wheel = null;
  }

  /** The view that shows a whole area, with some room around it. */
  fit({ left, top, right, bottom }: { left: number; top: number; right: number; bottom: number }, room = 0.92, most = 1.6): View {
    const zoom = clamp(Math.min(this.width / (right - left), this.height / (bottom - top)) * room, LEAST_ZOOM, most);
    return { x: (left + right) / 2, y: (top + bottom) / 2, zoom };
  }
  fly(to: View, now: number, ms = FLIGHT_MS): void {
    this.stop();
    if (ms <= 0) {
      this.view = to;
    } else this.flight = { from: this.view, to, start: now, ms };
  }

  /** One step in time. Says whether the view has changed. */
  tick(now: number, ms: number): boolean {
    if (this.flight) {
      const { from, to, start, ms: all } = this.flight;
      const t = clamp((now - start) / all, 0, 1);
      const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      // A long way goes up first, so that one sees where it leads
      const far = Math.hypot(to.x - from.x, to.y - from.y) * Math.min(from.zoom, to.zoom);
      const hop = Math.min(0.55, far / 5000) * Math.sin(Math.PI * e);
      const zoom = Math.exp(Math.log(from.zoom) + (Math.log(to.zoom) - Math.log(from.zoom)) * e) * (1 - hop);
      this.view = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, zoom };
      if (t >= 1) this.flight = null;
      return true;
    }
    if (this.wheel) {
      const { zoom, at } = this.wheel;
      const left = Math.log(zoom / this.view.zoom);
      const isThere = Math.abs(left) < 0.002;
      this.zoomTo(isThere ? zoom : this.view.zoom * Math.exp(left * (1 - Math.exp(-ms / 70))), at);
      if (isThere) this.wheel = null;
      return true;
    }
    if (!this.isMoving) return false;
    const { x, y } = this.speed;
    this.view = { ...this.view, x: this.view.x - (x * ms) / this.view.zoom, y: this.view.y - (y * ms) / this.view.zoom };
    const slower = Math.exp(-ms / 260);
    this.speed = { x: x * slower, y: y * slower };
    return true;
  }
}

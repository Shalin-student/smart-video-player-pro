import { BoundingBox, drawActionOnContext, getGroupBounds, PaintAction } from '../lib/pauseCanvas';
import { measuring } from './text';

/** Free space around the drawing, so that the canvas does not change with every movement. In units of the page. */
const ROOM = 90;

const covers = (a: BoundingBox, b: BoundingBox) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;

/**
 * The one thing that is drawn or moved right now, over the finished page. Its canvas is only as large as this thing
 * needs, so a frame costs very little, also on a slow computer.
 */
export class LiveLayer {
  /** Pixels for one unit of the page. */
  scale = 1;
  private region: BoundingBox | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly width: number,
    private readonly height: number
  ) {}

  show(actions: readonly PaintAction[], onPaper: boolean): void {
    const area = getGroupBounds(
      actions,
      actions.map((action) => action.id),
      measuring()
    );
    if (!area) return;
    if (!this.region || !covers(this.region, area)) this.place(area);
    const { canvas, scale } = this;
    const { x, y } = this.region!;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(1, 0, 0, 1, -Math.round(x * scale), -Math.round(y * scale));
    for (const action of actions) drawActionOnContext(ctx, action, scale, scale, onPaper);
  }

  /** Moves what is shown already. Nothing is painted again. */
  shift(dx: number, dy: number): void {
    if (this.region) this.canvas.style.translate = `${(dx / this.region.w) * 100}% ${(dy / this.region.h) * 100}%`;
  }

  clear(): void {
    if (!this.region) return;
    this.region = null;
    this.canvas.width = 0;
    this.canvas.style.translate = '';
  }

  private place(area: BoundingBox): void {
    const { canvas, scale, width, height } = this;
    const room = Math.max(ROOM, Math.max(area.w, area.h) * 0.4);
    // On whole pixels of the finished page, so that nothing changes its sharpness at the end
    const snap = (n: number) => Math.round(n * scale) / scale;
    const x = snap(Math.max(-room, area.x - room));
    const y = snap(Math.max(-room, area.y - room));
    const w = snap(Math.min(width + room, area.x + area.w + room)) - x;
    const h = snap(Math.min(height + room, area.y + area.h + room)) - y;
    this.region = { x, y, w, h };
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    Object.assign(canvas.style, {
      left: `${(x / width) * 100}%`,
      top: `${(y / height) * 100}%`,
      width: `${(w / width) * 100}%`,
      height: `${(h / height) * 100}%`,
      translate: '',
    });
  }
}

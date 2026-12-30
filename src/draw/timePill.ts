import type { BoundingBox, ImageAction, Moment, PaintAction } from '../lib/pauseCanvas';
import { formatTime } from '../utils/format';

/** A picture from a lecture that knows its second. */
export type MomentPicture = ImageAction & { moment: Moment };

const HEIGHT = 40;
const FONT_SIZE = 25;
/** So far it hangs over the lower edge of its picture. */
export const PILL_BELOW = 20;

export const hasMoment = (action: PaintAction): action is MomentPicture => action.kind === 'image' && Boolean(action.moment);

/** The pill hangs on the lower left corner of its picture. It always has the same size, so it can always be read and hit. */
export function pillOf({ x, y, h, moment }: Pick<MomentPicture, 'x' | 'y' | 'h' | 'moment'>): BoundingBox & { label: string } {
  const label = formatTime(moment.time);
  return { x: x + 14, y: y + h - HEIGHT + PILL_BELOW, w: 50 + label.length * 14.5, h: HEIGHT, label };
}

/** Drawn as a part of the picture, so it moves along with it, and it is in the PDF too. */
export function drawTimePill(ctx: CanvasRenderingContext2D, picture: MomentPicture, scaleX: number, scaleY: number, fonts: string): void {
  const { x, y, w, h, label } = pillOf(picture);
  const scale = (scaleX + scaleY) / 2;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.translate(x * scaleX, y * scaleY);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(4, 4, w, h);
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffe033';
  ctx.fillRect(3, 3, w - 6, h - 6);
  ctx.fillStyle = '#0a0a0a';
  ctx.beginPath();
  ctx.moveTo(14, 11);
  ctx.lineTo(14, 29);
  ctx.lineTo(30, 20);
  ctx.closePath();
  ctx.fill();
  ctx.font = `800 ${FONT_SIZE}px ${fonts}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 38, h / 2 + 1.5, w - 48);
  ctx.restore();
}

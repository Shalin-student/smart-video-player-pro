import { drawActionOnContext, getGroupBounds, PaintAction } from '../../lib/pauseCanvas';
import { measuring } from '../../draw/text';
import type { Picture } from '../../notebook/boards';
import { FRAME_W } from '../studio/shot';
import { toGrey } from '../adaptive/board';
import { findBoard, Part, WHOLE_PICTURE } from './findBoard';
import { LOOK_H, LOOK_W } from './frame';
import { stillBlocks } from './still';

/** Wide enough to read small letters on a zoomed page and in the PDF. */
const MAX_WIDTH = 1400;

export function toPicture(frame: HTMLCanvasElement, { x, y, w, h }: Part): Picture {
  const scale = Math.min(1, MAX_WIDTH / (w * frame.width));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * frame.width * scale));
  canvas.height = Math.max(1, Math.round(h * frame.height * scale));
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(frame, x * frame.width, y * frame.height, w * frame.width, h * frame.height, 0, 0, canvas.width, canvas.height);
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.88), width: canvas.width, height: canvas.height };
}

/** Finds the board in the small copy. Fails when the video comes from another website, because then its picture may not be read. */
export function boardIn(small: CanvasRenderingContext2D, looks: Uint8Array[] | null): Part {
  const { data } = small.getImageData(0, 0, LOOK_W, LOOK_H);
  if (!looks) return findBoard(data);
  const grey = new Uint8Array(LOOK_W * LOOK_H);
  toGrey(data, grey);
  return findBoard(data, stillBlocks(grey, looks));
}

/** Adds what the student drew on the video in Pause Studio. Returns the part that shows the board and all of the drawing. */
export function addDrawing(frame: HTMLCanvasElement, actions: readonly PaintAction[], part: Part): Part {
  if (actions.length === 0) return part;
  const scale = frame.width / FRAME_W;
  // Drawings have their own layer, so that the eraser never removes the picture
  const ink = document.createElement('canvas');
  ink.width = frame.width;
  ink.height = frame.height;
  const ctx = ink.getContext('2d')!;
  for (const action of actions) drawActionOnContext(ctx, action, scale, scale);
  frame.getContext('2d')!.drawImage(ink, 0, 0);
  const box = getGroupBounds(
    [...actions],
    actions.filter((a) => a.kind !== 'eraser').map((a) => a.id),
    measuring()
  );
  if (!box) return part;
  const inFrame = (value: number) => Math.max(0, Math.min(1, value));
  const x = Math.min(part.x, inFrame((box.x * scale) / frame.width));
  const y = Math.min(part.y, inFrame((box.y * scale) / frame.height));
  const right = Math.max(part.x + part.w, inFrame(((box.x + box.w) * scale) / frame.width));
  const bottom = Math.max(part.y + part.h, inFrame(((box.y + box.h) * scale) / frame.height));
  return { x, y, w: right - x, h: bottom - y };
}

/** Stands for a picture that cannot be read: the name of the lecture on a small board. */
export function nameBoard(title: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 400;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.fillStyle = '#1f3d33';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.font = "700 54px Jakarta, 'Nirmala UI', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";
  ctx.textBaseline = 'top';
  const lines: string[] = [];
  let line = '';
  for (const word of title.split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(longer).width > canvas.width - 120) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  lines.push(line);
  lines.slice(0, 4).forEach((text, i) => ctx.fillText(text, 60, 56 + i * 72, canvas.width - 120));
  return canvas;
}

export { WHOLE_PICTURE };

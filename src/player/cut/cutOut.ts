import { drawActionOnContext, PaintAction } from '../../lib/pauseCanvas';
import type { Picture } from '../../notebook/pictures';
import { toGrey } from '../adaptive/board';
import { FRAME_W } from '../studio/shot';
import { findBoard, Part } from './findBoard';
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
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.9), width: canvas.width, height: canvas.height, share: w };
}

/** Finds the board in the small copy. */
export function boardIn(small: CanvasRenderingContext2D, looks: Uint8Array[] | null): Part {
  const { data } = small.getImageData(0, 0, LOOK_W, LOOK_H);
  if (!looks) return findBoard(data);
  const grey = new Uint8Array(LOOK_W * LOOK_H);
  toGrey(data, grey);
  return findBoard(data, stillBlocks(grey, looks));
}

/** What the student drew on the video in Pause Studio becomes a part of the picture. `aspect` is the shape of the video. */
export function addDrawing(frame: HTMLCanvasElement, actions: readonly PaintAction[], aspect: number): void {
  if (actions.length === 0) return;
  // A picture from the screen can have black bars around the video
  const width = Math.min(frame.width, frame.height * aspect);
  const scale = width / FRAME_W;
  // Drawings have their own layer, so that the eraser never removes the picture
  const ink = document.createElement('canvas');
  ink.width = Math.round(width);
  ink.height = Math.round(width / aspect);
  const ctx = ink.getContext('2d')!;
  for (const action of actions) drawActionOnContext(ctx, action, scale, scale);
  frame.getContext('2d')!.drawImage(ink, (frame.width - ink.width) / 2, (frame.height - ink.height) / 2);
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

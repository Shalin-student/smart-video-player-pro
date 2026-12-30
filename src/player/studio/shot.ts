import { drawActionOnContext, PaintAction } from '../../lib/pauseCanvas';
import type { BoundingBox } from '../../lib/pauseCanvas';
import { VideoFilters } from '../../types/player';
import { youTubePoster } from '../capture';

/** Width of the drawing in its own units. The height follows the shape of the video. */
export const FRAME_W = 1920;

export interface Shot {
  jpeg: string;
  width: number;
  height: number;
}

export interface Scene {
  video: HTMLVideoElement | null;
  /** YouTube: the picture cannot be read, so its poster is used. */
  poster: HTMLImageElement | null;
  filters: VideoFilters;
  frameHeight: number;
  time: string;
}

export function loadPoster(youtubeId: string): HTMLImageElement {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = youTubePoster(youtubeId);
  return image;
}

const canUse = (poster: HTMLImageElement | null): poster is HTMLImageElement => Boolean(poster && poster.naturalWidth > 0);
const canRead = (video: HTMLVideoElement | null): video is HTMLVideoElement => Boolean(video && video.videoWidth > 0);

/** Pixels of the picture for one unit of the drawing. */
export function naturalScale({ video, poster }: Scene): number {
  const width = canRead(video) ? video.videoWidth : canUse(poster) ? poster.naturalWidth : 1280;
  return Math.max(1280, Math.min(3840, width)) / FRAME_W;
}

/** The picture as the student sees it: with brightness, colours, mirror, rotation and zoom. Returns false when it cannot be read. */
function drawPicture(ctx: CanvasRenderingContext2D, scene: Scene, scale: number): boolean {
  const { video, poster, filters: f, frameHeight } = scene;
  const w = FRAME_W * scale;
  const h = frameHeight * scale;
  ctx.fillStyle = '#0a0b10';
  ctx.fillRect(0, 0, w, h);
  const isVideo = canRead(video);
  const source = isVideo ? video : canUse(poster) ? poster : null;
  if (!source) return false;
  ctx.save();
  if ('filter' in ctx)
    ctx.filter = `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%) sepia(${f.sepia}%) invert(${f.invert}%)`;
  if (isVideo) {
    ctx.translate(w / 2, h / 2);
    ctx.scale(((f.flipH ? -1 : 1) * f.zoom) / 100, f.zoom / 100);
    ctx.rotate((f.rotate * Math.PI) / 180);
    ctx.drawImage(source, -w / 2, -h / 2, w, h);
  } else {
    const image = source as HTMLImageElement;
    const k = Math.min(w / image.naturalWidth, h / image.naturalHeight);
    ctx.drawImage(image, (w - image.naturalWidth * k) / 2, (h - image.naturalHeight * k) / 2, image.naturalWidth * k, image.naturalHeight * k);
  }
  ctx.restore();
  return isVideo;
}

/** The paused picture with everything that is drawn on it, or a part of it. */
export function takeShot(scene: Scene, actions: readonly PaintAction[], scale: number, crop?: BoundingBox): Shot | null {
  const box = crop ?? { x: 0, y: 0, w: FRAME_W, h: scene.frameHeight };
  const make = (withPicture: boolean): Shot => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(box.w * scale));
    canvas.height = Math.max(1, Math.round(box.h * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.translate(-box.x * scale, -box.y * scale);
    const real = drawPicture(ctx, withPicture ? scene : { ...scene, video: null, poster: null }, scale);
    if (!real && !crop) {
      ctx.fillStyle = '#ffe033';
      ctx.font = `800 ${30 * scale}px sans-serif`;
      ctx.fillText(`Lecture at ${scene.time}`, 32 * scale, 56 * scale);
    }
    // Drawings have their own layer, so that the eraser never removes the picture
    const ink = document.createElement('canvas');
    ink.width = Math.round(FRAME_W * scale);
    ink.height = Math.round(scene.frameHeight * scale);
    const inkCtx = ink.getContext('2d')!;
    for (const action of actions) drawActionOnContext(inkCtx, action, scale, scale);
    ctx.drawImage(ink, 0, 0);
    return { jpeg: canvas.toDataURL('image/jpeg', 0.9), width: canvas.width, height: canvas.height };
  };
  try {
    return make(true);
  } catch {
    // The video comes from another website, so its picture may not be copied
    try {
      return make(false);
    } catch {
      return null;
    }
  }
}

/** Colour of one point, or null when the picture cannot be read. */
export function colorAt(scene: Scene, actions: readonly PaintAction[], x: number, y: number): string | null {
  if (!canRead(scene.video)) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    ctx.translate(-Math.floor(x), -Math.floor(y));
    drawPicture(ctx, scene, 1);
    for (const action of actions) if (action.kind !== 'eraser') drawActionOnContext(ctx, action, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  } catch {
    return null;
  }
}

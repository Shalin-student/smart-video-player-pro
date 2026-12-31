import type { VideoFilters } from '../../types/player';

/** The small copy that is looked at. It is stretched to this size, whatever shape the video has. */
export const LOOK_W = 480;
export const LOOK_H = 270;

/** The video as the student sees it: with brightness, colours, mirror, rotation and zoom. */
export function drawVideo(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, f: VideoFilters, w: number, h: number): void {
  ctx.save();
  if ('filter' in ctx)
    ctx.filter = `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%) sepia(${f.sepia}%) invert(${f.invert}%)`;
  ctx.translate(w / 2, h / 2);
  ctx.scale(((f.flipH ? -1 : 1) * f.zoom) / 100, f.zoom / 100);
  ctx.rotate((f.rotate * Math.PI) / 180);
  ctx.drawImage(video, -w / 2, -h / 2, w, h);
  ctx.restore();
}

export const isMoved = (f: VideoFilters) => f.zoom !== 100 || f.rotate !== 0 || f.flipH;

/** The picture that is on the screen right now. Null when no video is there yet. */
export function grabFrame(video: HTMLVideoElement | null, filters: VideoFilters): HTMLCanvasElement | null {
  if (!video || video.videoWidth === 0) return null;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1920 / video.videoWidth);
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  drawVideo(ctx, video, filters, canvas.width, canvas.height);
  return canvas;
}

/** The picture of a video from another website may be shown, but not always read. */
export function isReadable(frame: HTMLCanvasElement): boolean {
  try {
    frame.getContext('2d')!.getImageData(0, 0, 1, 1);
    return true;
  } catch {
    return false;
  }
}

/** A small stretched copy, to look at it. */
export function smallCopy(source: HTMLCanvasElement | HTMLVideoElement): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = LOOK_W;
  canvas.height = LOOK_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, LOOK_W, LOOK_H);
  return ctx;
}

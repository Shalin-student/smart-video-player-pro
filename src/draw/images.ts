import { ImageAction, makeActionId } from '../lib/pauseCanvas';

const MAX_SIDE = 1600;

interface ReadImage {
  dataUrl: string;
  width: number;
  height: number;
}

/** Reads a picture and makes it small enough for a page. Null when this file is no picture that the browser knows. */
export async function readImage(file: Blob): Promise<ReadImage | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const wide = image.naturalWidth || 800;
    const high = image.naturalHeight || 600;
    const scale = Math.min(1, MAX_SIDE / Math.max(wide, high));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(wide * scale));
    canvas.height = Math.max(1, Math.round(high * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    // Only a picture with see-through parts needs PNG
    const seeThrough = /png|webp|gif|svg/.test(file.type) && isSeeThrough(ctx, canvas.width, canvas.height);
    if (!seeThrough) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    return { dataUrl: canvas.toDataURL(seeThrough ? 'image/png' : 'image/jpeg', 0.9), width: canvas.width, height: canvas.height };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Looks at a small copy, because reading every pixel of a large picture takes long. */
function isSeeThrough(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const small = document.createElement('canvas');
  small.width = small.height = 64;
  const smallCtx = small.getContext('2d')!;
  smallCtx.drawImage(ctx.canvas, 0, 0, width, height, 0, 0, 64, 64);
  const { data } = smallCtx.getImageData(0, 0, 64, 64);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 240) return true;
  return false;
}

/** A picture for the page: not larger than needed, and always inside. */
export function imageOnPage(image: ReadImage, page: { w: number; h: number }, at: { x: number; y: number } | null): ImageAction {
  const scale = Math.min(1, (page.w * 0.5) / image.width, (page.h * 0.52) / image.height);
  const w = Math.max(60, Math.round(image.width * scale));
  const h = Math.max(40, Math.round(image.height * scale));
  const { x, y } = at ?? { x: (page.w - w) / 2, y: (page.h - h) / 2 };
  return {
    id: makeActionId(),
    kind: 'image',
    color: '#0f172a',
    size: 1,
    opacity: 1,
    x: Math.round(Math.max(12, Math.min(page.w - w - 12, x))),
    y: Math.round(Math.max(12, Math.min(page.h - h - 12, y))),
    w,
    h,
    dataUrl: image.dataUrl,
  };
}

export const imagesIn = (data: DataTransfer): File[] => [...data.files].filter((file) => file.type.startsWith('image/'));

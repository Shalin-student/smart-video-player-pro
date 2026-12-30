import { WhiteboardPage, WhiteboardPaperStyle } from '../types/player';
import { drawActionOnContext, INK_FONTS } from './pauseCanvas';
import { downloadStudyPdf, PdfCaptureItem } from './pdfExport';
import { generateId } from '../utils/format';

export const WHITEBOARD_LOGICAL_W = 1480;
export const WHITEBOARD_LOGICAL_H = 920;
export const MAX_WHITEBOARD_PAGES = 100;

export function createBlankWhiteboardPage(paperStyle: WhiteboardPaperStyle = 'lined'): WhiteboardPage {
  return {
    id: generateId('wbp'),
    paperStyle,
    actions: [],
    docText: '',
    updatedAt: new Date().toISOString(),
  };
}

export function isWhiteboardPageNonEmpty(page: WhiteboardPage): boolean {
  return page.actions.length > 0 || Boolean(page.docText && page.docText.trim().length > 0);
}

/** Paints crisp pure-white paper background + optional ruled notebook lines or math dot grid. */
export function drawWhiteboardPaper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  style: WhiteboardPaperStyle = 'plain',
  scale = 1
): void {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  if (style === 'lined') {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = Math.max(1, scale);
    const step = 42 * scale;
    for (let y = 64 * scale; y < h - 24 * scale; y += step) {
      ctx.beginPath();
      ctx.moveTo(28 * scale, y);
      ctx.lineTo(w - 28 * scale, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.22)';
    ctx.lineWidth = 1.4 * scale;
    ctx.beginPath();
    ctx.moveTo(76 * scale, 0);
    ctx.lineTo(76 * scale, h);
    ctx.stroke();
    ctx.restore();
  } else if (style === 'grid') {
    ctx.save();
    ctx.fillStyle = 'rgba(100, 116, 139, 0.28)';
    const step = 32 * scale;
    for (let y = 32 * scale; y < h - 18 * scale; y += step) {
      for (let x = 32 * scale; x < w - 18 * scale; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.35 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function drawWrappedDocText(
  ctx: CanvasRenderingContext2D,
  text: string,
  w: number,
  h: number,
  scale = 1
): void {
  if (!text || !text.trim()) return;
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.font = `600 ${22 * scale}px ${INK_FONTS}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const padX = 52 * scale;
  const maxWidth = w - padX * 2;
  const lineH = 34 * scale;
  let y = 40 * scale;

  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  for (const para of paragraphs) {
    if (y > h - 36 * scale) break;
    if (!para.trim()) {
      y += lineH * 0.65;
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
      } else {
        if (line) {
          ctx.fillText(line, padX, y);
          y += lineH;
          if (y > h - 36 * scale) break;
        }
        line = word;
      }
    }
    if (line && y <= h - 36 * scale) {
      ctx.fillText(line, padX, y);
      y += lineH;
    }
  }
  ctx.restore();
}

/** The page as a sharp picture for the PDF. */
export function renderWhiteboardPageToJpeg(page: WhiteboardPage): { jpegDataUrl: string; width: number; height: number } | null {
  const scale = 1.25;
  const width = Math.round(WHITEBOARD_LOGICAL_W * scale);
  const height = Math.round(WHITEBOARD_LOGICAL_H * scale);
  const layer = () => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  };
  const paper = layer();
  const ink = layer();
  const paperCtx = paper.getContext('2d');
  const inkCtx = ink.getContext('2d');
  if (!paperCtx || !inkCtx) return null;
  drawWhiteboardPaper(paperCtx, width, height, page.paperStyle ?? 'plain', scale);
  drawWrappedDocText(paperCtx, page.docText ?? '', width, height, scale);
  // On its own layer, so that the eraser removes ink but never the lines of the paper
  for (const action of page.actions) drawActionOnContext(inkCtx, action, scale, scale, true);
  paperCtx.drawImage(ink, 0, 0);
  try {
    return { jpegDataUrl: paper.toDataURL('image/jpeg', 0.9), width, height };
  } catch {
    return null;
  }
}

/** Makes a landscape A4 PDF of all pages that are not empty, in their order. */
export async function exportWhiteboardPagesToPdf(params: {
  pages: WhiteboardPage[];
  videoTitle: string;
  playlistName: string;
}): Promise<{ fileName: string; exportedPages: WhiteboardPage[] } | null> {
  const exportedPages = params.pages.filter(isWhiteboardPageNonEmpty);
  const captures: PdfCaptureItem[] = [];
  for (const [index, page] of exportedPages.entries()) {
    const picture = renderWhiteboardPageToJpeg(page);
    if (picture) captures.push({ id: page.id, label: `Page ${index + 1}`, ...picture });
    // The app stays usable while a long notebook is made
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (captures.length === 0) return null;
  const fileName = downloadStudyPdf({
    videoTitle: `${params.videoTitle} - Notebook`,
    playlistName: params.playlistName,
    noteText: '',
    captures,
  });
  return { fileName, exportedPages };
}

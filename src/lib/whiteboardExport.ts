import { WhiteboardPage, WhiteboardPaperStyle } from '../types/player';
import { drawActionOnContext } from './pauseCanvas';
import { downloadStudyPdf, PdfCaptureItem } from './pdfExport';
import { generateId } from '../utils/format';

export const WHITEBOARD_LOGICAL_W = 1400;
export const WHITEBOARD_LOGICAL_H = 880;
export const MAX_WHITEBOARD_PAGES = 100;

export function createBlankWhiteboardPage(paperStyle: WhiteboardPaperStyle = 'plain'): WhiteboardPage {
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

/** Paints crisp pure-white paper background + optional Word-style lines / dot grid. */
export function drawWhiteboardPaper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  style: WhiteboardPaperStyle = 'plain'
): void {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  if (style === 'lined') {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1;
    const step = 42;
    for (let y = 78; y < h - 24; y += step) {
      ctx.beginPath();
      ctx.moveTo(42, y);
      ctx.lineTo(w - 42, y);
      ctx.stroke();
    }
    // Subtle left notebook margin line
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, 0);
    ctx.lineTo(96, h);
    ctx.stroke();
    ctx.restore();
  } else if (style === 'grid') {
    ctx.save();
    ctx.fillStyle = 'rgba(100, 116, 139, 0.28)';
    const step = 32;
    for (let y = 36; y < h - 20; y += step) {
      for (let x = 36; x < w - 20; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function drawWrappedDocText(ctx: CanvasRenderingContext2D, text: string, w: number, h: number): void {
  if (!text || !text.trim()) return;
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.font = '600 22px "Plus Jakarta Sans", "Segoe UI", sans-serif';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const padX = 56;
  const maxWidth = w - padX * 2;
  const lineH = 34;
  let y = 44;

  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  for (const para of paragraphs) {
    if (y > h - 40) break;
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
          if (y > h - 40) break;
        }
        line = word;
      }
    }
    if (line && y <= h - 40) {
      ctx.fillText(line, padX, y);
      y += lineH;
    }
  }
  ctx.restore();
}

/**
 * Renders a pure vector WhiteboardPage onto an offscreen high-clarity canvas and returns
 * a lightweight JPEG data URL suitable for offline multi-page PDF generation.
 */
export function renderWhiteboardPageToJpeg(
  page: WhiteboardPage,
  pageNumber: number,
  totalPages: number
): { jpegDataUrl: string; width: number; height: number } | null {
  if (typeof document === 'undefined') return null;
  const w = WHITEBOARD_LOGICAL_W;
  const h = WHITEBOARD_LOGICAL_H;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  drawWhiteboardPaper(ctx, w, h, page.paperStyle ?? 'plain');
  drawWrappedDocText(ctx, page.docText ?? '', w, h);

  // Render vector actions (note: eraser draws white ink on white paper!)
  for (const action of page.actions) {
    if (action.kind === 'eraser') {
      drawActionOnContext(ctx, { ...action, kind: 'pen', color: '#ffffff' });
    } else {
      drawActionOnContext(ctx, action);
    }
  }

  // Subtle bottom-right page stamp
  ctx.save();
  ctx.fillStyle = '#64748b';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`Page ${pageNumber} / ${totalPages}`, w - 28, h - 18);
  ctx.restore();

  try {
    return {
      jpegDataUrl: canvas.toDataURL('image/jpeg', 0.86),
      width: w,
      height: h,
    };
  } catch {
    return null;
  }
}

/**
 * Exports all non-empty whiteboard pages into a single offline multi-page PDF download.
 * Returns the exported filename and cleaned non-empty pages to commit to IndexedDB.
 */
export function exportWhiteboardPagesToPdf(params: {
  pages: WhiteboardPage[];
  videoTitle: string;
  playlistName: string;
  timestampLabel: string;
}): { fileName: string; exportedPages: WhiteboardPage[] } | null {
  const nonEmpty = params.pages.filter(isWhiteboardPageNonEmpty);
  if (nonEmpty.length === 0) return null;

  const captures: PdfCaptureItem[] = [];
  const docNotesSummary: string[] = [];

  nonEmpty.forEach((pg, idx) => {
    const rendered = renderWhiteboardPageToJpeg(pg, idx + 1, nonEmpty.length);
    if (rendered) {
      captures.push({
        id: pg.id,
        label: `Whiteboard Page ${idx + 1}`,
        timestamp: params.timestampLabel,
        note: pg.docText?.trim() ? pg.docText.trim().slice(0, 220) : undefined,
        jpegDataUrl: rendered.jpegDataUrl,
        width: rendered.width,
        height: rendered.height,
      });
    }
    if (pg.docText?.trim()) {
      docNotesSummary.push(`# Page ${idx + 1}\n${pg.docText.trim()}`);
    }
  });

  if (captures.length === 0) return null;

  const fileName = downloadStudyPdf({
    videoTitle: `${params.videoTitle} Whiteboard`,
    playlistName: params.playlistName,
    timestampLabel: params.timestampLabel,
    noteText: docNotesSummary.join('\n\n'),
    captures,
  });

  return { fileName, exportedPages: nonEmpty };
}

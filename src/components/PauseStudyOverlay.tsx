import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Calculator,
  Camera,
  Check,
  Circle,
  Crop,
  Eraser,
  FileDown,
  Highlighter,
  Layers,
  Minus,
  Pencil,
  Play,
  Redo2,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { PdfCaptureItem } from '../lib/pdfExport';
import { PdfQueueItem } from '../types/player';
import { formatTime } from '../utils/format';

export type PaintTool =
  | 'pen'
  | 'highlighter'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'line'
  | 'text'
  | 'eraser'
  | 'crop';

interface StrokeBase {
  color: string;
  size: number;
}

type PaintAction =
  | (StrokeBase & { kind: 'pen' | 'highlighter' | 'eraser'; points: { x: number; y: number }[] })
  | (StrokeBase & { kind: 'line' | 'arrow' | 'rect' | 'circle'; x1: number; y1: number; x2: number; y2: number })
  | (StrokeBase & { kind: 'text'; x: number; y: number; text: string });

const COLORS = ['#ffe033', '#ef4444', '#38bdf8', '#4ade80', '#ffffff', '#f472b6'];

function evaluateMathExpression(expr: string): string {
  const cleaned = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!cleaned) return '0';
  if (!/^[0-9+\-*/().%^]+$/.test(cleaned)) return 'Error';
  const tokens = cleaned.match(/(\d+\.?\d*|\.\d+|[+\-*/()%^])/g);
  if (!tokens) return 'Error';

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number => {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };
  const parseTerm = (): number => {
    let val = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const rhs = parsePower();
      if (op === '*') val *= rhs;
      else if (op === '/') val = rhs === 0 ? NaN : val / rhs;
      else val = rhs === 0 ? NaN : val % rhs;
    }
    return val;
  };
  const parsePower = (): number => {
    const base = parseUnary();
    if (peek() === '^') {
      consume();
      return Math.pow(base, parsePower());
    }
    return base;
  };
  const parseUnary = (): number => {
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    const tok = peek();
    if (tok === '(') {
      consume();
      const val = parseExpr();
      if (peek() === ')') consume();
      return val;
    }
    if (tok && /^\d*\.?\d+$/.test(tok)) {
      consume();
      return parseFloat(tok);
    }
    return NaN;
  };

  const result = parseExpr();
  if (!Number.isFinite(result) || pos < tokens.length) return 'Error';
  return String(Math.round(result * 1e10) / 1e10);
}

function drawActionOnContext(ctx: CanvasRenderingContext2D, action: PaintAction, scaleX = 1, scaleY = 1) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const avgScale = (scaleX + scaleY) / 2;

  if (action.kind === 'pen' || action.kind === 'highlighter' || action.kind === 'eraser') {
    if (action.points.length === 0) {
      ctx.restore();
      return;
    }
    if (action.kind === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = action.size * 3.2 * avgScale;
    } else if (action.kind === 'highlighter') {
      ctx.globalAlpha = 0.38;
      ctx.strokeStyle = action.color;
      ctx.lineWidth = action.size * 3.6 * avgScale;
    } else {
      ctx.strokeStyle = action.color;
      ctx.lineWidth = action.size * avgScale;
    }
    ctx.beginPath();
    ctx.moveTo(action.points[0].x * scaleX, action.points[0].y * scaleY);
    for (let i = 1; i < action.points.length; i++) {
      ctx.lineTo(action.points[i].x * scaleX, action.points[i].y * scaleY);
    }
    ctx.stroke();
  } else if (action.kind === 'line' || action.kind === 'arrow') {
    const x1 = action.x1 * scaleX;
    const y1 = action.y1 * scaleY;
    const x2 = action.x2 * scaleX;
    const y2 = action.y2 * scaleY;
    ctx.strokeStyle = action.color;
    ctx.fillStyle = action.color;
    ctx.lineWidth = action.size * avgScale;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (action.kind === 'arrow') {
      const headLen = Math.max(12, action.size * 3.4) * avgScale;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }
  } else if (action.kind === 'rect') {
    ctx.strokeStyle = action.color;
    ctx.lineWidth = action.size * avgScale;
    ctx.strokeRect(
      action.x1 * scaleX,
      action.y1 * scaleY,
      (action.x2 - action.x1) * scaleX,
      (action.y2 - action.y1) * scaleY
    );
  } else if (action.kind === 'circle') {
    const cx = ((action.x1 + action.x2) / 2) * scaleX;
    const cy = ((action.y1 + action.y2) / 2) * scaleY;
    const rx = Math.abs((action.x2 - action.x1) / 2) * scaleX;
    const ry = Math.abs((action.y2 - action.y1) / 2) * scaleY;
    ctx.strokeStyle = action.color;
    ctx.lineWidth = action.size * avgScale;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (action.kind === 'text') {
    const fontSize = Math.max(15, action.size * 4.2) * avgScale;
    ctx.font = `700 ${Math.round(fontSize)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = 'rgba(10, 12, 18, 0.72)';
    const metrics = ctx.measureText(action.text);
    const padX = 6 * avgScale;
    const padY = 4 * avgScale;
    ctx.fillRect(
      action.x * scaleX - padX,
      action.y * scaleY - fontSize - padY / 2,
      metrics.width + padX * 2,
      fontSize + padY * 2
    );
    ctx.fillStyle = action.color;
    ctx.fillText(action.text, action.x * scaleX, action.y * scaleY);
  }
  ctx.restore();
}

export interface UsePauseStudyParams {
  active: boolean;
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
  videoTitle: string;
  playlistName: string;
  currentTime: number;
  corsBypass: boolean;
  youtubeId?: string;
  queuedCount: number;
  onQueueCaptures: (
    items: Omit<PdfQueueItem, 'id' | 'videoId' | 'playlistId' | 'createdAt'>[]
  ) => void;
  onExportCombinedPdf: (
    extraCaptures?: Omit<PdfQueueItem, 'id' | 'videoId' | 'playlistId' | 'createdAt'>[]
  ) => void;
  onResumeConfirmed: () => void;
  onNotify: (text: string) => void;
}

export function usePauseStudySession({
  active,
  videoRef,
  currentTime,
  corsBypass,
  youtubeId,
  queuedCount,
  onQueueCaptures,
  onExportCombinedPdf,
  onResumeConfirmed,
  onNotify,
}: UsePauseStudyParams) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ytPosterImgRef = useRef<HTMLImageElement | null>(null);

  // Preload CORS-enabled YouTube thumbnail so PDF exports on YouTube show a real frame backdrop instead of a black box
  useEffect(() => {
    if (!youtubeId) {
      ytPosterImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
    img.onload = () => {
      ytPosterImgRef.current = img;
    };
    img.onerror = () => {
      ytPosterImgRef.current = null;
    };
    return () => {
      ytPosterImgRef.current = null;
    };
  }, [youtubeId]);
  const [tool, setTool] = useState<PaintTool>('pen');
  const [color, setColor] = useState<string>('#ffe033');
  const [brushSize, setBrushSize] = useState<number>(4);
  const [actions, setActions] = useState<PaintAction[]>([]);
  const [redoStack, setRedoStack] = useState<PaintAction[]>([]);
  const [draftAction, setDraftAction] = useState<PaintAction | null>(null);
  const [textInputPos, setTextInputPos] = useState<{ x: number; y: number } | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [cropRect, setCropRect] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const [noteText, setNoteText] = useState('');
  const [showNoteBox, setShowNoteBox] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const [calcDisplay, setCalcDisplay] = useState('');
  const [calcHistory, setCalcHistory] = useState<string[]>([]);
  const [captures, setCaptures] = useState<PdfCaptureItem[]>([]);
  const [showSavePrompt, setShowSavePrompt] = useState(false);

  const isDrawingRef = useRef(false);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const hasUnsavedWork = useCallback(
    () => actions.length > 0 || noteText.trim().length > 0 || captures.length > 0,
    [actions.length, noteText, captures.length]
  );

  // Auto-clear all temporary pause edits whenever overlay exits (e.g. playback started externally or track switched)
  useEffect(() => {
    if (!active) {
      setActions([]);
      setRedoStack([]);
      setDraftAction(null);
      setCropRect(null);
      setTextInputPos(null);
      setTextDraft('');
      setNoteText('');
      setShowNoteBox(false);
      setShowCalculator(false);
      setCalcDisplay('');
      setCalcHistory([]);
      setCaptures([]);
      setShowSavePrompt(false);
      setTool('pen');
    }
  }, [active]);

  // Redraw canvas whenever strokes change
  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const act of actions) drawActionOnContext(ctx, act);
    if (draftAction) drawActionOnContext(ctx, draftAction);
  }, [active, actions, draftAction]);

  const captureCompositeJpeg = useCallback(
    (crop?: { x1: number; y1: number; x2: number; y2: number }, label = 'Full Pause Screenshot'): PdfCaptureItem | null => {
      const overlayCanvas = canvasRef.current;
      if (!overlayCanvas || overlayCanvas.width === 0 || overlayCanvas.height === 0) return null;

      const stageW = overlayCanvas.width;
      const stageH = overlayCanvas.height;
      const outW = 1280;
      const outH = Math.max(360, Math.round((stageH / stageW) * outW));
      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = outW;
      fullCanvas.height = outH;
      const ctx = fullCanvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = '#090b10';
      ctx.fillRect(0, 0, outW, outH);

      const videoEl = videoRef.current;
      let drewVideo = false;
      if (videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > 0 && !corsBypass) {
        try {
          const vidAspect = videoEl.videoWidth / videoEl.videoHeight;
          const boxAspect = outW / outH;
          let drawW = outW;
          let drawH = outH;
          let drawX = 0;
          let drawY = 0;
          if (vidAspect > boxAspect) {
            drawH = outW / vidAspect;
            drawY = (outH - drawH) / 2;
          } else {
            drawW = outH * vidAspect;
            drawX = (outW - drawW) / 2;
          }
          ctx.drawImage(videoEl, drawX, drawY, drawW, drawH);
          drewVideo = true;
        } catch {
          drewVideo = false;
        }
      }

      if (!drewVideo && ytPosterImgRef.current && ytPosterImgRef.current.naturalWidth > 0) {
        try {
          const pImg = ytPosterImgRef.current;
          const imgAspect = pImg.naturalWidth / pImg.naturalHeight;
          const boxAspect = outW / outH;
          let drawW = outW;
          let drawH = outH;
          let drawX = 0;
          let drawY = 0;
          if (imgAspect > boxAspect) {
            drawH = outW / imgAspect;
            drawY = (outH - drawH) / 2;
          } else {
            drawW = outH * imgAspect;
            drawX = (outW - drawW) / 2;
          }
          ctx.drawImage(pImg, drawX, drawY, drawW, drawH);
          // Subtle timestamp chip in top-left corner so user knows it's the YouTube frame snapshot
          ctx.fillStyle = 'rgba(10, 12, 18, 0.72)';
          ctx.fillRect(16, 16, 250, 30);
          ctx.fillStyle = '#ffe033';
          ctx.font = 'bold 14px sans-serif';
          ctx.fillText(`YOUTUBE FRAME @ ${formatTime(currentTime)}`, 26, 36);
          drewVideo = true;
        } catch {
          drewVideo = false;
        }
      }

      if (!drewVideo) {
        ctx.fillStyle = '#111522';
        ctx.fillRect(0, 0, outW, outH);
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
        ctx.font = '600 18px sans-serif';
        ctx.fillText(`Annotated Pause Canvas @ ${formatTime(currentTime)}`, 28, 42);
      }

      const scaleX = outW / stageW;
      const scaleY = outH / stageH;
      for (const act of actions) drawActionOnContext(ctx, act, scaleX, scaleY);

      let finalCanvas = fullCanvas;
      if (crop) {
        const left = Math.max(0, Math.min(crop.x1, crop.x2));
        const top = Math.max(0, Math.min(crop.y1, crop.y2));
        const right = Math.min(stageW, Math.max(crop.x1, crop.x2));
        const bottom = Math.min(stageH, Math.max(crop.y1, crop.y2));
        const cw = Math.round((right - left) * scaleX);
        const ch = Math.round((bottom - top) * scaleY);
        if (cw >= 24 && ch >= 24) {
          const cropCanvas = document.createElement('canvas');
          cropCanvas.width = cw;
          cropCanvas.height = ch;
          const cCtx = cropCanvas.getContext('2d');
          if (cCtx) {
            cCtx.drawImage(fullCanvas, Math.round(left * scaleX), Math.round(top * scaleY), cw, ch, 0, 0, cw, ch);
            finalCanvas = cropCanvas;
          }
        }
      }

      try {
        const jpegDataUrl = finalCanvas.toDataURL('image/jpeg', 0.88);
        return {
          id: `cap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label,
          timestamp: formatTime(currentTime),
          jpegDataUrl,
          width: finalCanvas.width,
          height: finalCanvas.height,
        };
      } catch {
        return null;
      }
    },
    [videoRef, corsBypass, actions, currentTime]
  );

  const handleFullScreenshot = useCallback(() => {
    const cap = captureCompositeJpeg(undefined, 'Full Annotated Screenshot');
    if (!cap) {
      onNotify('Could not capture screenshot');
      return;
    }
    setCaptures((prev) => [...prev, cap]);
    onNotify(`Full screenshot added (${captures.length + 1} in session)`);
  }, [captureCompositeJpeg, onNotify, captures.length]);

  const resetAllAndResume = useCallback(() => {
    setActions([]);
    setRedoStack([]);
    setDraftAction(null);
    setCropRect(null);
    setTextInputPos(null);
    setTextDraft('');
    setNoteText('');
    setShowCalculator(false);
    setCaptures([]);
    setShowSavePrompt(false);
    onResumeConfirmed();
  }, [onResumeConfirmed]);

  // Collect current pause-screen edits/captures into queue-ready items (screenshot + timing + optional written note)
  const buildCurrentPauseQueueItems = useCallback((): Omit<
    PdfQueueItem,
    'id' | 'videoId' | 'playlistId' | 'createdAt'
  >[] => {
    const out: Omit<PdfQueueItem, 'id' | 'videoId' | 'playlistId' | 'createdAt'>[] = [];
    const trimmedNote = noteText.trim();

    if (captures.length > 0) {
      captures.forEach((cap, idx) => {
        out.push({
          timestamp: currentTime,
          timestampLabel: cap.timestamp || formatTime(currentTime),
          label: cap.label || 'Annotated Pause Screenshot',
          note: idx === 0 && trimmedNote ? trimmedNote : cap.note,
          jpegDataUrl: cap.jpegDataUrl,
          width: cap.width,
          height: cap.height,
        });
      });
    } else if (actions.length > 0 || trimmedNote.length > 0) {
      const autoCap = captureCompositeJpeg(
        undefined,
        actions.length > 0 ? 'Annotated Pause Frame' : 'Pause Study Note'
      );
      if (autoCap) {
        out.push({
          timestamp: currentTime,
          timestampLabel: autoCap.timestamp,
          label: autoCap.label,
          note: trimmedNote || undefined,
          jpegDataUrl: autoCap.jpegDataUrl,
          width: autoCap.width,
          height: autoCap.height,
        });
      }
    }
    return out;
  }, [captures, actions.length, noteText, currentTime, captureCompositeJpeg]);

  // PRIMARY ACTION: Queue edits into this video's SINGLE combined PDF (does NOT spam-download separate PDFs!)
  const handleSaveToQueueAndResume = useCallback(() => {
    const newItems = buildCurrentPauseQueueItems();
    if (newItems.length > 0) {
      onQueueCaptures(newItems);
      const nextTotal = queuedCount + newItems.length;
      onNotify(`Saved to PDF Queue (${nextTotal} page${nextTotal === 1 ? '' : 's'} ready) — Export 1 PDF anytime!`);
    }
    resetAllAndResume();
  }, [buildCurrentPauseQueueItems, onQueueCaptures, queuedCount, onNotify, resetAllAndResume]);

  // OPTIONAL ACTION: Queue current edits & immediately download ONE combined PDF with all queued pages
  const handleExportCombinedNow = useCallback(() => {
    const newItems = buildCurrentPauseQueueItems();
    if (newItems.length > 0) {
      onQueueCaptures(newItems);
    }
    onExportCombinedPdf(newItems);
    resetAllAndResume();
  }, [buildCurrentPauseQueueItems, onQueueCaptures, onExportCombinedPdf, resetAllAndResume]);

  const requestResume = useCallback(() => {
    if (hasUnsavedWork()) {
      setShowSavePrompt(true);
    } else {
      resetAllAndResume();
    }
  }, [hasUnsavedWork, resetAllAndResume]);

  const handleCalcKey = useCallback(
    (key: string) => {
      if (key === 'C') setCalcDisplay('');
      else if (key === '⌫') setCalcDisplay((d) => d.slice(0, -1));
      else if (key === '√') {
        const val = parseFloat(evaluateMathExpression(calcDisplay || '0'));
        if (Number.isFinite(val) && val >= 0) {
          const res = String(Math.round(Math.sqrt(val) * 1e10) / 1e10);
          setCalcHistory((h) => [`√(${calcDisplay || '0'}) = ${res}`, ...h.slice(0, 3)]);
          setCalcDisplay(res);
        } else setCalcDisplay('Error');
      } else if (key === 'x²') {
        const val = parseFloat(evaluateMathExpression(calcDisplay || '0'));
        if (Number.isFinite(val)) {
          const res = String(Math.round(val * val * 1e10) / 1e10);
          setCalcHistory((h) => [`(${calcDisplay || '0'})² = ${res}`, ...h.slice(0, 3)]);
          setCalcDisplay(res);
        } else setCalcDisplay('Error');
      } else if (key === '=') {
        const res = evaluateMathExpression(calcDisplay);
        if (res !== 'Error' && calcDisplay.trim()) {
          setCalcHistory((h) => [`${calcDisplay} = ${res}`, ...h.slice(0, 3)]);
        }
        setCalcDisplay(res);
      } else {
        setCalcDisplay((d) => (d === 'Error' ? key : d + key));
      }
    },
    [calcDisplay]
  );

  const commitTextStamp = useCallback(() => {
    if (textInputPos && textDraft.trim()) {
      setActions((prev) => [
        ...prev,
        { kind: 'text', x: textInputPos.x, y: textInputPos.y, text: textDraft.trim(), color, size: brushSize },
      ]);
      setRedoStack([]);
    }
    setTextInputPos(null);
    setTextDraft('');
  }, [textInputPos, textDraft, color, brushSize]);

  return {
    canvasRef,
    tool,
    setTool,
    color,
    setColor,
    brushSize,
    setBrushSize,
    actions,
    setActions,
    redoStack,
    setRedoStack,
    draftAction,
    setDraftAction,
    textInputPos,
    setTextInputPos,
    textDraft,
    setTextDraft,
    cropRect,
    setCropRect,
    noteText,
    setNoteText,
    showNoteBox,
    setShowNoteBox,
    showCalculator,
    setShowCalculator,
    calcDisplay,
    setCalcDisplay,
    calcHistory,
    captures,
    setCaptures,
    showSavePrompt,
    setShowSavePrompt,
    isDrawingRef,
    pointerDownPosRef,
    hasUnsavedWork,
    captureCompositeJpeg,
    handleFullScreenshot,
    resetAllAndResume,
    handleSaveToQueueAndResume,
    handleExportCombinedNow,
    queuedCount,
    requestResume,
    handleCalcKey,
    commitTextStamp,
    currentTime,
    onNotify,
  };
}

export type PauseStudySession = ReturnType<typeof usePauseStudySession>;

// 1. LEFT DOCK — Auto-Opens Immediately on Pause with Write Text Box + Captures + Pause Calculator
export const PauseLeftNoteDock: React.FC<{ session: PauseStudySession }> = ({ session }) => {
  return (
    <aside className="pause-left-dock" aria-label="Pause Study Note Pad">
      <div className="pause-dock-header">
        <span style={{ fontWeight: 800, fontSize: 12, letterSpacing: '0.04em' }}>
          WRITE NOTE @ {formatTime(session.currentTime)}
        </span>
        <button
          type="button"
          className="pause-mini-btn"
          onClick={() =>
            session.setNoteText((n) => `${n}${n && !n.endsWith('\n') ? '\n' : ''}[${formatTime(session.currentTime)}] `)
          }
          title="Insert current timestamp"
        >
          + Time
        </button>
      </div>

      <textarea
        className="pause-dock-textarea"
        placeholder="Paused — write formulas, notes, or key points right away...&#10;&#10;Press Resume, Space, or Backspace when done to Save as PDF or Discard."
        value={session.noteText}
        onChange={(e) => session.setNoteText(e.target.value)}
      />

      {/* Pause-Only Calculator Docked Cleanly Inside Left Sidebar (Zero Clutter on Video!) */}
      {session.showCalculator && (
        <div className="pause-dock-calc">
          <div className="pause-dock-subhead">
            <span><Calculator size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />Calculator</span>
            <button type="button" className="pause-mini-btn" onClick={() => session.setShowCalculator(false)} aria-label="Close calculator">
              <X size={12} />
            </button>
          </div>
          {session.calcHistory.length > 0 && (
            <div className="pause-calc-hist">
              {session.calcHistory.map((h, i) => (
                <div key={i}>{h}</div>
              ))}
            </div>
          )}
          <input
            className="pause-calc-screen"
            value={session.calcDisplay}
            placeholder="0"
            onChange={(e) => session.setCalcDisplay(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                session.handleCalcKey('=');
              }
            }}
          />
          <div className="pause-calc-grid">
            {['C', '⌫', '(', ')', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', '0', '.', '%', '+', '√', 'x²', '^', '='].map(
              (k) => (
                <button
                  key={k}
                  type="button"
                  className={`pause-calc-key ${k === '=' ? 'eq' : ['+', '-', '×', '÷', '^', '%', '√', 'x²'].includes(k) ? 'op' : ''}`}
                  onClick={() => session.handleCalcKey(k)}
                >
                  {k}
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Session Screenshots Strip inside Left Panel */}
      {session.captures.length > 0 && (
        <div className="pause-dock-captures">
          <div className="pause-dock-subhead">
            <span>Captures ({session.captures.length})</span>
            <button
              type="button"
              className="pause-mini-btn"
              onClick={() => session.setShowSavePrompt(true)}
            >
              Save PDF
            </button>
          </div>
          <div className="pause-dock-cap-grid">
            {session.captures.map((c) => (
              <div key={c.id} className="pause-capture-chip">
                <img src={c.jpegDataUrl} alt={c.label} />
                <button
                  type="button"
                  className="pause-capture-del"
                  onClick={() => session.setCaptures((prev) => prev.filter((x) => x.id !== c.id))}
                  title="Remove capture"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
};

// 2. CENTER TRANSPARENT PAINT CANVAS — Zero Toolbars Covering the Video!
export const PausePaintLayer: React.FC<{ session: PauseStudySession }> = ({ session }) => {
  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const syncSize = () => {
      const box = layerRef.current;
      const canvas = session.canvasRef.current;
      if (!box || !canvas) return;
      const rect = box.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvas.width = Math.round(rect.width);
        canvas.height = Math.round(rect.height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          for (const act of session.actions) drawActionOnContext(ctx, act);
        }
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    if (layerRef.current) ro.observe(layerRef.current);
    return () => ro.disconnect();
  }, [session.canvasRef, session.actions]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || session.showSavePrompt) return;
    e.stopPropagation();
    const pt = getLocalPoint(e);
    session.pointerDownPosRef.current = pt;

    if (session.tool === 'text') {
      session.setTextInputPos(pt);
      session.setTextDraft('');
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    session.isDrawingRef.current = true;

    if (session.tool === 'crop') {
      session.setCropRect({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      return;
    }

    if (session.tool === 'pen' || session.tool === 'highlighter' || session.tool === 'eraser') {
      session.setDraftAction({ kind: session.tool, color: session.color, size: session.brushSize, points: [pt] });
    } else {
      session.setDraftAction({
        kind: session.tool,
        color: session.color,
        size: session.brushSize,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!session.isDrawingRef.current) return;
    e.stopPropagation();
    const pt = getLocalPoint(e);
    if (session.tool === 'crop') {
      session.setCropRect((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
      return;
    }
    session.setDraftAction((prev) => {
      if (!prev) return null;
      if (prev.kind === 'pen' || prev.kind === 'highlighter' || prev.kind === 'eraser') {
        return { ...prev, points: [...prev.points, pt] };
      }
      if (prev.kind === 'text') return prev;
      return { ...prev, x2: pt.x, y2: pt.y };
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!session.isDrawingRef.current) return;
    e.stopPropagation();
    session.isDrawingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const pt = getLocalPoint(e);
    const down = session.pointerDownPosRef.current;
    const movedDist = down ? Math.hypot(pt.x - down.x, pt.y - down.y) : 99;

    if (session.tool === 'crop') {
      if (session.cropRect && movedDist >= 16) {
        const cap = session.captureCompositeJpeg(session.cropRect, 'Area Crop Screenshot');
        if (cap) {
          session.setCaptures((prev) => [...prev, cap]);
          session.onNotify(`Area crop captured (${session.captures.length + 1} in session)!`);
        }
      }
      session.setCropRect(null);
      session.setTool('pen');
      return;
    }

    if (movedDist < 4 && !session.hasUnsavedWork() && session.tool !== 'text') {
      session.setDraftAction(null);
      session.resetAllAndResume();
      return;
    }

    if (session.draftAction) {
      const finished = session.draftAction;
      session.setActions((prev) => [...prev, finished]);
      session.setRedoStack([]);
      session.setDraftAction(null);
    }
  };

  const normalizedCropStyle = session.cropRect
    ? {
        left: Math.min(session.cropRect.x1, session.cropRect.x2),
        top: Math.min(session.cropRect.y1, session.cropRect.y2),
        width: Math.abs(session.cropRect.x2 - session.cropRect.x1),
        height: Math.abs(session.cropRect.y2 - session.cropRect.y1),
      }
    : null;

  return (
    <div
      ref={layerRef}
      className="pause-studio-overlay"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <canvas
        ref={session.canvasRef}
        className={`pause-paint-canvas tool-${session.tool}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      />

      {session.tool === 'crop' && (
        <div className="pause-crop-banner">
          Drag a box over any area to screenshot it
        </div>
      )}

      {normalizedCropStyle && (
        <div className="pause-crop-box" style={normalizedCropStyle}>
          <span className="pause-crop-tag">
            {Math.round(normalizedCropStyle.width)} × {Math.round(normalizedCropStyle.height)}
          </span>
        </div>
      )}

      {session.textInputPos && (
        <div
          style={{
            position: 'absolute',
            left: Math.min(session.textInputPos.x, (layerRef.current?.clientWidth ?? 600) - 220),
            top: Math.max(12, session.textInputPos.y - 18),
            zIndex: 28,
            display: 'flex',
            gap: 4,
          }}
        >
          <input
            className="input-field"
            style={{ width: 200, padding: '5px 8px', fontSize: 13, background: 'rgba(12,14,22,0.95)', color: session.color }}
            placeholder="Type text & press Enter..."
            value={session.textDraft}
            autoFocus
            onChange={(e) => session.setTextDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                session.commitTextStamp();
              } else if (e.key === 'Escape') {
                session.setTextInputPos(null);
              }
            }}
          />
          <button type="button" className="btn-primary" style={{ height: 32, padding: '0 10px', fontSize: 12 }} onClick={session.commitTextStamp}>
            Add
          </button>
        </div>
      )}

      {/* Save to Single Combined PDF Queue vs Discard Permission Dialog */}
      {session.showSavePrompt && (
        <div className="pause-confirm-backdrop" onClick={() => session.setShowSavePrompt(false)}>
          <div className="pause-confirm-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Save or Discard Pause Edits">
            <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800, color: '#f8fafc' }}>
              Add pause edits to your Study PDF Queue?
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#cbd5e1', lineHeight: 1.55 }}>
              You have{' '}
              <strong>
                {[
                  session.actions.length > 0 ? `${session.actions.length} paint edit${session.actions.length === 1 ? '' : 's'}` : '',
                  session.captures.length > 0 ? `${session.captures.length} screenshot${session.captures.length === 1 ? '' : 's'}` : '',
                  session.noteText.trim() ? 'written notes' : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
              </strong>
              . Saving captures a screenshot and adds it to <strong>1 combined PDF</strong> for this video
              {session.queuedCount > 0 ? ` (${session.queuedCount} already queued)` : ''} — so you can keep watching and export ONE PDF at the end!
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ height: 36, fontSize: 12.5 }}
                onClick={() => session.setShowSavePrompt(false)}
              >
                Keep Editing
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ height: 36, fontSize: 12.5, background: 'rgba(239,68,68,0.18)', color: '#fca5a5', borderColor: '#ef4444' }}
                onClick={session.resetAllAndResume}
              >
                Discard &amp; Resume
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ height: 36, fontSize: 12.5 }}
                onClick={session.handleSaveToQueueAndResume}
              >
                <Layers size={14} /> Save to PDF Queue &amp; Resume
              </button>
            </div>
            {(session.queuedCount > 0 || session.hasUnsavedWork()) && (
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.12)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11.5, color: '#94a3b8' }}>
                  Done with this video? Download all queued pages in 1 PDF:
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 30, fontSize: 11.5, padding: '0 10px' }}
                  onClick={session.handleExportCombinedNow}
                >
                  <FileDown size={13} /> Export 1 PDF ({session.queuedCount + (session.hasUnsavedWork() ? Math.max(1, session.captures.length) : 0)})
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// 3. RIGHT VERTICAL EDITING TOOLBAR RAIL — Slides Out Smoothly From Hidden Right Door in Fullscreen!
// Zero layout shift / zero video stretching; spam-proof GPU transform animation.
export const PauseRightToolRail: React.FC<{ session: PauseStudySession; open: boolean }> = ({
  session,
  open,
}) => {
  return (
    <div
      className={`pause-door-rail-wrap ${open ? 'is-open' : ''}`}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {/* On-Demand Floating Write Note Popover (opens only when user clicks Write Note in right rail) */}
      {open && session.showNoteBox && (
        <div className="pause-side-popover pause-side-note" role="dialog" aria-label="Pause Write Note Box">
          <div className="pause-panel-head">
            <span>Write Note · {formatTime(session.currentTime)}</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className="pause-mini-btn"
                onClick={() => session.setNoteText((t) => `${t}${t ? '\n' : ''}[${formatTime(session.currentTime)}] `)}
                title="Insert timestamp"
              >
                + Time
              </button>
              <button
                type="button"
                className="pause-mini-btn"
                onClick={() => session.setShowNoteBox(false)}
                aria-label="Close note box"
              >
                <X size={12} />
              </button>
            </div>
          </div>
          <textarea
            className="pause-note-textarea"
            autoFocus
            placeholder="Write formulas, key points, or lecture thoughts... Exported into your PDF on save."
            value={session.noteText}
            onChange={(e) => session.setNoteText(e.target.value)}
          />
          {session.captures.length > 0 && (
            <div className="pause-dock-captures">
              <div className="pause-dock-subhead">
                <span>Saved Captures ({session.captures.length})</span>
              </div>
              <div className="pause-dock-cap-grid">
                {session.captures.map((cap) => (
                  <div key={cap.id} className="pause-capture-chip" title={cap.label}>
                    <img src={cap.jpegDataUrl} alt={cap.label} />
                    <button
                      type="button"
                      className="pause-capture-del"
                      onClick={() => session.setCaptures((prev) => prev.filter((c) => c.id !== cap.id))}
                      aria-label="Remove screenshot"
                    >
                      <X size={10} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* On-Demand Floating Pause Calculator Popover */}
      {open && session.showCalculator && (
        <div
          className="pause-side-popover pause-side-calc"
          style={{ right: session.showNoteBox ? 394 : 74 }}
          role="dialog"
          aria-label="Pause Calculator"
        >
          <div className="pause-panel-head">
            <span>Calculator</span>
            <button
              type="button"
              className="pause-mini-btn"
              onClick={() => session.setShowCalculator(false)}
              aria-label="Close calculator"
            >
              <X size={12} />
            </button>
          </div>
          {session.calcHistory.length > 0 && (
            <div className="pause-calc-hist">
              {session.calcHistory.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          )}
          <input
            className="pause-calc-screen"
            value={session.calcDisplay}
            placeholder="0"
            onChange={(e) => session.setCalcDisplay(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                session.handleCalcKey('=');
              }
            }}
          />
          <div className="pause-calc-grid">
            {['C', '⌫', '(', ')', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', '0', '.', '%', '+', '√', 'x²', '^', '='].map(
              (k) => (
                <button
                  key={k}
                  type="button"
                  className={`pause-calc-key ${k === '=' ? 'eq' : ['÷', '×', '-', '+', '%', '^', '√', 'x²'].includes(k) ? 'op' : ''}`}
                  onClick={() => session.handleCalcKey(k)}
                >
                  {k}
                </button>
              )
            )}
          </div>
        </div>
      )}

      <aside
        className="pause-right-rail pause-right-rail-pro"
        role="toolbar"
        aria-orientation="vertical"
        aria-label="Vertical Pause Editing Tools"
      >
        <button
          type="button"
          className="pause-rail-resume-pro"
          onClick={session.requestResume}
          title="Resume Video (Space / Backspace)"
          aria-label="Resume Video"
        >
          <Play size={14} fill="currentColor" />
          <span>Play</span>
        </button>

        <div className="pause-rail-section-label">Draw</div>
        {/* Pro 2-Column Paint Tool Grid — easy to click, zero bottom clipping! */}
        <div className="pause-rail-grid-2">
          {(
            [
              ['pen', Pencil, 'Pen'],
              ['highlighter', Highlighter, 'Highlighter'],
              ['text', Type, 'Add Text'],
              ['arrow', ArrowUpRight, 'Arrow'],
              ['rect', Square, 'Rectangle'],
              ['circle', Circle, 'Circle'],
              ['line', Minus, 'Line'],
              ['eraser', Eraser, 'Eraser'],
            ] as const
          ).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              className={`pause-rail-btn pause-right-tip ${session.tool === id ? 'active' : ''}`}
              data-tip={label}
              onClick={() => session.setTool(id)}
              title={label}
              aria-label={label}
            >
              <Icon size={16} />
            </button>
          ))}
        </div>

        <div className="pause-rail-divider" />

        {/* 3x2 Color Swatch Palette + Interactive Brush Size Pill */}
        <div className="pause-rail-colors-3">
          {COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`pause-color-dot ${session.color === hex ? 'active' : ''}`}
              style={{ background: hex }}
              onClick={() => {
                session.setColor(hex);
                if (session.tool === 'eraser' || session.tool === 'crop') session.setTool('pen');
              }}
              title={`Color ${hex}`}
              aria-label={`Color ${hex}`}
            />
          ))}
        </div>

        <button
          type="button"
          className="pause-rail-size-pill pause-right-tip"
          data-tip="Cycle Brush Size"
          onClick={() => session.setBrushSize((s) => (s >= 12 ? 2 : s + 3))}
          title={`Brush Size: ${session.brushSize}px (click to cycle)`}
        >
          <span
            className="pause-size-dot"
            style={{
              width: Math.min(12, Math.max(4, session.brushSize)),
              height: Math.min(12, Math.max(4, session.brushSize)),
              background: session.color,
            }}
          />
          <span>{session.brushSize}px</span>
        </button>

        <div className="pause-rail-divider" />

        {/* 3-Column History Controls */}
        <div className="pause-rail-grid-3">
          <button
            type="button"
            className="pause-rail-btn pause-rail-btn-sm pause-right-tip"
            data-tip="Undo"
            disabled={session.actions.length === 0}
            onClick={() => {
              session.setActions((prev) => {
                if (prev.length === 0) return prev;
                session.setRedoStack((r) => [prev[prev.length - 1], ...r]);
                return prev.slice(0, -1);
              });
            }}
            title="Undo"
            aria-label="Undo"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="pause-rail-btn pause-rail-btn-sm pause-right-tip"
            data-tip="Redo"
            disabled={session.redoStack.length === 0}
            onClick={() => {
              session.setRedoStack((prev) => {
                if (prev.length === 0) return prev;
                session.setActions((a) => [...a, prev[0]]);
                return prev.slice(1);
              });
            }}
            title="Redo"
            aria-label="Redo"
          >
            <Redo2 size={14} />
          </button>
          <button
            type="button"
            className="pause-rail-btn pause-rail-btn-sm pause-right-tip"
            data-tip="Clear All"
            disabled={session.actions.length === 0}
            onClick={() => {
              session.setActions([]);
              session.setRedoStack([]);
            }}
            title="Clear Paint"
            aria-label="Clear Paint"
          >
            <Trash2 size={14} />
          </button>
        </div>

        <div className="pause-rail-divider" />

        <div className="pause-rail-section-label">Studio</div>
        {/* 2-Column Capture, Crop, Write Note & Calculator */}
        <div className="pause-rail-grid-2">
          <button
            type="button"
            className="pause-rail-btn pause-right-tip"
            data-tip="Full Snapshot"
            onClick={session.handleFullScreenshot}
            title="Full Screenshot (Video + Paint)"
            aria-label="Full Screenshot"
          >
            <Camera size={16} />
          </button>
          <button
            type="button"
            className={`pause-rail-btn pause-right-tip ${session.tool === 'crop' ? 'accent' : ''}`}
            data-tip="Area Crop"
            onClick={() => {
              session.setTool((t) => (t === 'crop' ? 'pen' : 'crop'));
              session.onNotify('Drag a box over any area to screenshot it!');
            }}
            title="Area Crop Screenshot"
            aria-label="Area Crop Screenshot"
          >
            <Crop size={16} />
          </button>
          <button
            type="button"
            className={`pause-rail-btn pause-right-tip ${session.showNoteBox ? 'accent' : ''}`}
            data-tip="Write Note"
            onClick={() => session.setShowNoteBox((s) => !s)}
            title="Toggle Write Note Box"
            aria-label="Toggle Write Note Box"
          >
            <StickyNote size={16} />
          </button>
          <button
            type="button"
            className={`pause-rail-btn pause-right-tip ${session.showCalculator ? 'accent' : ''}`}
            data-tip="Calculator"
            onClick={() => session.setShowCalculator((s) => !s)}
            title="Toggle Pause-Screen Calculator"
            aria-label="Toggle Calculator"
          >
            <Calculator size={16} />
          </button>
        </div>

        {session.hasUnsavedWork() && (
          <button
            type="button"
            className="pause-rail-save-pro"
            onClick={session.handleSaveToQueueAndResume}
            title="Save screenshot & notes to PDF Queue and Resume"
            aria-label="Save to PDF Queue"
          >
            <Check size={14} strokeWidth={2.8} />
            <span>Save</span>
          </button>
        )}
        {session.queuedCount > 0 && (
          <button
            type="button"
            className="pause-rail-export-pro"
            onClick={session.handleExportCombinedNow}
            title={`Download 1 Combined PDF (${session.queuedCount} queued page${session.queuedCount === 1 ? '' : 's'})`}
            aria-label={`Export 1 Combined PDF (${session.queuedCount} pages)`}
          >
            <FileDown size={14} />
            <span>PDF ({session.queuedCount})</span>
          </button>
        )}
      </aside>
    </div>
  );
};

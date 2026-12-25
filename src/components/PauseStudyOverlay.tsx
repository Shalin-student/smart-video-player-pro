import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Bold,
  Bookmark as BookmarkIcon,
  Calculator,
  Camera,
  Check,
  ChevronDown,
  Circle,
  Copy,
  Crop,
  Diamond,
  Edit3,
  Eraser,
  FileDown,
  Hexagon,
  Italic,
  Layers,
  MessageSquare,
  Minus,
  Move,
  PaintBucket,
  Paintbrush,
  Pencil,
  Pipette,
  Play,
  Redo2,
  Sliders,
  Square,
  SquareDashed,
  Star,
  StickyNote,
  Strikethrough,
  Timer,
  Trash2,
  Triangle,
  Type,
  Underline,
  Undo2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  BoundingBox,
  BrushStyle,
  DEFAULT_TEXT_FORMAT,
  PAINT_COLORS_ROW1,
  PAINT_COLORS_ROW2,
  PaintAction,
  PaintTool,
  ShapeFillMode,
  ShapeKind,
  TextAction,
  TextFormatting,
  drawActionOnContext,
  evaluateMathExpression,
  getActionBounds,
  hitTestActions,
  isShapeTool,
  makeActionId,
  resizeActionFromSE,
  translateAction,
} from '../lib/pauseCanvas';
import { PdfCaptureItem } from '../lib/pdfExport';
import { PdfQueueItem } from '../types/player';
import { formatTime } from '../utils/format';

export type { PaintTool } from '../lib/pauseCanvas';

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
  const [brushStyle, setBrushStyle] = useState<BrushStyle>('pen');
  const [shapeFillMode, setShapeFillMode] = useState<ShapeFillMode>('none');
  const [color, setColor] = useState<string>('#ffe033');
  const [brushSize, setBrushSize] = useState<number>(4);
  const [textFormat, setTextFormat] = useState<TextFormatting>(DEFAULT_TEXT_FORMAT);
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  // Full-snapshot undo/redo history so move, resize, edit-text, fill, and delete all undo cleanly!
  const [actions, setActions] = useState<PaintAction[]>([]);
  const [undoHistory, setUndoHistory] = useState<PaintAction[][]>([]);
  const [redoHistory, setRedoHistory] = useState<PaintAction[][]>([]);

  const [draftAction, setDraftAction] = useState<PaintAction | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<{
    id: string | null;
    x: number;
    y: number;
    width: number;
    text: string;
  } | null>(null);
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

  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const commitActionsChange = useCallback((next: PaintAction[] | ((prev: PaintAction[]) => PaintAction[])) => {
    setActions((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      setUndoHistory((h) => [...h.slice(-39), prev]);
      setRedoHistory([]);
      return resolved;
    });
  }, []);

  const undo = useCallback(() => {
    setUndoHistory((hist) => {
      if (hist.length === 0) return hist;
      const previous = hist[hist.length - 1];
      setRedoHistory((r) => [actionsRef.current, ...r.slice(0, 39)]);
      setActions(previous);
      setSelectedId(null);
      return hist.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setRedoHistory((hist) => {
      if (hist.length === 0) return hist;
      const next = hist[0];
      setUndoHistory((u) => [...u.slice(-39), actionsRef.current]);
      setActions(next);
      setSelectedId(null);
      return hist.slice(1);
    });
  }, []);

  const clearAllActions = useCallback(() => {
    if (actionsRef.current.length === 0) return;
    commitActionsChange([]);
    setSelectedId(null);
    setEditingText(null);
  }, [commitActionsChange]);

  const deleteSelectedAction = useCallback(() => {
    if (!selectedId) return;
    commitActionsChange((prev) => prev.filter((a) => a.id !== selectedId));
    setSelectedId(null);
  }, [selectedId, commitActionsChange]);

  const duplicateSelectedAction = useCallback(() => {
    if (!selectedId) return;
    const found = actionsRef.current.find((a) => a.id === selectedId);
    if (!found) return;
    const copy = { ...translateAction(found, 22, 22), id: makeActionId() };
    commitActionsChange((prev) => [...prev, copy]);
    setSelectedId(copy.id);
  }, [selectedId, commitActionsChange]);

  // Apply text formatting updates live to both default textFormat AND any selected/editing TextAction!
  const updateTextFormat = useCallback(
    (patch: Partial<TextFormatting>) => {
      setTextFormat((prev) => ({ ...prev, ...patch }));
      if (selectedId) {
        const target = actionsRef.current.find((a) => a.id === selectedId);
        if (target && target.kind === 'text') {
          commitActionsChange((prev) =>
            prev.map((a) => (a.id === selectedId && a.kind === 'text' ? { ...a, ...patch } : a))
          );
        }
      }
    },
    [selectedId, commitActionsChange]
  );

  // Apply color changes live to selected text or shape too!
  const selectColor = useCallback(
    (hex: string) => {
      setColor(hex);
      if (tool === 'eraser' || tool === 'crop' || tool === 'eyedropper') {
        setTool('pen');
      }
      if (selectedId) {
        const target = actionsRef.current.find((a) => a.id === selectedId);
        if (target && target.kind !== 'eraser') {
          commitActionsChange((prev) =>
            prev.map((a) => (a.id === selectedId ? { ...a, color: hex } : a))
          );
        }
      }
    },
    [tool, selectedId, commitActionsChange]
  );

  const selectedAction = useMemo(
    () => (selectedId ? actions.find((a) => a.id === selectedId) ?? null : null),
    [actions, selectedId]
  );

  // Sync Text Sub-Bar toggles when selecting an existing text box
  useEffect(() => {
    if (selectedAction && selectedAction.kind === 'text') {
      setTextFormat({
        fontSize: selectedAction.fontSize,
        bold: selectedAction.bold,
        italic: selectedAction.italic,
        underline: selectedAction.underline,
        strikethrough: selectedAction.strikethrough,
        align: selectedAction.align,
        bgFill: selectedAction.bgFill,
      });
      setColor(selectedAction.color);
    }
  }, [selectedAction?.id]);

  const hasUnsavedWork = useCallback(
    () => actions.length > 0 || noteText.trim().length > 0 || captures.length > 0,
    [actions.length, noteText, captures.length]
  );

  // Auto-clear temporary pause edits whenever overlay exits
  useEffect(() => {
    if (!active) {
      setActions([]);
      setUndoHistory([]);
      setRedoHistory([]);
      setDraftAction(null);
      setSelectedId(null);
      setEditingText(null);
      setCropRect(null);
      setNoteText('');
      setShowNoteBox(false);
      setShowCalculator(false);
      setCalcDisplay('');
      setCalcHistory([]);
      setCaptures([]);
      setShowSavePrompt(false);
      setZoomLevel(1);
      setTool('pen');
    }
  }, [active]);

  // Redraw canvas whenever actions, draft, or active editing text change
  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const act of actions) {
      // Hide original text box while actively editing it inline so there's no double-render ghost!
      if (editingText?.id && act.id === editingText.id) continue;
      drawActionOnContext(ctx, act);
    }
    if (draftAction) drawActionOnContext(ctx, draftAction);
  }, [active, actions, draftAction, editingText?.id]);

  const startEditingExistingText = useCallback((act: TextAction) => {
    setSelectedId(act.id);
    setTextFormat({
      fontSize: act.fontSize,
      bold: act.bold,
      italic: act.italic,
      underline: act.underline,
      strikethrough: act.strikethrough,
      align: act.align,
      bgFill: act.bgFill,
    });
    setColor(act.color);
    const bounds = getActionBounds(act, canvasRef.current?.getContext('2d'));
    setEditingText({
      id: act.id,
      x: act.x,
      y: act.y,
      width: Math.max(160, act.width ?? bounds.w - 20),
      text: act.text,
    });
  }, []);

  const commitEditingText = useCallback(() => {
    if (!editingText) return;
    const trimmed = editingText.text.trimEnd();
    if (!trimmed.trim()) {
      // If editing an existing text box and user cleared all text, remove it cleanly
      if (editingText.id) {
        commitActionsChange((prev) => prev.filter((a) => a.id !== editingText.id));
      }
      setEditingText(null);
      setSelectedId(null);
      return;
    }

    if (editingText.id) {
      const targetId = editingText.id;
      commitActionsChange((prev) =>
        prev.map((a) =>
          a.id === targetId && a.kind === 'text'
            ? {
                ...a,
                x: editingText.x,
                y: editingText.y,
                width: editingText.width,
                text: trimmed,
                color,
                ...textFormat,
              }
            : a
        )
      );
      setSelectedId(targetId);
    } else {
      const newAct: TextAction = {
        id: makeActionId(),
        kind: 'text',
        x: editingText.x,
        y: editingText.y,
        width: editingText.width,
        text: trimmed,
        color,
        size: brushSize,
        ...textFormat,
      };
      commitActionsChange((prev) => [...prev, newAct]);
      setSelectedId(newAct.id);
    }
    setEditingText(null);
  }, [editingText, color, brushSize, textFormat, commitActionsChange]);

  // Sample pixel color directly from paused video frame (Eyedropper tool!)
  const sampleColorAtPoint = useCallback(
    (x: number, y: number) => {
      const canvas = canvasRef.current;
      const videoEl = videoRef.current;
      if (!canvas) return;
      try {
        const tmp = document.createElement('canvas');
        tmp.width = canvas.width;
        tmp.height = canvas.height;
        const ctx = tmp.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#090b10';
        ctx.fillRect(0, 0, tmp.width, tmp.height);
        if (videoEl && videoEl.videoWidth > 0 && !corsBypass) {
          const vidAspect = videoEl.videoWidth / videoEl.videoHeight;
          const boxAspect = tmp.width / tmp.height;
          let drawW = tmp.width;
          let drawH = tmp.height;
          let drawX = 0;
          let drawY = 0;
          if (vidAspect > boxAspect) {
            drawH = tmp.width / vidAspect;
            drawY = (tmp.height - drawH) / 2;
          } else {
            drawW = tmp.height * vidAspect;
            drawX = (tmp.width - drawW) / 2;
          }
          ctx.drawImage(videoEl, drawX, drawY, drawW, drawH);
        }
        ctx.drawImage(canvas, 0, 0);
        const px = ctx.getImageData(Math.max(0, Math.min(tmp.width - 1, Math.round(x))), Math.max(0, Math.min(tmp.height - 1, Math.round(y))), 1, 1).data;
        const hex = `#${[px[0], px[1], px[2]].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
        setColor(hex);
        setTool('pen');
        onNotify(`Picked color ${hex.toUpperCase()}`);
      } catch {
        onNotify('Color picker works best on local videos');
      }
    },
    [videoRef, corsBypass, onNotify]
  );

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
    setUndoHistory([]);
    setRedoHistory([]);
    setDraftAction(null);
    setSelectedId(null);
    setEditingText(null);
    setCropRect(null);
    setNoteText('');
    setShowCalculator(false);
    setShowNoteBox(false);
    setCaptures([]);
    setShowSavePrompt(false);
    setZoomLevel(1);
    onResumeConfirmed();
  }, [onResumeConfirmed]);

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

  const handleSaveToQueueAndResume = useCallback(() => {
    const newItems = buildCurrentPauseQueueItems();
    if (newItems.length > 0) {
      onQueueCaptures(newItems);
      const nextTotal = queuedCount + newItems.length;
      onNotify(`Saved to PDF Queue (${nextTotal} page${nextTotal === 1 ? '' : 's'} ready) — Export 1 PDF anytime!`);
    }
    resetAllAndResume();
  }, [buildCurrentPauseQueueItems, onQueueCaptures, queuedCount, onNotify, resetAllAndResume]);

  const handleExportCombinedNow = useCallback(() => {
    const newItems = buildCurrentPauseQueueItems();
    if (newItems.length > 0) {
      onQueueCaptures(newItems);
    }
    onExportCombinedPdf(newItems);
    resetAllAndResume();
  }, [buildCurrentPauseQueueItems, onQueueCaptures, onExportCombinedPdf, resetAllAndResume]);

  const requestResume = useCallback(() => {
    if (editingText) commitEditingText();
    if (hasUnsavedWork()) {
      setShowSavePrompt(true);
    } else {
      resetAllAndResume();
    }
  }, [editingText, commitEditingText, hasUnsavedWork, resetAllAndResume]);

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

  return {
    canvasRef,
    tool,
    setTool,
    brushStyle,
    setBrushStyle,
    shapeFillMode,
    setShapeFillMode,
    color,
    setColor: selectColor,
    brushSize,
    setBrushSize,
    textFormat,
    updateTextFormat,
    zoomLevel,
    setZoomLevel,
    actions,
    setActions,
    commitActionsChange,
    canUndo: undoHistory.length > 0,
    canRedo: redoHistory.length > 0,
    undo,
    redo,
    clearAllActions,
    selectedId,
    setSelectedId,
    selectedAction,
    deleteSelectedAction,
    duplicateSelectedAction,
    draftAction,
    setDraftAction,
    editingText,
    setEditingText,
    startEditingExistingText,
    commitEditingText,
    sampleColorAtPoint,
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
    currentTime,
    onNotify,
  };
}

export type PauseStudySession = ReturnType<typeof usePauseStudySession>;

// ============================================================================
// 1. INTERACTIVE VECTOR PAINT & TEXT SELECTION CANVAS OVERLAY
// ============================================================================
export const PausePaintLayer: React.FC<{ session: PauseStudySession }> = ({ session }) => {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const inlineTextRef = useRef<HTMLTextAreaElement | null>(null);

  // Drag-move or drag-resize state for selected object
  const dragStateRef = useRef<{
    mode: 'move' | 'resize';
    actionId: string;
    startPt: { x: number; y: number };
    origAction: PaintAction;
    origBounds: BoundingBox;
    snapshotBefore: PaintAction[];
    moved: boolean;
  } | null>(null);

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
          for (const act of session.actions) {
            if (session.editingText?.id && act.id === session.editingText.id) continue;
            drawActionOnContext(ctx, act);
          }
        }
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    if (layerRef.current) ro.observe(layerRef.current);
    return () => ro.disconnect();
  }, [session.canvasRef, session.actions, session.editingText?.id]);

  // Auto-focus inline text box cleanly when opened
  useEffect(() => {
    if (session.editingText) {
      window.setTimeout(() => {
        const el = inlineTextRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      }, 20);
    }
  }, [session.editingText?.id, session.editingText?.x, session.editingText?.y]);

  const getLocalPoint = (e: React.PointerEvent<HTMLElement>) => {
    const box = layerRef.current;
    if (!box) return { x: 0, y: 0 };
    const rect = box.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || session.showSavePrompt) return;
    e.stopPropagation();

    // Commit any active inline text box first before starting another canvas action
    if (session.editingText) {
      session.commitEditingText();
      return;
    }

    const pt = getLocalPoint(e);
    session.pointerDownPosRef.current = pt;
    const ctx = session.canvasRef.current?.getContext('2d');

    // EYEDROPPER: pick color directly from paused video frame!
    if (session.tool === 'eyedropper') {
      session.sampleColorAtPoint(pt.x, pt.y);
      return;
    }

    // ZOOM: cycle 1x -> 1.5x -> 2x -> 1x
    if (session.tool === 'zoom') {
      session.setZoomLevel((z) => {
        const next = z < 1.4 ? 1.5 : z < 1.9 ? 2 : 1;
        session.onNotify(`Canvas Zoom ${next}×`);
        return next;
      });
      return;
    }

    // FILL BUCKET: click any closed shape to fill it with active color!
    if (session.tool === 'fill') {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      if (hit && isShapeTool(hit.kind) && hit.kind !== 'line' && hit.kind !== 'arrow') {
        session.commitActionsChange((prev) =>
          prev.map((a) =>
            a.id === hit.id && isShapeTool(a.kind)
              ? { ...a, fillColor: session.color, fillMode: 'solid' }
              : a
          )
        );
        session.setSelectedId(hit.id);
      } else {
        session.setShapeFillMode((m) => (m === 'solid' ? 'soft' : 'solid'));
        session.onNotify('Shape fill active — click a shape or draw a filled shape');
      }
      return;
    }

    // SELECTION TOOL: hit-test any text box, shape, or drawing to select & drag!
    if (session.tool === 'select') {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      if (hit) {
        session.setSelectedId(hit.id);
        const origBounds = getActionBounds(hit, ctx);
        dragStateRef.current = {
          mode: 'move',
          actionId: hit.id,
          startPt: pt,
          origAction: hit,
          origBounds,
          snapshotBefore: session.actions,
          moved: false,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        session.setSelectedId(null);
      }
      return;
    }

    // TEXT TOOL: click existing text box to re-edit it, OR click empty spot to create new WYSIWYG text box!
    if (session.tool === 'text') {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      if (hit && hit.kind === 'text') {
        session.startEditingExistingText(hit);
        return;
      }
      const boxW = layerRef.current?.clientWidth ?? 800;
      const clampedX = Math.max(12, Math.min(pt.x, boxW - 240));
      const clampedY = Math.max(82, pt.y - 16);
      session.setSelectedId(null);
      session.setEditingText({
        id: null,
        x: clampedX,
        y: clampedY,
        width: 240,
        text: '',
      });
      return;
    }

    // Also allow clicking an existing text box directly in Pen/Eraser? Wait: with Eraser, clicking a text box deletes it cleanly!
    if (session.tool === 'eraser') {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      if (hit && (hit.kind === 'text' || isShapeTool(hit.kind))) {
        session.commitActionsChange((prev) => prev.filter((a) => a.id !== hit.id));
        if (session.selectedId === hit.id) session.setSelectedId(null);
        return;
      }
    }

    // Freehand / Shape / Crop drawing
    session.setSelectedId(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    session.isDrawingRef.current = true;

    if (session.tool === 'crop') {
      session.setCropRect({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      return;
    }

    if (session.tool === 'pen' || session.tool === 'highlighter' || session.tool === 'eraser') {
      session.setDraftAction({
        id: makeActionId(),
        kind: session.tool,
        brushStyle: session.tool === 'highlighter' ? 'highlighter' : session.brushStyle,
        color: session.color,
        size: session.brushSize,
        points: [pt],
      });
    } else if (isShapeTool(session.tool)) {
      session.setDraftAction({
        id: makeActionId(),
        kind: session.tool,
        color: session.color,
        size: session.brushSize,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        fillColor: session.color,
        fillMode: session.shapeFillMode,
      });
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Moving/resizing selected object via canvas drag
    if (dragStateRef.current) {
      e.stopPropagation();
      const pt = getLocalPoint(e);
      const drag = dragStateRef.current;
      const dx = pt.x - drag.startPt.x;
      const dy = pt.y - drag.startPt.y;
      if (Math.hypot(dx, dy) >= 2) drag.moved = true;
      const updated =
        drag.mode === 'move'
          ? translateAction(drag.origAction, dx, dy)
          : resizeActionFromSE(drag.origAction, drag.origBounds, dx, dy);
      session.setActions((prev) => prev.map((a) => (a.id === drag.actionId ? updated : a)));
      return;
    }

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

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current) {
      e.stopPropagation();
      const drag = dragStateRef.current;
      dragStateRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (drag.moved) {
        // Record the pre-drag snapshot into undo history cleanly
        session.commitActionsChange((cur) => cur);
      }
      return;
    }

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

    if (session.draftAction) {
      const finished = session.draftAction;
      // Ignore accidental zero-size shape clicks
      if (isShapeTool(finished.kind) && movedDist < 5) {
        session.setDraftAction(null);
        return;
      }
      session.commitActionsChange((prev) => [...prev, finished]);
      if (isShapeTool(finished.kind)) {
        session.setSelectedId(finished.id);
      }
      session.setDraftAction(null);
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const box = layerRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const hit = hitTestActions(
      session.actions,
      e.clientX - rect.left,
      e.clientY - rect.top,
      session.canvasRef.current?.getContext('2d')
    );
    if (hit && hit.kind === 'text') {
      session.startEditingExistingText(hit);
    }
  };

  // Selection overlay box drag/resize handlers (works regardless of active tool once selected!)
  const startSelectionOverlayDrag = (
    e: React.PointerEvent<HTMLElement>,
    mode: 'move' | 'resize'
  ) => {
    if (!session.selectedAction) return;
    e.stopPropagation();
    e.preventDefault();
    const pt = getLocalPoint(e);
    const origBounds = getActionBounds(
      session.selectedAction,
      session.canvasRef.current?.getContext('2d')
    );
    dragStateRef.current = {
      mode,
      actionId: session.selectedAction.id,
      startPt: pt,
      origAction: session.selectedAction,
      origBounds,
      snapshotBefore: session.actions,
      moved: false,
    };
    const onMove = (ev: PointerEvent) => {
      const box = layerRef.current;
      const drag = dragStateRef.current;
      if (!box || !drag) return;
      const rect = box.getBoundingClientRect();
      const dx = ev.clientX - rect.left - drag.startPt.x;
      const dy = ev.clientY - rect.top - drag.startPt.y;
      if (Math.hypot(dx, dy) >= 2) drag.moved = true;
      const updated =
        drag.mode === 'move'
          ? translateAction(drag.origAction, dx, dy)
          : resizeActionFromSE(drag.origAction, drag.origBounds, dx, dy);
      session.setActions((prev) => prev.map((a) => (a.id === drag.actionId ? updated : a)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (dragStateRef.current?.moved) {
        session.commitActionsChange((cur) => cur);
      }
      dragStateRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const selectedBounds = useMemo(() => {
    if (!session.selectedAction || session.editingText?.id === session.selectedAction.id) return null;
    return getActionBounds(session.selectedAction, session.canvasRef.current?.getContext('2d'));
  }, [session.selectedAction, session.editingText?.id, session.actions]);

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
      style={
        session.zoomLevel !== 1
          ? { transform: `scale(${session.zoomLevel})`, transformOrigin: 'center center' }
          : undefined
      }
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <canvas
        ref={session.canvasRef}
        className={`pause-paint-canvas tool-${session.tool}`}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onDoubleClick={handleCanvasDoubleClick}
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

      {/* Interactive Selection Frame: Grab & Drag to Move, SE Handle to Resize, Click Edit to Re-Edit Text! */}
      {selectedBounds && session.selectedAction && (
        <div
          className="pause-selection-box"
          style={{
            left: selectedBounds.x,
            top: selectedBounds.y,
            width: selectedBounds.w,
            height: selectedBounds.h,
          }}
          onPointerDown={(e) => startSelectionOverlayDrag(e, 'move')}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (session.selectedAction?.kind === 'text') {
              session.startEditingExistingText(session.selectedAction);
            }
          }}
        >
          <div
            className="pause-sel-toolbar"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="pause-sel-drag-hint" title="Drag anywhere inside box to move">
              <Move size={11} /> Move
            </span>
            {session.selectedAction.kind === 'text' && (
              <button
                type="button"
                className="pause-sel-act"
                onClick={() =>
                  session.selectedAction?.kind === 'text' &&
                  session.startEditingExistingText(session.selectedAction)
                }
                title="Edit text (or double-click)"
              >
                <Edit3 size={11} /> Edit
              </button>
            )}
            <button
              type="button"
              className="pause-sel-act"
              onClick={session.duplicateSelectedAction}
              title="Duplicate"
            >
              <Copy size={11} />
            </button>
            <button
              type="button"
              className="pause-sel-act danger"
              onClick={session.deleteSelectedAction}
              title="Delete (Del)"
            >
              <Trash2 size={11} />
            </button>
          </div>

          <div
            className="pause-sel-handle-se"
            onPointerDown={(e) => startSelectionOverlayDrag(e, 'resize')}
            title="Drag to resize"
          />
        </div>
      )}

      {/* Live On-Canvas WYSIWYG Rich Text Editor (100% shortcut-safe while typing B, T, F, M, Space!) */}
      {session.editingText && (
        <div
          className="pause-inline-text-box"
          style={{
            left: session.editingText.x,
            top: session.editingText.y,
            minWidth: Math.max(180, session.editingText.width),
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <textarea
            ref={inlineTextRef}
            className="pause-inline-textarea"
            rows={Math.max(1, session.editingText.text.split('\n').length)}
            placeholder="Type text here… (Enter = Done, Shift+Enter = New Line)"
            value={session.editingText.text}
            style={{
              width: Math.max(180, session.editingText.width),
              fontSize: `${session.textFormat.fontSize}px`,
              fontWeight: session.textFormat.bold ? 700 : 500,
              fontStyle: session.textFormat.italic ? 'italic' : 'normal',
              textDecoration: [
                session.textFormat.underline ? 'underline' : '',
                session.textFormat.strikethrough ? 'line-through' : '',
              ]
                .filter(Boolean)
                .join(' ') || 'none',
              textAlign: session.textFormat.align,
              color: session.color,
              background: session.textFormat.bgFill ? 'rgba(10, 12, 20, 0.85)' : 'rgba(10, 12, 20, 0.25)',
            }}
            onChange={(e) =>
              session.setEditingText((prev) => (prev ? { ...prev, text: e.target.value } : null))
            }
            onKeyDown={(e) => {
              // Strictly isolate ALL keystrokes (B, T, F, M, Space, etc.) inside this text editor!
              e.stopPropagation();
              if ((e.key === 'Enter' && !e.shiftKey) || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                e.preventDefault();
                session.commitEditingText();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                session.setEditingText(null);
              }
            }}
            onKeyUp={(e) => e.stopPropagation()}
          />
          <div className="pause-inline-text-actions">
            <button
              type="button"
              className="pause-inline-done-btn"
              onClick={session.commitEditingText}
              title="Commit text (Enter)"
            >
              <Check size={12} /> Done
            </button>
            <button
              type="button"
              className="pause-inline-cancel-btn"
              onClick={() => session.setEditingText(null)}
              title="Cancel (Esc)"
            >
              <X size={12} />
            </button>
          </div>
        </div>
      )}

      {/* Save to Single Combined PDF Queue vs Discard Permission Dialog */}
      {session.showSavePrompt && (
        <div className="pause-confirm-backdrop" onClick={() => session.setShowSavePrompt(false)}>
          <div
            className="pause-confirm-card"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Save or Discard Pause Edits"
          >
            <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800, color: '#f8fafc' }}>
              Add pause edits to your Study PDF Queue?
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#cbd5e1', lineHeight: 1.55 }}>
              You have{' '}
              <strong>
                {[
                  session.actions.length > 0
                    ? `${session.actions.length} paint edit${session.actions.length === 1 ? '' : 's'}`
                    : '',
                  session.captures.length > 0
                    ? `${session.captures.length} screenshot${session.captures.length === 1 ? '' : 's'}`
                    : '',
                  session.noteText.trim() ? 'written notes' : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
              </strong>
              . Saving captures a screenshot and adds it to <strong>1 combined PDF</strong> for this video
              {session.queuedCount > 0 ? ` (${session.queuedCount} already queued)` : ''}.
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
                style={{
                  height: 36,
                  fontSize: 12.5,
                  background: 'rgba(239,68,68,0.18)',
                  color: '#fca5a5',
                  borderColor: '#ef4444',
                }}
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
              <div
                style={{
                  marginTop: 12,
                  paddingTop: 10,
                  borderTop: '1px solid rgba(255,255,255,0.12)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 11.5, color: '#94a3b8' }}>
                  Done with this video? Download all queued pages in 1 PDF:
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 30, fontSize: 11.5, padding: '0 10px' }}
                  onClick={session.handleExportCombinedNow}
                >
                  <FileDown size={13} /> Export 1 PDF (
                  {session.queuedCount + (session.hasUnsavedWork() ? Math.max(1, session.captures.length) : 0)})
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. PRO MS PAINT-STYLE TOP STUDIO RIBBON BAR (Exact Layout from Images 1 & 2!)
//    Left/Center Box: Play | Selection | Tools | Brushes | Shapes | Colors | History
//    Right Box: Bookmarks | Filters | Timer | Snapshot | Crop | Note | Calc | Save/PDF
//    Sub-Bar (when Text active/selected): Size | B I U S | Align | Background fill
// ============================================================================

const SHAPE_GALLERY: { id: ShapeKind; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'line', label: 'Line', icon: Minus },
  { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
  { id: 'circle', label: 'Oval / Circle', icon: Circle },
  { id: 'rect', label: 'Rectangle', icon: Square },
  { id: 'roundRect', label: 'Rounded Rectangle', icon: Square },
  { id: 'triangle', label: 'Triangle', icon: Triangle },
  { id: 'rightTriangle', label: 'Right Triangle', icon: Triangle },
  { id: 'diamond', label: 'Diamond', icon: Diamond },
  { id: 'hexagon', label: 'Hexagon', icon: Hexagon },
  { id: 'arrowRight', label: 'Right Arrow', icon: ArrowRight },
  { id: 'arrowLeft', label: 'Left Arrow', icon: ArrowLeft },
  { id: 'arrowUp', label: 'Up Arrow', icon: ArrowUp },
  { id: 'arrowDown', label: 'Down Arrow', icon: ArrowDown },
  { id: 'star', label: 'Star', icon: Star },
  { id: 'callout', label: 'Callout Bubble', icon: MessageSquare },
];

export interface PauseTopStudioRibbonProps {
  session: PauseStudySession;
  open: boolean;
  notesCount: number;
  timerRunning: boolean;
  studioOpen: boolean;
  studioTab: 'bookmarks' | 'filters' | 'timer';
  onToggleStudioTab: (tab: 'bookmarks' | 'filters' | 'timer') => void;
}

export const PauseTopStudioRibbon: React.FC<PauseTopStudioRibbonProps> = ({
  session,
  open,
  notesCount,
  timerRunning,
  studioOpen,
  studioTab,
  onToggleStudioTab,
}) => {
  const [showBrushesMenu, setShowBrushesMenu] = useState(false);
  const [showShapesMore, setShowShapesMore] = useState(false);

  const showTextSubbar =
    open &&
    (session.tool === 'text' ||
      Boolean(session.editingText) ||
      session.selectedAction?.kind === 'text');

  useEffect(() => {
    if (!open) {
      setShowBrushesMenu(false);
      setShowShapesMore(false);
    }
  }, [open]);

  return (
    <div
      className={`pause-top-ribbon-shell ${open ? 'is-open' : ''}`}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {/* Main Unified Top Ribbon (Left Paint Bar + Vertical Divider + Right Studio Bar) */}
      <div className="pause-top-ribbon" role="toolbar" aria-label="Pause Paint & Studio Ribbon">
        {/* === LEFT SECTION: PLAY + PAINT RIBBON (Image 1 & Image 2 Left Red Box) === */}
        <div className="pause-ribbon-paint-side">
          {/* Play / Resume */}
          <button
            type="button"
            className="pause-ribbon-play-btn"
            onClick={session.requestResume}
            title="Resume Video"
            aria-label="Resume Video"
          >
            <Play size={14} fill="currentColor" />
            <span>Play</span>
          </button>

          <div className="pause-ribbon-sep" />

          {/* Selection (Select, Grab & Move, Resize, Double-Click to Re-Edit!) */}
          <div className="pause-ribbon-group">
            <button
              type="button"
              className={`pause-ribbon-tall-btn ${session.tool === 'select' ? 'active' : ''}`}
              onClick={() => session.setTool('select')}
              title="Select, Move, Resize & Click Text to Re-Edit"
              aria-label="Selection tool"
            >
              <SquareDashed size={18} />
              <span>Select</span>
            </button>
          </div>

          <div className="pause-ribbon-sep" />

          {/* Tools (2x3 MS Paint Grid: Pencil, Fill Bucket, Text A, Eraser, Eyedropper, Zoom) */}
          <div className="pause-ribbon-group">
            <div className="pause-ribbon-tools-grid">
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'pen' ? 'active' : ''}`}
                onClick={() => session.setTool('pen')}
                title="Pencil / Pen"
                aria-label="Pen"
              >
                <Pencil size={14} />
              </button>
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'fill' ? 'active' : ''}`}
                onClick={() => session.setTool('fill')}
                title="Fill Bucket (click shape to fill)"
                aria-label="Fill bucket"
              >
                <PaintBucket size={14} />
              </button>
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'text' ? 'active' : ''}`}
                onClick={() => session.setTool('text')}
                title="Text Box (click anywhere to type or click existing text to edit)"
                aria-label="Text tool"
              >
                <Type size={14} />
              </button>
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'eraser' ? 'active' : ''}`}
                onClick={() => session.setTool('eraser')}
                title="Eraser (click object or swipe)"
                aria-label="Eraser"
              >
                <Eraser size={14} />
              </button>
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'eyedropper' ? 'active' : ''}`}
                onClick={() => session.setTool('eyedropper')}
                title="Color Picker (pick color from video frame)"
                aria-label="Color picker"
              >
                <Pipette size={14} />
              </button>
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'zoom' || session.zoomLevel > 1 ? 'active' : ''}`}
                onClick={() => session.setTool('zoom')}
                title={`Zoom (${session.zoomLevel}× — click canvas to cycle)`}
                aria-label="Zoom tool"
              >
                <ZoomIn size={14} />
              </button>
            </div>
            <span className="pause-ribbon-group-lbl">Tools</span>
          </div>

          <div className="pause-ribbon-sep" />

          {/* Brushes Dropdown (Pen / Highlighter / Calligraphy / Dashed + Size) */}
          <div className="pause-ribbon-group pause-ribbon-pop-anchor">
            <button
              type="button"
              className={`pause-ribbon-tall-btn ${showBrushesMenu || session.tool === 'highlighter' ? 'active' : ''}`}
              onClick={() => {
                setShowBrushesMenu((v) => !v);
                setShowShapesMore(false);
              }}
              title="Brushes & Thickness"
              aria-label="Brushes"
            >
              <Paintbrush size={17} />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                {session.brushSize}px <ChevronDown size={10} />
              </span>
            </button>
            {showBrushesMenu && (
              <div className="pause-ribbon-dropdown">
                <div className="pause-drop-title">Brush Style</div>
                <div className="pause-drop-grid-2">
                  {(
                    [
                      ['pen', 'Marker Pen'],
                      ['highlighter', 'Highlighter'],
                      ['calligraphy', 'Calligraphy'],
                      ['dashed', 'Dashed Line'],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      className={`pause-drop-opt ${session.brushStyle === id ? 'active' : ''}`}
                      onClick={() => {
                        session.setBrushStyle(id);
                        session.setTool(id === 'highlighter' ? 'highlighter' : 'pen');
                        setShowBrushesMenu(false);
                      }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="pause-drop-title" style={{ marginTop: 8 }}>
                  Size ({session.brushSize}px)
                </div>
                <div className="pause-drop-sizes">
                  {[2, 4, 6, 10, 16].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className={`pause-drop-opt ${session.brushSize === sz ? 'active' : ''}`}
                      onClick={() => {
                        session.setBrushSize(sz);
                        setShowBrushesMenu(false);
                      }}
                    >
                      {sz}px
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pause-ribbon-sep" />

          {/* Shapes Gallery (Inline quick shapes + More dropdown + Fill mode) */}
          <div className="pause-ribbon-group pause-ribbon-pop-anchor">
            <div className="pause-ribbon-shapes-wrap">
              <div className="pause-ribbon-shapes-grid">
                {SHAPE_GALLERY.slice(0, 10).map((sh) => {
                  const Icon = sh.icon;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      className={`pause-ribbon-shape-btn ${session.tool === sh.id ? 'active' : ''}`}
                      onClick={() => session.setTool(sh.id)}
                      title={sh.label}
                      aria-label={sh.label}
                    >
                      <Icon size={13} />
                    </button>
                  );
                })}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <button
                  type="button"
                  className={`pause-ribbon-mini-btn ${showShapesMore ? 'active' : ''}`}
                  onClick={() => {
                    setShowShapesMore((v) => !v);
                    setShowBrushesMenu(false);
                  }}
                  title="More shapes (Arrows, Star, Callout)"
                  aria-label="More shapes"
                >
                  <ChevronDown size={12} />
                </button>
                <button
                  type="button"
                  className={`pause-ribbon-mini-btn ${session.shapeFillMode !== 'none' ? 'active' : ''}`}
                  onClick={() =>
                    session.setShapeFillMode((m) => (m === 'none' ? 'soft' : m === 'soft' ? 'solid' : 'none'))
                  }
                  title={`Shape Fill: ${session.shapeFillMode === 'none' ? 'Outline only' : session.shapeFillMode === 'soft' ? 'Soft translucent fill' : 'Solid fill'}`}
                  aria-label="Toggle shape fill"
                >
                  <PaintBucket size={11} />
                </button>
              </div>
            </div>
            <span className="pause-ribbon-group-lbl">Shapes</span>

            {showShapesMore && (
              <div className="pause-ribbon-dropdown" style={{ width: 224 }}>
                <div className="pause-drop-title">All Shapes</div>
                <div className="pause-drop-shapes-all">
                  {SHAPE_GALLERY.map((sh) => {
                    const Icon = sh.icon;
                    return (
                      <button
                        key={sh.id}
                        type="button"
                        className={`pause-drop-opt ${session.tool === sh.id ? 'active' : ''}`}
                        style={{ justifyContent: 'center', padding: '6px 0' }}
                        onClick={() => {
                          session.setTool(sh.id);
                          setShowShapesMore(false);
                        }}
                        title={sh.label}
                      >
                        <Icon size={15} />
                      </button>
                    );
                  })}
                </div>
                <div className="pause-drop-title" style={{ marginTop: 8 }}>
                  Shape Fill
                </div>
                <div className="pause-drop-sizes">
                  {(
                    [
                      ['none', 'Outline'],
                      ['soft', 'Soft'],
                      ['solid', 'Solid'],
                    ] as const
                  ).map(([m, lbl]) => (
                    <button
                      key={m}
                      type="button"
                      className={`pause-drop-opt ${session.shapeFillMode === m ? 'active' : ''}`}
                      onClick={() => session.setShapeFillMode(m)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pause-ribbon-sep" />

          {/* Colors (Active Color Ring + 2x10 Paint Swatch Palette + Custom Wheel) */}
          <div className="pause-ribbon-group">
            <div className="pause-ribbon-colors-wrap">
              <div
                className="pause-active-color-ring"
                style={{ background: session.color }}
                title={`Active Color: ${session.color.toUpperCase()}`}
              />
              <div className="pause-ribbon-swatches">
                <div className="pause-swatch-row">
                  {PAINT_COLORS_ROW1.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`pause-swatch-dot ${session.color.toLowerCase() === hex ? 'active' : ''}`}
                      style={{ background: hex }}
                      onClick={() => session.setColor(hex)}
                      title={hex}
                      aria-label={`Color ${hex}`}
                    />
                  ))}
                </div>
                <div className="pause-swatch-row">
                  {PAINT_COLORS_ROW2.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`pause-swatch-dot ${session.color.toLowerCase() === hex ? 'active' : ''}`}
                      style={{ background: hex }}
                      onClick={() => session.setColor(hex)}
                      title={hex}
                      aria-label={`Color ${hex}`}
                    />
                  ))}
                </div>
              </div>
              <label className="pause-color-wheel-btn" title="Custom color">
                <input
                  type="color"
                  value={session.color}
                  onChange={(e) => session.setColor(e.target.value)}
                  aria-label="Pick custom color"
                />
              </label>
            </div>
            <span className="pause-ribbon-group-lbl">Colors</span>
          </div>

          <div className="pause-ribbon-sep" />

          {/* History (Undo / Redo / Clear) */}
          <div className="pause-ribbon-group">
            <div className="pause-ribbon-history">
              <button
                type="button"
                className="pause-ribbon-tool-btn"
                disabled={!session.canUndo}
                onClick={session.undo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                className="pause-ribbon-tool-btn"
                disabled={!session.canRedo}
                onClick={session.redo}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
              >
                <Redo2 size={14} />
              </button>
              <button
                type="button"
                className="pause-ribbon-tool-btn"
                disabled={session.actions.length === 0}
                onClick={session.clearAllActions}
                title="Clear All Drawings"
                aria-label="Clear Paint"
              >
                <Trash2 size={14} />
              </button>
            </div>
            <span className="pause-ribbon-group-lbl">History</span>
          </div>
        </div>

        {/* === MAJOR VERTICAL DIVIDER (Matches Image 2 Red Split!) === */}
        <div className="pause-ribbon-major-split" />

        {/* === RIGHT SECTION: STUDIO TOOLS (Moved from Old Left Rail + Bottom-Right Studio!) === */}
        <div className="pause-ribbon-studio-side">
          <button
            type="button"
            className={`pause-ribbon-studio-btn ${studioOpen && studioTab === 'bookmarks' ? 'active' : ''}`}
            onClick={() => onToggleStudioTab('bookmarks')}
            title="Notes & Bookmarks"
            aria-label="Notes and Bookmarks"
          >
            <BookmarkIcon size={15} />
            {notesCount > 0 && <span className="pause-ribbon-badge">{notesCount}</span>}
          </button>
          <button
            type="button"
            className={`pause-ribbon-studio-btn ${studioOpen && studioTab === 'filters' ? 'active' : ''}`}
            onClick={() => onToggleStudioTab('filters')}
            title="Video Filters & Audio EQ"
            aria-label="Video Filters and Audio EQ"
          >
            <Sliders size={15} />
          </button>
          <button
            type="button"
            className={`pause-ribbon-studio-btn ${studioOpen && studioTab === 'timer' ? 'active' : ''}`}
            onClick={() => onToggleStudioTab('timer')}
            title="Study Timer"
            aria-label="Study Timer"
          >
            <Timer size={15} />
            {timerRunning && <span className="pause-ribbon-live-dot" />}
          </button>

          <div className="pause-ribbon-sep" />

          <button
            type="button"
            className="pause-ribbon-studio-btn"
            onClick={session.handleFullScreenshot}
            title="Full Screenshot (Video + Paint)"
            aria-label="Full Screenshot"
          >
            <Camera size={15} />
          </button>
          <button
            type="button"
            className={`pause-ribbon-studio-btn ${session.tool === 'crop' ? 'accent' : ''}`}
            onClick={() => {
              session.setTool((t) => (t === 'crop' ? 'pen' : 'crop'));
              session.onNotify('Drag a box over any area to screenshot it!');
            }}
            title="Area Crop Screenshot"
            aria-label="Area Crop Screenshot"
          >
            <Crop size={15} />
          </button>
          <button
            type="button"
            className={`pause-ribbon-studio-btn ${session.showNoteBox ? 'accent' : ''}`}
            onClick={() => session.setShowNoteBox((s) => !s)}
            title="Write Note"
            aria-label="Toggle Write Note Box"
          >
            <StickyNote size={15} />
          </button>
          <button
            type="button"
            className={`pause-ribbon-studio-btn ${session.showCalculator ? 'accent' : ''}`}
            onClick={() => session.setShowCalculator((s) => !s)}
            title="Study Calculator"
            aria-label="Toggle Calculator"
          >
            <Calculator size={15} />
          </button>

          {session.hasUnsavedWork() && (
            <button
              type="button"
              className="pause-ribbon-action-pill save"
              onClick={session.handleSaveToQueueAndResume}
              title="Save screenshot & notes to PDF Queue and Resume"
              aria-label="Save to PDF Queue"
            >
              <Check size={13} strokeWidth={2.8} />
              <span>Save</span>
            </button>
          )}
          {session.queuedCount > 0 && (
            <button
              type="button"
              className="pause-ribbon-action-pill pdf"
              onClick={session.handleExportCombinedNow}
              title={`Download 1 Combined PDF (${session.queuedCount} pages)`}
              aria-label={`Export 1 Combined PDF (${session.queuedCount} pages)`}
            >
              <FileDown size={13} />
              <span>PDF ({session.queuedCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* === FLOATING TEXT FORMATTING SUB-BAR (Exact Bottom Row of Image 1, NO Font Family!) === */}
      {showTextSubbar && (
        <div className="pause-text-subbar" role="toolbar" aria-label="Text Formatting Bar">
          <select
            className="pause-text-size-select"
            value={session.textFormat.fontSize}
            onChange={(e) => session.updateTextFormat({ fontSize: Number(e.target.value) })}
            aria-label="Text font size"
            title="Font Size"
          >
            {[14, 16, 18, 22, 26, 32, 40, 48].map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>

          <div className="pause-subbar-sep" />

          <button
            type="button"
            className={`pause-fmt-btn ${session.textFormat.bold ? 'active' : ''}`}
            onClick={() => session.updateTextFormat({ bold: !session.textFormat.bold })}
            title="Bold"
            aria-label="Bold"
          >
            <Bold size={14} />
          </button>
          <button
            type="button"
            className={`pause-fmt-btn ${session.textFormat.italic ? 'active' : ''}`}
            onClick={() => session.updateTextFormat({ italic: !session.textFormat.italic })}
            title="Italic"
            aria-label="Italic"
          >
            <Italic size={14} />
          </button>
          <button
            type="button"
            className={`pause-fmt-btn ${session.textFormat.underline ? 'active' : ''}`}
            onClick={() => session.updateTextFormat({ underline: !session.textFormat.underline })}
            title="Underline"
            aria-label="Underline"
          >
            <Underline size={14} />
          </button>
          <button
            type="button"
            className={`pause-fmt-btn ${session.textFormat.strikethrough ? 'active' : ''}`}
            onClick={() => session.updateTextFormat({ strikethrough: !session.textFormat.strikethrough })}
            title="Strikethrough"
            aria-label="Strikethrough"
          >
            <Strikethrough size={14} />
          </button>

          <div className="pause-subbar-sep" />

          <button
            type="button"
            className={`pause-fmt-btn ${session.textFormat.align === 'left' ? 'active' : ''}`}
            onClick={() => session.updateTextFormat({ align: 'left' })}
            title="Align Left"
            aria-label="Align Left"
          >
            <AlignLeft size={14} />
          </button>
          <button
            type="button"
            className={`pause-fmt-btn ${session.textFormat.align === 'center' ? 'active' : ''}`}
            onClick={() => session.updateTextFormat({ align: 'center' })}
            title="Align Center"
            aria-label="Align Center"
          >
            <AlignCenter size={14} />
          </button>
          <button
            type="button"
            className={`pause-fmt-btn ${session.textFormat.align === 'right' ? 'active' : ''}`}
            onClick={() => session.updateTextFormat({ align: 'right' })}
            title="Align Right"
            aria-label="Align Right"
          >
            <AlignRight size={14} />
          </button>

          <div className="pause-subbar-sep" />

          <label className="pause-bgfill-check">
            <input
              type="checkbox"
              checked={session.textFormat.bgFill}
              onChange={(e) => session.updateTextFormat({ bgFill: e.target.checked })}
            />
            <span>Background fill</span>
          </label>
        </div>
      )}

      {/* === ON-DEMAND TOP-RIGHT FLOATING WRITE NOTE & CALCULATOR POPOVERS === */}
      {open && session.showNoteBox && (
        <div className="pause-top-popover pause-top-note" role="dialog" aria-label="Pause Write Note Box">
          <div className="pause-panel-head">
            <span>Write Note · {formatTime(session.currentTime)}</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className="pause-mini-btn"
                onClick={() =>
                  session.setNoteText((t) => `${t}${t ? '\n' : ''}[${formatTime(session.currentTime)}] `)
                }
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
            placeholder="Write formulas, key points, or lecture thoughts… Exported into your PDF on save."
            value={session.noteText}
            onChange={(e) => session.setNoteText(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            onKeyUp={(e) => e.stopPropagation()}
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

      {open && session.showCalculator && (
        <div
          className="pause-top-popover pause-top-calc"
          style={{ right: session.showNoteBox ? 356 : 14 }}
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
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                session.handleCalcKey('=');
              }
            }}
            onKeyUp={(e) => e.stopPropagation()}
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
    </div>
  );
};

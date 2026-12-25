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
  Hand,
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
  ResizeCorner,
  ShapeFillMode,
  ShapeKind,
  TextAction,
  TextFormatting,
  cloneAction,
  drawActionOnContext,
  evaluateMathExpression,
  getActionBounds,
  hitTestActionEdge,
  hitTestActions,
  isShapeTool,
  makeActionId,
  resizeActionFromCorner,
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

  // Default to 'none' (unselected / normal mouse arrow pointer on pause!)
  const [tool, setToolRaw] = useState<PaintTool>('none');
  const setTool = useCallback((next: PaintTool | ((prev: PaintTool) => PaintTool)) => {
    setToolRaw((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      if (resolved !== 'select' && resolved !== 'none' && resolved !== 'text') {
        setSelectedId(null);
      }
      return resolved;
    });
  }, []);
  const [spaceHandMode, setSpaceHandMode] = useState<boolean>(false);
  const [brushStyle, setBrushStyle] = useState<BrushStyle>('pen');
  const [shapeFillMode, setShapeFillMode] = useState<ShapeFillMode>('none');
  const [color, setColor] = useState<string>('#ffe033');
  const [brushSize, setBrushSize] = useState<number>(4);
  const [textFormat, setTextFormat] = useState<TextFormatting>(DEFAULT_TEXT_FORMAT);
  const [zoomLevel, setZoomLevel] = useState<number>(1);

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

  const pushUndoSnapshot = useCallback((snapshot: PaintAction[]) => {
    setUndoHistory((h) => [...h.slice(-39), snapshot]);
    setRedoHistory([]);
  }, []);

  const commitActionsChange = useCallback(
    (next: PaintAction[] | ((prev: PaintAction[]) => PaintAction[])) => {
      setActions((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        setUndoHistory((h) => [...h.slice(-39), prev]);
        setRedoHistory([]);
        return resolved;
      });
    },
    []
  );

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
    const copy = cloneAction(found, 24, 24);
    commitActionsChange((prev) => [...prev, copy]);
    setSelectedId(copy.id);
  }, [selectedId, commitActionsChange]);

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

  // Reset cleanly on pause studio exit (always start fresh unselected 'none' arrow pointer!)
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
      setSpaceHandMode(false);
      setTool('none');
    }
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const act of actions) {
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
      width: Math.max(360, act.width ?? bounds.w - 20),
      text: act.text,
    });
  }, []);

  const commitEditingText = useCallback(() => {
    if (!editingText) return;
    const trimmed = editingText.text.trimEnd();
    if (!trimmed.trim()) {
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
        const px = ctx.getImageData(
          Math.max(0, Math.min(tmp.width - 1, Math.round(x))),
          Math.max(0, Math.min(tmp.height - 1, Math.round(y))),
          1,
          1
        ).data;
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
    (
      crop?: { x1: number; y1: number; x2: number; y2: number },
      label = 'Full Pause Screenshot'
    ): PdfCaptureItem | null => {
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
    setSpaceHandMode(false);
    setTool('none');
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
    spaceHandMode,
    setSpaceHandMode,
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
    pushUndoSnapshot,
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
// 1. INTERACTIVE VECTOR CANVAS (Default Arrow, Hover-Edge Reposition,
//    Long-Press Space Hand Multi-Copy Clone, 4-Corner Resize & Large Text Box!)
// ============================================================================
export const PausePaintLayer: React.FC<{ session: PauseStudySession }> = ({ session }) => {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const inlineTextRef = useRef<HTMLTextAreaElement | null>(null);

  const [hoveredInfo, setHoveredInfo] = useState<{
    id: string;
    mode: 'move' | 'edge' | 'clone';
  } | null>(null);

  const dragStateRef = useRef<{
    mode: 'move' | 'resize' | 'clone';
    corner?: ResizeCorner;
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

  const getLocalPoint = (e: React.PointerEvent<HTMLElement> | PointerEvent) => {
    const box = layerRef.current;
    if (!box) return { x: 0, y: 0 };
    const rect = box.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  // Start dragging either an existing item (move) OR cloning an item out (Space-hand clone!)
  const beginObjectDrag = (
    target: PaintAction,
    pt: { x: number; y: number },
    mode: 'move' | 'clone',
    pointerCaptureEl?: HTMLElement,
    pointerId?: number
  ) => {
    const ctx = session.canvasRef.current?.getContext('2d');
    const snapshotBefore = session.actions;

    if (mode === 'clone') {
      const copy = cloneAction(target, 0, 0);
      const origBounds = getActionBounds(copy, ctx);
      session.setActions((prev) => [...prev, copy]);
      session.setSelectedId(copy.id);
      dragStateRef.current = {
        mode: 'clone',
        actionId: copy.id,
        startPt: pt,
        origAction: copy,
        origBounds,
        snapshotBefore,
        moved: false,
      };
    } else {
      const origBounds = getActionBounds(target, ctx);
      session.setSelectedId(target.id);
      dragStateRef.current = {
        mode: 'move',
        actionId: target.id,
        startPt: pt,
        origAction: target,
        origBounds,
        snapshotBefore,
        moved: false,
      };
    }

    if (pointerCaptureEl && typeof pointerId === 'number') {
      try {
        pointerCaptureEl.setPointerCapture(pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || session.showSavePrompt) return;
    e.stopPropagation();

    if (session.editingText) {
      session.commitEditingText();
      return;
    }

    const pt = getLocalPoint(e);
    session.pointerDownPosRef.current = pt;
    const ctx = session.canvasRef.current?.getContext('2d');

    // 1. LONG-PRESS SPACE HAND CLONE MODE: grab/click ANY element to peel off an unlimited copy!
    if (session.spaceHandMode) {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      if (hit) {
        beginObjectDrag(hit, pt, 'clone', e.currentTarget, e.pointerId);
      }
      return;
    }

    // 2. HOVER-EDGE REPOSITION (works even when another drawing tool is active, except crop/eraser/eyedropper!)
    if (session.tool !== 'crop' && session.tool !== 'eraser' && session.tool !== 'eyedropper') {
      const edgeHit = hitTestActionEdge(session.actions, pt.x, pt.y, ctx, 11);
      if (edgeHit) {
        beginObjectDrag(edgeHit, pt, 'move', e.currentTarget, e.pointerId);
        return;
      }
    }

    // 3. DEFAULT UNSELECTED ARROW ('none') or SELECT TOOL ('select'): grab any element anywhere to select & move!
    if (session.tool === 'none' || session.tool === 'select') {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      if (hit) {
        beginObjectDrag(hit, pt, 'move', e.currentTarget, e.pointerId);
      } else {
        session.setSelectedId(null);
      }
      return;
    }

    // 4. EYEDROPPER
    if (session.tool === 'eyedropper') {
      session.sampleColorAtPoint(pt.x, pt.y);
      return;
    }

    // 5. ZOOM
    if (session.tool === 'zoom') {
      session.setZoomLevel((z) => {
        const next = z < 1.4 ? 1.5 : z < 1.9 ? 2 : 1;
        session.onNotify(`Canvas Zoom ${next}×`);
        return next;
      });
      return;
    }

    // 6. FILL BUCKET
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

    // 7. TEXT TOOL — Large, roomy WYSIWYG text box (or click existing text to re-edit!)
    if (session.tool === 'text') {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      if (hit && hit.kind === 'text') {
        session.startEditingExistingText(hit);
        return;
      }
      const boxW = layerRef.current?.clientWidth ?? 900;
      const boxH = layerRef.current?.clientHeight ?? 600;
      const defaultW = Math.min(400, Math.max(300, Math.round(boxW * 0.34)));
      const clampedX = Math.max(16, Math.min(pt.x, boxW - defaultW - 20));
      const clampedY = Math.max(82, Math.min(pt.y - 24, boxH - 180));
      session.setSelectedId(null);
      session.setEditingText({
        id: null,
        x: clampedX,
        y: clampedY,
        width: defaultW,
        text: '',
      });
      return;
    }

    // 8. ERASER (click text/shape to remove cleanly, or swipe freehand!)
    if (session.tool === 'eraser') {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      if (hit && (hit.kind === 'text' || isShapeTool(hit.kind))) {
        session.commitActionsChange((prev) => prev.filter((a) => a.id !== hit.id));
        if (session.selectedId === hit.id) session.setSelectedId(null);
        return;
      }
    }

    // 9. FREEHAND / SHAPE / CROP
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
    const pt = getLocalPoint(e);

    // Active drag (move, clone-drag, or resize)
    if (dragStateRef.current) {
      e.stopPropagation();
      const drag = dragStateRef.current;
      const dx = pt.x - drag.startPt.x;
      const dy = pt.y - drag.startPt.y;
      if (Math.hypot(dx, dy) >= 2) drag.moved = true;
      const updated =
        drag.mode === 'resize' && drag.corner
          ? resizeActionFromCorner(drag.origAction, drag.origBounds, drag.corner, dx, dy)
          : translateAction(drag.origAction, dx, dy);
      session.setActions((prev) => prev.map((a) => (a.id === drag.actionId ? updated : a)));
      return;
    }

    // Active drawing
    if (session.isDrawingRef.current) {
      e.stopPropagation();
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
      return;
    }

    // Hover feedback (Hand Clone hover / Idle-Select hover / Edge hover!)
    if (session.actions.length === 0 || session.editingText) {
      if (hoveredInfo) setHoveredInfo(null);
      return;
    }
    const ctx = session.canvasRef.current?.getContext('2d');
    if (session.spaceHandMode) {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      setHoveredInfo((prev) =>
        hit
          ? prev?.id === hit.id && prev.mode === 'clone'
            ? prev
            : { id: hit.id, mode: 'clone' }
          : null
      );
      return;
    }
    if (session.tool === 'none' || session.tool === 'select') {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      setHoveredInfo((prev) =>
        hit
          ? prev?.id === hit.id && prev.mode === 'move'
            ? prev
            : { id: hit.id, mode: 'move' }
          : null
      );
      return;
    }
    if (session.tool !== 'crop' && session.tool !== 'eraser' && session.tool !== 'eyedropper') {
      const edgeHit = hitTestActionEdge(session.actions, pt.x, pt.y, ctx, 11);
      setHoveredInfo((prev) =>
        edgeHit
          ? prev?.id === edgeHit.id && prev.mode === 'edge'
            ? prev
            : { id: edgeHit.id, mode: 'edge' }
          : null
      );
      return;
    }
    if (hoveredInfo) setHoveredInfo(null);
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
      if (drag.mode === 'clone') {
        if (!drag.moved) {
          // Single click while holding Space -> neatly offset stamp copy (+26, +26)!
          const stamped = translateAction(drag.origAction, 26, 26);
          session.setActions((prev) => prev.map((a) => (a.id === drag.actionId ? stamped : a)));
        }
        session.pushUndoSnapshot(drag.snapshotBefore);
        session.onNotify('Copied element — keep holding Space to grab more copies!');
      } else if (drag.moved) {
        session.pushUndoSnapshot(drag.snapshotBefore);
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
      session.setTool('none');
      return;
    }

    if (session.draftAction) {
      const finished = session.draftAction;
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

  // Selection box drag (supports Move, Space-Hand Clone, and 4-Corner Resize NW/NE/SW/SE!)
  const startSelectionOverlayDrag = (
    e: React.PointerEvent<HTMLElement>,
    mode: 'move' | 'resize',
    corner?: ResizeCorner
  ) => {
    if (!session.selectedAction) return;
    e.stopPropagation();
    e.preventDefault();
    const pt = getLocalPoint(e);
    const effectiveMode = mode === 'move' && session.spaceHandMode ? 'clone' : mode;
    const snapshotBefore = session.actions;

    if (effectiveMode === 'clone') {
      const copy = cloneAction(session.selectedAction, 0, 0);
      const origBounds = getActionBounds(copy, session.canvasRef.current?.getContext('2d'));
      session.setActions((prev) => [...prev, copy]);
      session.setSelectedId(copy.id);
      dragStateRef.current = {
        mode: 'clone',
        actionId: copy.id,
        startPt: pt,
        origAction: copy,
        origBounds,
        snapshotBefore,
        moved: false,
      };
    } else {
      const origBounds = getActionBounds(
        session.selectedAction,
        session.canvasRef.current?.getContext('2d')
      );
      dragStateRef.current = {
        mode,
        corner,
        actionId: session.selectedAction.id,
        startPt: pt,
        origAction: session.selectedAction,
        origBounds,
        snapshotBefore,
        moved: false,
      };
    }

    const onMove = (ev: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      const cur = getLocalPoint(ev);
      const dx = cur.x - drag.startPt.x;
      const dy = cur.y - drag.startPt.y;
      if (Math.hypot(dx, dy) >= 2) drag.moved = true;
      const updated =
        drag.mode === 'resize' && drag.corner
          ? resizeActionFromCorner(drag.origAction, drag.origBounds, drag.corner, dx, dy)
          : translateAction(drag.origAction, dx, dy);
      session.setActions((prev) => prev.map((a) => (a.id === drag.actionId ? updated : a)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const drag = dragStateRef.current;
      dragStateRef.current = null;
      if (!drag) return;
      if (drag.mode === 'clone') {
        if (!drag.moved) {
          const stamped = translateAction(drag.origAction, 26, 26);
          session.setActions((prev) => prev.map((a) => (a.id === drag.actionId ? stamped : a)));
        }
        session.pushUndoSnapshot(drag.snapshotBefore);
        session.onNotify('Copied element — keep holding Space to grab more copies!');
      } else if (drag.moved) {
        session.pushUndoSnapshot(drag.snapshotBefore);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag handle on top of live WYSIWYG text editor so user can reposition while typing!
  const startInlineTextDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!session.editingText) return;
    e.stopPropagation();
    e.preventDefault();
    const startPt = getLocalPoint(e);
    const startX = session.editingText.x;
    const startY = session.editingText.y;
    const onMove = (ev: PointerEvent) => {
      const cur = getLocalPoint(ev);
      session.setEditingText((prev) =>
        prev
          ? {
              ...prev,
              x: Math.max(8, startX + (cur.x - startPt.x)),
              y: Math.max(76, startY + (cur.y - startPt.y)),
            }
          : null
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const selectedBounds = useMemo(() => {
    if (!session.selectedAction || session.editingText?.id === session.selectedAction.id) return null;
    return getActionBounds(session.selectedAction, session.canvasRef.current?.getContext('2d'));
  }, [session.selectedAction, session.editingText?.id, session.actions]);

  const hoveredBounds = useMemo(() => {
    if (!hoveredInfo || hoveredInfo.id === session.selectedId) return null;
    const act = session.actions.find((a) => a.id === hoveredInfo.id);
    if (!act) return null;
    return getActionBounds(act, session.canvasRef.current?.getContext('2d'));
  }, [hoveredInfo, session.selectedId, session.actions]);

  const normalizedCropStyle = session.cropRect
    ? {
        left: Math.min(session.cropRect.x1, session.cropRect.x2),
        top: Math.min(session.cropRect.y1, session.cropRect.y2),
        width: Math.abs(session.cropRect.x2 - session.cropRect.x1),
        height: Math.abs(session.cropRect.y2 - session.cropRect.y1),
      }
    : null;

  const canvasClass = [
    'pause-paint-canvas',
    `tool-${session.tool}`,
    session.spaceHandMode ? 'is-space-hand' : '',
    hoveredInfo && !session.spaceHandMode ? 'is-hover-move' : '',
  ]
    .filter(Boolean)
    .join(' ');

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
        className={canvasClass}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerLeave={() => setHoveredInfo(null)}
        onDoubleClick={handleCanvasDoubleClick}
      />

      {/* Long-Press Spacebar Hand-Clone Live Indicator Pill */}
      {session.spaceHandMode && (
        <div className="pause-hand-clone-pill" role="status">
          <Hand size={14} />
          <span>Hand Clone Mode — Hover &amp; grab any element to peel off copies (unlimited!)</span>
        </div>
      )}

      {session.tool === 'crop' && (
        <div className="pause-crop-banner">Drag a box over any area to screenshot it</div>
      )}

      {normalizedCropStyle && (
        <div className="pause-crop-box" style={normalizedCropStyle}>
          <span className="pause-crop-tag">
            {Math.round(normalizedCropStyle.width)} × {Math.round(normalizedCropStyle.height)}
          </span>
        </div>
      )}

      {/* Subtle Hover Edge / Clone Highlight Preview */}
      {hoveredBounds && hoveredInfo && (
        <div
          className={`pause-hover-outline ${hoveredInfo.mode === 'clone' ? 'is-clone' : ''}`}
          style={{
            left: hoveredBounds.x,
            top: hoveredBounds.y,
            width: hoveredBounds.w,
            height: hoveredBounds.h,
          }}
        >
          <span className="pause-hover-tag">
            {hoveredInfo.mode === 'clone' ? '+ Grab to Copy' : 'Drag edge to move'}
          </span>
        </div>
      )}

      {/* Interactive Selection Frame: 4-Corner Resize (NW/NE/SW/SE) + Drag Move + Space-Clone + Edit Text! */}
      {selectedBounds && session.selectedAction && (
        <div
          className={`pause-selection-box ${session.spaceHandMode ? 'is-space-hand' : ''}`}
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
            <span className="pause-sel-drag-hint" title="Drag anywhere inside box to move (or hold Space to clone!)">
              {session.spaceHandMode ? <Hand size={11} /> : <Move size={11} />}
              {session.spaceHandMode ? 'Clone' : 'Move'}
            </span>
            {session.selectedAction.kind === 'text' && (
              <>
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
                <button
                  type="button"
                  className="pause-sel-act"
                  onClick={() =>
                    session.updateTextFormat({
                      fontSize: Math.max(12, session.textFormat.fontSize - 4),
                    })
                  }
                  title="Smaller text"
                >
                  A-
                </button>
                <button
                  type="button"
                  className="pause-sel-act"
                  onClick={() =>
                    session.updateTextFormat({
                      fontSize: Math.min(72, session.textFormat.fontSize + 4),
                    })
                  }
                  title="Larger text"
                >
                  A+
                </button>
              </>
            )}
            <button
              type="button"
              className="pause-sel-act"
              onClick={session.duplicateSelectedAction}
              title="Duplicate (or hold Space & drag)"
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

          {(['nw', 'ne', 'sw', 'se'] as ResizeCorner[]).map((c) => (
            <div
              key={c}
              className={`pause-sel-handle handle-${c}`}
              onPointerDown={(e) => startSelectionOverlayDrag(e, 'resize', c)}
              title="Drag corner to resize"
            />
          ))}
        </div>
      )}

      {/* Roomy Large On-Canvas WYSIWYG Text Editor (draggable top bar + 100% shortcut-safe!) */}
      {session.editingText && (
        <div
          className="pause-inline-text-box"
          style={{
            left: session.editingText.x,
            top: session.editingText.y,
            width: Math.max(360, session.editingText.width),
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <div
            className="pause-inline-text-dragbar"
            onPointerDown={startInlineTextDrag}
            title="Drag here to reposition while typing"
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Move size={11} /> Text Note ({session.textFormat.fontSize}px)
            </span>
            <span style={{ fontSize: 10, opacity: 0.78 }}>Ctrl+Enter = Done · Drag bar to move</span>
          </div>
          <textarea
            ref={inlineTextRef}
            className="pause-inline-textarea"
            rows={Math.max(3, session.editingText.text.split('\n').length + 1)}
            placeholder="Write your formula, steps, or notes here…&#10;(Press Enter for new line · Ctrl+Enter or ✓ Done to place on screen)"
            value={session.editingText.text}
            style={{
              width: '100%',
              fontSize: `${session.textFormat.fontSize}px`,
              fontWeight: session.textFormat.bold ? 700 : 500,
              fontStyle: session.textFormat.italic ? 'italic' : 'normal',
              textDecoration:
                [
                  session.textFormat.underline ? 'underline' : '',
                  session.textFormat.strikethrough ? 'line-through' : '',
                ]
                  .filter(Boolean)
                  .join(' ') || 'none',
              textAlign: session.textFormat.align,
              color: session.color,
              background: session.textFormat.bgFill
                ? 'rgba(10, 12, 20, 0.9)'
                : 'rgba(10, 12, 20, 0.34)',
            }}
            onChange={(e) =>
              session.setEditingText((prev) => (prev ? { ...prev, text: e.target.value } : null))
            }
            onKeyDown={(e) => {
              e.stopPropagation();
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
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
              title="Place text on screen (Ctrl+Enter)"
            >
              <Check size={13} /> Done
            </button>
            <button
              type="button"
              className="pause-inline-cancel-btn"
              onClick={() => session.setEditingText(null)}
              title="Cancel (Esc)"
            >
              <X size={13} />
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
// 2. SINGLE-ROW PRO MS PAINT TOP RIBBON (Per Image 1!)
//    - Left: Play | Select | Tools | Brushes | Shapes | Colors | History
//    - Right: Inline Text Formatting (when Text active/selected — ZERO 2nd row!)
//             + Screenshot, Area Crop, Write Note, Calculator
//    - (Bookmarks, Filters/EQ, Timer, Save & PDF live cleanly in BOTTOM-CENTER!)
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
}

export const PauseTopStudioRibbon: React.FC<PauseTopStudioRibbonProps> = ({ session, open }) => {
  const [showBrushesMenu, setShowBrushesMenu] = useState(false);
  const [showShapesMore, setShowShapesMore] = useState(false);

  const showTextControls =
    session.tool === 'text' ||
    Boolean(session.editingText) ||
    session.selectedAction?.kind === 'text';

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
      <div className="pause-top-ribbon" role="toolbar" aria-label="Pause Paint & Studio Ribbon">
        {/* === LEFT SECTION: PLAY + PAINT RIBBON === */}
        <div className="pause-ribbon-paint-side">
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

          {/* Selection Tool (click again to return to idle arrow) */}
          <div className="pause-ribbon-group">
            <button
              type="button"
              className={`pause-ribbon-tall-btn ${session.tool === 'select' ? 'active' : ''}`}
              onClick={() => session.setTool((t) => (t === 'select' ? 'none' : 'select'))}
              title="Select, Move, Resize & Double-Click Text to Re-Edit (Hold Space to Clone!)"
              aria-label="Selection tool"
            >
              <SquareDashed size={17} />
              <span>Select</span>
            </button>
          </div>

          <div className="pause-ribbon-sep" />

          {/* Tools (2x3 MS Paint Grid) */}
          <div className="pause-ribbon-group">
            <div className="pause-ribbon-tools-grid">
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'pen' ? 'active' : ''}`}
                onClick={() => session.setTool((t) => (t === 'pen' ? 'none' : 'pen'))}
                title="Pencil / Pen"
                aria-label="Pen"
              >
                <Pencil size={14} />
              </button>
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'fill' ? 'active' : ''}`}
                onClick={() => session.setTool((t) => (t === 'fill' ? 'none' : 'fill'))}
                title="Fill Bucket (click shape to fill)"
                aria-label="Fill bucket"
              >
                <PaintBucket size={14} />
              </button>
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'text' ? 'active' : ''}`}
                onClick={() => session.setTool((t) => (t === 'text' ? 'none' : 'text'))}
                title="Text Box (click canvas to write or click existing text to re-edit)"
                aria-label="Text tool"
              >
                <Type size={14} />
              </button>
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'eraser' ? 'active' : ''}`}
                onClick={() => session.setTool((t) => (t === 'eraser' ? 'none' : 'eraser'))}
                title="Eraser"
                aria-label="Eraser"
              >
                <Eraser size={14} />
              </button>
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'eyedropper' ? 'active' : ''}`}
                onClick={() => session.setTool((t) => (t === 'eyedropper' ? 'none' : 'eyedropper'))}
                title="Color Picker (sample color from video)"
                aria-label="Color picker"
              >
                <Pipette size={14} />
              </button>
              <button
                type="button"
                className={`pause-ribbon-tool-btn ${session.tool === 'zoom' || session.zoomLevel > 1 ? 'active' : ''}`}
                onClick={() => session.setTool((t) => (t === 'zoom' ? 'none' : 'zoom'))}
                title={`Zoom (${session.zoomLevel}× — click canvas to cycle)`}
                aria-label="Zoom tool"
              >
                <ZoomIn size={14} />
              </button>
            </div>
            <span className="pause-ribbon-group-lbl">Tools</span>
          </div>

          <div className="pause-ribbon-sep" />

          {/* Brushes */}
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
              <Paintbrush size={16} />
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

          {/* Shapes (hide when inline text bar needs width on narrow screens, or stay crisp via flex!) */}
          <div className={`pause-ribbon-group pause-ribbon-pop-anchor ${showTextControls ? 'is-compact-shapes' : ''}`}>
            <div className="pause-ribbon-shapes-wrap">
              <div className="pause-ribbon-shapes-grid">
                {SHAPE_GALLERY.slice(0, showTextControls ? 6 : 10).map((sh) => {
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
                  title="All 15 Shapes"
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
                  title={`Shape Fill: ${session.shapeFillMode}`}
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

          {/* Colors */}
          <div className="pause-ribbon-group">
            <div className="pause-ribbon-colors-wrap">
              <div
                className="pause-active-color-ring"
                style={{ background: session.color }}
                title={`Active Color: ${session.color.toUpperCase()}`}
              />
              <div className="pause-ribbon-swatches">
                <div className="pause-swatch-row">
                  {PAINT_COLORS_ROW1.slice(0, showTextControls ? 7 : 10).map((hex) => (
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
                  {PAINT_COLORS_ROW2.slice(0, showTextControls ? 7 : 10).map((hex) => (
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

          {/* History */}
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
                title="Clear All"
                aria-label="Clear Paint"
              >
                <Trash2 size={14} />
              </button>
            </div>
            <span className="pause-ribbon-group-lbl">History</span>
          </div>
        </div>

        {/* === VERTICAL DIVIDER === */}
        <div className="pause-ribbon-major-split" />

        {/* === TOP-RIGHT SECTION (Per Image 1!):
             Inline Text Formatting Bar (when Text active/selected — ZERO 2nd row over question!)
             + Kept 4 Capture/Utility Buttons: Screenshot, Area Crop, Write Note, Calculator === */}
        <div className="pause-ribbon-studio-side">
          {showTextControls && (
            <div className="pause-inline-text-ribbon" role="group" aria-label="Text Formatting Bar">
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
              <button
                type="button"
                className={`pause-fmt-btn ${session.textFormat.bold ? 'active' : ''}`}
                onClick={() => session.updateTextFormat({ bold: !session.textFormat.bold })}
                title="Bold"
                aria-label="Bold"
              >
                <Bold size={13} />
              </button>
              <button
                type="button"
                className={`pause-fmt-btn ${session.textFormat.italic ? 'active' : ''}`}
                onClick={() => session.updateTextFormat({ italic: !session.textFormat.italic })}
                title="Italic"
                aria-label="Italic"
              >
                <Italic size={13} />
              </button>
              <button
                type="button"
                className={`pause-fmt-btn ${session.textFormat.underline ? 'active' : ''}`}
                onClick={() => session.updateTextFormat({ underline: !session.textFormat.underline })}
                title="Underline"
                aria-label="Underline"
              >
                <Underline size={13} />
              </button>
              <button
                type="button"
                className={`pause-fmt-btn ${session.textFormat.strikethrough ? 'active' : ''}`}
                onClick={() =>
                  session.updateTextFormat({ strikethrough: !session.textFormat.strikethrough })
                }
                title="Strikethrough"
                aria-label="Strikethrough"
              >
                <Strikethrough size={13} />
              </button>
              <button
                type="button"
                className={`pause-fmt-btn ${session.textFormat.align === 'left' ? 'active' : ''}`}
                onClick={() => session.updateTextFormat({ align: 'left' })}
                title="Align Left"
                aria-label="Align Left"
              >
                <AlignLeft size={13} />
              </button>
              <button
                type="button"
                className={`pause-fmt-btn ${session.textFormat.align === 'center' ? 'active' : ''}`}
                onClick={() => session.updateTextFormat({ align: 'center' })}
                title="Align Center"
                aria-label="Align Center"
              >
                <AlignCenter size={13} />
              </button>
              <button
                type="button"
                className={`pause-fmt-btn ${session.textFormat.align === 'right' ? 'active' : ''}`}
                onClick={() => session.updateTextFormat({ align: 'right' })}
                title="Align Right"
                aria-label="Align Right"
              >
                <AlignRight size={13} />
              </button>
              <label className="pause-bgfill-check" title="Toggle text background fill">
                <input
                  type="checkbox"
                  checked={session.textFormat.bgFill}
                  onChange={(e) => session.updateTextFormat({ bgFill: e.target.checked })}
                />
                <span>Fill</span>
              </label>
            </div>
          )}

          {/* 4 Buttons Explicitly Kept at Top-Right per Image 1: Screenshot, Select Area (Crop), Save/Write Note, Calculator */}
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
              session.setTool((t) => (t === 'crop' ? 'none' : 'crop'));
              session.onNotify('Drag a box over any area to screenshot it!');
            }}
            title="Select Area / Crop Screenshot"
            aria-label="Area Crop Screenshot"
          >
            <Crop size={15} />
          </button>
          <button
            type="button"
            className={`pause-ribbon-studio-btn ${session.showNoteBox ? 'accent' : ''}`}
            onClick={() => session.setShowNoteBox((s) => !s)}
            title="Write / Save Note"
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
        </div>
      </div>

      {/* On-Demand Top-Right Floating Write Note & Calculator Popovers */}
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

// ============================================================================
// 3. BOTTOM-CENTER PAUSE STUDIO DOCK (Exact Red Arrow Target on Image 1!)
//    Holds the 3 Split-Screen Studio Buttons (Bookmarks, Filters/EQ, Timer) + Save + PDF (N)
// ============================================================================
export interface PauseBottomStudioBarProps {
  session: PauseStudySession;
  notesCount: number;
  timerRunning: boolean;
  studioOpen: boolean;
  studioTab: 'bookmarks' | 'filters' | 'timer';
  onToggleStudioTab: (tab: 'bookmarks' | 'filters' | 'timer') => void;
}

export const PauseBottomStudioBar: React.FC<PauseBottomStudioBarProps> = ({
  session,
  notesCount,
  timerRunning,
  studioOpen,
  studioTab,
  onToggleStudioTab,
}) => {
  return (
    <div
      className="pause-bottom-studio-dock yt-icon-nest"
      role="toolbar"
      aria-label="Studio Sidebar & Export Controls"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className={`pause-btm-studio-btn ${studioOpen && studioTab === 'bookmarks' ? 'active' : ''}`}
        onClick={() => onToggleStudioTab('bookmarks')}
        title="Open Notes & Bookmarks Split Sidebar"
        aria-label="Notes and Bookmarks"
      >
        <BookmarkIcon size={15} />
        <span>Notes</span>
        {notesCount > 0 && <span className="pause-btm-badge">{notesCount}</span>}
      </button>

      <button
        type="button"
        className={`pause-btm-studio-btn ${studioOpen && studioTab === 'filters' ? 'active' : ''}`}
        onClick={() => onToggleStudioTab('filters')}
        title="Open Video Filters & Audio EQ Split Sidebar"
        aria-label="Video Filters and Audio EQ"
      >
        <Sliders size={15} />
        <span>Studio FX</span>
      </button>

      <button
        type="button"
        className={`pause-btm-studio-btn ${studioOpen && studioTab === 'timer' ? 'active' : ''}`}
        onClick={() => onToggleStudioTab('timer')}
        title="Open Study Timer Split Sidebar"
        aria-label="Study Timer"
      >
        <Timer size={15} />
        <span>Timer</span>
        {timerRunning && <span className="pause-ribbon-live-dot" />}
      </button>

      {session.hasUnsavedWork() && (
        <button
          type="button"
          className="pause-btm-action-pill save"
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
          className="pause-btm-action-pill pdf"
          onClick={session.handleExportCombinedNow}
          title={`Download 1 Combined PDF (${session.queuedCount} pages)`}
          aria-label={`Export 1 Combined PDF (${session.queuedCount} pages)`}
        >
          <FileDown size={13} />
          <span>PDF ({session.queuedCount})</span>
        </button>
      )}
    </div>
  );
};

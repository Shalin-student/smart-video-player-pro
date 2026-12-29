import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Bookmark as BookmarkIcon,
  Calculator,
  Camera,
  Check,
  ChevronDown,
  Copy,
  Crop,
  Edit3,
  Eraser,
  FileDown,
  Hand,
  Italic,
  Layers,
  Move,
  PaintBucket,
  Paintbrush,
  Pencil,
  Pipette,
  Play,
  Redo2,
  Sliders,
  SquareDashed,
  StickyNote,
  Strikethrough,
  Timer,
  Trash2,
  Type,
  Underline,
  Undo2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  ALL_RESIZE_HANDLES,
  BoundingBox,
  BrushStyle,
  DEFAULT_TEXT_FORMAT,
  ERASER_CURSOR_CSS,
  FILL_CURSOR_CSS,
  MS_PAINT_BRUSHES,
  PAINT_COLORS_ROW1,
  PAINT_COLORS_ROW2,
  PENCIL_CURSOR_CSS,
  PaintAction,
  PaintTool,
  ResizeHandle,
  SHAPE_KINDS,
  SHAPE_LABELS,
  ShapeFillMode,
  ShapeKind,
  TextAction,
  TextFormatting,
  cloneAction,
  cloneActionsGroup,
  drawActionOnContext,
  evaluateMathExpression,
  extractMarqueeRegionActions,
  getActionBounds,
  getGroupBounds,
  hitTestActions,
  hitTestFillTarget,
  isOpenLineLikeShape,
  isShapeTool,
  makeActionId,
  resizeActionFromHandle,
  translateAction,
} from '../lib/pauseCanvas';
import { PdfCaptureItem } from '../lib/pdfExport';
import { PaintShapeGlyph } from './PaintShapeGlyph';
import { BrushGalleryMenu, PaintVerticalSliders } from './PaintBrushDock';
import { StudyCalculator } from './StudyCalculator';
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
  const [brushStyle, setBrushStyle] = useState<BrushStyle>('brush');
  const [shapeFillMode, setShapeFillMode] = useState<ShapeFillMode>('none');
  const [color, setColor] = useState<string>('#ffe033');
  const [brushSize, setBrushSize] = useState<number>(7);
  const [brushOpacity, setBrushOpacity] = useState<number>(100);
  const [textFormat, setTextFormat] = useState<TextFormatting>({ ...DEFAULT_TEXT_FORMAT, fontSize: 30 });
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const lastCanvasPtRef = useRef<{ x: number; y: number } | null>(null);
  const logicalSizeRef = useRef<{ w: number; h: number }>({ w: 1920, h: 1080 });

  const [actions, setActions] = useState<PaintAction[]>([]);
  const [undoHistory, setUndoHistory] = useState<PaintAction[][]>([]);
  const [redoHistory, setRedoHistory] = useState<PaintAction[][]>([]);

  const [draftAction, setDraftAction] = useState<PaintAction | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const clipboardRef = useRef<PaintAction[]>([]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const setSelectedId = useCallback((id: string | null) => {
    setSelectedIds(id ? [id] : []);
  }, []);
  const [editingText, setEditingText] = useState<{
    id: string | null;
    x: number;
    y: number;
    width: number;
    text: string;
  } | null>(null);
  const [cropRect, setCropRectRaw] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const cropRectRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const setCropRect = useCallback(
    (
      next:
        | { x1: number; y1: number; x2: number; y2: number }
        | null
        | ((
            prev: { x1: number; y1: number; x2: number; y2: number } | null
          ) => { x1: number; y1: number; x2: number; y2: number } | null)
    ) => {
      setCropRectRaw((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        cropRectRef.current = resolved;
        return resolved;
      });
    },
    []
  );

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
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    commitActionsChange((prev) => prev.filter((a) => !idSet.has(a.id)));
    setSelectedIds([]);
  }, [selectedIds, commitActionsChange]);

  const duplicateSelectedAction = useCallback(() => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const chosen = actionsRef.current.filter((a) => idSet.has(a.id));
    if (chosen.length === 0) return;
    const copies = cloneActionsGroup(chosen, 24, 24);
    commitActionsChange((prev) => [...prev, ...copies]);
    setSelectedIds(copies.map((c) => c.id));
  }, [selectedIds, commitActionsChange]);

  const selectAllActions = useCallback(() => {
    const allIds = actionsRef.current.filter((a) => a.kind !== 'eraser').map((a) => a.id);
    if (allIds.length === 0) return;
    setTool('select');
    setSelectedIds(allIds);
  }, [setTool]);

  const copySelectedActions = useCallback(() => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const chosen = actionsRef.current.filter((a) => idSet.has(a.id));
    if (chosen.length === 0) return;
    clipboardRef.current = cloneActionsGroup(chosen, 0, 0);
    onNotify(`Copied ${chosen.length} item${chosen.length === 1 ? '' : 's'} — press Ctrl+V to paste`);
  }, [selectedIds, onNotify]);

  const cutSelectedActions = useCallback(() => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const chosen = actionsRef.current.filter((a) => idSet.has(a.id));
    if (chosen.length === 0) return;
    clipboardRef.current = cloneActionsGroup(chosen, 0, 0);
    commitActionsChange((prev) => prev.filter((a) => !idSet.has(a.id)));
    setSelectedIds([]);
    onNotify(`Cut ${chosen.length} item${chosen.length === 1 ? '' : 's'} — press Ctrl+V to paste`);
  }, [selectedIds, commitActionsChange, onNotify]);

  const pasteClipboardActions = useCallback(() => {
    if (clipboardRef.current.length === 0) return;
    const pasted = cloneActionsGroup(clipboardRef.current, 26, 26);
    clipboardRef.current = cloneActionsGroup(pasted, 0, 0);
    commitActionsChange((prev) => [...prev, ...pasted]);
    setTool('select');
    setSelectedIds(pasted.map((p) => p.id));
    onNotify(`Pasted ${pasted.length} item${pasted.length === 1 ? '' : 's'}`);
  }, [commitActionsChange, setTool, onNotify]);

  const nudgeSelectedActions = useCallback(
    (dx: number, dy: number) => {
      if (selectedIds.length === 0) return;
      const idSet = new Set(selectedIds);
      commitActionsChange((prev) =>
        prev.map((a) => (idSet.has(a.id) ? translateAction(a, dx, dy) : a))
      );
    },
    [selectedIds, commitActionsChange]
  );

  const updateTextFormat = useCallback(
    (patch: Partial<TextFormatting>) => {
      setTextFormat((prev) => ({ ...prev, ...patch }));
      if (selectedIds.length > 0) {
        const idSet = new Set(selectedIds);
        const hasText = actionsRef.current.some((a) => idSet.has(a.id) && a.kind === 'text');
        if (hasText) {
          commitActionsChange((prev) =>
            prev.map((a) => (idSet.has(a.id) && a.kind === 'text' ? { ...a, ...patch } : a))
          );
        }
      }
    },
    [selectedIds, commitActionsChange]
  );

  const selectColor = useCallback(
    (hex: string) => {
      setColor(hex);
      if (tool === 'eraser' || tool === 'crop' || tool === 'eyedropper') {
        setTool('pen');
      }
      if (selectedIds.length > 0) {
        const idSet = new Set(selectedIds);
        const hasColorable = actionsRef.current.some((a) => idSet.has(a.id) && a.kind !== 'eraser');
        if (hasColorable) {
          commitActionsChange((prev) =>
            prev.map((a) => (idSet.has(a.id) && a.kind !== 'eraser' ? { ...a, color: hex } : a))
          );
        }
      }
    },
    [tool, selectedIds, commitActionsChange]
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

  const openTextBoxAt = useCallback((pt?: { x: number; y: number } | null) => {
    const { w: logicalW, h: logicalH } = logicalSizeRef.current;
    const defaultW = Math.min(640, Math.max(420, Math.round(logicalW * 0.34)));
    const anchor = pt ?? lastCanvasPtRef.current;
    if (!anchor) {
      // No cursor position on canvas yet -> arm Text tool so the user's click picks the exact spot!
      setSelectedId(null);
      setTool('text');
      return;
    }
    const clampedX = Math.max(24, Math.min(anchor.x, logicalW - defaultW - 24));
    const clampedY = Math.max(88, Math.min(anchor.y - 16, logicalH - 160));
    setSelectedId(null);
    setTool('none');
    setEditingText({
      id: null,
      x: clampedX,
      y: clampedY,
      width: defaultW,
      text: '',
    });
  }, [setTool]);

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
      width: Math.max(420, act.width ?? bounds.w - 20),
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
      setTool('none');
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
    } else {
      const newAct: TextAction = {
        id: makeActionId(),
        kind: 'text',
        x: editingText.x,
        y: editingText.y,
        text: trimmed,
        color,
        size: brushSize,
        ...textFormat,
      };
      commitActionsChange((prev) => [...prev, newAct]);
    }
    // Print text onto screen and return cleanly to unselected state (no editing tool stays active by default!)
    setEditingText(null);
    setSelectedId(null);
    setTool('none');
  }, [editingText, color, brushSize, textFormat, commitActionsChange, setTool]);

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
          timestampLabel: autoCap.timestamp || formatTime(currentTime),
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
    brushOpacity,
    setBrushOpacity,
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
    selectedIds,
    setSelectedId,
    setSelectedIds,
    selectedAction,
    deleteSelectedAction,
    duplicateSelectedAction,
    selectAllActions,
    copySelectedActions,
    cutSelectedActions,
    pasteClipboardActions,
    nudgeSelectedActions,
    draftAction,
    setDraftAction,
    editingText,
    setEditingText,
    openTextBoxAt,
    startEditingExistingText,
    commitEditingText,
    lastCanvasPtRef,
    logicalSizeRef,
    sampleColorAtPoint,
    cropRect,
    cropRectRef,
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

export interface VideoFrameRect {
  left: number;
  top: number;
  width: number;
  height: number;
  aspect: number;
}

// ============================================================================
// 1. INTERACTIVE VECTOR CANVAS (Pixel-Locked to Rendered Video Frame via Fixed
//    Logical Coordinate Space so Split Sidebar Resize NEVER Shifts Drawings!)
// ============================================================================
export const PausePaintLayer: React.FC<{
  session: PauseStudySession;
  frameRect?: VideoFrameRect | null;
}> = ({ session, frameRect }) => {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const inlineTextRef = useRef<HTMLTextAreaElement | null>(null);
  const emptyVideoResumeDownRef = useRef<{ x: number; y: number } | null>(null);

  const [hoveredCloneId, setHoveredCloneId] = useState<string | null>(null);
  const [selectMarquee, setSelectMarquee] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const selectMarqueeRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const logicalW = 1920;
  const aspect = frameRect && frameRect.aspect > 0.2 ? frameRect.aspect : 16 / 9;
  const logicalH = Math.max(480, Math.round(logicalW / aspect));
  session.logicalSizeRef.current = { w: logicalW, h: logicalH };
  const displayScale = frameRect && frameRect.width > 0 ? frameRect.width / logicalW : 0.72;

  const dragStateRef = useRef<{
    mode: 'move' | 'resize' | 'clone';
    handle?: ResizeHandle;
    origActionsById: Map<string, PaintAction>;
    origBounds: BoundingBox;
    snapshotBefore: PaintAction[];
    moved: boolean;
    startPt: { x: number; y: number };
  } | null>(null);

  useEffect(() => {
    const canvas = session.canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== logicalW || canvas.height !== logicalH) {
      canvas.width = logicalW;
      canvas.height = logicalH;
    }
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const act of session.actions) {
        if (session.editingText?.id && act.id === session.editingText.id) continue;
        drawActionOnContext(ctx, act);
      }
      if (session.draftAction) drawActionOnContext(ctx, session.draftAction);
    }
  }, [session.canvasRef, session.actions, session.draftAction, session.editingText?.id, logicalW, logicalH]);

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
    const sx = rect.width > 0 ? logicalW / rect.width : 1;
    const sy = rect.height > 0 ? logicalH / rect.height : 1;
    return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy };
  };

  const toPctBox = (x: number, y: number, w: number, h?: number): React.CSSProperties => ({
    left: `${(x / logicalW) * 100}%`,
    top: `${(y / logicalH) * 100}%`,
    width: `${(w / logicalW) * 100}%`,
    ...(h !== undefined ? { height: `${(h / logicalH) * 100}%` } : {}),
  });

  // Start dragging either a single item OR a whole MS-Paint multi-selection group (move or Space-hand clone!)
  const beginObjectDrag = (
    targets: PaintAction[],
    pt: { x: number; y: number },
    mode: 'move' | 'clone',
    pointerCaptureEl?: HTMLElement,
    pointerId?: number
  ) => {
    if (targets.length === 0) return;
    const ctx = session.canvasRef.current?.getContext('2d');
    const snapshotBefore = session.actions;

    if (mode === 'clone') {
      const copies = cloneActionsGroup(targets, 0, 0);
      const copyIds = copies.map((c) => c.id);
      const origBounds =
        getGroupBounds([...session.actions, ...copies], copyIds, ctx) ?? getActionBounds(copies[0], ctx);
      session.setActions((prev) => [...prev, ...copies]);
      session.setSelectedIds(copyIds);
      dragStateRef.current = {
        mode: 'clone',
        origActionsById: new Map(copies.map((c) => [c.id, c])),
        startPt: pt,
        origBounds,
        snapshotBefore,
        moved: false,
      };
    } else {
      const targetIds = targets.map((t) => t.id);
      const origBounds =
        getGroupBounds(session.actions, targetIds, ctx) ?? getActionBounds(targets[0], ctx);
      session.setSelectedIds(targetIds);
      dragStateRef.current = {
        mode: 'move',
        origActionsById: new Map(targets.map((t) => [t.id, t])),
        startPt: pt,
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
    emptyVideoResumeDownRef.current = null;
    const ctx = session.canvasRef.current?.getContext('2d');

    // 1. LONG-PRESS SPACE HAND CLONE MODE: grab/click ANY element to peel off an unlimited copy!
    if (session.spaceHandMode) {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      if (hit) {
        beginObjectDrag([hit], pt, 'clone', e.currentTarget, e.pointerId);
      }
      return;
    }

    // 2. DEFAULT UNSELECTED ARROW ('none'): MS-Paint discipline — shapes stay locked against accidental dragging!
    //    Only Arrow (-> / <->), Dashed Line, Pencil/Freehand strokes, or Text can be nudged directly when clicked right on their stroke,
    //    and clicking empty video screen seamlessly RESUMES playback in Fullscreen!
    if (session.tool === 'none') {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      const isDirectlyMovableInIdle =
        hit &&
        (!isShapeTool(hit.kind) ||
          hit.kind === 'arrow' ||
          hit.kind === 'doubleArrow' ||
          hit.kind === 'dashedLine');
      if (hit && isDirectlyMovableInIdle) {
        beginObjectDrag([hit], pt, 'move', e.currentTarget, e.pointerId);
      } else if (session.selectedIds.length > 0) {
        session.setSelectedIds([]);
      } else {
        emptyVideoResumeDownRef.current = pt;
      }
      return;
    }

    // 3. AUTHENTIC MS-PAINT SELECT TOOL ('select'):
    //    Drag ANYWHERE outside an active selection to draw a dashed rectangular MS-Paint marquee
    //    selecting ALL shapes/text/strokes inside it — OR single-click any item (Shift+Click toggles multi-select)!
    if (session.tool === 'select') {
      if (e.shiftKey) {
        const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
        if (hit) {
          session.setSelectedIds((prev) =>
            prev.includes(hit.id) ? prev.filter((id) => id !== hit.id) : [...prev, hit.id]
          );
          return;
        }
      }
      session.setSelectedIds([]);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic/unsupported pointer ids
      }
      session.isDrawingRef.current = true;
      const box = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
      selectMarqueeRef.current = box;
      setSelectMarquee(box);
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

    // 6. FILL BUCKET (Authentic MS-Paint interior fill: fills hollow/filled closed shapes, closed pen loops, or text boxes!)
    if (session.tool === 'fill') {
      const hit = hitTestFillTarget(session.actions, pt.x, pt.y, ctx);
      if (hit && isShapeTool(hit.kind) && !isOpenLineLikeShape(hit.kind)) {
        session.commitActionsChange((prev) =>
          prev.map((a) =>
            a.id === hit.id && isShapeTool(a.kind)
              ? { ...a, fillColor: session.color, fillMode: 'solid', opacity: session.brushOpacity / 100 }
              : a
          )
        );
      } else if (hit && hit.kind === 'pen') {
        session.commitActionsChange((prev) =>
          prev.map((a) =>
            a.id === hit.id && a.kind === 'pen'
              ? { ...a, fillColor: session.color, opacity: session.brushOpacity / 100 }
              : a
          )
        );
      } else if (hit && hit.kind === 'text') {
        session.commitActionsChange((prev) =>
          prev.map((a) =>
            a.id === hit.id && a.kind === 'text'
              ? { ...a, bgFill: true, bgColor: session.color }
              : a
          )
        );
      } else {
        session.setShapeFillMode((m) => (m === 'solid' ? 'soft' : 'solid'));
        session.onNotify('Click inside any closed shape, hand-drawn loop, or text box to fill it!');
      }
      return;
    }

    // 7. TEXT TOOL — Only active after clicking 'T' button; opens Text Box at the EXACT clicked point (or re-edits existing text)!
    if (session.tool === 'text') {
      const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
      if (hit && hit.kind === 'text') {
        session.startEditingExistingText(hit);
      } else {
        session.openTextBoxAt(pt);
      }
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
    session.setSelectedIds([]);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    session.isDrawingRef.current = true;

    if (session.tool === 'crop') {
      session.setCropRect({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      return;
    }

    if (session.tool === 'pen' || session.tool === 'highlighter' || session.tool === 'eraser') {
      session.setDraftAction({
        id: makeActionId(),
        kind: session.tool,
        brushStyle: session.tool === 'highlighter' ? 'marker' : session.brushStyle,
        color: session.color,
        size: session.brushSize,
        opacity: session.brushOpacity / 100,
        points: [pt],
      });
    } else if (isShapeTool(session.tool)) {
      session.setDraftAction({
        id: makeActionId(),
        kind: session.tool,
        color: session.color,
        size: session.brushSize,
        opacity: session.brushOpacity / 100,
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
    session.lastCanvasPtRef.current = pt;

    // Active drag (move, clone-drag, or 8-handle resize across single or multi-selection group!)
    if (dragStateRef.current) {
      e.stopPropagation();
      const drag = dragStateRef.current;
      const dx = pt.x - drag.startPt.x;
      const dy = pt.y - drag.startPt.y;
      if (Math.hypot(dx, dy) >= 2) drag.moved = true;
      session.setActions((prev) =>
        prev.map((a) => {
          const orig = drag.origActionsById.get(a.id);
          if (!orig) return a;
          return drag.mode === 'resize' && drag.handle
            ? resizeActionFromHandle(orig, drag.origBounds, drag.handle, dx, dy)
            : translateAction(orig, dx, dy);
        })
      );
      return;
    }

    // Active drawing or MS-Paint selection marquee
    if (session.isDrawingRef.current) {
      e.stopPropagation();
      if (session.tool === 'select') {
        const cur = selectMarqueeRef.current;
        if (cur) {
          const next = { ...cur, x2: pt.x, y2: pt.y };
          selectMarqueeRef.current = next;
          setSelectMarquee(next);
        }
        return;
      }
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

    // Hover feedback STRICTLY for Long-Press Spacebar Hand Clone Mode (no hover-edge reposition hijack!)
    if (!session.spaceHandMode || session.actions.length === 0 || session.editingText) {
      if (hoveredCloneId) setHoveredCloneId(null);
      return;
    }
    const ctx = session.canvasRef.current?.getContext('2d');
    const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
    setHoveredCloneId((prev) => (hit ? (prev === hit.id ? prev : hit.id) : null));
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (emptyVideoResumeDownRef.current) {
      const down = emptyVideoResumeDownRef.current;
      emptyVideoResumeDownRef.current = null;
      const pt = getLocalPoint(e);
      if (
        session.tool === 'none' &&
        !session.spaceHandMode &&
        !session.editingText &&
        !session.selectedId &&
        Math.hypot(pt.x - down.x, pt.y - down.y) < 10
      ) {
        e.stopPropagation();
        session.requestResume();
        return;
      }
    }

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
          session.setActions((prev) =>
            prev.map((a) => {
              const orig = drag.origActionsById.get(a.id);
              return orig ? translateAction(orig, 26, 26) : a;
            })
          );
        }
        session.pushUndoSnapshot(drag.snapshotBefore);
        session.onNotify('Copied selection — keep holding Space to grab more copies!');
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

    if (session.tool === 'select' && selectMarqueeRef.current) {
      const m = selectMarqueeRef.current;
      selectMarqueeRef.current = null;
      const box = {
        x: Math.min(m.x1, m.x2),
        y: Math.min(m.y1, m.y2),
        w: Math.abs(m.x2 - m.x1),
        h: Math.abs(m.y2 - m.y1),
      };
      setSelectMarquee(null);
      const ctx = session.canvasRef.current?.getContext('2d');
      if (box.w >= 6 || box.h >= 6) {
        // Exact MS-Paint Region Selection (Image 3 fix!): selects ONLY what is inside the user's drawn box,
        // clipping crossing lines/strokes strictly to the box boundary and ignoring giant outside shapes!
        const extracted = extractMarqueeRegionActions(session.actions, box, ctx);
        if (extracted.didSplit) {
          session.commitActionsChange(extracted.nextActions);
        }
        session.setSelectedIds(extracted.selectedIds);
      } else {
        // Clean single click selects the item right under cursor!
        const hit = hitTestActions(session.actions, pt.x, pt.y, ctx);
        session.setSelectedIds(hit ? [hit.id] : []);
      }
      return;
    }

    if (session.tool === 'crop') {
      const activeCrop = session.cropRectRef.current
        ? { ...session.cropRectRef.current, x2: pt.x, y2: pt.y }
        : down
        ? { x1: down.x, y1: down.y, x2: pt.x, y2: pt.y }
        : null;
      const cw = activeCrop ? Math.abs(activeCrop.x2 - activeCrop.x1) : 0;
      const ch = activeCrop ? Math.abs(activeCrop.y2 - activeCrop.y1) : 0;
      if (activeCrop && cw >= 16 && ch >= 16) {
        const cap = session.captureCompositeJpeg(activeCrop, 'Area Crop Screenshot');
        if (cap) {
          session.setCaptures((prev) => [...prev, cap]);
          // Immediately download the cropped screenshot PNG/JPG so it works on the spot AND stays queued for PDF!
          try {
            const a = document.createElement('a');
            a.href = cap.jpegDataUrl;
            a.download = `crop_${(cap.timestamp || formatTime(session.currentTime)).replace(/:/g, '-')}.jpg`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
          } catch {
            // ignore download errors in headless contexts
          }
          session.onNotify('Cropped screenshot downloaded & added to PDF!');
        } else {
          session.onNotify('Could not crop frame — drag a slightly larger box');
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
      // MS-Paint clean finish: do NOT pop up a cluttered selection toolbar over newly drawn closed shapes;
      // use Select tool (or Spacebar Hand-Clone) anytime you want to move/resize shapes!
      session.setSelectedId(null);
      session.setDraftAction(null);
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const box = layerRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const sx = rect.width > 0 ? logicalW / rect.width : 1;
    const sy = rect.height > 0 ? logicalH / rect.height : 1;
    const hit = hitTestActions(
      session.actions,
      (e.clientX - rect.left) * sx,
      (e.clientY - rect.top) * sy,
      session.canvasRef.current?.getContext('2d')
    );
    if (hit && hit.kind === 'text') {
      session.startEditingExistingText(hit);
    }
  };

  // MS-Paint Selection Box drag (supports Move, Space-Hand Clone, and ALL 8 Handles NW/N/NE/E/SE/S/SW/W across 1 or many items!)
  const startSelectionOverlayDrag = (
    e: React.PointerEvent<HTMLElement>,
    mode: 'move' | 'resize',
    handle?: ResizeHandle
  ) => {
    if (session.selectedIds.length === 0) return;
    e.stopPropagation();
    e.preventDefault();
    const pt = getLocalPoint(e);
    const effectiveMode = mode === 'move' && session.spaceHandMode ? 'clone' : mode;
    const snapshotBefore = session.actions;
    const idSet = new Set(session.selectedIds);
    const selectedTargets = session.actions.filter((a) => idSet.has(a.id));
    if (selectedTargets.length === 0) return;
    const ctx = session.canvasRef.current?.getContext('2d');

    if (effectiveMode === 'clone') {
      const copies = cloneActionsGroup(selectedTargets, 0, 0);
      const copyIds = copies.map((c) => c.id);
      const origBounds =
        getGroupBounds([...session.actions, ...copies], copyIds, ctx) ?? getActionBounds(copies[0], ctx);
      session.setActions((prev) => [...prev, ...copies]);
      session.setSelectedIds(copyIds);
      dragStateRef.current = {
        mode: 'clone',
        origActionsById: new Map(copies.map((c) => [c.id, c])),
        startPt: pt,
        origBounds,
        snapshotBefore,
        moved: false,
      };
    } else {
      const origBounds =
        getGroupBounds(session.actions, session.selectedIds, ctx) ?? getActionBounds(selectedTargets[0], ctx);
      dragStateRef.current = {
        mode,
        handle,
        origActionsById: new Map(selectedTargets.map((t) => [t.id, t])),
        startPt: pt,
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
      session.setActions((prev) =>
        prev.map((a) => {
          const orig = drag.origActionsById.get(a.id);
          if (!orig) return a;
          return drag.mode === 'resize' && drag.handle
            ? resizeActionFromHandle(orig, drag.origBounds, drag.handle, dx, dy)
            : translateAction(orig, dx, dy);
        })
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const drag = dragStateRef.current;
      dragStateRef.current = null;
      if (!drag) return;
      if (drag.mode === 'clone') {
        if (!drag.moved) {
          session.setActions((prev) =>
            prev.map((a) => {
              const orig = drag.origActionsById.get(a.id);
              return orig ? translateAction(orig, 26, 26) : a;
            })
          );
        }
        session.pushUndoSnapshot(drag.snapshotBefore);
        session.onNotify('Copied selection — keep holding Space to grab more copies!');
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
              x: Math.max(12, Math.min(logicalW - 140, startX + (cur.x - startPt.x))),
              y: Math.max(40, Math.min(logicalH - 90, startY + (cur.y - startPt.y))),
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
    if (session.selectedIds.length === 0) return null;
    const filteredIds = session.editingText?.id
      ? session.selectedIds.filter((id) => id !== session.editingText?.id)
      : session.selectedIds;
    if (filteredIds.length === 0) return null;
    return getGroupBounds(session.actions, filteredIds, session.canvasRef.current?.getContext('2d'));
  }, [session.selectedIds, session.editingText?.id, session.actions]);

  const hoveredCloneBounds = useMemo(() => {
    if (!session.spaceHandMode || !hoveredCloneId || hoveredCloneId === session.selectedId) return null;
    const act = session.actions.find((a) => a.id === hoveredCloneId);
    if (!act) return null;
    return getActionBounds(act, session.canvasRef.current?.getContext('2d'));
  }, [session.spaceHandMode, hoveredCloneId, session.selectedId, session.actions]);

  const normalizedCropStyle = session.cropRect
    ? toPctBox(
        Math.min(session.cropRect.x1, session.cropRect.x2),
        Math.min(session.cropRect.y1, session.cropRect.y2),
        Math.abs(session.cropRect.x2 - session.cropRect.x1),
        Math.abs(session.cropRect.y2 - session.cropRect.y1)
      )
    : null;
  const normalizedCropPx = session.cropRect
    ? {
        width: Math.abs(session.cropRect.x2 - session.cropRect.x1),
        height: Math.abs(session.cropRect.y2 - session.cropRect.y1),
      }
    : null;

  const normalizedMarqueeStyle = selectMarquee
    ? toPctBox(
        Math.min(selectMarquee.x1, selectMarquee.x2),
        Math.min(selectMarquee.y1, selectMarquee.y2),
        Math.abs(selectMarquee.x2 - selectMarquee.x1),
        Math.abs(selectMarquee.y2 - selectMarquee.y1)
      )
    : null;

  const paintCursorStyle: string | undefined = session.spaceHandMode
    ? 'grab'
    : session.tool === 'pen' || session.tool === 'highlighter'
    ? PENCIL_CURSOR_CSS
    : session.tool === 'eraser'
    ? ERASER_CURSOR_CSS
    : session.tool === 'fill'
    ? FILL_CURSOR_CSS
    : session.tool === 'text'
    ? 'text'
    : session.tool === 'select' ||
      session.tool === 'crop' ||
      session.tool === 'eyedropper' ||
      isShapeTool(session.tool)
    ? 'crosshair'
    : undefined;

  const showPaintSliders =
    session.tool === 'pen' ||
    session.tool === 'highlighter' ||
    session.tool === 'eraser' ||
    isShapeTool(session.tool);

  const canvasClass = [
    'pause-paint-canvas',
    `tool-${session.tool}`,
    session.spaceHandMode ? 'is-space-hand' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const overlayFrameStyle: React.CSSProperties = frameRect
    ? {
        left: `${frameRect.left}px`,
        top: `${frameRect.top}px`,
        width: `${frameRect.width}px`,
        height: `${frameRect.height}px`,
        right: 'auto',
        bottom: 'auto',
        ...(session.zoomLevel !== 1
          ? { transform: `scale(${session.zoomLevel})`, transformOrigin: 'center center' }
          : {}),
      }
    : session.zoomLevel !== 1
    ? { transform: `scale(${session.zoomLevel})`, transformOrigin: 'center center' }
    : {};

  return (
    <div
      ref={layerRef}
      className="pause-studio-overlay is-video-locked"
      style={overlayFrameStyle}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <canvas
        ref={session.canvasRef}
        className={canvasClass}
        style={paintCursorStyle ? { cursor: paintCursorStyle } : undefined}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerLeave={() => {
          emptyVideoResumeDownRef.current = null;
          setHoveredCloneId(null);
        }}
        onDoubleClick={handleCanvasDoubleClick}
      />

      {/* Windows 11 MS-Paint Floating Left-Edge Vertical Size & Opacity Sliders (Image 5) */}
      <PaintVerticalSliders
        size={session.brushSize}
        opacity={session.brushOpacity}
        onChangeSize={session.setBrushSize}
        onChangeOpacity={session.setBrushOpacity}
        visible={showPaintSliders}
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

      {normalizedCropStyle && normalizedCropPx && (
        <div className="pause-crop-box" style={normalizedCropStyle}>
          <span className="pause-crop-tag">
            {Math.round(normalizedCropPx.width)} × {Math.round(normalizedCropPx.height)}
          </span>
        </div>
      )}

      {normalizedMarqueeStyle && (
        <div className="pause-marquee-box" style={normalizedMarqueeStyle} />
      )}

      {/* Spacebar Hand-Clone Highlight Preview */}
      {hoveredCloneBounds && session.spaceHandMode && (
        <div
          className="pause-hover-outline is-clone"
          style={toPctBox(hoveredCloneBounds.x, hoveredCloneBounds.y, hoveredCloneBounds.w, hoveredCloneBounds.h)}
        >
          <span className="pause-hover-tag">+ Grab to Copy</span>
        </div>
      )}

      {/* Authentic MS-Paint Selection Frame: 8 White Square Handles (NW/N/NE/E/SE/S/SW/W) + Move Group + Ctrl+C/V/X/Del + Space-Clone! */}
      {selectedBounds && session.selectedIds.length > 0 && (
        <div
          className={`pause-selection-box mspaint-selection-box ${session.spaceHandMode ? 'is-space-hand' : ''}`}
          style={toPctBox(selectedBounds.x, selectedBounds.y, selectedBounds.w, selectedBounds.h)}
          onPointerDown={(e) => startSelectionOverlayDrag(e, 'move')}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (session.selectedAction?.kind === 'text') {
              session.startEditingExistingText(session.selectedAction);
            }
          }}
        >
          <div
            className={`pause-sel-toolbar ${selectedBounds.y < 76 ? 'is-below' : ''}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="pause-sel-drag-hint" title="Drag inside box to move (or hold Space to clone · Arrows to nudge)">
              {session.spaceHandMode ? <Hand size={11} /> : <Move size={11} />}
              {session.spaceHandMode
                ? 'Clone'
                : session.selectedIds.length > 1
                ? `${session.selectedIds.length} Selected`
                : 'Move'}
            </span>
            {session.selectedAction?.kind === 'text' && (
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
              title="Duplicate (Ctrl+D or hold Space & drag)"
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

          {ALL_RESIZE_HANDLES.map((h) => (
            <div
              key={h}
              className={`pause-sel-handle mspaint-handle handle-${h}`}
              onPointerDown={(e) => startSelectionOverlayDrag(e, 'resize', h)}
              title="Drag handle to resize"
            />
          ))}
        </div>
      )}

      {/* Exact-Position On-Canvas WYSIWYG Text Editor (Enter = Print at exact position & deselect · Shift+Enter = New Line!) */}
      {session.editingText && (
        <div
          className="pause-inline-text-box is-exact-place"
          style={toPctBox(
            session.editingText.x,
            session.editingText.y,
            Math.max(420, session.editingText.width)
          )}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <div
            className="pause-inline-text-dragbar"
            onPointerDown={startInlineTextDrag}
            title="Drag here to position before pressing Enter"
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Move size={11} /> Text Box ({session.textFormat.fontSize}px)
            </span>
            <span style={{ fontSize: 10, opacity: 0.85 }}>Enter = Place · Shift+Enter = New line</span>
          </div>
          <textarea
            ref={inlineTextRef}
            className="pause-inline-textarea"
            rows={Math.max(2, session.editingText.text.split('\n').length)}
            placeholder="Type text or formula… (Enter = place here · Shift+Enter = new line)"
            value={session.editingText.text}
            style={{
              width: '100%',
              fontSize: `${Math.max(12, session.textFormat.fontSize * displayScale)}px`,
              lineHeight: 1.32,
              padding: `${Math.max(4, Math.round(6 * displayScale))}px ${Math.max(6, Math.round(10 * displayScale))}px`,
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
                ? 'rgba(10, 12, 20, 0.82)'
                : 'rgba(10, 12, 20, 0.3)',
            }}
            onChange={(e) =>
              session.setEditingText((prev) => (prev ? { ...prev, text: e.target.value } : null))
            }
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                session.commitEditingText();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                session.setEditingText(null);
                session.setTool('none');
              }
            }}
            onKeyUp={(e) => e.stopPropagation()}
          />
          <div className="pause-inline-text-actions">
            <button
              type="button"
              className="pause-inline-done-btn"
              onClick={session.commitEditingText}
              title="Place text on screen (Enter)"
            >
              <Check size={13} /> Place
            </button>
            <button
              type="button"
              className="pause-inline-cancel-btn"
              onClick={() => {
                session.setEditingText(null);
                session.setTool('none');
              }}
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

const QUICK_RIBBON_SHAPES: ShapeKind[] = [
  'line',
  'dashedLine',
  'arrow',
  'doubleArrow',
  'circle',
  'rect',
  'roundRect',
  'triangle',
  'diamond',
  'axes',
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

// Reusable Text Formatting Bar (Renders at Bottom-Center when Studio Sidebar is CLOSED,
// and moves automatically into Top Ribbon Row 2 beside PDF when ANY Studio Sidebar tab opens — Image 1 & 3!)
const PauseTextFormatControls: React.FC<{ session: PauseStudySession; variant: 'top' | 'bottom' }> = ({
  session,
  variant,
}) => (
  <div
    className={variant === 'top' ? 'pause-top-text-dock' : 'pause-bottom-text-dock yt-icon-nest'}
    role="toolbar"
    aria-label="Text Formatting Bar"
    onPointerDown={(e) => e.stopPropagation()}
    onMouseDown={(e) => e.stopPropagation()}
    onClick={(e) => e.stopPropagation()}
  >
    <select
      className="pause-text-size-select"
      value={session.textFormat.fontSize}
      onChange={(e) => session.updateTextFormat({ fontSize: Number(e.target.value) })}
      aria-label="Text font size"
      title="Font Size"
    >
      {[14, 16, 18, 22, 26, 30, 32, 40, 48].map((sz) => (
        <option key={sz} value={sz}>
          {sz}px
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
);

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
                className={`pause-ribbon-tool-btn ${Boolean(session.editingText) || session.tool === 'text' ? 'active' : ''}`}
                onClick={() => {
                  if (session.editingText) {
                    session.commitEditingText();
                  } else {
                    session.setTool((t) => (t === 'text' ? 'none' : 'text'));
                  }
                }}
                title="Text Box — Click anywhere on video to place (or press Tab at cursor · Enter = Place · Shift+Enter = New line)"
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

          {/* Brushes (Windows 11 MS-Paint 9-Brush Gallery Dropdown — Image 5!) */}
          <div className="pause-ribbon-group pause-ribbon-pop-anchor">
            <button
              type="button"
              className={`pause-ribbon-tall-btn ${showBrushesMenu || session.tool === 'highlighter' ? 'active' : ''}`}
              onClick={() => {
                setShowBrushesMenu((v) => !v);
                setShowShapesMore(false);
              }}
              title="Brushes (9 MS-Paint Styles · Drag left sliders for Size & Opacity)"
              aria-label="Brushes"
            >
              <Paintbrush size={16} />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                {session.brushSize}px <ChevronDown size={10} />
              </span>
            </button>
            {showBrushesMenu && (
              <div className="pause-ribbon-dropdown is-brush-gallery">
                <BrushGalleryMenu
                  activeBrush={session.brushStyle}
                  color={session.color}
                  onSelectBrush={(id) => {
                    const meta = MS_PAINT_BRUSHES.find((b) => b.id === id);
                    session.setBrushStyle(id);
                    if (meta) session.setBrushOpacity(meta.defaultOpacity);
                    session.setTool('pen');
                    setShowBrushesMenu(false);
                  }}
                />
              </div>
            )}
          </div>

          <div className="pause-ribbon-sep" />

          {/* Shapes — 10-shape quick MS-Paint grid + All 24 Shapes dropdown; never jumps or shrinks! */}
          <div className="pause-ribbon-group pause-ribbon-pop-anchor">
            <div className="pause-ribbon-shapes-wrap">
              <div className="pause-ribbon-shapes-grid">
                {QUICK_RIBBON_SHAPES.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={`pause-ribbon-shape-btn ${session.tool === id ? 'active' : ''}`}
                    onClick={() => session.setTool((t) => (t === id ? 'none' : id))}
                    title={SHAPE_LABELS[id]}
                    aria-label={SHAPE_LABELS[id]}
                  >
                    <PaintShapeGlyph kind={id} size={13} />
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <button
                  type="button"
                  className={`pause-ribbon-mini-btn ${showShapesMore ? 'active' : ''}`}
                  onClick={() => {
                    setShowShapesMore((v) => !v);
                    setShowBrushesMenu(false);
                  }}
                  title={`All ${SHAPE_KINDS.length} Shapes`}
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
              <div className="pause-ribbon-dropdown" style={{ width: 256 }}>
                <div className="pause-drop-title">All {SHAPE_KINDS.length} Shapes</div>
                <div className="pause-drop-shapes-all" style={{ gridTemplateColumns: 'repeat(6, 1fr)' }}>
                  {SHAPE_KINDS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={`pause-drop-opt ${session.tool === id ? 'active' : ''}`}
                      style={{ justifyContent: 'center', padding: '6px 0' }}
                      onClick={() => {
                        session.setTool(id);
                        setShowShapesMore(false);
                      }}
                      title={SHAPE_LABELS[id]}
                    >
                      <PaintShapeGlyph kind={id} size={15} />
                    </button>
                  ))}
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

          {/* History (Vertical stack so right-side green checkmark & Studio buttons ALWAYS fit on 1 row!) */}
          <div className="pause-ribbon-group">
            <div className="pause-ribbon-history is-vertical">
              <button
                type="button"
                className="pause-ribbon-tool-btn pause-history-vbtn"
                disabled={!session.canUndo}
                onClick={session.undo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
              >
                <Undo2 size={12} />
              </button>
              <button
                type="button"
                className="pause-ribbon-tool-btn pause-history-vbtn"
                disabled={!session.canRedo}
                onClick={session.redo}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
              >
                <Redo2 size={12} />
              </button>
              <button
                type="button"
                className="pause-ribbon-tool-btn pause-history-vbtn"
                disabled={session.actions.length === 0}
                onClick={session.clearAllActions}
                title="Clear All"
                aria-label="Clear Paint"
              >
                <Trash2 size={12} />
              </button>
            </div>
            <span className="pause-ribbon-group-lbl">History</span>
          </div>
        </div>

        {/* === VERTICAL DIVIDER === */}
        <div className="pause-ribbon-major-split" />

        {/* === TOP-RIGHT SECTION: Studio Sidebar Icons (Notes, FX/EQ, Timer, Save) | Screenshot, Crop, Note, Calc | PDF === */}
        <div className="pause-ribbon-studio-side">
          <div className="pause-ribbon-sidebar-icons" role="group" aria-label="Studio Sidebar & Save">
            <button
              type="button"
              className={`pause-ribbon-studio-btn ${studioOpen && studioTab === 'bookmarks' ? 'accent' : ''}`}
              onClick={() => onToggleStudioTab('bookmarks')}
              title={`Notes & Bookmarks${notesCount > 0 ? ` (${notesCount})` : ''}`}
              aria-label="Notes and Bookmarks"
            >
              <BookmarkIcon size={15} />
              {notesCount > 0 && <span className="pause-top-badge">{notesCount}</span>}
            </button>
            <button
              type="button"
              className={`pause-ribbon-studio-btn ${studioOpen && studioTab === 'filters' ? 'accent' : ''}`}
              onClick={() => onToggleStudioTab('filters')}
              title="Studio FX & Audio EQ"
              aria-label="Video Filters and Audio EQ"
            >
              <Sliders size={15} />
            </button>
            <button
              type="button"
              className={`pause-ribbon-studio-btn ${studioOpen && studioTab === 'timer' ? 'accent' : ''}`}
              onClick={() => onToggleStudioTab('timer')}
              title="Study Timer"
              aria-label="Study Timer"
            >
              <Timer size={15} />
              {timerRunning && <span className="pause-ribbon-live-dot" />}
            </button>
            {session.hasUnsavedWork() && (
              <button
                type="button"
                className="pause-ribbon-save-icon-btn"
                onClick={session.handleSaveToQueueAndResume}
                title="Save screenshot & notes to PDF Queue and Resume"
                aria-label="Save to PDF Queue"
              >
                <Check size={15} strokeWidth={2.8} />
              </button>
            )}
          </div>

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

          {/* Export Combined Study PDF Button — Cleanly docked at top-right! */}
          <button
            type="button"
            className={`pause-ribbon-pdf-btn ${session.queuedCount > 0 || session.hasUnsavedWork() ? 'has-items' : ''}`}
            disabled={session.queuedCount === 0 && !session.hasUnsavedWork()}
            onClick={session.handleExportCombinedNow}
            title={
              session.queuedCount > 0 || session.hasUnsavedWork()
                ? `Download 1 Combined Study PDF (${session.queuedCount + (session.hasUnsavedWork() ? Math.max(1, session.captures.length) : 0)} pages)`
                : 'Add edits, notes, or screenshots to export Study PDF'
            }
            aria-label="Export Study PDF"
          >
            <FileDown size={15} />
            <span>
              PDF
              {session.queuedCount > 0 || session.hasUnsavedWork()
                ? ` (${session.queuedCount + (session.hasUnsavedWork() ? Math.max(1, session.captures.length) : 0)})`
                : ''}
            </span>
          </button>

          {/* When Studio Sidebar is OPEN, Text Formatting Bar moves cleanly here beside PDF (Image 3) so bottom controls never clip! */}
          {studioOpen && showTextControls && (
            <PauseTextFormatControls session={session} variant="top" />
          )}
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
        <StudyCalculator
          rightOffset={session.showNoteBox ? 356 : 16}
          onClose={() => session.setShowCalculator(false)}
        />
      )}
    </div>
  );
};

// ============================================================================
// 3. BOTTOM-CENTER TEXT FORMATTING DOCK (Renders at bottom-center ONLY when
//    Studio Sidebar is CLOSED & Text is active; moves to Top Ribbon when sidebar opens!)
// ============================================================================
export interface PauseBottomStudioBarProps {
  session: PauseStudySession;
  studioOpen: boolean;
}

export const PauseBottomStudioBar: React.FC<PauseBottomStudioBarProps> = ({ session, studioOpen }) => {
  const showTextControls =
    session.tool === 'text' ||
    Boolean(session.editingText) ||
    session.selectedAction?.kind === 'text';

  if (studioOpen || !showTextControls) return null;

  return <PauseTextFormatControls session={session} variant="bottom" />;
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUp,
  Bold,
  Calculator,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUp,
  Copy,
  Edit3,
  Eraser,
  FileDown,
  Grid3X3,
  Hand,
  Highlighter,
  ImagePlus,
  Italic,
  Layers,
  Move,
  PaintBucket,
  Paintbrush,
  Pencil,
  PictureInPicture2,
  Plus,
  Redo2,
  SquareDashed,
  Strikethrough,
  Trash2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { WhiteboardPage, WhiteboardPaperStyle } from '../types/player';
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
  cloneActionsGroup,
  drawActionOnContext,
  extractMarqueeRegionActions,
  getActionBounds,
  getGroupBounds,
  hitTestActions,
  hitTestFillTarget,
  isOpenLineLikeShape,
  isShapeTool,
  makeActionId,
  preloadActionImages,
  resizeActionFromHandle,
  subscribeActionImageLoads,
  translateAction,
} from '../lib/pauseCanvas';
import {
  MAX_WHITEBOARD_PAGES,
  WHITEBOARD_LOGICAL_H,
  WHITEBOARD_LOGICAL_W,
  createBlankWhiteboardPage,
  drawWhiteboardPaper,
  exportWhiteboardPagesToPdf,
  isWhiteboardPageNonEmpty,
} from '../lib/whiteboardExport';
import { formatTime } from '../utils/format';
import { PaintShapeGlyph } from './PaintShapeGlyph';
import { BrushGalleryMenu, PaintVerticalSliders } from './PaintBrushDock';
import { StudyCalculator } from './StudyCalculator';

const QUICK_NOTEBOOK_SHAPES: ShapeKind[] = [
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

const TEXT_FONT_SIZES = [16, 20, 24, 28, 32, 40, 48, 56] as const;

const LINED_TOP_Y = 64;
const LINED_ROW_STEP = 42;
const LINED_MARGIN_X = 82;
const TEXT_PAD_X = 10;
const TEXT_PAD_Y = 6;

/** Aligns a clicked (x, y) logical coordinate anywhere on the page (snaps cleanly to exact ruled row in lined paper; completely free everywhere in plain/grid). */
function snapCaretToPaperSpot(
  rawX: number,
  rawY: number,
  paperStyle: WhiteboardPaperStyle | undefined,
  fontSize: number
): { x: number; y: number } {
  // Allow clicking EVERYWHERE horizontally (including left margin & far right) — zero blocked zones!
  const snappedX = Math.max(10, Math.min(WHITEBOARD_LOGICAL_W - 44, Math.round(rawX - TEXT_PAD_X)));
  if (paperStyle === 'lined') {
    // Allow clicking above the first rule (row 0 header area) through the very last row!
    const rawRow = Math.ceil((rawY - LINED_TOP_Y) / LINED_ROW_STEP);
    const row = Math.max(0, Math.min(20, rawRow));
    const rowTopY = LINED_TOP_Y + (row - 1) * LINED_ROW_STEP;
    const snappedY =
      row === 0
        ? Math.max(8, Math.round(rawY - TEXT_PAD_Y - fontSize * 0.5))
        : Math.max(8, Math.min(WHITEBOARD_LOGICAL_H - LINED_ROW_STEP, Math.round(rowTopY + 2)));
    return { x: snappedX, y: snappedY };
  }
  const snappedY = Math.max(8, Math.min(WHITEBOARD_LOGICAL_H - 44, Math.round(rawY - (TEXT_PAD_Y + fontSize * 0.55))));
  return { x: snappedX, y: snappedY };
}

function getDefaultRow1CaretPos(paperStyle: WhiteboardPaperStyle | undefined, fontSize: number): { x: number; y: number } {
  if (paperStyle === 'lined') {
    return snapCaretToPaperSpot(LINED_MARGIN_X, LINED_TOP_Y + LINED_ROW_STEP * 0.5, 'lined', fontSize);
  }
  return { x: 56, y: 48 };
}

/** Reads an image File/Blob into a crisp compressed dataUrl + natural dimensions for Notebook pages. */
async function readImageFileForNotebook(
  file: Blob,
  maxSide = 1120
): Promise<{ dataUrl: string; naturalW: number; naturalH: number } | null> {
  try {
    const rawUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('read failed'));
      reader.readAsDataURL(file);
    });
    if (!rawUrl) return null;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = rawUrl;
    });

    const nw = Math.max(24, img.naturalWidth || 480);
    const nh = Math.max(24, img.naturalHeight || 320);
    const scale = Math.min(1, maxSide / Math.max(nw, nh));
    const outW = Math.max(24, Math.round(nw * scale));
    const outH = Math.max(24, Math.round(nh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { dataUrl: rawUrl, naturalW: outW, naturalH: outH };
    ctx.drawImage(img, 0, 0, outW, outH);

    // Keep transparent PNGs when small, otherwise use crisp JPEG 0.88 for fast IDB & PDF export
    const isPng = file.type === 'image/png' && outW * outH <= 420000;
    const dataUrl = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88);
    return { dataUrl, naturalW: outW, naturalH: outH };
  } catch {
    return null;
  }
}

export interface LiveNotebookCaret {
  pageId: string;
  actionId: string | null;
  x: number;
  y: number;
  text: string;
}

interface FullscreenNotebookOverlayProps {
  open: boolean;
  videoId: string;
  videoTitle: string;
  playlistName: string;
  currentTime: number;
  savedPages?: WhiteboardPage[];
  pipVisible: boolean;
  onShowPip: () => void;
  /** Back to Video: closes notebook smoothly and auto-plays video in Fullscreen! */
  onBackToVideo: () => void;
  /** Called right before opening the native OS file picker so parent preserves Notebook Mode across OS fullscreen exit */
  onBeforeOpenFilePicker?: () => void;
  /** Called right after the native OS file picker finishes or cancels */
  onAfterCloseFilePicker?: (reenterNativeFs?: boolean) => void;
  /** Called ONLY when user clicks Export PDF — persists vector pages to IndexedDB! */
  onPersistExportedPages: (videoId: string, pages: WhiteboardPage[]) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'info') => void;
}

interface SinglePageCanvasProps {
  page: WhiteboardPage;
  pageIndex: number;
  totalPages: number;
  isNearViewport: boolean;
  tool: PaintTool;
  spaceHandMode: boolean;
  brushStyle: BrushStyle;
  shapeFillMode: ShapeFillMode;
  color: string;
  brushSize: number;
  brushOpacity: number;
  textFormat: TextFormatting;
  selectedIds: string[];
  liveCaret: LiveNotebookCaret | null;
  onSetLiveCaret: React.Dispatch<React.SetStateAction<LiveNotebookCaret | null>>;
  onCommitAndMoveCaret: (targetPageId: string, x: number, y: number, existingText?: TextAction) => void;
  onCommitLiveCaret: (advanceToNextLine: boolean) => void;
  onActivateSpaceHandFromEmptyCaret: () => void;
  onSelectIds: React.Dispatch<React.SetStateAction<string[]>>;
  onFocusPage: (index: number) => void;
  onPushUndoSnapshot: (pageId: string, prevActions: PaintAction[]) => void;
  onUpdatePage: (pageId: string, updater: (prev: WhiteboardPage) => WhiteboardPage, recordUndo?: boolean) => void;
  onClearPage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
  onDropImageFile: (pageId: string, file: File, pt: { x: number; y: number }) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'info') => void;
}

const WhiteboardPageCard: React.FC<SinglePageCanvasProps> = ({
  page,
  pageIndex,
  totalPages,
  isNearViewport,
  tool,
  spaceHandMode,
  brushStyle,
  shapeFillMode,
  color,
  brushSize,
  brushOpacity,
  textFormat,
  selectedIds,
  liveCaret,
  onSetLiveCaret,
  onCommitAndMoveCaret,
  onCommitLiveCaret,
  onActivateSpaceHandFromEmptyCaret,
  onSelectIds,
  onFocusPage,
  onPushUndoSnapshot,
  onUpdatePage,
  onClearPage,
  onDeletePage,
  onDropImageFile,
  onNotify,
}) => {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const caretTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const emptyCaretSpaceTimerRef = useRef<number | null>(null);

  const [draftAction, setDraftAction] = useState<PaintAction | null>(null);
  const [hoveredCloneId, setHoveredCloneId] = useState<string | null>(null);
  const [imageLoadTick, setImageLoadTick] = useState(0);
  const [selectMarquee, setSelectMarquee] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const selectMarqueeRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const drawingRef = useRef(false);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{
    mode: 'move' | 'resize' | 'clone';
    handle?: ResizeHandle;
    origActionsById: Map<string, PaintAction>;
    startPt: { x: number; y: number };
    origBounds: BoundingBox;
    snapshotActions: PaintAction[];
    moved: boolean;
  } | null>(null);

  const isCaretOnThisPage = liveCaret?.pageId === page.id;

  useEffect(() => {
    if (isCaretOnThisPage && tool === 'none' && !spaceHandMode) {
      const id = window.setTimeout(() => {
        const el = caretTextareaRef.current;
        if (el && document.activeElement !== el) {
          el.focus({ preventScroll: true });
          const len = el.value.length;
          try {
            el.setSelectionRange(len, len);
          } catch {
            // ignore
          }
        }
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [isCaretOnThisPage, liveCaret?.x, liveCaret?.y, liveCaret?.actionId, tool, spaceHandMode]);

  useEffect(() => {
    return () => {
      if (emptyCaretSpaceTimerRef.current) {
        window.clearTimeout(emptyCaretSpaceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    return subscribeActionImageLoads(() => setImageLoadTick((n) => n + 1));
  }, []);

  // Render vector actions onto crisp white paper canvas ONLY when near viewport (keeps 50-page RAM tiny!)
  useEffect(() => {
    if (!isNearViewport) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawWhiteboardPaper(ctx, WHITEBOARD_LOGICAL_W, WHITEBOARD_LOGICAL_H, page.paperStyle ?? 'lined');

    const renderList = draftAction ? [...page.actions, draftAction] : page.actions;
    for (const action of renderList) {
      if (isCaretOnThisPage && liveCaret?.actionId && action.id === liveCaret.actionId) {
        continue;
      }
      if (action.kind === 'eraser') {
        drawActionOnContext(ctx, { ...action, kind: 'pen', color: '#ffffff' }, 1, 1, true);
      } else {
        drawActionOnContext(ctx, action, 1, 1, true);
      }
    }
  }, [isNearViewport, page.actions, page.paperStyle, draftAction, isCaretOnThisPage, liveCaret?.actionId, imageLoadTick]);

  const toLogicalPoint = useCallback((clientX: number, clientY: number): { x: number; y: number } => {
    const el = surfaceRef.current ?? canvasRef.current;
    if (!el) return { x: 80, y: 64 };
    const rect = el.getBoundingClientRect();
    const scaleX = WHITEBOARD_LOGICAL_W / Math.max(1, rect.width);
    const scaleY = WHITEBOARD_LOGICAL_H / Math.max(1, rect.height);
    return {
      x: Math.max(12, Math.min(WHITEBOARD_LOGICAL_W - 24, (clientX - rect.left) * scaleX)),
      y: Math.max(12, Math.min(WHITEBOARD_LOGICAL_H - 24, (clientY - rect.top) * scaleY)),
    };
  }, []);

  const toPctBox = (x: number, y: number, w: number, h?: number): React.CSSProperties => ({
    left: `${(x / WHITEBOARD_LOGICAL_W) * 100}%`,
    top: `${(y / WHITEBOARD_LOGICAL_H) * 100}%`,
    width: `${(w / WHITEBOARD_LOGICAL_W) * 100}%`,
    ...(typeof h === 'number' ? { height: `${(h / WHITEBOARD_LOGICAL_H) * 100}%` } : {}),
  });

  const pageSelectedActions = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const idSet = new Set(selectedIds);
    return page.actions.filter((a) => idSet.has(a.id));
  }, [page.actions, selectedIds]);

  const singleSelectedAction = pageSelectedActions.length === 1 ? pageSelectedActions[0] : null;

  const selectedBounds = useMemo(() => {
    if (pageSelectedActions.length === 0) return null;
    const activeIds =
      isCaretOnThisPage && liveCaret?.actionId
        ? pageSelectedActions.filter((a) => a.id !== liveCaret.actionId).map((a) => a.id)
        : pageSelectedActions.map((a) => a.id);
    if (activeIds.length === 0) return null;
    return getGroupBounds(page.actions, activeIds, canvasRef.current?.getContext('2d'));
  }, [pageSelectedActions, isCaretOnThisPage, liveCaret?.actionId, page.actions]);

  const hoveredCloneBounds = useMemo(() => {
    if (!spaceHandMode || !hoveredCloneId || selectedIds.includes(hoveredCloneId)) return null;
    const act = page.actions.find((a) => a.id === hoveredCloneId);
    if (!act) return null;
    return getActionBounds(act, canvasRef.current?.getContext('2d'));
  }, [spaceHandMode, hoveredCloneId, selectedIds, page.actions]);

  const beginObjectDrag = (
    targets: PaintAction[],
    pt: { x: number; y: number },
    mode: 'move' | 'clone',
    captureEl?: HTMLElement | null,
    pointerId?: number
  ) => {
    if (targets.length === 0) return;
    const snapshotActions = page.actions;
    const ctx = canvasRef.current?.getContext('2d');

    if (mode === 'clone') {
      const copies = cloneActionsGroup(targets, 0, 0);
      const copyIds = copies.map((c) => c.id);
      const origBounds =
        getGroupBounds([...page.actions, ...copies], copyIds, ctx) ?? getActionBounds(copies[0], ctx);
      onUpdatePage(
        page.id,
        (prev) => ({
          ...prev,
          actions: [...prev.actions, ...copies],
          updatedAt: new Date().toISOString(),
        }),
        false
      );
      onSelectIds(copyIds);
      dragStateRef.current = {
        mode: 'clone',
        origActionsById: new Map(copies.map((c) => [c.id, c])),
        startPt: pt,
        origBounds,
        snapshotActions,
        moved: false,
      };
    } else {
      const targetIds = targets.map((t) => t.id);
      const origBounds =
        getGroupBounds(page.actions, targetIds, ctx) ?? getActionBounds(targets[0], ctx);
      onSelectIds(targetIds);
      dragStateRef.current = {
        mode: 'move',
        origActionsById: new Map(targets.map((t) => [t.id, t])),
        startPt: pt,
        origBounds,
        snapshotActions,
        moved: false,
      };
    }

    if (captureEl && typeof pointerId === 'number') {
      try {
        captureEl.setPointerCapture(pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onFocusPage(pageIndex);
    const pt = toLogicalPoint(e.clientX, e.clientY);
    pointerDownPosRef.current = pt;
    const ctx = canvasRef.current?.getContext('2d') ?? null;

    // 1. LONG-PRESS SPACEBAR HAND CLONE MODE (Identical to Video Pause Fullscreen!)
    if (spaceHandMode) {
      const hit = hitTestActions(page.actions, pt.x, pt.y, ctx);
      if (hit) {
        beginObjectDrag([hit], pt, 'clone', e.currentTarget, e.pointerId);
      }
      return;
    }

    // 2. INBUILT CLICK-ANYWHERE BLINKING TEXT CURSOR ('none' — default Notebook mode!)
    if (tool === 'none') {
      e.preventDefault();
      onSelectIds([]);
      const hit = hitTestActions(page.actions, pt.x, pt.y, ctx);
      if (hit && hit.kind === 'text') {
        onCommitAndMoveCaret(page.id, hit.x, hit.y, hit);
      } else {
        const snapped = snapCaretToPaperSpot(pt.x, pt.y, page.paperStyle ?? 'lined', textFormat.fontSize);
        onCommitAndMoveCaret(page.id, snapped.x, snapped.y);
      }
      // Focus native blinking cursor immediately inside the user's pointer gesture!
      window.requestAnimationFrame(() => {
        caretTextareaRef.current?.focus({ preventScroll: true });
      });
      return;
    }

    // 3. AUTHENTIC MS-PAINT SELECT TOOL ('select'):
    //    Drag ANYWHERE outside an active selection to draw a dashed rectangular MS-Paint box
    //    selecting ALL shapes, strokes & text inside it — OR click any item (Shift+Click toggles multi-select)!
    if (tool === 'select') {
      if (e.shiftKey) {
        const hit = hitTestActions(page.actions, pt.x, pt.y, ctx);
        if (hit) {
          onSelectIds((prev) =>
            prev.includes(hit.id) ? prev.filter((id) => id !== hit.id) : [...prev, hit.id]
          );
          return;
        }
      }
      onSelectIds([]);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic/unsupported pointer ids
      }
      drawingRef.current = true;
      const box = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
      selectMarqueeRef.current = box;
      setSelectMarquee(box);
      return;
    }

    // 4. FILL BUCKET (Authentic MS-Paint interior fill: fills hollow/filled closed shapes, closed hand-drawn loops, or text boxes!)
    if (tool === 'fill') {
      const hit = hitTestFillTarget(page.actions, pt.x, pt.y, ctx);
      if (hit && isShapeTool(hit.kind) && !isOpenLineLikeShape(hit.kind)) {
        onUpdatePage(
          page.id,
          (prev) => ({
            ...prev,
            actions: prev.actions.map((a) =>
              a.id === hit.id && isShapeTool(a.kind)
                ? { ...a, fillColor: color, fillMode: 'solid', opacity: brushOpacity / 100 }
                : a
            ),
            updatedAt: new Date().toISOString(),
          }),
          true
        );
      } else if (hit && hit.kind === 'pen') {
        onUpdatePage(
          page.id,
          (prev) => ({
            ...prev,
            actions: prev.actions.map((a) =>
              a.id === hit.id && a.kind === 'pen'
                ? { ...a, fillColor: color, opacity: brushOpacity / 100 }
                : a
            ),
            updatedAt: new Date().toISOString(),
          }),
          true
        );
      } else if (hit && hit.kind === 'text') {
        onUpdatePage(
          page.id,
          (prev) => ({
            ...prev,
            actions: prev.actions.map((a) =>
              a.id === hit.id && a.kind === 'text'
                ? { ...a, bgFill: true, bgColor: color }
                : a
            ),
            updatedAt: new Date().toISOString(),
          }),
          true
        );
      } else {
        onNotify('Click inside any closed shape, hand-drawn loop, or text box to fill it!', 'info');
      }
      return;
    }

    // 5. ERASER (1-click erase shape/text OR freehand white-ink erase)
    if (tool === 'eraser') {
      const hit = hitTestActions(page.actions, pt.x, pt.y, ctx);
      if (hit && (hit.kind === 'text' || isShapeTool(hit.kind))) {
        onUpdatePage(
          page.id,
          (prev) => ({
            ...prev,
            actions: prev.actions.filter((a) => a.id !== hit.id),
            updatedAt: new Date().toISOString(),
          }),
          true
        );
        if (selectedIds.includes(hit.id)) {
          onSelectIds((prev) => prev.filter((id) => id !== hit.id));
        }
        return;
      }
    }

    // 6. FREEHAND PENCIL / HIGHLIGHTER / ERASER OR ANY OF THE 24 SHAPES
    onSelectIds([]);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    drawingRef.current = true;

    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      setDraftAction({
        id: makeActionId(),
        kind: tool,
        brushStyle: tool === 'highlighter' ? 'marker' : brushStyle,
        color: tool === 'eraser' ? '#ffffff' : color,
        size: brushSize,
        opacity: brushOpacity / 100,
        points: [pt],
      });
    } else if (isShapeTool(tool)) {
      setDraftAction({
        id: makeActionId(),
        kind: tool,
        color,
        size: brushSize,
        opacity: brushOpacity / 100,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        fillColor: color,
        fillMode: shapeFillMode,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toLogicalPoint(e.clientX, e.clientY);

    if (dragStateRef.current) {
      const drag = dragStateRef.current;
      const dx = pt.x - drag.startPt.x;
      const dy = pt.y - drag.startPt.y;
      if (Math.hypot(dx, dy) >= 2) drag.moved = true;
      onUpdatePage(
        page.id,
        (prev) => ({
          ...prev,
          actions: prev.actions.map((a) => {
            const orig = drag.origActionsById.get(a.id);
            if (!orig) return a;
            return drag.mode === 'resize' && drag.handle
              ? resizeActionFromHandle(orig, drag.origBounds, drag.handle, dx, dy)
              : translateAction(orig, dx, dy);
          }),
          updatedAt: new Date().toISOString(),
        }),
        false
      );
      return;
    }

    if (drawingRef.current) {
      if (tool === 'select') {
        const cur = selectMarqueeRef.current;
        if (cur) {
          const next = { ...cur, x2: pt.x, y2: pt.y };
          selectMarqueeRef.current = next;
          setSelectMarquee(next);
        }
        return;
      }
      if (!draftAction) return;
      if (draftAction.kind === 'pen' || draftAction.kind === 'highlighter' || draftAction.kind === 'eraser') {
        const pts = draftAction.points;
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2) {
          setDraftAction({ ...draftAction, points: [...pts, pt] });
        }
      } else if ('x2' in draftAction) {
        setDraftAction({ ...draftAction, x2: pt.x, y2: pt.y });
      }
      return;
    }

    if (!spaceHandMode || page.actions.length === 0) {
      if (hoveredCloneId) setHoveredCloneId(null);
      return;
    }
    const hit = hitTestActions(page.actions, pt.x, pt.y, canvasRef.current?.getContext('2d'));
    setHoveredCloneId((prev) => (hit ? (prev === hit.id ? prev : hit.id) : null));
  };

  const finalizeObjectDrag = () => {
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    if (!drag) return;
    if (drag.mode === 'clone') {
      if (!drag.moved) {
        onUpdatePage(
          page.id,
          (prev) => ({
            ...prev,
            actions: prev.actions.map((a) => {
              const orig = drag.origActionsById.get(a.id);
              return orig ? translateAction(orig, 26, 26) : a;
            }),
            updatedAt: new Date().toISOString(),
          }),
          false
        );
      }
      onPushUndoSnapshot(page.id, drag.snapshotActions);
      onNotify('Copied selection — keep holding Space to grab more copies!', 'info');
    } else if (drag.moved) {
      onPushUndoSnapshot(page.id, drag.snapshotActions);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      finalizeObjectDrag();
      return;
    }

    if (!drawingRef.current) return;
    drawingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const pt = toLogicalPoint(e.clientX, e.clientY);
    const down = pointerDownPosRef.current;
    const movedDist = down ? Math.hypot(pt.x - down.x, pt.y - down.y) : 99;

    if (tool === 'select' && selectMarqueeRef.current) {
      const m = selectMarqueeRef.current;
      selectMarqueeRef.current = null;
      const box = {
        x: Math.min(m.x1, m.x2),
        y: Math.min(m.y1, m.y2),
        w: Math.abs(m.x2 - m.x1),
        h: Math.abs(m.y2 - m.y1),
      };
      setSelectMarquee(null);
      const ctx = canvasRef.current?.getContext('2d');
      if (box.w >= 6 || box.h >= 6) {
        // Exact MS-Paint Region Selection (Image 3 fix!): clips crossing lines/strokes strictly inside box!
        const extracted = extractMarqueeRegionActions(page.actions, box, ctx);
        if (extracted.didSplit) {
          onUpdatePage(
            page.id,
            (prev) => ({
              ...prev,
              actions: extracted.nextActions,
              updatedAt: new Date().toISOString(),
            }),
            true
          );
        }
        onSelectIds(extracted.selectedIds);
      } else {
        // Clean single click selects the item under cursor!
        const hit = hitTestActions(page.actions, pt.x, pt.y, ctx);
        onSelectIds(hit ? [hit.id] : []);
      }
      return;
    }

    if (!draftAction) return;
    const finished = draftAction;
    setDraftAction(null);
    if (isShapeTool(finished.kind) && movedDist < 5) {
      return;
    }
    onUpdatePage(
      page.id,
      (prev) => ({
        ...prev,
        actions: [...prev.actions, finished],
        updatedAt: new Date().toISOString(),
      }),
      true
    );
    // Authentic MS-Paint clean draw: do NOT leave selection clutter on newly drawn shapes!
    onSelectIds([]);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toLogicalPoint(e.clientX, e.clientY);
    const hit = hitTestActions(page.actions, pt.x, pt.y, canvasRef.current?.getContext('2d') ?? null);
    if (hit && hit.kind === 'text') {
      onCommitAndMoveCaret(page.id, hit.x, hit.y, hit);
    }
  };

  // Interactive 8-Handle Resize (NW/N/NE/E/SE/S/SW/W) & Group Move on MS-Paint Selection Frame!
  const startSelectionBoxDrag = (
    e: React.PointerEvent<HTMLElement>,
    mode: 'move' | 'resize',
    handle?: ResizeHandle
  ) => {
    if (pageSelectedActions.length === 0) return;
    e.stopPropagation();
    e.preventDefault();
    const pt = toLogicalPoint(e.clientX, e.clientY);
    const effectiveMode = mode === 'move' && spaceHandMode ? 'clone' : mode;
    const ctx = canvasRef.current?.getContext('2d');
    const snapshotActions = page.actions;

    if (effectiveMode === 'clone') {
      const copies = cloneActionsGroup(pageSelectedActions, 0, 0);
      const copyIds = copies.map((c) => c.id);
      const origBounds =
        getGroupBounds([...page.actions, ...copies], copyIds, ctx) ?? getActionBounds(copies[0], ctx);
      onUpdatePage(
        page.id,
        (prev) => ({ ...prev, actions: [...prev.actions, ...copies], updatedAt: new Date().toISOString() }),
        false
      );
      onSelectIds(copyIds);
      dragStateRef.current = {
        mode: 'clone',
        origActionsById: new Map(copies.map((c) => [c.id, c])),
        startPt: pt,
        origBounds,
        snapshotActions,
        moved: false,
      };
    } else {
      const targetIds = pageSelectedActions.map((t) => t.id);
      const origBounds =
        getGroupBounds(page.actions, targetIds, ctx) ?? getActionBounds(pageSelectedActions[0], ctx);
      dragStateRef.current = {
        mode,
        handle,
        origActionsById: new Map(pageSelectedActions.map((t) => [t.id, t])),
        startPt: pt,
        origBounds,
        snapshotActions,
        moved: false,
      };
    }

    const onMove = (ev: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      const cur = toLogicalPoint(ev.clientX, ev.clientY);
      const dx = cur.x - drag.startPt.x;
      const dy = cur.y - drag.startPt.y;
      if (Math.hypot(dx, dy) >= 2) drag.moved = true;
      onUpdatePage(
        page.id,
        (prev) => ({
          ...prev,
          actions: prev.actions.map((a) => {
            const orig = drag.origActionsById.get(a.id);
            if (!orig) return a;
            return drag.mode === 'resize' && drag.handle
              ? resizeActionFromHandle(orig, drag.origBounds, drag.handle, dx, dy)
              : translateAction(orig, dx, dy);
          }),
          updatedAt: new Date().toISOString(),
        }),
        false
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      finalizeObjectDrag();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const cursorStyle = spaceHandMode
    ? 'grab'
    : tool === 'none'
    ? 'text'
    : tool === 'pen' || tool === 'highlighter'
    ? PENCIL_CURSOR_CSS
    : tool === 'eraser'
    ? ERASER_CURSOR_CSS
    : tool === 'fill'
    ? FILL_CURSOR_CSS
    : 'crosshair';

  const surfaceRectW = surfaceRef.current?.clientWidth || 1200;
  const displayScale = Math.max(0.55, Math.min(1.25, surfaceRectW / WHITEBOARD_LOGICAL_W));

  const normalizedMarqueeStyle = selectMarquee
    ? toPctBox(
        Math.min(selectMarquee.x1, selectMarquee.x2),
        Math.min(selectMarquee.y1, selectMarquee.y2),
        Math.abs(selectMarquee.x2 - selectMarquee.x1),
        Math.abs(selectMarquee.y2 - selectMarquee.y1)
      )
    : null;

  return (
    <section
      className="nb-page-sheet"
      data-testid={`nb-page-${pageIndex + 1}`}
      onPointerDown={() => onFocusPage(pageIndex)}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDrop={(e) => {
        const files = e.dataTransfer?.files;
        if (!files || files.length === 0) return;
        const imgFile = Array.from(files).find((f) => f.type.startsWith('image/'));
        if (!imgFile) return;
        e.preventDefault();
        e.stopPropagation();
        const pt = toLogicalPoint(e.clientX, e.clientY);
        onDropImageFile(page.id, imgFile, pt);
      }}
    >
      <div ref={surfaceRef} className={`nb-page-surface style-${page.paperStyle ?? 'lined'}`}>
        {isNearViewport ? (
          <canvas
            ref={canvasRef}
            width={WHITEBOARD_LOGICAL_W}
            height={WHITEBOARD_LOGICAL_H}
            className={`nb-page-canvas tool-${tool} ${spaceHandMode ? 'is-space-hand' : ''}`}
            style={{ cursor: cursorStyle }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => setHoveredCloneId(null)}
            onDoubleClick={handleDoubleClick}
          />
        ) : (
          <div className="nb-page-virtual-placeholder">
            <span>Page {pageIndex + 1}</span>
          </div>
        )}

        {/* Legacy docText underlay if loaded from older saved pages */}
        {page.docText && page.docText.trim().length > 0 && (
          <div className="nb-legacy-doctext-underlay" aria-hidden="true">
            {page.docText}
          </div>
        )}

        {/* TOP-RIGHT IN-PAGE VERTICAL CONTROLS: First Clear, then Delete Trash Icon underneath (#3)! */}
        <div
          className="nb-inpage-topright-actions"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="nb-inpage-clear-btn"
            data-testid={`nb-page-clear-${pageIndex + 1}`}
            onClick={() => onClearPage(page.id)}
            title={`Clear Page ${pageIndex + 1}`}
          >
            Clear
          </button>
          <button
            type="button"
            className="nb-inpage-delete-btn"
            data-testid={`nb-page-delete-${pageIndex + 1}`}
            disabled={totalPages <= 1}
            onClick={() => onDeletePage(page.id)}
            title={totalPages > 1 ? `Delete Page ${pageIndex + 1}` : 'At least 1 page required'}
            aria-label={`Delete Page ${pageIndex + 1}`}
          >
            <Trash2 size={13} />
          </button>
        </div>

        {/* BOTTOM-RIGHT IN-PAGE NUMBER: Strictly "Page 1" (NEVER "Page 1 of 2"!) (#2) */}
        <span
          className="nb-inpage-num-badge"
          data-testid={`nb-inpage-num-${pageIndex + 1}`}
        >
          Page {pageIndex + 1}
        </span>

        {/* Spacebar Hand-Clone Hover Outline (#5) */}
        {hoveredCloneBounds && spaceHandMode && (
          <div
            className="pause-hover-outline is-clone"
            style={toPctBox(hoveredCloneBounds.x, hoveredCloneBounds.y, hoveredCloneBounds.w, hoveredCloneBounds.h)}
          >
            <span className="pause-hover-tag">+ Grab to Copy</span>
          </div>
        )}

        {/* MS-Paint Rectangular Marquee Selection Preview */}
        {normalizedMarqueeStyle && (
          <div className="nb-marquee-box" style={normalizedMarqueeStyle} />
        )}

        {/* Authentic MS-Paint Selection Frame: 8 White Square Handles (NW/N/NE/E/SE/S/SW/W) + Move Group + Ctrl+C/V/X/Del + Space-Clone! */}
        {selectedBounds && pageSelectedActions.length > 0 && (
          <div
            className={`pause-selection-box mspaint-selection-box nb-selection-box ${spaceHandMode ? 'is-space-hand' : ''}`}
            data-testid={`nb-selection-box-${pageIndex + 1}`}
            style={toPctBox(selectedBounds.x, selectedBounds.y, selectedBounds.w, selectedBounds.h)}
            onPointerDown={(e) => startSelectionBoxDrag(e, 'move')}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (singleSelectedAction?.kind === 'text') {
                onCommitAndMoveCaret(page.id, singleSelectedAction.x, singleSelectedAction.y, singleSelectedAction);
              }
            }}
          >
            <div
              className={`pause-sel-toolbar ${selectedBounds.y < 60 ? 'is-below' : ''}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <span className="pause-sel-drag-hint" title="Drag inside box to move · Arrows to nudge · Ctrl+C/V/X">
                {spaceHandMode ? <Hand size={11} /> : <Move size={11} />}
                {spaceHandMode
                  ? 'Clone'
                  : pageSelectedActions.length > 1
                  ? `${pageSelectedActions.length} Selected`
                  : 'Move'}
              </span>
              {singleSelectedAction?.kind === 'text' && (
                <button
                  type="button"
                  className="pause-sel-act"
                  onClick={() =>
                    onCommitAndMoveCaret(
                      page.id,
                      singleSelectedAction.x,
                      singleSelectedAction.y,
                      singleSelectedAction
                    )
                  }
                  title="Edit text"
                >
                  <Edit3 size={11} /> Edit
                </button>
              )}
              <button
                type="button"
                className="pause-sel-act"
                onClick={() => {
                  const copies = cloneActionsGroup(pageSelectedActions, 24, 24);
                  onUpdatePage(
                    page.id,
                    (prev) => ({
                      ...prev,
                      actions: [...prev.actions, ...copies],
                      updatedAt: new Date().toISOString(),
                    }),
                    true
                  );
                  onSelectIds(copies.map((c) => c.id));
                }}
                title="Duplicate (Ctrl+D or hold Space & drag)"
              >
                <Copy size={11} />
              </button>
              <button
                type="button"
                className="pause-sel-act danger"
                onClick={() => {
                  const idSet = new Set(pageSelectedActions.map((a) => a.id));
                  onUpdatePage(
                    page.id,
                    (prev) => ({
                      ...prev,
                      actions: prev.actions.filter((a) => !idSet.has(a.id)),
                      updatedAt: new Date().toISOString(),
                    }),
                    true
                  );
                  onSelectIds([]);
                }}
                title="Delete (Del)"
              >
                <Trash2 size={11} />
              </button>
            </div>

            {ALL_RESIZE_HANDLES.map((h) => (
              <div
                key={h}
                className={`pause-sel-handle mspaint-handle handle-${h}`}
                data-testid={`nb-resize-${h}`}
                onPointerDown={(e) => startSelectionBoxDrag(e, 'resize', h)}
                title="Drag handle to resize"
              />
            ))}
          </div>
        )}

        {/* INBUILT LIVE BLINKING TEXT CURSOR DIRECTLY ON ACTUAL ROW / SPECIFIC CLICKED SPOT (#4)! */}
        {isCaretOnThisPage && liveCaret && tool === 'none' && !spaceHandMode && (
          <div
            className="nb-live-caret-host"
            style={{
              left: `${Math.min(97, (liveCaret.x / WHITEBOARD_LOGICAL_W) * 100)}%`,
              top: `${Math.min(96, (liveCaret.y / WHITEBOARD_LOGICAL_H) * 100)}%`,
              maxWidth: `${Math.max(6, 99 - (liveCaret.x / WHITEBOARD_LOGICAL_W) * 100)}%`,
              pointerEvents: liveCaret.text.length === 0 ? 'none' : 'auto',
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {liveCaret.text.length === 0 && (
              <span
                key={`${liveCaret.pageId}-${liveCaret.x}-${liveCaret.y}`}
                className="nb-row-blink-caret"
                data-testid={`nb-blink-caret-${pageIndex + 1}`}
                aria-hidden="true"
                style={{
                  left: `${Math.round(TEXT_PAD_X * displayScale)}px`,
                  top:
                    (page.paperStyle ?? 'lined') === 'lined'
                      ? `${Math.max(1, Math.round(2 * displayScale))}px`
                      : `${Math.max(1, Math.round(TEXT_PAD_Y * displayScale) - 1)}px`,
                  height:
                    (page.paperStyle ?? 'lined') === 'lined'
                      ? `${Math.max(20, Math.round((LINED_ROW_STEP - 6) * displayScale))}px`
                      : `${Math.max(18, Math.round(textFormat.fontSize * displayScale * 1.1))}px`,
                  backgroundColor: color,
                }}
              />
            )}
            <textarea
              ref={caretTextareaRef}
              className="nb-live-caret-input"
              data-testid={`nb-live-caret-${pageIndex + 1}`}
              value={liveCaret.text}
              rows={Math.max(1, liveCaret.text.split('\n').length)}
              cols={Math.max(
                4,
                Math.min(
                  86,
                  Math.max(...liveCaret.text.split('\n').map((l) => l.length), 2) + 2
                )
              )}
              placeholder=""
              aria-label={`Page ${pageIndex + 1} cursor`}
              style={{
                color,
                caretColor: liveCaret.text.length === 0 ? 'transparent' : color,
                fontSize: `${Math.max(14, Math.round(textFormat.fontSize * displayScale))}px`,
                lineHeight: 1.32,
                padding: `${Math.round(TEXT_PAD_Y * displayScale)}px ${Math.round(TEXT_PAD_X * displayScale)}px`,
                fontWeight: textFormat.bold ? 700 : 500,
                fontStyle: textFormat.italic ? 'italic' : 'normal',
                textDecoration:
                  [
                    textFormat.underline ? 'underline' : '',
                    textFormat.strikethrough ? 'line-through' : '',
                  ]
                    .filter(Boolean)
                    .join(' ') || 'none',
                textAlign: textFormat.align,
              }}
              onChange={(e) => {
                const val = e.target.value;
                onSetLiveCaret((prev) => (prev ? { ...prev, text: val } : null));
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                // Allow Long-Press Spacebar on an empty caret to seamlessly trigger Hand-Clone Mode (#5)!
                if (e.key === ' ' && liveCaret.text.length === 0 && page.actions.length > 0) {
                  e.preventDefault();
                  if (!e.repeat && !emptyCaretSpaceTimerRef.current) {
                    emptyCaretSpaceTimerRef.current = window.setTimeout(() => {
                      emptyCaretSpaceTimerRef.current = null;
                      onActivateSpaceHandFromEmptyCaret();
                    }, 240);
                  }
                  return;
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  onCommitLiveCaret(true);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onCommitLiveCaret(false);
                  caretTextareaRef.current?.blur();
                }
              }}
              onKeyUp={(e) => {
                e.stopPropagation();
                if (e.key === ' ' && emptyCaretSpaceTimerRef.current) {
                  window.clearTimeout(emptyCaretSpaceTimerRef.current);
                  emptyCaretSpaceTimerRef.current = null;
                }
              }}
            />
          </div>
        )}
      </div>
    </section>
  );
};

export const FullscreenNotebookOverlay: React.FC<FullscreenNotebookOverlayProps> = ({
  open,
  videoId,
  videoTitle,
  playlistName,
  currentTime,
  savedPages,
  pipVisible,
  onShowPip,
  onBackToVideo,
  onBeforeOpenFilePicker,
  onAfterCloseFilePicker,
  onPersistExportedPages,
  onNotify,
}) => {
  const [pages, setPages] = useState<WhiteboardPage[]>(() =>
    savedPages && savedPages.length > 0 ? savedPages : [createBlankWhiteboardPage('lined')]
  );
  const [activePageIdx, setActivePageIdx] = useState(0);

  // Default tool = 'none' (Inbuilt Click-Anywhere Blinking Text Cursor! No 'Write' or 'T' buttons needed!)
  const [tool, setToolState] = useState<PaintTool>('none');
  const [spaceHandMode, setSpaceHandMode] = useState(false);
  const [brushStyle, setBrushStyle] = useState<BrushStyle>('brush');
  const [shapeFillMode, setShapeFillMode] = useState<ShapeFillMode>('none');
  const [color, setColorState] = useState<string>('#0f172a');
  const [brushSize, setBrushSize] = useState<number>(7);
  const [brushOpacity, setBrushOpacity] = useState<number>(100);
  const [textFormat, setTextFormat] = useState<TextFormatting>({
    ...DEFAULT_TEXT_FORMAT,
    fontSize: 28,
    bgFill: false,
  });

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const clipboardRef = useRef<PaintAction[]>([]);
  const [liveCaret, setLiveCaret] = useState<LiveNotebookCaret | null>(null);
  const [undoStack, setUndoStack] = useState<WhiteboardPage[][]>([]);
  const [redoStack, setRedoStack] = useState<WhiteboardPage[][]>([]);

  const [showBrushesMenu, setShowBrushesMenu] = useState(false);
  const [showShapesMore, setShowShapesMore] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);

  // Windows-Taskbar Style Auto-Hiding Bottom Footer (#7)
  const [footerVisible, setFooterVisible] = useState(true);
  const footerHoveringRef = useRef(false);
  const footerTimerRef = useRef<number | null>(null);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const overscrollAccumRef = useRef(0);
  const lastAutoAddAtRef = useRef(0);
  const spaceHoldTimerRef = useRef<number | null>(null);
  const loadedVideoIdRef = useRef(videoId);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const liveCaretRef = useRef(liveCaret);
  liveCaretRef.current = liveCaret;

  const scheduleFooterHide = useCallback((delayMs = 2400) => {
    if (footerTimerRef.current) {
      window.clearTimeout(footerTimerRef.current);
    }
    footerTimerRef.current = window.setTimeout(() => {
      if (!footerHoveringRef.current) {
        setFooterVisible(false);
      }
    }, delayMs);
  }, []);

  const wakeFooter = useCallback(
    (delayMs = 2400) => {
      setFooterVisible(true);
      scheduleFooterHide(delayMs);
    },
    [scheduleFooterHide]
  );

  useEffect(() => {
    if (open) {
      wakeFooter(2600);
      // Ensure live native blinking text cursor starts squarely on Row 1 when entering Notebook Mode (#4)!
      setToolState('none');
      setLiveCaret((prev) => {
        if (prev && pagesRef.current.some((p) => p.id === prev.pageId)) return prev;
        const firstPage = pagesRef.current[0];
        if (!firstPage) return null;
        const pos = getDefaultRow1CaretPos(firstPage.paperStyle ?? 'lined', textFormat.fontSize);
        return { pageId: firstPage.id, actionId: null, x: pos.x, y: pos.y, text: '' };
      });
    } else {
      setShowBrushesMenu(false);
      setShowShapesMore(false);
      setShowCalculator(false);
      setSpaceHandMode(false);
    }
    return () => {
      if (footerTimerRef.current) window.clearTimeout(footerTimerRef.current);
    };
  }, [open, wakeFooter]);

  // Reset in-memory draft notebook when switching to a different video
  useEffect(() => {
    if (loadedVideoIdRef.current !== videoId) {
      loadedVideoIdRef.current = videoId;
      const initialPages =
        savedPages && savedPages.length > 0 ? savedPages : [createBlankWhiteboardPage('lined')];
      setPages(initialPages);
      setActivePageIdx(0);
      setSelectedIds([]);
      setUndoStack([]);
      setRedoStack([]);
      const pos = getDefaultRow1CaretPos(initialPages[0]?.paperStyle ?? 'lined', textFormat.fontSize);
      setLiveCaret({
        pageId: initialPages[0].id,
        actionId: null,
        x: pos.x,
        y: pos.y,
        text: '',
      });
    }
  }, [videoId, savedPages]);

  const handlePushUndoSnapshot = useCallback((pageId: string, prevActions: PaintAction[]) => {
    const snapPages = pagesRef.current.map((pg) =>
      pg.id === pageId ? { ...pg, actions: prevActions } : pg
    );
    setUndoStack((u) => [...u.slice(-34), snapPages]);
    setRedoStack([]);
  }, []);

  const handleUpdatePage = useCallback(
    (pageId: string, updater: (prev: WhiteboardPage) => WhiteboardPage, recordUndo = false) => {
      setPages((prev) => {
        if (recordUndo) {
          setUndoStack((u) => [...u.slice(-34), prev]);
          setRedoStack([]);
        }
        return prev.map((pg) => (pg.id === pageId ? updater(pg) : pg));
      });
    },
    []
  );

  // Commits any typed text at the active live blinking cursor onto its exact (x, y) page coordinates!
  const commitLiveCaretSync = useCallback(
    (advanceToNextLine: boolean, nextCaretOverride?: LiveNotebookCaret | null) => {
      const cur = liveCaretRef.current;
      if (!cur) {
        if (nextCaretOverride !== undefined) setLiveCaret(nextCaretOverride);
        return;
      }
      const trimmed = cur.text.replace(/\s+$/, '');
      const lineStep = Math.round(textFormat.fontSize * 1.42);

      if (trimmed.trim().length > 0) {
        const committed: TextAction = {
          id: cur.actionId ?? makeActionId(),
          kind: 'text',
          x: cur.x,
          y: cur.y,
          text: trimmed,
          color,
          size: brushSize,
          ...textFormat,
          bgFill: false,
        };
        handleUpdatePage(
          cur.pageId,
          (prev) => {
            const exists = prev.actions.some((a) => a.id === committed.id);
            return {
              ...prev,
              actions: exists
                ? prev.actions.map((a) => (a.id === committed.id ? committed : a))
                : [...prev.actions, committed],
              updatedAt: new Date().toISOString(),
            };
          },
          true
        );
      } else if (cur.actionId) {
        // User cleared an existing text block -> remove it cleanly
        const removeId = cur.actionId;
        handleUpdatePage(
          cur.pageId,
          (prev) => ({
            ...prev,
            actions: prev.actions.filter((a) => a.id !== removeId),
            updatedAt: new Date().toISOString(),
          }),
          true
        );
      }

      if (nextCaretOverride !== undefined) {
        setLiveCaret(nextCaretOverride);
        return;
      }

      if (advanceToNextLine) {
        const targetPage = pagesRef.current.find((p) => p.id === cur.pageId);
        const linesCount = Math.max(1, (trimmed || cur.text).split('\n').length);
        const step =
          (targetPage?.paperStyle ?? 'lined') === 'lined'
            ? Math.max(LINED_ROW_STEP, Math.ceil((linesCount * lineStep) / LINED_ROW_STEP) * LINED_ROW_STEP)
            : linesCount * lineStep;
        const nextY = Math.min(WHITEBOARD_LOGICAL_H - 56, cur.y + step);
        setLiveCaret({
          pageId: cur.pageId,
          actionId: null,
          x: cur.x,
          y: nextY,
          text: '',
        });
      } else {
        setLiveCaret({
          pageId: cur.pageId,
          actionId: null,
          x: cur.x,
          y: cur.y,
          text: '',
        });
      }
    },
    [color, brushSize, textFormat, handleUpdatePage]
  );

  const handleCommitAndMoveCaret = useCallback(
    (targetPageId: string, x: number, y: number, existingText?: TextAction) => {
      if (existingText) {
        setTextFormat({
          fontSize: existingText.fontSize,
          bold: existingText.bold,
          italic: existingText.italic,
          underline: existingText.underline,
          strikethrough: existingText.strikethrough,
          align: existingText.align,
          bgFill: false,
        });
        setColorState(existingText.color);
        commitLiveCaretSync(false, {
          pageId: targetPageId,
          actionId: existingText.id,
          x: existingText.x,
          y: existingText.y,
          text: existingText.text,
        });
      } else {
        commitLiveCaretSync(false, {
          pageId: targetPageId,
          actionId: null,
          x,
          y,
          text: '',
        });
      }
    },
    [commitLiveCaretSync]
  );

  const setTool = useCallback(
    (next: PaintTool | ((prev: PaintTool) => PaintTool)) => {
      setToolState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        if (resolved !== 'none') {
          commitLiveCaretSync(false);
        }
        if (resolved !== 'select') {
          setSelectedIds([]);
        }
        return resolved;
      });
    },
    [commitLiveCaretSync]
  );

  const selectColor = useCallback(
    (hex: string) => {
      setColorState(hex);
      if (selectedIds.length > 0) {
        const activePage = pagesRef.current[activePageIdx];
        const idSet = new Set(selectedIds);
        if (activePage && activePage.actions.some((a) => idSet.has(a.id) && a.kind !== 'eraser')) {
          handleUpdatePage(
            activePage.id,
            (prev) => ({
              ...prev,
              actions: prev.actions.map((a) =>
                idSet.has(a.id) && a.kind !== 'eraser' ? { ...a, color: hex } : a
              ),
              updatedAt: new Date().toISOString(),
            }),
            true
          );
        }
      }
    },
    [selectedIds, activePageIdx, handleUpdatePage]
  );

  const updateTextFormatting = useCallback(
    (patch: Partial<TextFormatting>) => {
      setTextFormat((prev) => ({ ...prev, ...patch }));
      if (selectedIds.length > 0) {
        const activePage = pagesRef.current[activePageIdx];
        const idSet = new Set(selectedIds);
        if (activePage && activePage.actions.some((a) => idSet.has(a.id) && a.kind === 'text')) {
          handleUpdatePage(
            activePage.id,
            (prev) => ({
              ...prev,
              actions: prev.actions.map((a) =>
                idSet.has(a.id) && a.kind === 'text' ? { ...a, ...patch } : a
              ),
              updatedAt: new Date().toISOString(),
            }),
            true
          );
        }
      }
    },
    [selectedIds, activePageIdx, handleUpdatePage]
  );

  const currentPaperStyle: WhiteboardPaperStyle =
    pages[activePageIdx]?.paperStyle ?? pages[0]?.paperStyle ?? 'lined';

  const scrollToPageIndex = useCallback((idx: number, instant?: boolean) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const useInstant = instant ?? Math.abs(idx - activePageIdx) > 2;
    setActivePageIdx(idx);
    if (idx === 0) {
      scroller.scrollTo({ top: 0, behavior: useInstant ? 'auto' : 'smooth' });
      return;
    }
    const node = scroller.querySelector<HTMLElement>(`[data-testid="nb-page-${idx + 1}"]`);
    if (node) {
      scroller.scrollTo({
        top: Math.max(0, node.offsetTop - 4),
        behavior: useInstant ? 'auto' : 'smooth',
      });
    }
  }, [activePageIdx]);

  const handleJumpToPageOne = useCallback(() => {
    commitLiveCaretSync(false);
    scrollToPageIndex(0, true);
    const first = pagesRef.current[0];
    if (first && tool === 'none') {
      const pos = getDefaultRow1CaretPos(first.paperStyle ?? 'lined', textFormat.fontSize);
      setLiveCaret({ pageId: first.id, actionId: null, x: pos.x, y: pos.y, text: '' });
    }
  }, [commitLiveCaretSync, scrollToPageIndex, tool, textFormat.fontSize]);

  const handleAddPage = useCallback(
    (source: 'manual' | 'scroll' = 'manual') => {
      commitLiveCaretSync(false);
      const curr = pagesRef.current;
      if (curr.length >= MAX_WHITEBOARD_PAGES) {
        onNotify(`Maximum ${MAX_WHITEBOARD_PAGES} notebook pages reached for this lecture.`, 'info');
        return;
      }
      if (
        source === 'scroll' &&
        curr.length >= 2 &&
        !isWhiteboardPageNonEmpty(curr[curr.length - 1]) &&
        !isWhiteboardPageNonEmpty(curr[curr.length - 2])
      ) {
        return;
      }
      const nextStyle = curr[curr.length - 1]?.paperStyle ?? 'lined';
      const newPage = createBlankWhiteboardPage(nextStyle);
      const nextIdx = curr.length;
      setUndoStack((u) => [...u.slice(-34), curr]);
      setRedoStack([]);
      setPages([...curr, newPage]);
      setActivePageIdx(nextIdx);
      const pos = getDefaultRow1CaretPos(newPage.paperStyle ?? 'lined', textFormat.fontSize);
      setLiveCaret({ pageId: newPage.id, actionId: null, x: pos.x, y: pos.y, text: '' });
      if (source === 'scroll') {
        onNotify(`Page ${nextIdx + 1} added automatically`, 'info');
      }
      window.setTimeout(() => scrollToPageIndex(nextIdx), 50);
    },
    [commitLiveCaretSync, onNotify, scrollToPageIndex]
  );

  const handleClearPage = useCallback((pageId: string) => {
    setPages((prev) => {
      setUndoStack((u) => [...u.slice(-34), prev]);
      setRedoStack([]);
      return prev.map((pg) =>
        pg.id === pageId ? { ...pg, actions: [], docText: '', updatedAt: new Date().toISOString() } : pg
      );
    });
    setSelectedIds([]);
    const target = pagesRef.current.find((p) => p.id === pageId);
    const pos = getDefaultRow1CaretPos(target?.paperStyle ?? 'lined', textFormat.fontSize);
    setLiveCaret({ pageId, actionId: null, x: pos.x, y: pos.y, text: '' });
  }, [textFormat.fontSize]);

  const handleDeletePage = useCallback((pageId: string) => {
    setPages((prev) => {
      if (prev.length <= 1) return prev;
      setUndoStack((u) => [...u.slice(-34), prev]);
      setRedoStack([]);
      const next = prev.filter((pg) => pg.id !== pageId);
      const nextIdx = Math.max(0, Math.min(next.length - 1, activePageIdx));
      setActivePageIdx(nextIdx);
      const pos = getDefaultRow1CaretPos(next[nextIdx]?.paperStyle ?? 'lined', textFormat.fontSize);
      setLiveCaret({ pageId: next[nextIdx].id, actionId: null, x: pos.x, y: pos.y, text: '' });
      return next;
    });
    setSelectedIds([]);
  }, [activePageIdx, textFormat.fontSize]);

  const handleCyclePaperStyle = useCallback(() => {
    const order: WhiteboardPaperStyle[] = ['lined', 'plain', 'grid'];
    const nextStyle = order[(order.indexOf(currentPaperStyle) + 1) % order.length];
    const targetPage = pagesRef.current[activePageIdx];
    if (!targetPage) return;
    handleUpdatePage(targetPage.id, (prev) => ({ ...prev, paperStyle: nextStyle }), true);
    onNotify(`Paper style: ${nextStyle.toUpperCase()}`, 'info');
  }, [currentPaperStyle, activePageIdx, handleUpdatePage, onNotify]);

  const handleUndo = useCallback(() => {
    commitLiveCaretSync(false);
    setUndoStack((hist) => {
      if (hist.length === 0) return hist;
      const prev = hist[hist.length - 1];
      setRedoStack((r) => [pagesRef.current, ...r.slice(0, 34)]);
      setPages(prev);
      setSelectedIds([]);
      return hist.slice(0, -1);
    });
  }, [commitLiveCaretSync]);

  const handleRedo = useCallback(() => {
    commitLiveCaretSync(false);
    setRedoStack((hist) => {
      if (hist.length === 0) return hist;
      const next = hist[0];
      setUndoStack((u) => [...u.slice(-34), pagesRef.current]);
      setPages(next);
      setSelectedIds([]);
      return hist.slice(1);
    });
  }, [commitLiveCaretSync]);

  // Export PDF AND persist vector pages to IndexedDB ONLY when Export PDF is clicked!
  const handleExportPdfAndPersist = useCallback(async () => {
    // Commit any active live caret text into a snapshot before exporting!
    const curCaret = liveCaretRef.current;
    let exportList = pagesRef.current;
    if (curCaret && curCaret.text.trim().length > 0) {
      const committed: TextAction = {
        id: curCaret.actionId ?? makeActionId(),
        kind: 'text',
        x: curCaret.x,
        y: curCaret.y,
        text: curCaret.text.replace(/\s+$/, ''),
        color,
        size: brushSize,
        ...textFormat,
        bgFill: false,
      };
      exportList = exportList.map((pg) => {
        if (pg.id !== curCaret.pageId) return pg;
        const exists = pg.actions.some((a) => a.id === committed.id);
        return {
          ...pg,
          actions: exists
            ? pg.actions.map((a) => (a.id === committed.id ? committed : a))
            : [...pg.actions, committed],
          updatedAt: new Date().toISOString(),
        };
      });
      setPages(exportList);
      setLiveCaret({ ...curCaret, actionId: null, text: '', y: Math.min(WHITEBOARD_LOGICAL_H - 48, curCaret.y + 40) });
    }

    await preloadActionImages(exportList.flatMap((p) => p.actions));

    const res = exportWhiteboardPagesToPdf({
      pages: exportList,
      videoTitle,
      playlistName,
      timestampLabel: formatTime(currentTime),
    });
    if (!res) {
      onNotify('Write or draw something on at least one page before exporting PDF.', 'info');
      return;
    }
    onPersistExportedPages(videoId, res.exportedPages);
    onNotify(
      `Exported ${res.exportedPages.length} ${res.exportedPages.length === 1 ? 'page' : 'pages'} to Pro PDF & saved to IndexedDB!`,
      'success'
    );
  }, [videoId, videoTitle, playlistName, currentTime, color, brushSize, textFormat, onPersistExportedPages, onNotify]);

  /** Inserts an image File/Blob onto a notebook page, selects it with 8 resize handles, and notifies user. */
  const insertImageFileToPage = useCallback(
    async (file: Blob, targetPageId?: string, spot?: { x: number; y: number }) => {
      // Safely commit any in-progress typed text before switching selection onto the newly inserted image
      if (liveCaretRef.current && liveCaretRef.current.text.trim().length > 0) {
        commitLiveCaretSync(false);
      }

      const decoded = await readImageFileForNotebook(file);
      if (!decoded) {
        onNotify('Could not read that image file.', 'info');
        return;
      }
      const activePage =
        (targetPageId ? pagesRef.current.find((p) => p.id === targetPageId) : null) ??
        pagesRef.current[activePageIdx] ??
        pagesRef.current[0];
      if (!activePage) return;

      const maxFitW = 680;
      const maxFitH = 440;
      const fitScale = Math.min(1, maxFitW / decoded.naturalW, maxFitH / decoded.naturalH);
      const w = Math.max(80, Math.round(decoded.naturalW * fitScale));
      const h = Math.max(60, Math.round(decoded.naturalH * fitScale));

      const caret = liveCaretRef.current;
      const baseX =
        spot?.x ??
        (caret && caret.pageId === activePage.id ? caret.x : Math.round((WHITEBOARD_LOGICAL_W - w) / 2));
      const baseY =
        spot?.y ??
        (caret && caret.pageId === activePage.id ? caret.y : Math.round((WHITEBOARD_LOGICAL_H - h) / 2));

      const x = Math.max(16, Math.min(WHITEBOARD_LOGICAL_W - w - 16, Math.round(baseX)));
      const y = Math.max(16, Math.min(WHITEBOARD_LOGICAL_H - h - 16, Math.round(baseY)));

      const imgAction: PaintAction = {
        id: makeActionId(),
        kind: 'image',
        color: '#0f172a',
        size: 1,
        opacity: 1,
        x,
        y,
        w,
        h,
        dataUrl: decoded.dataUrl,
      };

      handleUpdatePage(
        activePage.id,
        (prev) => ({
          ...prev,
          actions: [...prev.actions, imgAction],
          updatedAt: new Date().toISOString(),
        }),
        true
      );
      setToolState('select');
      setSelectedIds([imgAction.id]);
      onNotify('Image added! Drag corners to resize or drag inside to move.', 'success');
    },
    [activePageIdx, commitLiveCaretSync, handleUpdatePage, onNotify]
  );

  const insertPlainTextFromClipboard = useCallback(
    (rawText: string) => {
      const text = rawText.replace(/\r\n/g, '\n');
      if (!text.trim()) return;
      const cur = liveCaretRef.current;
      const activePage = pagesRef.current[activePageIdx] ?? pagesRef.current[0];
      if (!activePage) return;

      setToolState('none');
      if (cur && cur.pageId === activePage.id) {
        setLiveCaret({ ...cur, text: cur.text + text });
      } else {
        const pos = getDefaultRow1CaretPos(activePage.paperStyle ?? 'lined', textFormat.fontSize);
        setLiveCaret({ pageId: activePage.id, actionId: null, x: pos.x, y: pos.y, text });
      }
      onNotify('Pasted text at cursor (press Enter to place on page)', 'info');
    },
    [activePageIdx, textFormat.fontSize, onNotify]
  );

  const handleOpenImagePicker = useCallback(() => {
    onBeforeOpenFilePicker?.();
    const input = imageInputRef.current;
    if (!input) return;

    let settled = false;
    const finish = (reenterNativeFs: boolean) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', onWindowFocus);
      input.removeEventListener('cancel', onInputCancel);
      onAfterCloseFilePicker?.(reenterNativeFs);
    };
    const onInputCancel = () => finish(false);
    const onWindowFocus = () => {
      // Wait briefly so onChange runs first if user picked file(s)
      window.setTimeout(() => finish(false), 350);
    };
    input.addEventListener('cancel', onInputCancel, { once: true });
    window.addEventListener('focus', onWindowFocus, { once: true });
    input.click();
  }, [onBeforeOpenFilePicker, onAfterCloseFilePicker]);

  // Track which page is centered while scrolling
  const handleScrollerScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const sheetNodes = Array.from(el.querySelectorAll<HTMLElement>('.nb-page-sheet'));
    if (sheetNodes.length === 0) return;
    const midY = el.scrollTop + el.clientHeight * 0.42;
    let bestIdx = 0;
    let bestDist = Infinity;
    sheetNodes.forEach((node, idx) => {
      const center = node.offsetTop + node.offsetHeight / 2;
      const dist = Math.abs(center - midY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    setActivePageIdx(bestIdx);
  }, []);

  // Auto-add next page smoothly on bottom overscroll AND wake bottom footer when scrolling on bottom zone (#7)!
  const handleScrollerWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.stopPropagation();
      const el = scrollerRef.current;
      if (!el) return;

      const shellRect = el.getBoundingClientRect();
      if (e.clientY >= shellRect.bottom - 72) {
        wakeFooter(2600);
      }

      if (e.deltaY <= 0) {
        overscrollAccumRef.current = 0;
        return;
      }
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 40;
      if (!atBottom) {
        overscrollAccumRef.current = 0;
        return;
      }
      const now = Date.now();
      if (now - lastAutoAddAtRef.current < 650) return;

      overscrollAccumRef.current += e.deltaY;
      if (overscrollAccumRef.current >= 100) {
        overscrollAccumRef.current = 0;
        lastAutoAddAtRef.current = now;
        handleAddPage('scroll');
      }
    },
    [handleAddPage, wakeFooter]
  );

  // Strict Notebook keyboard shortcuts + Long-Press Spacebar Hand-Clone Mode (#5)!
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        Boolean(target) &&
        (target!.tagName === 'TEXTAREA' || target!.tagName === 'INPUT' || target!.isContentEditable);

      if (e.key === ' ' && !isTyping) {
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'SELECT')) return;
        e.preventDefault();
        if (!e.repeat && !spaceHoldTimerRef.current && !spaceHandMode) {
          spaceHoldTimerRef.current = window.setTimeout(() => {
            spaceHoldTimerRef.current = null;
            setSpaceHandMode(true);
          }, 220);
        }
        return;
      }

      if (isTyping) return;

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if (lower === 'y' || (lower === 'z' && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
          return;
        }
        if (lower === 'a') {
          const activePage = pagesRef.current[activePageIdx];
          if (activePage) {
            const allIds = activePage.actions.filter((a) => a.kind !== 'eraser').map((a) => a.id);
            if (allIds.length > 0) {
              e.preventDefault();
              setToolState('select');
              setSelectedIds(allIds);
            }
          }
          return;
        }
        if (lower === 'c' && selectedIds.length > 0) {
          const activePage = pagesRef.current[activePageIdx];
          if (activePage) {
            const idSet = new Set(selectedIds);
            const chosen = activePage.actions.filter((a) => idSet.has(a.id));
            if (chosen.length > 0) {
              e.preventDefault();
              clipboardRef.current = cloneActionsGroup(chosen, 0, 0);
              navigator.clipboard?.writeText?.('__SVP_CANVAS_COPY__').catch(() => {});
              onNotify(`Copied ${chosen.length} item${chosen.length === 1 ? '' : 's'} — press Ctrl+V to paste`, 'info');
            }
          }
          return;
        }
        if (lower === 'x' && selectedIds.length > 0) {
          const activePage = pagesRef.current[activePageIdx];
          if (activePage) {
            const idSet = new Set(selectedIds);
            const chosen = activePage.actions.filter((a) => idSet.has(a.id));
            if (chosen.length > 0) {
              e.preventDefault();
              clipboardRef.current = cloneActionsGroup(chosen, 0, 0);
              navigator.clipboard?.writeText?.('__SVP_CANVAS_COPY__').catch(() => {});
              handleUpdatePage(
                activePage.id,
                (prev) => ({ ...prev, actions: prev.actions.filter((a) => !idSet.has(a.id)) }),
                true
              );
              setSelectedIds([]);
              onNotify(`Cut ${chosen.length} item${chosen.length === 1 ? '' : 's'} — press Ctrl+V to paste`, 'info');
            }
          }
          return;
        }
        // Note: Do NOT preventDefault on Ctrl+V in keydown — let the browser's native 'paste' event fire
        // so fresh OS clipboard screenshots/images and copied text ALWAYS work seamlessly alongside canvas copies!
        if (lower === 'd' && selectedIds.length > 0) {
          const activePage = pagesRef.current[activePageIdx];
          if (activePage) {
            const idSet = new Set(selectedIds);
            const chosen = activePage.actions.filter((a) => idSet.has(a.id));
            if (chosen.length > 0) {
              e.preventDefault();
              const copies = cloneActionsGroup(chosen, 24, 24);
              handleUpdatePage(
                activePage.id,
                (prev) => ({ ...prev, actions: [...prev.actions, ...copies], updatedAt: new Date().toISOString() }),
                true
              );
              setSelectedIds(copies.map((c) => c.id));
            }
          }
          return;
        }
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
        e.preventDefault();
        const activePage = pagesRef.current[activePageIdx];
        if (activePage) {
          const idSet = new Set(selectedIds);
          handleUpdatePage(
            activePage.id,
            (prev) => ({ ...prev, actions: prev.actions.filter((a) => !idSet.has(a.id)) }),
            true
          );
          setSelectedIds([]);
        }
        return;
      }
      if (
        selectedIds.length > 0 &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        const activePage = pagesRef.current[activePageIdx];
        if (activePage) {
          e.preventDefault();
          const step = e.shiftKey ? 16 : 4;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          const idSet = new Set(selectedIds);
          handleUpdatePage(
            activePage.id,
            (prev) => ({
              ...prev,
              actions: prev.actions.map((a) => (idSet.has(a.id) ? translateAction(a, dx, dy) : a)),
              updatedAt: new Date().toISOString(),
            }),
            true
          );
        }
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        setTool('none');
        const activePage = pagesRef.current[activePageIdx];
        if (activePage) {
          const pos = getDefaultRow1CaretPos(activePage.paperStyle ?? 'lined', textFormat.fontSize);
          setLiveCaret({ pageId: activePage.id, actionId: null, x: pos.x, y: pos.y, text: '' });
        }
        return;
      }
      if (e.key === 'Home' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleJumpToPageOne();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSelectedIds([]);
        setTool('none');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        if (spaceHoldTimerRef.current) {
          window.clearTimeout(spaceHoldTimerRef.current);
          spaceHoldTimerRef.current = null;
        }
        setSpaceHandMode(false);
      }
    };

    const onBlur = () => {
      if (spaceHoldTimerRef.current) {
        window.clearTimeout(spaceHoldTimerRef.current);
        spaceHoldTimerRef.current = null;
      }
      setSpaceHandMode(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    // Unified Native OS Clipboard Paste (Ctrl+V):
    // 1) OS Clipboard Image (Win+Shift+S screenshot, right-click Copy Image, Explorer image) -> ALWAYS inserts onto page!
    // 2) Internal Canvas Copy (Ctrl+C/Ctrl+X on shapes/images) -> duplicates internal selection!
    // 3) OS Clipboard Plain Text -> pastes cleanly into active cursor (or starts cursor if another tool was active)!
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const dt = e.clipboardData;
      if (!dt) return;

      // 1. OS clipboard image (works even when liveCaret textarea is focused!)
      const items = Array.from(dt.items ?? []);
      const imgItem = items.find((it) => it.type.startsWith('image/'));
      if (imgItem) {
        const blob = imgItem.getAsFile();
        if (blob) {
          e.preventDefault();
          e.stopPropagation();
          void insertImageFileToPage(blob);
          return;
        }
      }
      const files = Array.from(dt.files ?? []);
      const imgFile = files.find((f) => f.type.startsWith('image/'));
      if (imgFile) {
        e.preventDefault();
        e.stopPropagation();
        void insertImageFileToPage(imgFile);
        return;
      }

      const plain = dt.getData('text/plain');
      const isInternalMarker = plain === '__SVP_CANVAS_COPY__';
      const isInput = target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT');

      // 2. Internal canvas copy (Ctrl+C / Ctrl+X on Notebook drawings/shapes/images)
      if (clipboardRef.current.length > 0 && (isInternalMarker || (!plain.trim() && !isInput))) {
        const activePage = pagesRef.current[activePageIdx];
        if (activePage) {
          e.preventDefault();
          e.stopPropagation();
          const pasted = cloneActionsGroup(clipboardRef.current, 26, 26);
          clipboardRef.current = cloneActionsGroup(pasted, 0, 0);
          handleUpdatePage(
            activePage.id,
            (prev) => ({ ...prev, actions: [...prev.actions, ...pasted], updatedAt: new Date().toISOString() }),
            true
          );
          setToolState('select');
          setSelectedIds(pasted.map((p) => p.id));
          onNotify(`Pasted ${pasted.length} item${pasted.length === 1 ? '' : 's'}`, 'info');
          return;
        }
      }

      // 3. Plain text paste when NOT already inside an input/textarea
      if (!isInput && plain && plain.trim() && !isInternalMarker) {
        e.preventDefault();
        insertPlainTextFromClipboard(plain);
      }
    };
    window.addEventListener('paste', onPaste);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('paste', onPaste);
    };
  }, [
    open,
    selectedIds,
    activePageIdx,
    spaceHandMode,
    textFormat.fontSize,
    handleUndo,
    handleRedo,
    handleUpdatePage,
    setTool,
    handleJumpToPageOne,
    insertImageFileToPage,
    insertPlainTextFromClipboard,
    onNotify,
  ]);

  const nonEmptyPageCount = useMemo(() => {
    const base = pages.filter(isWhiteboardPageNonEmpty).length;
    if (liveCaret && liveCaret.text.trim().length > 0) {
      const pg = pages.find((p) => p.id === liveCaret.pageId);
      if (pg && !isWhiteboardPageNonEmpty(pg)) return base + 1;
    }
    return base;
  }, [pages, liveCaret]);

  return (
    <div
      className={`nb-fullscreen-shell ${open ? 'is-open' : ''}`}
      aria-hidden={!open}
      data-testid="fullscreen-notebook-overlay"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        if (e.clientY >= rect.bottom - 26) {
          wakeFooter(2500);
        }
      }}
      onDragOver={(e) => {
        const hasFiles = Array.from(e.dataTransfer?.types ?? []).includes('Files');
        if (hasFiles) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onDrop={(e) => {
        const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => f.type.startsWith('image/'));
        if (files.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        files.forEach((f, idx) => {
          void insertImageFileToPage(f, undefined, idx > 0 ? { x: 140 + idx * 40, y: 120 + idx * 40 } : undefined);
        });
      }}
    >
      {/* 1. SINGLE-ROW MS-PAINT STYLE TOP RIBBON (Image 2 Aesthetic — NO Write, NO T, NO Draft RAM clutter!) */}
      <header className="nb-paint-ribbon-shell">
        <div className="pause-top-ribbon nb-paint-ribbon" role="toolbar" aria-label="Notebook MS-Paint Studio Ribbon">
          <div className="pause-ribbon-paint-side">
            {/* Green Primary Return-to-Video Button (Mirrors Image 2's Green Play Button!) */}
            <button
              type="button"
              className="pause-ribbon-play-btn"
              onClick={() => {
                commitLiveCaretSync(false);
                onBackToVideo();
              }}
              title="Back to Fullscreen Video & Auto-Play"
              aria-label="Back to Video"
            >
              <ArrowUp size={14} strokeWidth={2.8} />
              <span>Video</span>
            </button>

            <div className="pause-ribbon-sep" />

            {/* Prominent Select Button in Slot 1 (Where Write used to be — #9 & #14!) */}
            <div className="pause-ribbon-group">
              <button
                type="button"
                className={`pause-ribbon-tall-btn ${tool === 'select' ? 'active' : ''}`}
                data-testid="nb-tool-select"
                onClick={() => setTool((t) => (t === 'select' ? 'none' : 'select'))}
                title="Select, Move & Resize Shapes/Text (Click again to return to click-anywhere typing · Hold Space to Clone!)"
                aria-label="Select tool"
              >
                <SquareDashed size={17} />
                <span>Select</span>
              </button>
            </div>

            <div className="pause-ribbon-sep" />

            {/* Tools 2x2 MS-Paint Grid (NO Write button & NO Text 'T' button in Notebook Mode — #4!) */}
            <div className="pause-ribbon-group">
              <div className="pause-ribbon-tools-grid nb-tools-grid-2x2">
                <button
                  type="button"
                  className={`pause-ribbon-tool-btn ${tool === 'pen' ? 'active' : ''}`}
                  data-testid="nb-tool-pen"
                  onClick={() => setTool((t) => (t === 'pen' ? 'none' : 'pen'))}
                  title="Pencil (Click again to return to click-anywhere typing)"
                  aria-label="Pencil"
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className={`pause-ribbon-tool-btn ${tool === 'fill' ? 'active' : ''}`}
                  data-testid="nb-tool-fill"
                  onClick={() => setTool((t) => (t === 'fill' ? 'none' : 'fill'))}
                  title="Fill Bucket (Click inside any closed shape to fill)"
                  aria-label="Fill bucket"
                >
                  <PaintBucket size={14} />
                </button>
                <button
                  type="button"
                  className={`pause-ribbon-tool-btn ${tool === 'highlighter' ? 'active' : ''}`}
                  data-testid="nb-tool-highlighter"
                  onClick={() => setTool((t) => (t === 'highlighter' ? 'none' : 'highlighter'))}
                  title="Highlighter"
                  aria-label="Highlighter"
                >
                  <Highlighter size={14} />
                </button>
                <button
                  type="button"
                  className={`pause-ribbon-tool-btn ${tool === 'eraser' ? 'active' : ''}`}
                  data-testid="nb-tool-eraser"
                  onClick={() => setTool((t) => (t === 'eraser' ? 'none' : 'eraser'))}
                  title="Eraser (Click shape/text or swipe)"
                  aria-label="Eraser"
                >
                  <Eraser size={14} />
                </button>
              </div>
              <span className="pause-ribbon-group-lbl">Tools</span>
            </div>

            <div className="pause-ribbon-sep" />

            {/* Brush Styles (Windows 11 MS-Paint 9-Brush Gallery Dropdown — Image 5!) */}
            <div className="pause-ribbon-group pause-ribbon-pop-anchor">
              <button
                type="button"
                className={`pause-ribbon-tall-btn ${showBrushesMenu ? 'active' : ''}`}
                onClick={() => {
                  setShowBrushesMenu((v) => !v);
                  setShowShapesMore(false);
                }}
                title="Brushes (9 MS-Paint Styles · Drag left sliders for Size & Opacity)"
                aria-label="Brushes"
              >
                <Paintbrush size={16} />
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                  {brushSize}px <ChevronDown size={10} />
                </span>
              </button>
              {showBrushesMenu && (
                <div className="pause-ribbon-dropdown is-brush-gallery">
                  <BrushGalleryMenu
                    activeBrush={brushStyle}
                    color={color}
                    onSelectBrush={(id) => {
                      const meta = MS_PAINT_BRUSHES.find((b) => b.id === id);
                      setBrushStyle(id);
                      if (meta) setBrushOpacity(meta.defaultOpacity);
                      setTool('pen');
                      setShowBrushesMenu(false);
                    }}
                  />
                </div>
              )}
            </div>

            <div className="pause-ribbon-sep" />

            {/* All 24 Shapes (2x5 Quick MS-Paint Box + Expand Dropdown — #6) */}
            <div className="pause-ribbon-group pause-ribbon-pop-anchor">
              <div className="pause-ribbon-shapes-wrap">
                <div className="pause-ribbon-shapes-grid">
                  {QUICK_NOTEBOOK_SHAPES.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={`pause-ribbon-shape-btn ${tool === id ? 'active' : ''}`}
                      data-testid={`nb-shape-${id}`}
                      onClick={() => setTool((t) => (t === id ? 'none' : id))}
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
                    data-testid="nb-shapes-more-btn"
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
                    className={`pause-ribbon-mini-btn ${shapeFillMode !== 'none' ? 'active' : ''}`}
                    onClick={() =>
                      setShapeFillMode((m) => (m === 'none' ? 'soft' : m === 'soft' ? 'solid' : 'none'))
                    }
                    title={`Shape Fill: ${shapeFillMode}`}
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
                        className={`pause-drop-opt ${tool === id ? 'active' : ''}`}
                        data-testid={`nb-allshape-${id}`}
                        style={{ justifyContent: 'center', padding: '6px 0' }}
                        onClick={() => {
                          setTool(id);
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
                        className={`pause-drop-opt ${shapeFillMode === m ? 'active' : ''}`}
                        onClick={() => setShapeFillMode(m)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="pause-ribbon-sep" />

            {/* 2x10 MS-Paint Color Swatches + Active Color Box + Rainbow Picker */}
            <div className="pause-ribbon-group">
              <div className="pause-ribbon-colors-wrap">
                <div
                  className="pause-active-color-ring"
                  style={{ background: color }}
                  title={`Active Ink: ${color.toUpperCase()}`}
                />
                <div className="pause-ribbon-swatches">
                  <div className="pause-swatch-row">
                    {PAINT_COLORS_ROW1.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className={`pause-swatch-dot ${color.toLowerCase() === hex ? 'active' : ''}`}
                        style={{ background: hex }}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => selectColor(hex)}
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
                        className={`pause-swatch-dot ${color.toLowerCase() === hex ? 'active' : ''}`}
                        style={{ background: hex }}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => selectColor(hex)}
                        title={hex}
                        aria-label={`Color ${hex}`}
                      />
                    ))}
                  </div>
                </div>
                <label className="pause-color-wheel-btn" title="Custom color">
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => selectColor(e.target.value)}
                    aria-label="Pick custom color"
                  />
                </label>
              </div>
              <span className="pause-ribbon-group-lbl">Colors</span>
            </div>

            <div className="pause-ribbon-sep" />

            {/* Compact Default Text Formatting Group (onMouseDown preventDefault keeps native row caret blinking!) */}
            <div className="pause-ribbon-group">
              <div className="nb-ribbon-text-tools" role="group" aria-label="Text Formatting">
                <button
                  type="button"
                  className="pause-ribbon-tool-btn nb-font-step-btn"
                  data-testid="nb-font-smaller"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    updateTextFormatting({ fontSize: Math.max(14, textFormat.fontSize - 4) })
                  }
                  title="Make Text Smaller (A-)"
                >
                  A-
                </button>
                <select
                  className="nb-ribbon-font-select"
                  value={textFormat.fontSize}
                  onChange={(e) => updateTextFormatting({ fontSize: Number(e.target.value) })}
                  aria-label="Text font size"
                  title="Text Size"
                >
                  {TEXT_FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}px
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="pause-ribbon-tool-btn nb-font-step-btn"
                  data-testid="nb-font-larger"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    updateTextFormatting({ fontSize: Math.min(72, textFormat.fontSize + 4) })
                  }
                  title="Make Text Larger (A+)"
                >
                  A+
                </button>
                <button
                  type="button"
                  className={`pause-ribbon-tool-btn ${textFormat.bold ? 'active' : ''}`}
                  data-testid="nb-font-bold"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => updateTextFormatting({ bold: !textFormat.bold })}
                  title="Bold"
                >
                  <Bold size={13} />
                </button>
                <button
                  type="button"
                  className={`pause-ribbon-tool-btn ${textFormat.italic ? 'active' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => updateTextFormatting({ italic: !textFormat.italic })}
                  title="Italic"
                >
                  <Italic size={13} />
                </button>
                <button
                  type="button"
                  className={`pause-ribbon-tool-btn ${textFormat.underline ? 'active' : ''}`}
                  data-testid="nb-font-underline"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => updateTextFormatting({ underline: !textFormat.underline })}
                  title="Underline"
                >
                  <Underline size={13} />
                </button>
                <button
                  type="button"
                  className={`pause-ribbon-tool-btn ${textFormat.strikethrough ? 'active' : ''}`}
                  data-testid="nb-font-strike"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => updateTextFormatting({ strikethrough: !textFormat.strikethrough })}
                  title="Strikethrough"
                >
                  <Strikethrough size={13} />
                </button>
                <button
                  type="button"
                  className="pause-ribbon-tool-btn"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    updateTextFormatting({
                      align:
                        textFormat.align === 'left'
                          ? 'center'
                          : textFormat.align === 'center'
                          ? 'right'
                          : 'left',
                    })
                  }
                  title={`Text Align: ${textFormat.align}`}
                >
                  {textFormat.align === 'center' ? (
                    <AlignCenter size={13} />
                  ) : textFormat.align === 'right' ? (
                    <AlignRight size={13} />
                  ) : (
                    <AlignLeft size={13} />
                  )}
                </button>
              </div>
              <span className="pause-ribbon-group-lbl">Text</span>
            </div>

            <div className="pause-ribbon-sep" />

            {/* History (Vertical stack matching Video Pause ribbon) */}
            <div className="pause-ribbon-group">
              <div className="pause-ribbon-history is-vertical-2">
                <button
                  type="button"
                  className="pause-ribbon-tool-btn"
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                  title="Undo (Ctrl+Z)"
                  aria-label="Undo"
                >
                  <Undo2 size={14} />
                </button>
                <button
                  type="button"
                  className="pause-ribbon-tool-btn"
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  title="Redo (Ctrl+Y)"
                  aria-label="Redo"
                >
                  <Redo2 size={14} />
                </button>
              </div>
              <span className="pause-ribbon-group-lbl">History</span>
            </div>
          </div>

          <div className="pause-ribbon-major-split" />

          {/* RIGHT SIDE OF RIBBON: Image Attachment | Paper Style & Calculator */}
          <div className="pause-ribbon-studio-side">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                e.target.value = '';
                onAfterCloseFilePicker?.(true);
                files.forEach((f, idx) => {
                  void insertImageFileToPage(f, undefined, idx > 0 ? { x: 140 + idx * 40, y: 120 + idx * 40 } : undefined);
                });
              }}
            />

            <button
              type="button"
              className="nb-attach-btn"
              data-testid="nb-add-image-btn"
              onClick={handleOpenImagePicker}
              title="Add Image from PC (PNG, JPG, WebP — or press Ctrl+V anywhere to paste copied images/text)"
              aria-label="Add Image"
            >
              <ImagePlus size={15} />
              <span>Add Image</span>
            </button>

            <div className="pause-ribbon-sep" />

            <button
              type="button"
              className="pause-ribbon-studio-btn"
              onClick={handleCyclePaperStyle}
              title={`Paper Style: ${currentPaperStyle.toUpperCase()} (Click to cycle Ruled / Plain / Dot Grid)`}
              aria-label="Cycle paper style"
            >
              {currentPaperStyle === 'grid' ? <Grid3X3 size={15} /> : <Layers size={15} />}
            </button>

            <button
              type="button"
              className={`pause-ribbon-studio-btn ${showCalculator ? 'accent' : ''}`}
              onClick={() => setShowCalculator((s) => !s)}
              title="Study Calculator"
              aria-label="Toggle Calculator"
            >
              <Calculator size={15} />
            </button>
          </div>
        </div>

        {/* Floating Animated Study Calculator (Full Physical Keyboard Support!) */}
        {open && showCalculator && (
          <StudyCalculator rightOffset={16} onClose={() => setShowCalculator(false)} />
        )}
      </header>

      {/* Windows 11 MS-Paint Floating Left-Edge Vertical Size & Opacity Sliders (Image 5!) */}
      <PaintVerticalSliders
        size={brushSize}
        opacity={brushOpacity}
        onChangeSize={setBrushSize}
        onChangeOpacity={setBrushOpacity}
        visible={
          open &&
          (tool === 'pen' || tool === 'highlighter' || tool === 'eraser' || isShapeTool(tool))
        }
      />

      {/* Spacebar Long-Press Hand-Clone Live Pill (#5) */}
      {spaceHandMode && (
        <div className="pause-hand-clone-pill nb-hand-clone-pill" role="status">
          <Hand size={14} />
          <span>Hand Clone Mode — Hover &amp; grab any element to peel off copies (unlimited!)</span>
        </div>
      )}

      {/* 2. FULL-WIDTH EDGE-TO-EDGE SCROLLABLE WHITEBOARD DESK (Image 1!) */}
      <div
        ref={scrollerRef}
        className="nb-pages-scroller"
        data-testid="nb-pages-scroller"
        onScroll={handleScrollerScroll}
        onWheel={handleScrollerWheel}
      >
        <div className="nb-pages-stack">
          {pages.map((page, idx) => (
            <WhiteboardPageCard
              key={page.id}
              page={page}
              pageIndex={idx}
              totalPages={pages.length}
              isNearViewport={Math.abs(idx - activePageIdx) <= 2}
              tool={tool}
              spaceHandMode={spaceHandMode}
              brushStyle={brushStyle}
              shapeFillMode={shapeFillMode}
              color={color}
              brushSize={brushSize}
              brushOpacity={brushOpacity}
              textFormat={textFormat}
              selectedIds={selectedIds}
              liveCaret={liveCaret}
              onSetLiveCaret={setLiveCaret}
              onCommitAndMoveCaret={handleCommitAndMoveCaret}
              onCommitLiveCaret={(adv) => commitLiveCaretSync(adv)}
              onActivateSpaceHandFromEmptyCaret={() => setSpaceHandMode(true)}
              onSelectIds={setSelectedIds}
              onFocusPage={setActivePageIdx}
              onPushUndoSnapshot={handlePushUndoSnapshot}
              onUpdatePage={handleUpdatePage}
              onClearPage={handleClearPage}
              onDeletePage={handleDeletePage}
              onDropImageFile={(pgId, file, pt) => void insertImageFileToPage(file, pgId, pt)}
              onNotify={onNotify}
            />
          ))}

          {/* Bottom Auto-Add Hint Footer */}
          <div className="nb-scroll-more-footer">
            <button
              type="button"
              className="nb-add-page-card-btn"
              onClick={() => handleAddPage('manual')}
            >
              <Plus size={16} />
              <span>Scroll down again or click here to add Page {pages.length + 1}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Unobtrusive 1-Click Floating "Page 1" Return Pill whenever user is on Page 2+ (#10)! */}
      {activePageIdx > 0 && !footerVisible && (
        <button
          type="button"
          className="nb-quick-page1-fab"
          data-testid="nb-floating-page1-pill"
          onClick={handleJumpToPageOne}
          title="Jump instantly back to Page 1"
        >
          <ChevronsUp size={13} />
          <span>Page 1</span>
        </button>
      )}

      {/* Windows-Taskbar Bottom Edge Sensor Strip — Hover or Scroll here to reveal auto-hidden footer (#7)! */}
      <div
        className="nb-footer-hover-sensor"
        data-testid="nb-footer-sensor"
        onMouseEnter={() => {
          footerHoveringRef.current = true;
          setFooterVisible(true);
        }}
        onWheel={() => wakeFooter(2600)}
      />

      {/* 3. WINDOWS-TASKBAR STYLE AUTO-HIDING BOTTOM FOOTER (#7, #10, #13) */}
      <footer
        className={`nb-bottom-bar ${footerVisible ? 'is-visible' : 'is-autohidden'}`}
        data-testid="nb-bottom-bar"
        onMouseEnter={() => {
          footerHoveringRef.current = true;
          if (footerTimerRef.current) window.clearTimeout(footerTimerRef.current);
          setFooterVisible(true);
        }}
        onMouseLeave={() => {
          footerHoveringRef.current = false;
          scheduleFooterHide(1800);
        }}
      >
        <div className="nb-bottom-left">
          <button
            type="button"
            className="nb-back-video-btn"
            data-testid="nb-back-to-video-btn"
            onClick={() => {
              commitLiveCaretSync(false);
              onBackToVideo();
            }}
            title="Return to Fullscreen Video & Auto-Play"
          >
            <ArrowUp size={16} strokeWidth={2.6} />
            <span>Back to Video</span>
          </button>

          {!pipVisible && (
            <button
              type="button"
              className="nb-show-pip-btn"
              data-testid="nb-show-pip-btn"
              onClick={onShowPip}
              title="Re-open draggable mini video preview"
            >
              <PictureInPicture2 size={14} />
              <span>Show Video PiP</span>
            </button>
          )}
        </div>

        <div className="nb-bottom-center">
          {/* Instant 1-Click Jump Back to Page 1 from Page 10+ (#10)! */}
          {pages.length > 1 && (
            <button
              type="button"
              className={`nb-page1-jump-btn ${activePageIdx > 0 ? 'is-active' : ''}`}
              data-testid="nb-jump-page-1"
              disabled={activePageIdx === 0}
              onClick={handleJumpToPageOne}
              title="Jump instantly to Page 1"
            >
              <ChevronsUp size={14} />
              <span>Page 1</span>
            </button>
          )}

          <button
            type="button"
            className="nb-nav-btn"
            disabled={activePageIdx <= 0}
            onClick={() => scrollToPageIndex(Math.max(0, activePageIdx - 1))}
            aria-label="Previous page"
          >
            <ChevronLeft size={15} />
          </button>

          <select
            className="nb-page-jump-select"
            data-testid="nb-page-counter"
            value={activePageIdx}
            onChange={(e) => scrollToPageIndex(Number(e.target.value))}
            aria-label="Jump to page"
            title="Jump directly to any page"
          >
            {pages.map((pg, idx) => (
              <option key={pg.id} value={idx}>
                Page {idx + 1}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="nb-nav-btn"
            disabled={activePageIdx >= pages.length - 1}
            onClick={() => scrollToPageIndex(Math.min(pages.length - 1, activePageIdx + 1))}
            aria-label="Next page"
          >
            <ChevronRight size={15} />
          </button>

          <button
            type="button"
            className="nb-add-page-pill"
            data-testid="nb-add-page-btn"
            onClick={() => handleAddPage('manual')}
            title="Add new blank whiteboard page"
          >
            <Plus size={14} />
            <span>Add Page</span>
          </button>
        </div>

        <div className="nb-bottom-right">
          <button
            type="button"
            className="nb-export-btn compact"
            data-testid="nb-export-pdf-btn"
            disabled={nonEmptyPageCount === 0}
            onClick={() => void handleExportPdfAndPersist()}
            title="Export Pro Landscape PDF & save pages to IndexedDB"
          >
            <FileDown size={14} />
            <span>Save &amp; PDF{nonEmptyPageCount > 0 ? ` (${nonEmptyPageCount})` : ''}</span>
          </button>
        </div>
      </footer>
    </div>
  );
};

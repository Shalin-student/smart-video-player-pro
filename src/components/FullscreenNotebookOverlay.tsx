import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Circle,
  Diamond,
  Eraser,
  FileDown,
  FileText,
  Grid3X3,
  Highlighter,
  Layers,
  Minus,
  MousePointer2,
  Pencil,
  PictureInPicture2,
  Plus,
  Redo2,
  Square,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Check,
  X,
} from 'lucide-react';
import { WhiteboardPage, WhiteboardPaperStyle } from '../types/player';
import {
  DEFAULT_TEXT_FORMAT,
  PAINT_COLORS_ROW1,
  PaintAction,
  PaintTool,
  TextAction,
  drawActionOnContext,
  getActionBounds,
  hitTestActions,
  isShapeTool,
  makeActionId,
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

type NotebookTool =
  | 'write'
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'text'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'diamond';

const NOTEBOOK_INK_COLORS = [
  '#0f172a',
  '#2563eb',
  '#dc2626',
  '#16a34a',
  '#ea580c',
  '#9333ea',
  '#ca8a04',
  '#0891b2',
  '#475569',
] as const;

const BRUSH_SIZES = [3, 5, 7, 12, 18] as const;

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
  /** Called ONLY when user clicks Export PDF — persists vector pages to IndexedDB! */
  onPersistExportedPages: (videoId: string, pages: WhiteboardPage[]) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'info') => void;
}

interface SinglePageCanvasProps {
  page: WhiteboardPage;
  pageIndex: number;
  totalPages: number;
  isNearViewport: boolean;
  tool: NotebookTool;
  color: string;
  brushSize: number;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onFocusPage: (index: number) => void;
  onUpdatePage: (pageId: string, updater: (prev: WhiteboardPage) => WhiteboardPage, recordUndo?: boolean) => void;
  onClearPage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
}

const WhiteboardPageCard: React.FC<SinglePageCanvasProps> = ({
  page,
  pageIndex,
  totalPages,
  isNearViewport,
  tool,
  color,
  brushSize,
  selectedId,
  onSelectId,
  onFocusPage,
  onUpdatePage,
  onClearPage,
  onDeletePage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [draftAction, setDraftAction] = useState<PaintAction | null>(null);
  const [inlineText, setInlineText] = useState<{
    id: string | null;
    x: number;
    y: number;
    text: string;
  } | null>(null);
  const inlineTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const drawingRef = useRef(false);
  const dragStateRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origAction: PaintAction;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (inlineText) {
      window.setTimeout(() => inlineTextareaRef.current?.focus(), 0);
    }
  }, [inlineText?.x, inlineText?.y, inlineText?.id]);

  // Render vector actions onto crisp white paper canvas ONLY when near viewport (keeps 50-page RAM tiny!)
  useEffect(() => {
    if (!isNearViewport) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawWhiteboardPaper(ctx, WHITEBOARD_LOGICAL_W, WHITEBOARD_LOGICAL_H, page.paperStyle ?? 'plain');

    const renderList = draftAction ? [...page.actions, draftAction] : page.actions;
    for (const action of renderList) {
      if (action.kind === 'eraser') {
        drawActionOnContext(ctx, { ...action, kind: 'pen', color: '#ffffff' });
      } else {
        drawActionOnContext(ctx, action);
      }
    }

    if (selectedId) {
      const sel = page.actions.find((a) => a.id === selectedId);
      if (sel) {
        const box = getActionBounds(sel, ctx);
        ctx.save();
        ctx.strokeStyle = '#4452ff';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 5]);
        ctx.strokeRect(box.x - 6, box.y - 6, box.w + 12, box.h + 12);
        ctx.restore();
      }
    }
  }, [isNearViewport, page.actions, page.paperStyle, draftAction, selectedId]);

  const toLogicalPoint = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = WHITEBOARD_LOGICAL_W / Math.max(1, rect.width);
    const scaleY = WHITEBOARD_LOGICAL_H / Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(WHITEBOARD_LOGICAL_W, (e.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(WHITEBOARD_LOGICAL_H, (e.clientY - rect.top) * scaleY)),
    };
  };

  const commitInlineText = useCallback(() => {
    if (!inlineText) return;
    const trimmed = inlineText.text.trim();
    if (!trimmed) {
      setInlineText(null);
      return;
    }
    const newAction: TextAction = {
      id: inlineText.id ?? makeActionId(),
      kind: 'text',
      color,
      size: brushSize,
      ...DEFAULT_TEXT_FORMAT,
      fontSize: 28,
      bgFill: false,
      x: inlineText.x,
      y: inlineText.y,
      text: trimmed,
    };
    onUpdatePage(
      page.id,
      (prev) => {
        const exists = prev.actions.some((a) => a.id === newAction.id);
        return {
          ...prev,
          actions: exists
            ? prev.actions.map((a) => (a.id === newAction.id ? newAction : a))
            : [...prev.actions, newAction],
          updatedAt: new Date().toISOString(),
        };
      },
      true
    );
    setInlineText(null);
  }, [inlineText, color, brushSize, onUpdatePage, page.id]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'write') return;
    e.stopPropagation();
    onFocusPage(pageIndex);
    const pt = toLogicalPoint(e);

    if (tool === 'text') {
      if (inlineText) commitInlineText();
      setInlineText({ id: null, x: pt.x, y: pt.y, text: '' });
      return;
    }

    if (tool === 'select') {
      const ctx = canvasRef.current?.getContext('2d') ?? null;
      const hit = hitTestActions(page.actions, pt.x, pt.y, ctx);
      if (!hit) {
        onSelectId(null);
        return;
      }
      onSelectId(hit.id);
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = {
        id: hit.id,
        startX: pt.x,
        startY: pt.y,
        origAction: hit,
        moved: false,
      };
      return;
    }

    // Freehand pen / highlighter / eraser OR shapes
    onSelectId(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;

    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      setDraftAction({
        id: makeActionId(),
        kind: tool,
        brushStyle: tool === 'highlighter' ? 'highlighter' : 'pen',
        color: tool === 'eraser' ? '#ffffff' : color,
        size: tool === 'highlighter' ? Math.max(22, brushSize * 3.2) : tool === 'eraser' ? Math.max(18, brushSize * 3) : brushSize,
        points: [pt],
      });
    } else if (isShapeTool(tool as PaintTool)) {
      setDraftAction({
        id: makeActionId(),
        kind: tool,
        color,
        size: brushSize,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        fillMode: 'none',
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'select' && dragStateRef.current) {
      const pt = toLogicalPoint(e);
      const st = dragStateRef.current;
      const dx = pt.x - st.startX;
      const dy = pt.y - st.startY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) st.moved = true;
      const movedAction = translateAction(st.origAction, dx, dy);
      onUpdatePage(
        page.id,
        (prev) => ({
          ...prev,
          actions: prev.actions.map((a) => (a.id === st.id ? movedAction : a)),
          updatedAt: new Date().toISOString(),
        }),
        false
      );
      return;
    }

    if (!drawingRef.current || !draftAction) return;
    const pt = toLogicalPoint(e);
    if (draftAction.kind === 'pen' || draftAction.kind === 'highlighter' || draftAction.kind === 'eraser') {
      const pts = draftAction.points;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.2) {
        setDraftAction({ ...draftAction, points: [...pts, pt] });
      }
    } else if ('x2' in draftAction) {
      setDraftAction({ ...draftAction, x2: pt.x, y2: pt.y });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      dragStateRef.current = null;
      return;
    }

    if (!drawingRef.current || !draftAction) return;
    drawingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const finished = draftAction;
    setDraftAction(null);
    onUpdatePage(
      page.id,
      (prev) => ({
        ...prev,
        actions: [...prev.actions, finished],
        updatedAt: new Date().toISOString(),
      }),
      true
    );
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (tool !== 'select') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * WHITEBOARD_LOGICAL_W;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * WHITEBOARD_LOGICAL_H;
    const hit = hitTestActions(page.actions, x, y, canvasRef.current?.getContext('2d') ?? null);
    if (hit && hit.kind === 'text') {
      setInlineText({ id: hit.id, x: hit.x, y: hit.y, text: hit.text });
    }
  };

  const cursorStyle =
    tool === 'write'
      ? 'text'
      : tool === 'select'
      ? 'default'
      : tool === 'text'
      ? 'text'
      : tool === 'eraser'
      ? 'cell'
      : 'crosshair';

  return (
    <section
      className="nb-page-sheet"
      data-testid={`nb-page-${pageIndex + 1}`}
      onPointerDown={() => onFocusPage(pageIndex)}
    >
      <div className="nb-page-meta-bar">
        <span className="nb-page-num-pill">
          Page {pageIndex + 1} of {totalPages}
        </span>
        <div className="nb-page-meta-actions">
          <span className="nb-page-stat-hint">
            {page.actions.length > 0 ? `${page.actions.length} item${page.actions.length === 1 ? '' : 's'}` : ''}
            {page.docText?.trim() ? `${page.actions.length > 0 ? ' · ' : ''}${page.docText.trim().split(/\s+/).length} words` : ''}
          </span>
          {isWhiteboardPageNonEmpty(page) && (
            <button
              type="button"
              className="nb-page-mini-btn"
              onClick={() => onClearPage(page.id)}
              title="Clear this page"
            >
              Clear
            </button>
          )}
          {totalPages > 1 && (
            <button
              type="button"
              className="nb-page-mini-btn danger"
              onClick={() => onDeletePage(page.id)}
              title="Delete this page"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      <div className={`nb-page-surface style-${page.paperStyle ?? 'plain'}`}>
        {isNearViewport ? (
          <canvas
            ref={canvasRef}
            width={WHITEBOARD_LOGICAL_W}
            height={WHITEBOARD_LOGICAL_H}
            className="nb-page-canvas"
            style={{
              cursor: cursorStyle,
              pointerEvents: tool === 'write' ? 'none' : 'auto',
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onDoubleClick={handleDoubleClick}
          />
        ) : (
          <div className="nb-page-virtual-placeholder">
            <span>Page {pageIndex + 1} · {page.actions.length} vector strokes</span>
          </div>
        )}

        {/* Word-style full-page editable notes layer (interactive when Write tool is active, visible behind drawings otherwise!) */}
        <textarea
          className={`nb-word-editor ${tool === 'write' ? 'is-interactive' : 'is-underlay'}`}
          value={page.docText ?? ''}
          readOnly={tool !== 'write'}
          placeholder={
            tool === 'write'
              ? `Page ${pageIndex + 1} — Type lecture notes, formulas, or key points like Word... (or switch to Pen / Shapes above to draw)`
              : ''
          }
          aria-label={`Whiteboard Page ${pageIndex + 1} notes`}
          data-testid={`nb-word-textarea-${pageIndex + 1}`}
          onFocus={() => onFocusPage(pageIndex)}
          onKeyDown={(e) => e.stopPropagation()}
          onKeyUp={(e) => e.stopPropagation()}
          onChange={(e) => {
            const val = e.target.value;
            onUpdatePage(
              page.id,
              (prev) => ({
                ...prev,
                docText: val,
                updatedAt: new Date().toISOString(),
              }),
              false
            );
          }}
        />

        {/* Inline Floating Text Box when Text tool is clicked on canvas */}
        {inlineText && (
          <div
            className="nb-inline-textbox"
            style={{
              left: `${Math.min(72, (inlineText.x / WHITEBOARD_LOGICAL_W) * 100)}%`,
              top: `${Math.min(74, (inlineText.y / WHITEBOARD_LOGICAL_H) * 100)}%`,
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <textarea
              ref={inlineTextareaRef}
              value={inlineText.text}
              rows={2}
              placeholder="Type note or formula… (Enter = Place · Shift+Enter = New line)"
              style={{ color }}
              onChange={(e) => setInlineText({ ...inlineText, text: e.target.value })}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  commitInlineText();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setInlineText(null);
                }
              }}
              onKeyUp={(e) => e.stopPropagation()}
            />
            <div className="nb-inline-textbox-actions">
              <button type="button" className="nb-inline-ok" onClick={commitInlineText}>
                <Check size={13} /> Place
              </button>
              <button type="button" className="nb-inline-cancel" onClick={() => setInlineText(null)}>
                <X size={13} />
              </button>
            </div>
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
  onPersistExportedPages,
  onNotify,
}) => {
  const [pages, setPages] = useState<WhiteboardPage[]>(() =>
    savedPages && savedPages.length > 0 ? savedPages : [createBlankWhiteboardPage('lined')]
  );
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [tool, setTool] = useState<NotebookTool>('pen');
  const [color, setColor] = useState<string>(NOTEBOOK_INK_COLORS[0]);
  const [brushSize, setBrushSize] = useState<number>(5);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<WhiteboardPage[][]>([]);
  const [redoStack, setRedoStack] = useState<WhiteboardPage[][]>([]);
  const [hasUnsavedDraft, setHasUnsavedDraft] = useState(false);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const overscrollAccumRef = useRef(0);
  const lastAutoAddAtRef = useRef(0);
  const loadedVideoIdRef = useRef(videoId);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;

  // Reset in-memory draft notebook when switching to a different video (hydrating any previously PDF-exported pages from IndexedDB!)
  useEffect(() => {
    if (loadedVideoIdRef.current !== videoId) {
      loadedVideoIdRef.current = videoId;
      setPages(savedPages && savedPages.length > 0 ? savedPages : [createBlankWhiteboardPage('lined')]);
      setActivePageIdx(0);
      setSelectedId(null);
      setUndoStack([]);
      setRedoStack([]);
      setHasUnsavedDraft(false);
    }
  }, [videoId, savedPages]);

  const currentPaperStyle: WhiteboardPaperStyle =
    pages[activePageIdx]?.paperStyle ?? pages[0]?.paperStyle ?? 'lined';

  const handleUpdatePage = useCallback(
    (pageId: string, updater: (prev: WhiteboardPage) => WhiteboardPage, recordUndo = false) => {
      setPages((prev) => {
        if (recordUndo) {
          setUndoStack((u) => [...u.slice(-29), prev]);
          setRedoStack([]);
        }
        return prev.map((pg) => (pg.id === pageId ? updater(pg) : pg));
      });
      setHasUnsavedDraft(true);
    },
    []
  );

  const scrollToPageIndex = useCallback((idx: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const node = scroller.querySelector<HTMLElement>(`[data-testid="nb-page-${idx + 1}"]`);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleAddPage = useCallback(
    (source: 'manual' | 'scroll' = 'manual') => {
      const curr = pagesRef.current;
      if (curr.length >= MAX_WHITEBOARD_PAGES) {
        onNotify(`Maximum ${MAX_WHITEBOARD_PAGES} notebook pages reached for this lecture.`, 'info');
        return;
      }
      // Prevent runaway blank pages on wild trackpad flicks: if the last 2 pages are BOTH blank, pause auto-add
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
      setUndoStack((u) => [...u.slice(-29), curr]);
      setRedoStack([]);
      setPages([...curr, newPage]);
      setActivePageIdx(nextIdx);
      setHasUnsavedDraft(true);
      if (source === 'scroll') {
        onNotify(`Page ${nextIdx + 1} added automatically`, 'info');
      }
      window.setTimeout(() => scrollToPageIndex(nextIdx), 60);
    },
    [onNotify, scrollToPageIndex]
  );

  const handleClearPage = useCallback((pageId: string) => {
    setPages((prev) => {
      setUndoStack((u) => [...u.slice(-29), prev]);
      setRedoStack([]);
      return prev.map((pg) =>
        pg.id === pageId ? { ...pg, actions: [], docText: '', updatedAt: new Date().toISOString() } : pg
      );
    });
    setSelectedId(null);
    setHasUnsavedDraft(true);
  }, []);

  const handleDeletePage = useCallback((pageId: string) => {
    setPages((prev) => {
      if (prev.length <= 1) return prev;
      setUndoStack((u) => [...u.slice(-29), prev]);
      setRedoStack([]);
      const next = prev.filter((pg) => pg.id !== pageId);
      setActivePageIdx((idx) => Math.max(0, Math.min(next.length - 1, idx)));
      return next;
    });
    setSelectedId(null);
    setHasUnsavedDraft(true);
  }, []);

  const handleChangePaperStyle = useCallback(
    (style: WhiteboardPaperStyle) => {
      const targetPage = pagesRef.current[activePageIdx];
      if (!targetPage) return;
      handleUpdatePage(targetPage.id, (prev) => ({ ...prev, paperStyle: style }), true);
    },
    [activePageIdx, handleUpdatePage]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((hist) => {
      if (hist.length === 0) return hist;
      const prev = hist[hist.length - 1];
      setRedoStack((r) => [pagesRef.current, ...r.slice(0, 29)]);
      setPages(prev);
      setSelectedId(null);
      return hist.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((hist) => {
      if (hist.length === 0) return hist;
      const next = hist[0];
      setUndoStack((u) => [...u.slice(-29), pagesRef.current]);
      setPages(next);
      setSelectedId(null);
      return hist.slice(1);
    });
  }, []);

  // Requirement #7: Export PDF AND persist vector pages to IndexedDB ONLY when Export PDF is clicked!
  const handleExportPdfAndPersist = useCallback(() => {
    const res = exportWhiteboardPagesToPdf({
      pages: pagesRef.current,
      videoTitle,
      playlistName,
      timestampLabel: formatTime(currentTime),
    });
    if (!res) {
      onNotify('Write or draw something on at least one page before exporting PDF.', 'info');
      return;
    }
    onPersistExportedPages(videoId, res.exportedPages);
    setHasUnsavedDraft(false);
    onNotify(
      `Exported ${res.exportedPages.length} ${res.exportedPages.length === 1 ? 'page' : 'pages'} to PDF & saved record to IndexedDB!`,
      'success'
    );
  }, [videoId, videoTitle, playlistName, currentTime, onPersistExportedPages, onNotify]);

  // Track which page is centered while scrolling
  const handleScrollerScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const sheetNodes = Array.from(el.querySelectorAll<HTMLElement>('.nb-page-sheet'));
    if (sheetNodes.length === 0) return;
    const midY = el.scrollTop + el.clientHeight * 0.4;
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

  // Auto-add next page smoothly when user scrolls down past the bottom of the last page!
  const handleScrollerWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.stopPropagation();
      const el = scrollerRef.current;
      if (!el) return;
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
    [handleAddPage]
  );

  // Strict Notebook keyboard isolation (Ctrl+Z, Ctrl+Y, Delete selected, Tab -> Text tool)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        Boolean(target) &&
        (target!.tagName === 'TEXTAREA' || target!.tagName === 'INPUT' || target!.isContentEditable);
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
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        const activePage = pagesRef.current[activePageIdx];
        if (activePage) {
          handleUpdatePage(
            activePage.id,
            (prev) => ({ ...prev, actions: prev.actions.filter((a) => a.id !== selectedId) }),
            true
          );
          setSelectedId(null);
        }
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        setTool('text');
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, selectedId, activePageIdx, handleUndo, handleRedo, handleUpdatePage]);

  const nonEmptyPageCount = useMemo(
    () => pages.filter(isWhiteboardPageNonEmpty).length,
    [pages]
  );

  return (
    <div
      className={`nb-fullscreen-shell ${open ? 'is-open' : ''}`}
      aria-hidden={!open}
      data-testid="fullscreen-notebook-overlay"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* 1. TOP PINNED WHITEBOARD & WORD EDITING TOOLBAR */}
      <header className="nb-top-toolbar">
        <div className="nb-tool-group">
          <button
            type="button"
            className={`nb-tool-btn ${tool === 'write' ? 'active' : ''}`}
            data-testid="nb-tool-write"
            onClick={() => setTool('write')}
            title="Word Typing Mode — Type notes directly onto the white page"
          >
            <FileText size={15} />
            <span>Write</span>
          </button>
          <button
            type="button"
            className={`nb-tool-btn ${tool === 'select' ? 'active' : ''}`}
            onClick={() => setTool('select')}
            title="Select & Move Drawn Items"
          >
            <MousePointer2 size={15} />
          </button>
          <button
            type="button"
            className={`nb-tool-btn ${tool === 'pen' ? 'active' : ''}`}
            data-testid="nb-tool-pen"
            onClick={() => setTool('pen')}
            title="Pen"
          >
            <Pencil size={15} />
          </button>
          <button
            type="button"
            className={`nb-tool-btn ${tool === 'highlighter' ? 'active' : ''}`}
            onClick={() => setTool('highlighter')}
            title="Highlighter"
          >
            <Highlighter size={15} />
          </button>
          <button
            type="button"
            className={`nb-tool-btn ${tool === 'text' ? 'active' : ''}`}
            onClick={() => setTool('text')}
            title="Floating Text / Formula Box (Tab)"
          >
            <Type size={15} />
          </button>
          <button
            type="button"
            className={`nb-tool-btn ${tool === 'eraser' ? 'active' : ''}`}
            onClick={() => setTool('eraser')}
            title="Eraser"
          >
            <Eraser size={15} />
          </button>
        </div>

        <span className="nb-divider" />

        <div className="nb-tool-group">
          {(
            [
              ['line', Minus, 'Line'],
              ['arrow', ArrowUpRight, 'Arrow'],
              ['rect', Square, 'Rectangle'],
              ['circle', Circle, 'Circle'],
              ['triangle', Triangle, 'Triangle'],
              ['diamond', Diamond, 'Diamond'],
            ] as const
          ).map(([id, Icon, lbl]) => (
            <button
              key={id}
              type="button"
              className={`nb-tool-btn ${tool === id ? 'active' : ''}`}
              onClick={() => setTool(id)}
              title={lbl}
            >
              <Icon size={14} />
            </button>
          ))}
        </div>

        <span className="nb-divider" />

        {/* Ink Colors + Brush Size */}
        <div className="nb-tool-group nb-color-row">
          {NOTEBOOK_INK_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`nb-swatch ${color.toLowerCase() === hex.toLowerCase() ? 'active' : ''}`}
              style={{ background: hex }}
              onClick={() => setColor(hex)}
              title={`Ink ${hex}`}
              aria-label={`Color ${hex}`}
            />
          ))}
          <label className="nb-custom-color" title="Custom ink color">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          </label>
          <select
            className="nb-size-select"
            value={brushSize}
            onChange={(e) => setBrushSize(Number(e.target.value))}
            aria-label="Pen thickness"
            title="Pen thickness"
          >
            {BRUSH_SIZES.map((sz) => (
              <option key={sz} value={sz}>
                {sz}px
              </option>
            ))}
          </select>
        </div>

        <span className="nb-divider" />

        {/* Paper Style + Undo/Redo */}
        <div className="nb-tool-group">
          <button
            type="button"
            className={`nb-tool-btn ${currentPaperStyle === 'plain' ? 'active' : ''}`}
            onClick={() => handleChangePaperStyle('plain')}
            title="Plain Pure White Paper"
          >
            <span>Plain</span>
          </button>
          <button
            type="button"
            className={`nb-tool-btn ${currentPaperStyle === 'lined' ? 'active' : ''}`}
            onClick={() => handleChangePaperStyle('lined')}
            title="Ruled Notebook Paper"
          >
            <Layers size={14} />
          </button>
          <button
            type="button"
            className={`nb-tool-btn ${currentPaperStyle === 'grid' ? 'active' : ''}`}
            onClick={() => handleChangePaperStyle('grid')}
            title="Dot Grid Paper"
          >
            <Grid3X3 size={14} />
          </button>
          <button
            type="button"
            className="nb-tool-btn"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="nb-tool-btn"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Redo (Ctrl+Y)"
          >
            <Redo2 size={14} />
          </button>
        </div>

        <div className="nb-top-right">
          <span
            className={`nb-storage-pill ${hasUnsavedDraft ? 'is-draft' : 'is-saved'}`}
            data-testid="nb-storage-status"
            title={
              hasUnsavedDraft
                ? 'Draft in RAM only (0 bytes written to disk until you click Export PDF)'
                : 'Saved in IndexedDB Vault'
            }
          >
            {hasUnsavedDraft ? 'Draft (RAM)' : savedPages?.length ? 'Saved ✓' : '0 B Disk'}
          </span>
          <button
            type="button"
            className="nb-export-btn"
            data-testid="nb-export-pdf-btn"
            disabled={nonEmptyPageCount === 0}
            onClick={handleExportPdfAndPersist}
            title="Export all written pages as 1 PDF AND save record in IndexedDB"
          >
            <FileDown size={15} />
            <span>Export PDF{nonEmptyPageCount > 0 ? ` (${nonEmptyPageCount})` : ''}</span>
          </button>
        </div>
      </header>

      {/* 2. SCROLLABLE INFINITE MULTI-PAGE PURE WHITEBOARD DESK */}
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
              color={color}
              brushSize={brushSize}
              selectedId={selectedId}
              onSelectId={setSelectedId}
              onFocusPage={setActivePageIdx}
              onUpdatePage={handleUpdatePage}
              onClearPage={handleClearPage}
              onDeletePage={handleDeletePage}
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

      {/* 3. BOTTOM NOTEBOOK TOOL BAR (REPLACES VIDEO CONTROLS COMPLETELY!) */}
      <footer className="nb-bottom-bar" data-testid="nb-bottom-bar">
        <div className="nb-bottom-left">
          <button
            type="button"
            className="nb-back-video-btn"
            data-testid="nb-back-to-video-btn"
            onClick={onBackToVideo}
            title="Scroll back up to Fullscreen Video & Play immediately"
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
              title="Re-open bottom-left mini video preview"
            >
              <PictureInPicture2 size={14} />
              <span>Show Video PiP</span>
            </button>
          )}
        </div>

        <div className="nb-bottom-center">
          <button
            type="button"
            className="nb-nav-btn"
            disabled={activePageIdx <= 0}
            onClick={() => {
              const target = Math.max(0, activePageIdx - 1);
              setActivePageIdx(target);
              scrollToPageIndex(target);
            }}
            aria-label="Previous page"
          >
            <ChevronLeft size={15} />
          </button>
          <span className="nb-page-counter" data-testid="nb-page-counter">
            Page {activePageIdx + 1} / {pages.length}
          </span>
          <button
            type="button"
            className="nb-nav-btn"
            disabled={activePageIdx >= pages.length - 1}
            onClick={() => {
              const target = Math.min(pages.length - 1, activePageIdx + 1);
              setActivePageIdx(target);
              scrollToPageIndex(target);
            }}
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
          <span className="nb-lecture-stamp" title={videoTitle}>
            @ {formatTime(currentTime)} · {videoTitle.slice(0, 28)}
          </span>
          <button
            type="button"
            className="nb-export-btn compact"
            disabled={nonEmptyPageCount === 0}
            onClick={handleExportPdfAndPersist}
          >
            <FileDown size={14} />
            <span>Save &amp; PDF</span>
          </button>
        </div>
      </footer>
    </div>
  );
};

// Keep PAINT_COLORS_ROW1 reference available if needed for future palette extensions
export { PAINT_COLORS_ROW1, ArrowLeft };

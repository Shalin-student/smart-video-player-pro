import React, { memo, RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Copy, GripVertical, Pencil, Trash2 } from 'lucide-react';
import {
  ALL_RESIZE_HANDLES,
  BoundingBox,
  cloneActionsGroup,
  drawActionOnContext,
  ERASER_CURSOR_CSS,
  FILL_CURSOR_CSS,
  FreehandAction,
  getActionBounds,
  getGroupBounds,
  hitTestActions,
  InkPoint,
  isOpenLineLikeShape,
  makeActionId,
  PaintAction,
  PaintTool,
  PENCIL_CURSOR_CSS,
  resizeActionFromHandle,
  ResizeHandle,
  ShapeAction,
  subscribeActionImageLoads,
  TextAction,
  translateAction,
} from '../lib/pauseCanvas';
import '../styles/draw.css';
import { ownTouch } from '../app/ownTouch';
import { WhiteboardPage } from '../types/player';
import { DrawStore, useDraw } from './DrawStore';
import { isHand } from './fingers';
import { LiveLayer } from './LiveLayer';
import { loadInkFonts, measuring } from './text';
import { TypingField } from './TypingField';

/** What a sheet does besides drawing. Pause Studio and the Notebook differ here. */
export interface SheetHooks {
  /** A tap without a tool. */
  onTap?: (point: InkPoint, hit: PaintAction | null) => void;
  /** Objects that can be moved and changed without the Select tool. */
  canGrab?: (action: PaintAction) => boolean;
  /** A tap somewhere else only ends the typing. */
  tapEndsTyping?: boolean;
  onPlaceText?: (point: InkPoint, hit: PaintAction | null) => void;
  onPickColor?: (point: InkPoint) => void;
  onZoom?: (x: number, y: number) => void;
  onPointer?: (point: InkPoint) => void;
  /** What is being drawn or moved right now, once per picture. Null when that is over. */
  onLive?: (actions: PaintAction[] | null) => void;
  /** Width that is free for a text which starts at `x`. */
  textWidth: (x: number) => number;
  /** Keys that go down or up while something is typed. */
  onTypingKey: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
}

interface SheetProps {
  store: DrawStore;
  page: WhiteboardPage;
  /** Size of the page in its own units. Drawings keep these units on every screen. */
  width: number;
  height: number;
  /** White paper below the drawing. */
  onPaper: boolean;
  /** Without a tool, everything goes to this element, except when a drawn object is grabbed. */
  under?: RefObject<HTMLElement | null>;
  /** Changes when the sheet is enlarged by a transform, so that it is painted sharp again. */
  zoom?: number;
  /** Pages far away from the screen have no canvas, so a long notebook needs little memory. */
  live?: boolean;
  hooks: SheetHooks;
  label: string;
  children?: React.ReactNode;
}

type Job = { id: number; byFinger: boolean; from: InkPoint; startedAt: number; travelled: number } & (
  | { kind: 'ink'; action: FreehandAction; hit: PaintAction | null; rubbed: number }
  | { kind: 'shape'; action: ShapeAction }
  | { kind: 'box'; to: InkPoint }
  | {
      kind: 'move';
      items: PaintAction[];
      bounds: BoundingBox;
      handle: ResizeHandle | null;
      /** It was selected before. */
      again: boolean;
      copies: boolean;
      /** The objects at their new place, and how far they are moved. */
      now: PaintAction[] | null;
      dx: number;
      dy: number;
      shown: boolean;
    }
  | { kind: 'tap'; run: () => void }
);

/** Pixels of the canvas for one unit of the page. More than this costs memory and is not visible. */
const MAX_SCALE = 2.4;
const MAX_DENSITY = 2;
const TAP_PX = 7;
const NONE: string[] = [];
const round = (n: number) => Math.round(n * 10) / 10;
const boxOf = (a: InkPoint, b: InkPoint): BoundingBox => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});

const CURSORS: Partial<Record<PaintTool, string>> = {
  pen: PENCIL_CURSOR_CSS,
  highlighter: PENCIL_CURSOR_CSS,
  eraser: ERASER_CURSOR_CSS,
  fill: FILL_CURSOR_CSS,
  text: 'text',
  zoom: 'zoom-in',
};

/** With Shift: straight lines in steps of 45 degrees, squares and circles. */
function straighten(action: ShapeAction, to: InkPoint): InkPoint {
  const dx = to.x - action.x1;
  const dy = to.y - action.y1;
  if (isOpenLineLikeShape(action.kind) && action.kind !== 'axes' && action.kind !== 'bracket') {
    const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    const length = Math.hypot(dx, dy);
    return { x: round(action.x1 + Math.cos(angle) * length), y: round(action.y1 + Math.sin(angle) * length) };
  }
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: action.x1 + Math.sign(dx || 1) * side, y: action.y1 + Math.sign(dy || 1) * side };
}

/** A picture keeps its proportions when it is pulled at a corner. */
function keepProportions(bounds: BoundingBox, handle: ResizeHandle, dx: number, dy: number): [number, number] {
  const right = handle.includes('e') ? 1 : -1;
  const down = handle.includes('s') ? 1 : -1;
  const factor = Math.max(1 + (right * dx) / bounds.w, 1 + (down * dy) / bounds.h, 0.1) - 1;
  return [right * factor * bounds.w, down * factor * bounds.h];
}

/**
 * One page to draw on. `base` holds everything that is finished, and a new line is only added to it. What is drawn or
 * moved right now has its own small layer. So drawing is as fast on a full page as on an empty one.
 */
export const Sheet: React.FC<SheetProps> = memo(({ store, page, width, height, onPaper, under, zoom = 1, live = true, hooks, label, children }) => {
  const root = useRef<HTMLDivElement | null>(null);
  const base = useRef<HTMLCanvasElement | null>(null);
  const top = useRef<HTMLCanvasElement | null>(null);
  const layer = useRef<LiveLayer | null>(null);
  const scale = useRef(1);
  const job = useRef<Job | null>(null);
  const [version, setVersion] = useState(0);
  const [held, setHeld] = useState(NONE);
  const [frameBox, setFrameBox] = useState<BoundingBox | null>(null);
  const [moving, setMoving] = useState<BoundingBox | null>(null);
  const [hovered, setHovered] = useState<BoundingBox | null>(null);

  const tool = useDraw(store, (s) => s.tool);
  const copying = useDraw(store, (s) => s.copying);
  const typing = useDraw(store, (s) => (s.typing?.pageId === page.id ? s.typing : null));
  const selected = useDraw(store, (s) => (s.pageId === page.id ? s.selected : NONE));

  const latest = useRef({ page, hooks });
  latest.current = { page, hooks };
  store.area = { w: width, h: height };

  /* ---------- Painting ---------- */

  useLayoutEffect(() => {
    const el = root.current;
    const canvas = base.current;
    if (!el || !canvas || !live) return;
    let timer = 0;
    const measure = () => {
      el.style.setProperty('--unit', String(el.clientWidth / width));
      const wanted = Math.min(MAX_SCALE, Math.max(0.4, (el.getBoundingClientRect().width * Math.min(MAX_DENSITY, window.devicePixelRatio)) / width));
      if (canvas.width > 1 && Math.abs(wanted - scale.current) / scale.current < 0.03) return;
      scale.current = wanted;
      canvas.width = Math.round(width * wanted);
      canvas.height = Math.round(height * wanted);
      layer.current?.clear();
      if (top.current) layer.current = new LiveLayer(top.current, width, height);
      if (layer.current) layer.current.scale = wanted;
      setVersion((n) => n + 1);
    };
    canvas.width = 1;
    measure();
    // While the size changes, the browser stretches the picture. Afterwards it is painted sharp again.
    const observer = new ResizeObserver(() => {
      el.style.setProperty('--unit', String(el.clientWidth / width));
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 140);
    });
    observer.observe(el);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [live, width, height, zoom]);

  useEffect(() => {
    if (!live) return;
    const again = () => setVersion((n) => n + 1);
    void loadInkFonts().then(again);
    return subscribeActionImageLoads(again);
  }, [live]);

  const hidden = useMemo(() => (typing?.actionId ? [...held, typing.actionId] : held), [held, typing?.actionId]);
  const painted = useRef<{ actions: PaintAction[]; version: number; hidden: string[] }>({ actions: [], version: -1, hidden: NONE });
  useLayoutEffect(() => {
    const ctx = live ? base.current?.getContext('2d') : null;
    if (!ctx) return;
    const { actions } = page;
    const last = painted.current;
    const onlyMore =
      last.version === version && last.hidden === hidden && last.actions.length <= actions.length && last.actions.every((a, i) => a === actions[i]);
    if (!onlyMore) ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    for (const action of onlyMore ? actions.slice(last.actions.length) : actions)
      if (!hidden.includes(action.id)) drawActionOnContext(ctx, action, scale.current, scale.current, onPaper);
    painted.current = { actions, version, hidden };
    if (!job.current) clearTop();
  }, [live, page, version, hidden, onPaper]);

  const clearTop = () => layer.current?.clear();

  /* ---------- Mouse, pen and finger ---------- */

  useEffect(() => {
    const el = root.current;
    if (!el || !live) return;
    let area = el.getBoundingClientRect();
    let frame = 0;

    const pointOf = (event: PointerEvent): InkPoint => {
      const point: InkPoint = {
        x: round(((event.clientX - area.left) / area.width) * width),
        y: round(((event.clientY - area.top) / area.height) * height),
      };
      if (event.pointerType === 'pen') point.p = Math.round(event.pressure * 100) / 100;
      return point;
    };
    /** Pixels on the screen, as units of the page. */
    const px = (n: number) => (n * width) / area.width;

    const hitAt = (point: InkPoint, event: PointerEvent): PaintAction | null => {
      const { actions } = latest.current.page;
      const direct = hitTestActions(actions, point.x, point.y, measuring());
      if (direct || event.pointerType === 'mouse') return direct;
      for (let i = 0; i < 8; i++) {
        const near = hitTestActions(
          actions,
          point.x + Math.cos((i * Math.PI) / 4) * px(13),
          point.y + Math.sin((i * Math.PI) / 4) * px(13),
          measuring()
        );
        if (near) return near;
      }
      return null;
    };

    const paint = () => {
      frame = 0;
      const now = job.current;
      if (!now) return;
      const k = scale.current;
      if (now.kind === 'ink' && now.action.kind === 'eraser') {
        // Rubs directly on the finished layer
        const from = Math.max(0, now.rubbed - 2);
        drawActionOnContext(base.current!.getContext('2d')!, { ...now.action, points: now.action.points.slice(from) }, k, k, onPaper);
        now.rubbed = now.action.points.length;
      } else if (now.kind === 'ink' || now.kind === 'shape') layer.current?.show([now.action], onPaper);
      else if (now.kind === 'move' && now.now) {
        if (now.handle) {
          layer.current?.show(now.now, onPaper);
          setMoving(
            getGroupBounds(
              now.now,
              now.now.map((a) => a.id),
              measuring()
            )
          );
        } else {
          if (!now.shown) layer.current?.show(now.items, onPaper);
          now.shown = true;
          layer.current?.shift(now.dx, now.dy);
          setMoving({ ...now.bounds, x: now.bounds.x + now.dx, y: now.bounds.y + now.dy });
        }
      } else if (now.kind === 'box') setFrameBox(boxOf(now.from, now.to));
      const live = now.kind === 'ink' || now.kind === 'shape' ? [now.action] : now.kind === 'move' ? now.now : null;
      if (live) latest.current.hooks.onLive?.(live);
    };
    const paintSoon = () => {
      if (frame === 0) frame = requestAnimationFrame(paint);
    };

    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      job.current = null;
      store.cancelDrawing = () => true;
      setFrameBox(null);
      setMoving(null);
      setHeld(NONE);
    };
    const drop = () => {
      const old = job.current;
      if (!old) return;
      stop();
      clearTop();
      if (old.kind === 'ink' && old.action.kind === 'eraser') setVersion((n) => n + 1);
      latest.current.hooks.onLive?.(null);
    };

    const startMove = (items: PaintAction[], handle: ResizeHandle | null, copies: boolean): Extract<Job, { kind: 'move' }> | null => {
      const own = copies ? cloneActionsGroup(items) : items;
      const bounds = getGroupBounds(
        own,
        own.map((a) => a.id),
        measuring()
      );
      return (
        bounds && {
          id: 0,
          byFinger: false,
          from: { x: 0, y: 0 },
          startedAt: 0,
          travelled: 0,
          kind: 'move',
          items: own,
          bounds,
          handle,
          again: false,
          copies,
          now: null,
          dx: 0,
          dy: 0,
          shown: false,
        }
      );
    };

    const newJob = (event: PointerEvent, point: InkPoint): Job | null => {
      const state = store.get();
      const { hooks: h, page: p } = latest.current;
      const common = { id: event.pointerId, byFinger: event.pointerType === 'touch', from: point, startedAt: performance.now(), travelled: 0 };
      const tap = (run: () => void): Job => ({ ...common, kind: 'tap', run });

      const handle = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-handle]')?.dataset.handle : undefined;
      if (handle) {
        const move = startMove(store.chosen(), handle === 'move' ? null : (handle as ResizeHandle), handle === 'move' && state.copying);
        return move && { ...move, ...common, again: true };
      }
      const hit = hitAt(point, event);
      if (state.copying) {
        const move = hit && startMove([hit], null, true);
        return move && { ...move, ...common };
      }
      // The other end of the pen is its eraser
      const active: PaintTool = event.button === 5 ? 'eraser' : state.tool;
      const line = { id: makeActionId(), color: state.color, opacity: state.opacity / 100 };

      switch (active) {
        case 'none': {
          if (hit && h.canGrab?.(hit)) {
            // On paper, one finger moves the page. So the finger has to select a picture first
            if (common.byFinger && h.onTap) return tap(() => store.choose(p.id, [hit.id]));
            store.choose(p.id, [hit.id]);
            const move = startMove([hit], null, false);
            return move && { ...move, ...common };
          }
          return tap(() => {
            if (store.get().selected.length > 0) store.set({ selected: [] });
            h.onTap?.(point, hit);
          });
        }
        case 'select':
          if (event.shiftKey && hit)
            return tap(() =>
              store.set({ selected: state.selected.includes(hit.id) ? state.selected.filter((id) => id !== hit.id) : [...state.selected, hit.id] })
            );
          store.set({ selected: [] });
          return { ...common, kind: 'box', to: point };
        case 'fill':
          return tap(() => store.fillAt(p.id, point));
        case 'text':
          return tap(() => h.onPlaceText?.(point, hit));
        case 'eyedropper':
          return tap(() => h.onPickColor?.(point));
        case 'zoom':
          return tap(() => h.onZoom?.(event.clientX, event.clientY));
        case 'pen':
        case 'highlighter':
          return {
            ...common,
            kind: 'ink',
            hit: null,
            rubbed: 0,
            action: { ...line, kind: active, size: state.size, brushStyle: active === 'highlighter' ? 'marker' : state.brush, points: [point] },
          };
        case 'eraser':
          return {
            ...common,
            kind: 'ink',
            hit,
            rubbed: 0,
            action: { ...line, kind: 'eraser', size: state.size * 3.4, points: [{ x: point.x, y: point.y }] },
          };
        default:
          return {
            ...common,
            kind: 'shape',
            action: {
              ...line,
              kind: active,
              size: state.size,
              x1: point.x,
              y1: point.y,
              x2: point.x,
              y2: point.y,
              fillColor: state.color,
              fillMode: state.fill,
            },
          };
      }
    };

    const onDown = (event: PointerEvent) => {
      if ((event.button !== 0 && event.button !== 5) || isHand(event)) return;
      if (event.target instanceof Element && event.target.closest('[data-sheet-ui]')) return;
      if (job.current) {
        // The hand touched the screen just before the pen
        if (event.pointerType !== 'pen' || !job.current.byFinger) return;
        drop();
      }
      event.preventDefault();
      if (event.pointerType === 'pen' && !store.get().penSeen) store.set({ penSeen: true, fingerDraws: false });
      const state = store.get();
      const finger = event.pointerType === 'touch';
      if (finger && state.tool !== 'none' && !state.fingerDraws) return;
      area = el.getBoundingClientRect();
      const { hooks: h, page: p } = latest.current;
      if (state.pageId !== p.id) store.set({ pageId: p.id, selected: [] });
      if (state.typing && h.tapEndsTyping) {
        store.finishTyping();
        return;
      }
      const next = newJob(event, pointOf(event));
      if (!next) return;
      job.current = next;
      store.cancelDrawing = () => {
        const now = job.current;
        if (now && now.kind !== 'tap' && now.travelled > px(36) && performance.now() - now.startedAt > 260) return false;
        drop();
        return true;
      };
      try {
        el.setPointerCapture(event.pointerId);
      } catch {
        // the pointer is gone already
      }
      if (next.kind === 'ink' || next.kind === 'shape') paintSoon();
    };
    const onDownBelow = (event: PointerEvent) => {
      const state = store.get();
      if (state.tool !== 'none' || state.copying || state.typing || state.selected.length > 0 || event.button !== 0 || isHand(event)) return;
      area = el.getBoundingClientRect();
      const hit = hitAt(pointOf(event), event);
      if (!hit || !latest.current.hooks.canGrab?.(hit)) return;
      event.stopPropagation();
      onDown(event);
    };

    const onMove = (event: PointerEvent) => {
      const now = job.current;
      if (!now) {
        if (event.pointerType === 'touch') return;
        area = el.getBoundingClientRect();
        const point = pointOf(event);
        const { hooks: h, page: p } = latest.current;
        h.onPointer?.(point);
        const over =
          store.get().tool === 'none' &&
          p.actions.some(
            (a) => a.kind === 'image' && h.canGrab?.(a) && point.x >= a.x && point.x <= a.x + a.w && point.y >= a.y && point.y <= a.y + a.h
          );
        el.toggleAttribute('data-over-picture', over);
        if (!store.get().copying) return;
        const hit = hitAt(point, event);
        setHovered(hit && getActionBounds(hit, measuring()));
        return;
      }
      if (event.pointerId !== now.id) return;
      const point = pointOf(event);
      now.travelled = Math.max(now.travelled, Math.hypot(point.x - now.from.x, point.y - now.from.y));
      if (now.kind === 'ink') {
        const { points } = now.action;
        const step = px(0.8);
        const all = event.getCoalescedEvents?.() ?? [];
        for (const part of all.length > 0 ? all : [event]) {
          const next = pointOf(part);
          const last = points[points.length - 1];
          if (now.action.kind === 'eraser') delete next.p;
          if (Math.hypot(next.x - last.x, next.y - last.y) >= step) points.push(next);
        }
      } else if (now.kind === 'shape') {
        const to = event.shiftKey ? straighten(now.action, point) : point;
        now.action.x2 = to.x;
        now.action.y2 = to.y;
      } else if (now.kind === 'box') now.to = point;
      else if (now.kind === 'move') {
        if (!now.now && now.travelled < px(3)) return;
        if (!now.now && !now.copies) setHeld(now.items.map((a) => a.id));
        let dx = point.x - now.from.x;
        let dy = point.y - now.from.y;
        const { handle, bounds } = now;
        if (handle && handle.length === 2 && !event.shiftKey && now.items.every((a) => a.kind === 'image'))
          [dx, dy] = keepProportions(bounds, handle, dx, dy);
        [now.dx, now.dy] = [dx, dy];
        now.now = now.items.map((a) => (handle ? resizeActionFromHandle(a, bounds, handle, dx, dy) : translateAction(a, dx, dy)));
      }
      paintSoon();
    };

    const onUp = (event: PointerEvent) => {
      const now = job.current;
      if (!now || event.pointerId !== now.id) return;
      const { hooks: h, page: p } = latest.current;
      const small = now.travelled < px(TAP_PX);
      stop();
      switch (now.kind) {
        case 'tap':
          // At once, because a phone only opens its keyboard during the tap itself
          if (now.travelled < px(12)) flushSync(now.run);
          break;
        case 'ink':
          if (small && store.eraseAt(p.id, now.hit)) break;
          store.add(p.id, [now.action]);
          break;
        case 'shape':
          if (small) clearTop();
          else store.add(p.id, [now.action]);
          break;
        case 'box': {
          const box = boxOf(now.from, now.to);
          if (small) store.set({ selected: [hitAt(now.from, event)?.id].filter((id) => id !== undefined) });
          else store.selectBox(p.id, box);
          break;
        }
        case 'move': {
          if (now.copies) {
            const copies = now.now ?? now.items.map((a) => translateAction(a, 26, 26));
            store.finishTyping();
            store.add(p.id, copies, { selected: copies.map((a) => a.id) });
          } else if (now.now) {
            const moved = new Map(now.now.map((a) => [a.id, a]));
            store.change(p.id, (actions) => actions.map((a) => moved.get(a.id) ?? a));
          } else {
            clearTop();
            // A second click on a picture writes on it
            if (now.again && !now.handle && !now.byFinger && store.get().tool === 'none') {
              store.set({ selected: [] });
              h.onTap?.(now.from, null);
            }
          }
          break;
        }
      }
      h.onLive?.(null);
    };

    const onDouble = (event: MouseEvent) => {
      const { tool: active } = store.get();
      if ((active !== 'none' && active !== 'select') || (event.target instanceof Element && event.target.closest('[data-sheet-ui]'))) return;
      area = el.getBoundingClientRect();
      const point = { x: ((event.clientX - area.left) / area.width) * width, y: ((event.clientY - area.top) / area.height) * height };
      const { hooks: h, page: p } = latest.current;
      const hit = hitTestActions(p.actions, point.x, point.y, measuring());
      if (hit?.kind === 'text') store.editText(p.id, hit, h.textWidth(hit.x));
      else if (hit && !h.canGrab?.(hit)) store.set({ tool: 'select', typing: null, pageId: p.id, selected: [hit.id] });
    };
    const onLeave = () => setHovered(null);

    const below = under?.current;
    const letGo = ownTouch(el);
    below?.addEventListener('pointerdown', onDownBelow, true);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', drop);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('dblclick', onDouble);
    return () => {
      drop();
      letGo();
      below?.removeEventListener('pointerdown', onDownBelow, true);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', drop);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('dblclick', onDouble);
    };
  }, [store, live, width, height, onPaper, under]);

  /* ---------- On top of the drawing ---------- */

  const place = ({ x, y, w, h }: BoundingBox): React.CSSProperties => ({
    left: `${(x / width) * 100}%`,
    top: `${(y / height) * 100}%`,
    width: `${(w / width) * 100}%`,
    height: `${(h / height) * 100}%`,
  });
  const chosen = useMemo(() => page.actions.filter((a) => selected.includes(a.id)), [page.actions, selected]);
  const bounds = moving ?? getGroupBounds(chosen, selected, measuring());

  return (
    <div
      ref={root}
      className={`sheet ${under && tool === 'none' && !copying && !typing && selected.length === 0 ? 'is-idle' : ''}`}
      style={{
        aspectRatio: `${width} / ${height}`,
        cursor: copying ? 'grab' : tool === 'none' ? (onPaper ? 'text' : 'var(--arrow)') : (CURSORS[tool] ?? 'crosshair'),
      }}
      role="img"
      aria-label={label}
    >
      {children}
      {live && <canvas ref={base} className="sheet-ink" />}
      {live && <canvas ref={top} className="sheet-live" width={0} height={0} />}
      {hovered && copying && !moving && (
        <div className="sheet-hover" style={place(hovered)}>
          <span>Pull to copy</span>
        </div>
      )}
      {frameBox && <div className="sheet-box" style={place(frameBox)} />}
      {bounds && selected.length > 0 && (
        <div className="pick" style={place(bounds)} data-handle="move" data-testid="selection">
          {!moving && (
            <PickTools
              store={store}
              chosen={chosen}
              low={bounds.y < height * 0.12}
              right={bounds.x > width * 0.6}
              onEdit={(text) => store.editText(page.id, text, hooks.textWidth(text.x))}
            />
          )}
          {ALL_RESIZE_HANDLES.map((handle) => (
            <i key={handle} className={`pick-handle is-${handle}`} data-handle={handle} />
          ))}
        </div>
      )}
      {typing && <TypingField store={store} typing={typing} onPaper={onPaper} onKey={hooks.onTypingKey} width={width} height={height} />}
    </div>
  );
});

const PickTools: React.FC<{ store: DrawStore; chosen: PaintAction[]; low: boolean; right: boolean; onEdit: (text: TextAction) => void }> = ({
  store,
  chosen,
  low,
  right,
  onEdit,
}) => {
  const one = chosen.length === 1 ? chosen[0] : null;
  const size = one?.kind === 'text' ? one.fontSize : 0;
  return (
    <div className={`pick-tools ${low ? 'is-below' : ''} ${right ? 'is-right' : ''}`} data-sheet-ui>
      <span data-handle="move">
        <GripVertical size={15} />
        {chosen.length > 1 && <b className="num">{chosen.length}</b>}
      </span>
      {one?.kind === 'text' && (
        <>
          <button type="button" aria-label="Change the text" title="Change the text" onClick={() => onEdit(one)}>
            <Pencil size={15} />
          </button>
          <button type="button" aria-label="Smaller text" title="Smaller text" onClick={() => store.setText({ fontSize: Math.max(16, size - 4) })}>
            A−
          </button>
          <button type="button" aria-label="Larger text" title="Larger text" onClick={() => store.setText({ fontSize: Math.min(96, size + 4) })}>
            A+
          </button>
        </>
      )}
      <button type="button" aria-label="Duplicate" title="Duplicate (Ctrl+D)" onClick={store.duplicateChosen}>
        <Copy size={15} />
      </button>
      <button type="button" aria-label="Delete" title="Delete (Del)" onClick={store.removeChosen}>
        <Trash2 size={15} />
      </button>
    </div>
  );
};

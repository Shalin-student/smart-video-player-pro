// Vector annotation engine for Fullscreen Pause Study Studio & Notebook Mode (Windows 11 MS Paint-style)
// Supports Selection, Exact Marquee Region Clipping, Move, Resize, Re-Edit Rich Text, 24 Shapes, 9 Brushes, Opacity, Fill Bucket & PDF Export

import { drawTimePill, hasMoment } from '../draw/timePill';

export type BrushStyle =
  | 'brush'
  | 'calligraphyBrush'
  | 'calligraphyPen'
  | 'airbrush'
  | 'oilBrush'
  | 'crayon'
  | 'marker'
  | 'naturalPencil'
  | 'watercolor'
  | 'pen'
  | 'highlighter'
  | 'calligraphy'
  | 'dashed';

export const MS_PAINT_BRUSHES: readonly { id: BrushStyle; label: string; defaultOpacity: number }[] = [
  { id: 'brush', label: 'Brush', defaultOpacity: 100 },
  { id: 'calligraphyBrush', label: 'Calligraphy brush', defaultOpacity: 100 },
  { id: 'calligraphyPen', label: 'Calligraphy pen', defaultOpacity: 100 },
  { id: 'airbrush', label: 'Airbrush', defaultOpacity: 85 },
  { id: 'oilBrush', label: 'Oil brush', defaultOpacity: 95 },
  { id: 'crayon', label: 'Crayon', defaultOpacity: 92 },
  { id: 'marker', label: 'Marker', defaultOpacity: 60 },
  { id: 'naturalPencil', label: 'Natural pencil', defaultOpacity: 85 },
  { id: 'watercolor', label: 'Watercolor brush', defaultOpacity: 48 },
] as const;

export type ShapeFillMode = 'none' | 'soft' | 'solid';

export type TextAlignMode = 'left' | 'center' | 'right';

export type ShapeKind =
  | 'line'
  | 'dashedLine'
  | 'arrow'
  | 'doubleArrow'
  | 'curveArc'
  | 'rect'
  | 'roundRect'
  | 'circle'
  | 'triangle'
  | 'rightTriangle'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'parallelogram'
  | 'star'
  | 'cross'
  | 'axes'
  | 'bracket'
  | 'callout'
  | 'arrowRight'
  | 'arrowLeft'
  | 'arrowUp'
  | 'arrowDown';

export type PaintTool =
  | 'none'
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'fill'
  | 'text'
  | 'eraser'
  | 'eyedropper'
  | 'zoom'
  | 'crop'
  | ShapeKind;

export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const ALL_RESIZE_HANDLES: readonly ResizeHandle[] = [
  'nw',
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
] as const;

export interface TextFormatting {
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  align: TextAlignMode;
  bgFill: boolean;
}

export const DEFAULT_TEXT_FORMAT: TextFormatting = {
  fontSize: 22,
  bold: true,
  italic: false,
  underline: false,
  strikethrough: false,
  align: 'left',
  bgFill: true,
};

export interface StrokeBase {
  id: string;
  color: string;
  size: number;
  /** Optional stroke opacity in [0.1 .. 1.0]; defaults to 1.0 */
  opacity?: number;
}

/** `p` is the pressure of a pen, from 0 to 1. A mouse or a finger has none. */
export interface InkPoint {
  x: number;
  y: number;
  p?: number;
}

export type FreehandAction = StrokeBase & {
  kind: 'pen' | 'highlighter' | 'eraser';
  brushStyle?: BrushStyle;
  /** Optional interior fill color when user clicks Fill Bucket inside a closed hand-drawn loop */
  fillColor?: string;
  points: InkPoint[];
};

export type ShapeAction = StrokeBase & {
  kind: ShapeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  fillColor?: string;
  fillMode?: ShapeFillMode;
};

export type TextAction = StrokeBase &
  TextFormatting & {
    kind: 'text';
    x: number;
    y: number;
    width?: number;
    /** Optional custom background color when clicked with Fill Bucket */
    bgColor?: string;
    /** Distance between two lines, so that text stays on the lines of the paper. Default: 1.32 x fontSize */
    lineStep?: number;
    text: string;
  };

/** A second of a lecture. */
export interface Moment {
  videoId: string;
  time: number;
}

export type ImageAction = StrokeBase & {
  kind: 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  dataUrl: string;
  /** Where in a lecture this picture comes from. It gets a pill with the time, which leads back there. */
  moment?: Moment;
};

export type PaintAction = FreehandAction | ShapeAction | TextAction | ImageAction;

export interface BoundingBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const PAINT_COLORS_ROW1 = [
  '#000000',
  '#7f7f7f',
  '#880015',
  '#ef4444',
  '#f97316',
  '#ffe033',
  '#22c55e',
  '#0ea5e9',
  '#3b82f6',
  '#a855f7',
] as const;

export const PAINT_COLORS_ROW2 = [
  '#ffffff',
  '#cbd5e1',
  '#b45309',
  '#f472b6',
  '#fbbf24',
  '#fef08a',
  '#a3e635',
  '#67e8f9',
  '#93c5fd',
  '#d8b4fe',
] as const;

export const SHAPE_KINDS: ShapeKind[] = [
  'line',
  'dashedLine',
  'arrow',
  'doubleArrow',
  'curveArc',
  'circle',
  'rect',
  'roundRect',
  'triangle',
  'rightTriangle',
  'diamond',
  'pentagon',
  'hexagon',
  'octagon',
  'parallelogram',
  'star',
  'cross',
  'axes',
  'bracket',
  'callout',
  'arrowRight',
  'arrowLeft',
  'arrowUp',
  'arrowDown',
];

export const SHAPE_LABELS: Record<ShapeKind, string> = {
  line: 'Line',
  dashedLine: 'Dashed Line',
  arrow: 'Arrow (->)',
  doubleArrow: 'Double Arrow (<->)',
  curveArc: 'Curved Arc',
  circle: 'Oval / Circle',
  rect: 'Rectangle',
  roundRect: 'Rounded Rectangle',
  triangle: 'Triangle',
  rightTriangle: 'Right Triangle',
  diamond: 'Diamond',
  pentagon: 'Pentagon',
  hexagon: 'Hexagon',
  octagon: 'Octagon',
  parallelogram: 'Parallelogram',
  star: '5-Point Star',
  cross: 'Cross / Plus',
  axes: 'X-Y Math Axes',
  bracket: 'Curly Bracket',
  callout: 'Callout Bubble',
  arrowRight: 'Right Block Arrow',
  arrowLeft: 'Left Block Arrow',
  arrowUp: 'Up Block Arrow',
  arrowDown: 'Down Block Arrow',
};

/** Authentic MS-Paint angled Pencil cursor (sharp graphite tip at hotspot 1, 22; high-contrast on light & dark boards). */
const PENCIL_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">` +
  `<path d="M1.5 22.5 L3.2 16.4 L16.4 3.2 L20.8 7.6 L7.6 20.8 Z" fill="#facc15" stroke="#0f172a" stroke-width="1.35" stroke-linejoin="round"/>` +
  `<path d="M16.4 3.2 L18.6 1.4 C19.3 0.8 20.4 0.9 21.1 1.6 L22.4 2.9 C23.1 3.6 23.2 4.7 22.6 5.4 L20.8 7.6 Z" fill="#fb7185" stroke="#0f172a" stroke-width="1.25" stroke-linejoin="round"/>` +
  `<path d="M14.9 4.7 L19.3 9.1" stroke="#cbd5e1" stroke-width="2.1"/>` +
  `<path d="M3.2 16.4 L7.6 20.8 L1.5 22.5 Z" fill="#fde68a" stroke="#0f172a" stroke-width="1.2" stroke-linejoin="round"/>` +
  `<path d="M1.5 22.5 L4.1 19.9 L2.8 18.6 Z" fill="#0f172a"/>` +
  `</svg>`;

export const PENCIL_CURSOR_CSS = `url("data:image/svg+xml,${encodeURIComponent(PENCIL_SVG)}") 1 22, crosshair`;

const ERASER_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">` +
  `<rect x="2" y="2" width="16" height="16" rx="3" fill="#ffffff" stroke="#0f172a" stroke-width="1.8"/>` +
  `<rect x="3.5" y="3.5" width="13" height="13" rx="2" fill="none" stroke="#fb7185" stroke-width="1.2"/>` +
  `</svg>`;

export const ERASER_CURSOR_CSS = `url("data:image/svg+xml,${encodeURIComponent(ERASER_SVG)}") 10 10, cell`;

const FILL_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">` +
  `<path d="M4 13 L11.5 5.5 L18.5 12.5 L11 20 C10 21 8.4 21 7.4 20 L4 16.6 C3 15.6 3 14 4 13 Z" fill="#f8fafc" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round"/>` +
  `<path d="M18.5 12.5 C20.5 14.2 21.5 16.2 21.5 17.8 A2.5 2.5 0 0 1 16.5 17.8 C16.5 16.2 17.5 14.2 18.5 12.5 Z" fill="#3b82f6" stroke="#0f172a" stroke-width="1.2"/>` +
  `<path d="M8 2.5 L12.5 7" stroke="#0f172a" stroke-width="1.5" stroke-linecap="round"/>` +
  `</svg>`;

export const FILL_CURSOR_CSS = `url("data:image/svg+xml,${encodeURIComponent(FILL_SVG)}") 19 19, crosshair`;

export function isOpenLineLikeShape(kind: ShapeKind): boolean {
  return (
    kind === 'line' ||
    kind === 'dashedLine' ||
    kind === 'arrow' ||
    kind === 'doubleArrow' ||
    kind === 'curveArc' ||
    kind === 'axes' ||
    kind === 'bracket'
  );
}

export function isShapeTool(tool: string): tool is ShapeKind {
  return (SHAPE_KINDS as string[]).includes(tool);
}

function isFreehandAction(action: PaintAction): action is FreehandAction {
  return action.kind === 'pen' || action.kind === 'highlighter' || action.kind === 'eraser';
}

function isShapeAction(action: PaintAction): action is ShapeAction {
  return 'x1' in action;
}

export function makeActionId(): string {
  return `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** The same fonts as the rest of the app, also for Hindi and Gujarati. */
export const INK_FONTS = "Jakarta, 'Plus Jakarta Sans', 'Nirmala UI', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";

export const lineStepOf = (text: { fontSize: number; lineStep?: number }) => text.lineStep ?? Math.round(text.fontSize * 1.32);

export function buildFontString(action: TextFormatting, scale = 1): string {
  const style = action.italic ? 'italic ' : '';
  const weight = action.bold ? '700 ' : '500 ';
  // Not rounded: at another zoom the words must keep their place on the page
  const px = Math.round(action.fontSize * scale * 100) / 100;
  return `${style}${weight}${px}px ${INK_FONTS}`;
}

/** Measures wrapped/multi-line bounds of a TextAction (works with or without a live 2D context). */
export function measureTextActionBounds(
  action: TextAction,
  ctx?: CanvasRenderingContext2D | null
): BoundingBox {
  const lines = (action.text || ' ').split('\n');
  const lineHeight = lineStepOf(action);
  let maxW = 0;

  if (ctx) {
    ctx.save();
    ctx.font = buildFontString(action, 1);
    for (const ln of lines) {
      maxW = Math.max(maxW, ctx.measureText(ln || ' ').width);
    }
    ctx.restore();
  } else {
    const approxChar = action.fontSize * (action.bold ? 0.62 : 0.56);
    for (const ln of lines) {
      maxW = Math.max(maxW, Math.max(1, ln.length) * approxChar);
    }
  }

  const padX = 10;
  const padY = 6;
  const contentW = Math.max(maxW, action.width ?? 0, 44);
  const w = contentW + padX * 2;
  const h = lines.length * lineHeight + padY * 2;
  return { x: action.x, y: action.y, w, h };
}

/** Returns axis-aligned bounding box of any PaintAction in canvas CSS coordinates. */
export function getActionBounds(
  action: PaintAction,
  ctx?: CanvasRenderingContext2D | null
): BoundingBox {
  if (action.kind === 'image') {
    return { x: action.x, y: action.y, w: Math.max(24, action.w), h: Math.max(24, action.h) };
  }
  if (action.kind === 'text') {
    return measureTextActionBounds(action, ctx);
  }
  if (isFreehandAction(action)) {
    if (action.points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of action.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = Math.max(8, action.size * 1.6);
    return {
      x: minX - pad,
      y: minY - pad,
      w: Math.max(16, maxX - minX + pad * 2),
      h: Math.max(16, maxY - minY + pad * 2),
    };
  }
  if (!isShapeAction(action)) return { x: 0, y: 0, w: 0, h: 0 };
  const minX = Math.min(action.x1, action.x2);
  const minY = Math.min(action.y1, action.y2);
  const maxX = Math.max(action.x1, action.x2);
  const maxY = Math.max(action.y1, action.y2);
  const pad = Math.max(6, action.size);
  return {
    x: minX - pad,
    y: minY - pad,
    w: Math.max(18, maxX - minX + pad * 2),
    h: Math.max(18, maxY - minY + pad * 2),
  };
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function getPolygonVerticesForHit(kind: ShapeKind, left: number, top: number, w: number, h: number): { x: number; y: number }[] | null {
  const cx = left + w / 2;
  const cy = top + h / 2;
  switch (kind) {
    case 'rect':
    case 'roundRect':
    case 'callout':
      return [
        { x: left, y: top },
        { x: left + w, y: top },
        { x: left + w, y: top + h },
        { x: left, y: top + h },
      ];
    case 'triangle':
      return [
        { x: cx, y: top },
        { x: left + w, y: top + h },
        { x: left, y: top + h },
      ];
    case 'rightTriangle':
      return [
        { x: left, y: top },
        { x: left + w, y: top + h },
        { x: left, y: top + h },
      ];
    case 'diamond':
      return [
        { x: cx, y: top },
        { x: left + w, y: cy },
        { x: cx, y: top + h },
        { x: left, y: cy },
      ];
    case 'parallelogram': {
      const skew = w * 0.22;
      return [
        { x: left + skew, y: top },
        { x: left + w, y: top },
        { x: left + w - skew, y: top + h },
        { x: left, y: top + h },
      ];
    }
    case 'pentagon':
    case 'hexagon':
    case 'octagon': {
      const sides = kind === 'pentagon' ? 5 : kind === 'hexagon' ? 6 : 8;
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < sides; i++) {
        const ang = ((Math.PI * 2) / sides) * i - Math.PI / 2;
        pts.push({ x: cx + (w / 2) * Math.cos(ang), y: cy + (h / 2) * Math.sin(ang) });
      }
      return pts;
    }
    case 'star': {
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < 10; i++) {
        const ang = (Math.PI / 5) * i - Math.PI / 2;
        const rx = i % 2 === 0 ? w / 2 : w * 0.22;
        const ry = i % 2 === 0 ? h / 2 : h * 0.22;
        pts.push({ x: cx + rx * Math.cos(ang), y: cy + ry * Math.sin(ang) });
      }
      return pts;
    }
    case 'cross': {
      const tX = w * 0.34;
      const tY = h * 0.34;
      return [
        { x: left + tX, y: top },
        { x: left + w - tX, y: top },
        { x: left + w - tX, y: top + tY },
        { x: left + w, y: top + tY },
        { x: left + w, y: top + h - tY },
        { x: left + w - tX, y: top + h - tY },
        { x: left + w - tX, y: top + h },
        { x: left + tX, y: top + h },
        { x: left + tX, y: top + h - tY },
        { x: left, y: top + h - tY },
        { x: left, y: top + tY },
        { x: left + tX, y: top + tY },
      ];
    }
    case 'arrowRight':
    case 'arrowLeft':
    case 'arrowUp':
    case 'arrowDown':
      return [
        { x: left, y: top },
        { x: left + w, y: top },
        { x: left + w, y: top + h },
        { x: left, y: top + h },
      ];
    default:
      return null;
  }
}

function hitTestSingleAction(
  act: PaintAction,
  px: number,
  py: number,
  ctx?: CanvasRenderingContext2D | null
): boolean {
  if (act.kind === 'eraser') return false;
  const b = getActionBounds(act, ctx);
  const tol = Math.max(10, act.size + 6);
  if (px < b.x - tol || px > b.x + b.w + tol || py < b.y - tol || py > b.y + b.h + tol) {
    return false;
  }
  if (act.kind === 'text' || act.kind === 'image') {
    return px >= b.x - 4 && px <= b.x + b.w + 4 && py >= b.y - 4 && py <= b.y + b.h + 4;
  }
  if (isFreehandAction(act)) {
    const strokeTol = Math.max(11, act.size * 1.45 + 6);
    if (act.points.length === 1) {
      return Math.hypot(px - act.points[0].x, py - act.points[0].y) <= strokeTol;
    }
    for (let i = 0; i < act.points.length - 1; i++) {
      if (distToSegment(px, py, act.points[i].x, act.points[i].y, act.points[i + 1].x, act.points[i + 1].y) <= strokeTol) {
        return true;
      }
    }
    return false;
  }
  if (!isShapeAction(act)) return false;

  // Line-like open shapes: hit along actual stroke path, never the huge empty diagonal bounding box!
  if (act.kind === 'line' || act.kind === 'dashedLine' || act.kind === 'arrow' || act.kind === 'doubleArrow') {
    return distToSegment(px, py, act.x1, act.y1, act.x2, act.y2) <= tol;
  }

  const left = Math.min(act.x1, act.x2);
  const top = Math.min(act.y1, act.y2);
  const w = Math.max(2, Math.abs(act.x2 - act.x1));
  const h = Math.max(2, Math.abs(act.y2 - act.y1));

  if (act.kind === 'axes') {
    return (
      distToSegment(px, py, left, top, left, top + h) <= tol ||
      distToSegment(px, py, left, top + h, left + w, top + h) <= tol
    );
  }
  if (act.kind === 'bracket') {
    const midX = left + w * 0.5;
    return (
      distToSegment(px, py, midX, top, midX, top + h) <= Math.max(tol, w * 0.55) &&
      py >= top - tol &&
      py <= top + h + tol
    );
  }
  if (act.kind === 'curveArc') {
    const ctrlX = (act.x1 + act.x2) / 2;
    const ctrlY = Math.min(act.y1, act.y2) - Math.max(24, Math.abs(act.x2 - act.x1) * 0.28);
    let prevX = act.x1;
    let prevY = act.y1;
    for (let s = 1; s <= 10; s++) {
      const t = s / 10;
      const mt = 1 - t;
      const qx = mt * mt * act.x1 + 2 * mt * t * ctrlX + t * t * act.x2;
      const qy = mt * mt * act.y1 + 2 * mt * t * ctrlY + t * t * act.y2;
      if (distToSegment(px, py, prevX, prevY, qx, qy) <= tol) return true;
      prevX = qx;
      prevY = qy;
    }
    return false;
  }

  // Filled closed shapes OR very compact shapes hit anywhere inside their bounding box
  if ((act.fillMode && act.fillMode !== 'none') || w < 38 || h < 38) {
    return px >= left - tol && px <= left + w + tol && py >= top - tol && py <= top + h + tol;
  }

  // Hollow circle/ellipse: hit along the perimeter ring so empty interior stays clickable!
  if (act.kind === 'circle') {
    const rx = Math.max(6, w / 2);
    const ry = Math.max(6, h / 2);
    const cx = left + w / 2;
    const cy = top + h / 2;
    const norm = Math.hypot((px - cx) / rx, (py - cy) / ry);
    const ringBand = tol / Math.max(8, Math.min(rx, ry));
    return Math.abs(norm - 1) <= Math.max(0.18, ringBand);
  }

  // Hollow polygons / boxes: hit along perimeter edges!
  const verts = getPolygonVerticesForHit(act.kind, left, top, w, h);
  if (verts && verts.length >= 2) {
    for (let i = 0; i < verts.length; i++) {
      const a = verts[i];
      const bPt = verts[(i + 1) % verts.length];
      if (distToSegment(px, py, a.x, a.y, bPt.x, bPt.y) <= tol) return true;
    }
    return false;
  }

  return px >= b.x - 4 && px <= b.x + b.w + 4 && py >= b.y - 4 && py <= b.y + b.h + 4;
}

/** Hit-tests from topmost action downward using precision stroke/edge detection; returns matching action or null. */
export function hitTestActions(
  actions: PaintAction[],
  px: number,
  py: number,
  ctx?: CanvasRenderingContext2D | null
): PaintAction | null {
  for (let i = actions.length - 1; i >= 0; i--) {
    const act = actions[i];
    if (hitTestSingleAction(act, px, py, ctx)) {
      return act;
    }
  }
  return null;
}

function pointInPolygon(px: number, py: number, pts: readonly { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Dedicated Fill Bucket hit-tester: detects clicks strictly INSIDE any closed shape
 * (hollow or filled), inside a closed freehand loop, or on a text box (topmost first).
 */
export function hitTestFillTarget(
  actions: PaintAction[],
  px: number,
  py: number,
  ctx?: CanvasRenderingContext2D | null
): PaintAction | null {
  for (let i = actions.length - 1; i >= 0; i--) {
    const act = actions[i];
    if (act.kind === 'eraser') continue;
    const b = getActionBounds(act, ctx);
    if (px < b.x - 6 || px > b.x + b.w + 6 || py < b.y - 6 || py > b.y + b.h + 6) {
      continue;
    }

    if (act.kind === 'text') {
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        return act;
      }
      continue;
    }

    if (isFreehandAction(act)) {
      if (act.kind === 'pen' && act.points.length >= 4) {
        const first = act.points[0];
        const last = act.points[act.points.length - 1];
        const diag = Math.hypot(b.w, b.h);
        // Allow filling any roughly closed hand-drawn shape / loop!
        const loopTolerance = Math.max(48, diag * 0.35);
        if (Math.hypot(first.x - last.x, first.y - last.y) <= loopTolerance && pointInPolygon(px, py, act.points)) {
          return act;
        }
      }
      continue;
    }

    if (!isShapeAction(act) || isOpenLineLikeShape(act.kind)) continue;

    const left = Math.min(act.x1, act.x2);
    const top = Math.min(act.y1, act.y2);
    const w = Math.max(2, Math.abs(act.x2 - act.x1));
    const h = Math.max(2, Math.abs(act.y2 - act.y1));

    if (act.kind === 'circle') {
      const rx = Math.max(4, w / 2) + 4;
      const ry = Math.max(4, h / 2) + 4;
      const cx = left + w / 2;
      const cy = top + h / 2;
      if (Math.hypot((px - cx) / rx, (py - cy) / ry) <= 1.02) return act;
      continue;
    }

    const verts = getPolygonVerticesForHit(act.kind, left, top, w, h);
    if (verts && verts.length >= 3) {
      if (pointInPolygon(px, py, verts)) return act;
      // Also allow clicking right on the shape border with Fill Bucket
      for (let e = 0; e < verts.length; e++) {
        const va = verts[e];
        const vb = verts[(e + 1) % verts.length];
        if (distToSegment(px, py, va.x, va.y, vb.x, vb.y) <= Math.max(8, act.size + 4)) {
          return act;
        }
      }
      continue;
    }

    if (px >= left && px <= left + w && py >= top && py <= top + h) {
      return act;
    }
  }
  return null;
}

function pointInBox(px: number, py: number, box: BoundingBox): boolean {
  return px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h;
}

/** Liang–Barsky exact segment clipping against an axis-aligned rectangle. Returns clipped segment [t0, t1] in [0..1] or null. */
function clipSegmentToBoxParam(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  box: BoundingBox
): [number, number] | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const checks: [number, number][] = [
    [-dx, x1 - box.x],
    [dx, box.x + box.w - x1],
    [-dy, y1 - box.y],
    [dy, box.y + box.h - y1],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  if (t1 < t0) return null;
  return [t0, t1];
}

function isWholeObjectContainedEnough(b: BoundingBox, box: BoundingBox): boolean {
  const ix1 = Math.max(b.x, box.x);
  const iy1 = Math.max(b.y, box.y);
  const ix2 = Math.min(b.x + b.w, box.x + box.w);
  const iy2 = Math.min(b.y + b.h, box.y + box.h);
  if (ix2 <= ix1 || iy2 <= iy1) return false;
  const interArea = (ix2 - ix1) * (iy2 - iy1);
  const itemArea = Math.max(1, b.w * b.h);
  const overlapRatio = interArea / itemArea;
  if (overlapRatio >= 0.45) return true;
  // Also accept when item center is inside marquee AND marquee covers a meaningful slice of both axes
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  return pointInBox(cx, cy, box) && ix2 - ix1 >= b.w * 0.35 && iy2 - iy1 >= b.h * 0.35;
}

/**
 * Finds actions genuinely inside a marquee selection box (strict geometry containment —
 * NEVER grabs huge outside circles or diagonal lines merely because an outer bounding box grazed the marquee!).
 */
export function hitTestAllActionsInMarquee(
  actions: PaintAction[],
  box: BoundingBox,
  ctx?: CanvasRenderingContext2D | null
): PaintAction[] {
  const matched: PaintAction[] = [];
  for (let i = 0; i < actions.length; i++) {
    const act = actions[i];
    if (act.kind === 'eraser') continue;

    if (isFreehandAction(act)) {
      if (act.points.length === 0) continue;
      let insidePts = 0;
      for (const p of act.points) {
        if (pointInBox(p.x, p.y, box)) insidePts++;
      }
      if (insidePts > 0 && insidePts / act.points.length >= 0.5) {
        matched.push(act);
      }
      continue;
    }

    if (isShapeAction(act) && (act.kind === 'line' || act.kind === 'dashedLine')) {
      const clipped = clipSegmentToBoxParam(act.x1, act.y1, act.x2, act.y2, box);
      if (clipped && clipped[1] - clipped[0] >= 0.5) {
        matched.push(act);
      }
      continue;
    }

    const b = getActionBounds(act, ctx);
    if (isWholeObjectContainedEnough(b, box)) {
      matched.push(act);
    }
  }
  return matched;
}

/**
 * Authentic MS-Paint Precision Region Extraction (solves Image 3!):
 * - Whole shapes / text genuinely inside the red marquee box `box` are selected cleanly as-is.
 * - Giant outside circles/shapes whose bounding box merely touches `box` are IGNORED.
 * - Crossing straight lines (`line`/`dashedLine`) and freehand strokes (`pen`/`highlighter`) that pass
 *   THROUGH `box` are mathematically split at the exact 4 edges of `box`, leaving outside portions untouched
 *   and selecting ONLY the exact clipped portions strictly inside the user's red box!
 */
export function extractMarqueeRegionActions(
  actions: PaintAction[],
  box: BoundingBox,
  ctx?: CanvasRenderingContext2D | null
): { nextActions: PaintAction[]; selectedIds: string[]; didSplit: boolean } {
  const nextActions: PaintAction[] = [];
  const selectedIds: string[] = [];
  let didSplit = false;

  for (const act of actions) {
    if (act.kind === 'eraser') {
      nextActions.push(act);
      continue;
    }

    // 1. Straight line / dashedLine crossing the red marquee -> exact Liang–Barsky split!
    if (isShapeAction(act) && (act.kind === 'line' || act.kind === 'dashedLine')) {
      const clipped = clipSegmentToBoxParam(act.x1, act.y1, act.x2, act.y2, box);
      if (!clipped) {
        nextActions.push(act);
        continue;
      }
      const [t0, t1] = clipped;
      const frac = t1 - t0;
      if (frac >= 0.92) {
        nextActions.push(act);
        selectedIds.push(act.id);
        continue;
      }
      if (frac <= 0.01) {
        nextActions.push(act);
        continue;
      }
      // Split into outside prefix, inside selected segment, and outside suffix!
      didSplit = true;
      const dx = act.x2 - act.x1;
      const dy = act.y2 - act.y1;
      const ix1 = act.x1 + dx * t0;
      const iy1 = act.y1 + dy * t0;
      const ix2 = act.x1 + dx * t1;
      const iy2 = act.y1 + dy * t1;

      if (t0 > 0.015) {
        nextActions.push({ ...act, id: makeActionId(), x2: ix1, y2: iy1 });
      }
      const insideId = makeActionId();
      nextActions.push({ ...act, id: insideId, x1: ix1, y1: iy1, x2: ix2, y2: iy2 });
      selectedIds.push(insideId);
      if (t1 < 0.985) {
        nextActions.push({ ...act, id: makeActionId(), x1: ix2, y1: iy2 });
      }
      continue;
    }

    // 2. Freehand stroke crossing the red marquee -> exact segment-by-segment box split!
    if (isFreehandAction(act)) {
      if (act.points.length === 0) {
        nextActions.push(act);
        continue;
      }
      if (act.points.length === 1) {
        nextActions.push(act);
        if (pointInBox(act.points[0].x, act.points[0].y, box)) {
          selectedIds.push(act.id);
        }
        continue;
      }
      let anyInside = false;
      let anyOutside = false;
      const outRuns: InkPoint[][] = [];
      const inRuns: InkPoint[][] = [];
      let curOut: InkPoint[] = [];
      let curIn: InkPoint[] = [];

      const flushOut = () => {
        if (curOut.length >= 2) outRuns.push(curOut);
        curOut = [];
      };
      const flushIn = () => {
        if (curIn.length >= 2) inRuns.push(curIn);
        curIn = [];
      };
      const pushPt = (arr: InkPoint[], p: InkPoint) => {
        const last = arr[arr.length - 1];
        if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 0.25) arr.push(p);
      };

      for (let i = 0; i < act.points.length - 1; i++) {
        const p1 = act.points[i];
        const p2 = act.points[i + 1];
        const clip = clipSegmentToBoxParam(p1.x, p1.y, p2.x, p2.y, box);
        if (!clip) {
          anyOutside = true;
          flushIn();
          pushPt(curOut, p1);
          pushPt(curOut, p2);
        } else {
          const [t0, t1] = clip;
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const cStart = { ...p1, x: p1.x + dx * t0, y: p1.y + dy * t0 };
          const cEnd = { ...p2, x: p1.x + dx * t1, y: p1.y + dy * t1 };

          if (t0 > 0.001) {
            anyOutside = true;
            flushIn();
            pushPt(curOut, p1);
            pushPt(curOut, cStart);
            flushOut();
          }
          if (t1 - t0 > 0.001) {
            anyInside = true;
            flushOut();
            pushPt(curIn, cStart);
            pushPt(curIn, cEnd);
          }
          if (t1 < 0.999) {
            anyOutside = true;
            flushIn();
            pushPt(curOut, cEnd);
            pushPt(curOut, p2);
          }
        }
      }
      flushOut();
      flushIn();

      if (!anyInside) {
        nextActions.push(act);
      } else if (!anyOutside) {
        nextActions.push(act);
        selectedIds.push(act.id);
      } else {
        didSplit = true;
        for (const pts of outRuns) {
          nextActions.push({ ...act, id: makeActionId(), fillColor: undefined, points: pts });
        }
        for (const pts of inRuns) {
          const nid = makeActionId();
          nextActions.push({ ...act, id: nid, fillColor: undefined, points: pts });
          selectedIds.push(nid);
        }
      }
      continue;
    }

    // 3. All other shapes & text: only include when genuinely contained inside the red box!
    nextActions.push(act);
    const b = getActionBounds(act, ctx);
    if (isWholeObjectContainedEnough(b, box)) {
      selectedIds.push(act.id);
    }
  }

  return { nextActions, selectedIds, didSplit };
}

/** Finds the topmost action intersecting an MS-Paint rectangular marquee selection box. */
export function hitTestActionsInMarquee(
  actions: PaintAction[],
  box: BoundingBox,
  ctx?: CanvasRenderingContext2D | null
): PaintAction | null {
  const all = hitTestAllActionsInMarquee(actions, box, ctx);
  return all.length > 0 ? all[all.length - 1] : null;
}

/** Computes the exact union BoundingBox for one or many selected actions (MS-Paint group box). */
export function getGroupBounds(
  actions: readonly PaintAction[],
  selectedIds: readonly string[],
  ctx?: CanvasRenderingContext2D | null
): BoundingBox | null {
  if (selectedIds.length === 0) return null;
  const idSet = new Set(selectedIds);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (const act of actions) {
    if (!idSet.has(act.id)) continue;
    const b = getActionBounds(act, ctx);
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.w > maxX) maxX = b.x + b.w;
    if (b.y + b.h > maxY) maxY = b.y + b.h;
    count++;
  }
  if (count === 0) return null;
  return { x: minX, y: minY, w: Math.max(16, maxX - minX), h: Math.max(16, maxY - minY) };
}

/** Creates an independent deep clone of any PaintAction with a fresh ID and optional offset. */
export function cloneAction(action: PaintAction, dx = 0, dy = 0): PaintAction {
  const shifted = translateAction(action, dx, dy);
  return { ...shifted, id: makeActionId() };
}

/** Deep-clones a whole MS-Paint multi-selection group with fresh IDs and optional (dx, dy) offset. */
export function cloneActionsGroup(actions: PaintAction[], dx = 0, dy = 0): PaintAction[] {
  return actions.map((act) => cloneAction(act, dx, dy));
}

/** Translates any PaintAction by (dx, dy). */
export function translateAction(action: PaintAction, dx: number, dy: number): PaintAction {
  if (action.kind === 'image') {
    return { ...action, x: action.x + dx, y: action.y + dy };
  }
  if (action.kind === 'text') {
    return { ...action, x: action.x + dx, y: action.y + dy };
  }
  if (isFreehandAction(action)) {
    return {
      ...action,
      points: action.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
    };
  }
  if (!isShapeAction(action)) return action;
  return {
    ...action,
    x1: action.x1 + dx,
    y1: action.y1 + dy,
    x2: action.x2 + dx,
    y2: action.y2 + dy,
  };
}

/** Scales a single PaintAction OR an item inside an MS-Paint multi-selection group from any of the 8 handles (NW/N/NE/E/SE/S/SW/W). */
export function resizeActionFromHandle(
  original: PaintAction,
  origGroupBounds: BoundingBox,
  handle: ResizeHandle,
  dx: number,
  dy: number
): PaintAction {
  const hasWest = handle === 'nw' || handle === 'w' || handle === 'sw';
  const hasEast = handle === 'ne' || handle === 'e' || handle === 'se';
  const hasNorth = handle === 'nw' || handle === 'n' || handle === 'ne';
  const hasSouth = handle === 'sw' || handle === 's' || handle === 'se';

  const anchorX = hasWest ? origGroupBounds.x + origGroupBounds.w : origGroupBounds.x;
  const anchorY = hasNorth ? origGroupBounds.y + origGroupBounds.h : origGroupBounds.y;

  const baseW = Math.max(16, origGroupBounds.w);
  const baseH = Math.max(16, origGroupBounds.h);

  const sx = hasWest
    ? Math.max(0.15, (baseW - dx) / baseW)
    : hasEast
    ? Math.max(0.15, (baseW + dx) / baseW)
    : 1;
  const sy = hasNorth
    ? Math.max(0.15, (baseH - dy) / baseH)
    : hasSouth
    ? Math.max(0.15, (baseH + dy) / baseH)
    : 1;

  if (original.kind === 'image') {
    const nextX = anchorX + (original.x - anchorX) * sx;
    const nextY = anchorY + (original.y - anchorY) * sy;
    const nextW = Math.max(36, Math.round(original.w * sx));
    const nextH = Math.max(36, Math.round(original.h * sy));
    return {
      ...original,
      x: hasWest ? Math.min(anchorX - 36, original.x + dx) : nextX,
      y: hasNorth ? Math.min(anchorY - 36, original.y + dy) : nextY,
      w: nextW,
      h: nextH,
    };
  }

  if (original.kind === 'text') {
    const nextX = anchorX + (original.x - anchorX) * sx;
    const nextY = anchorY + (original.y - anchorY) * sy;
    const scaleFont = hasNorth || hasSouth ? sy : 1;
    const nextFont = Math.max(12, Math.min(72, Math.round(original.fontSize * scaleFont)));
    const nextWidth =
      hasEast || hasWest
        ? Math.max(70, Math.round((original.width ?? Math.max(90, origGroupBounds.w - 20)) * sx))
        : original.width;
    return {
      ...original,
      x: nextX,
      y: nextY,
      fontSize: nextFont,
      ...(typeof nextWidth === 'number' ? { width: nextWidth } : {}),
    };
  }

  if (isFreehandAction(original)) {
    return {
      ...original,
      points: original.points.map((p) => ({
        ...p,
        x: anchorX + (p.x - anchorX) * sx,
        y: anchorY + (p.y - anchorY) * sy,
      })),
    };
  }

  if (!isShapeAction(original)) return original;

  // When resizing a single shape (origGroupBounds matches its own padded bounds), move exact edges
  // directly by (dx, dy) so the opposite anchor edge never drifts by sub-pixel stroke padding!
  const ownBounds = getActionBounds(original);
  const isSingleShape =
    Math.abs(origGroupBounds.x - ownBounds.x) < 1 &&
    Math.abs(origGroupBounds.y - ownBounds.y) < 1 &&
    Math.abs(origGroupBounds.w - ownBounds.w) < 1 &&
    Math.abs(origGroupBounds.h - ownBounds.h) < 1;

  if (isSingleShape) {
    const x1IsLeft = original.x1 <= original.x2;
    const y1IsTop = original.y1 <= original.y2;
    let { x1, y1, x2, y2 } = original;
    if (hasWest) {
      if (x1IsLeft) x1 += dx;
      else x2 += dx;
    } else if (hasEast) {
      if (x1IsLeft) x2 += dx;
      else x1 += dx;
    }
    if (hasNorth) {
      if (y1IsTop) y1 += dy;
      else y2 += dy;
    } else if (hasSouth) {
      if (y1IsTop) y2 += dy;
      else y1 += dy;
    }
    return { ...original, x1, y1, x2, y2 };
  }

  return {
    ...original,
    x1: anchorX + (original.x1 - anchorX) * sx,
    y1: anchorY + (original.y1 - anchorY) * sy,
    x2: anchorX + (original.x2 - anchorX) * sx,
    y2: anchorY + (original.y2 - anchorY) * sy,
  };
}

/** Scales a PaintAction from any corner handle (NW / NE / SW / SE) relative to original bounds. */
export function resizeActionFromCorner(
  original: PaintAction,
  origBounds: BoundingBox,
  corner: ResizeCorner,
  dx: number,
  dy: number
): PaintAction {
  return resizeActionFromHandle(original, origBounds, corner, dx, dy);
}

/** Backwards-compatible SE corner resize helper. */
export function resizeActionFromSE(
  original: PaintAction,
  origBounds: BoundingBox,
  dx: number,
  dy: number
): PaintAction {
  return resizeActionFromCorner(original, origBounds, 'se', dx, dy);
}

function traceShapePath(
  ctx: CanvasRenderingContext2D,
  kind: ShapeKind,
  x1: number,
  y1: number,
  x2: number,
  y2: number
) {
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const w = Math.max(2, Math.abs(x2 - x1));
  const h = Math.max(2, Math.abs(y2 - y1));
  const cx = left + w / 2;
  const cy = top + h / 2;

  ctx.beginPath();
  switch (kind) {
    case 'rect':
      ctx.rect(left, top, w, h);
      break;
    case 'roundRect': {
      const r = Math.min(18, w * 0.22, h * 0.22);
      ctx.moveTo(left + r, top);
      ctx.lineTo(left + w - r, top);
      ctx.quadraticCurveTo(left + w, top, left + w, top + r);
      ctx.lineTo(left + w, top + h - r);
      ctx.quadraticCurveTo(left + w, top + h, left + w - r, top + h);
      ctx.lineTo(left + r, top + h);
      ctx.quadraticCurveTo(left, top + h, left, top + h - r);
      ctx.lineTo(left, top + r);
      ctx.quadraticCurveTo(left, top, left + r, top);
      ctx.closePath();
      break;
    }
    case 'circle':
      ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
      break;
    case 'triangle':
      ctx.moveTo(cx, top);
      ctx.lineTo(left + w, top + h);
      ctx.lineTo(left, top + h);
      ctx.closePath();
      break;
    case 'rightTriangle':
      ctx.moveTo(left, top);
      ctx.lineTo(left + w, top + h);
      ctx.lineTo(left, top + h);
      ctx.closePath();
      break;
    case 'diamond':
      ctx.moveTo(cx, top);
      ctx.lineTo(left + w, cy);
      ctx.lineTo(cx, top + h);
      ctx.lineTo(left, cy);
      ctx.closePath();
      break;
    case 'pentagon':
      for (let i = 0; i < 5; i++) {
        const ang = ((Math.PI * 2) / 5) * i - Math.PI / 2;
        const px = cx + (w / 2) * Math.cos(ang);
        const py = cy + (h / 2) * Math.sin(ang);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    case 'hexagon':
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 3) * i - Math.PI / 2;
        const px = cx + (w / 2) * Math.cos(ang);
        const py = cy + (h / 2) * Math.sin(ang);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    case 'octagon':
      for (let i = 0; i < 8; i++) {
        const ang = (Math.PI / 4) * i - Math.PI / 8;
        const px = cx + (w / 2) * Math.cos(ang);
        const py = cy + (h / 2) * Math.sin(ang);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    case 'parallelogram': {
      const skew = w * 0.22;
      ctx.moveTo(left + skew, top);
      ctx.lineTo(left + w, top);
      ctx.lineTo(left + w - skew, top + h);
      ctx.lineTo(left, top + h);
      ctx.closePath();
      break;
    }
    case 'cross': {
      const tX = w * 0.34;
      const tY = h * 0.34;
      ctx.moveTo(left + tX, top);
      ctx.lineTo(left + w - tX, top);
      ctx.lineTo(left + w - tX, top + tY);
      ctx.lineTo(left + w, top + tY);
      ctx.lineTo(left + w, top + h - tY);
      ctx.lineTo(left + w - tX, top + h - tY);
      ctx.lineTo(left + w - tX, top + h);
      ctx.lineTo(left + tX, top + h);
      ctx.lineTo(left + tX, top + h - tY);
      ctx.lineTo(left, top + h - tY);
      ctx.lineTo(left, top + tY);
      ctx.lineTo(left + tX, top + tY);
      ctx.closePath();
      break;
    }
    case 'star':
      for (let i = 0; i < 10; i++) {
        const ang = (Math.PI / 5) * i - Math.PI / 2;
        const rx = i % 2 === 0 ? w / 2 : w * 0.22;
        const ry = i % 2 === 0 ? h / 2 : h * 0.22;
        const px = cx + rx * Math.cos(ang);
        const py = cy + ry * Math.sin(ang);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    case 'arrowRight':
      ctx.moveTo(left, top + h * 0.28);
      ctx.lineTo(left + w * 0.62, top + h * 0.28);
      ctx.lineTo(left + w * 0.62, top);
      ctx.lineTo(left + w, cy);
      ctx.lineTo(left + w * 0.62, top + h);
      ctx.lineTo(left + w * 0.62, top + h * 0.72);
      ctx.lineTo(left, top + h * 0.72);
      ctx.closePath();
      break;
    case 'arrowLeft':
      ctx.moveTo(left + w, top + h * 0.28);
      ctx.lineTo(left + w * 0.38, top + h * 0.28);
      ctx.lineTo(left + w * 0.38, top);
      ctx.lineTo(left, cy);
      ctx.lineTo(left + w * 0.38, top + h);
      ctx.lineTo(left + w * 0.38, top + h * 0.72);
      ctx.lineTo(left + w, top + h * 0.72);
      ctx.closePath();
      break;
    case 'arrowUp':
      ctx.moveTo(cx, top);
      ctx.lineTo(left + w, top + h * 0.4);
      ctx.lineTo(left + w * 0.72, top + h * 0.4);
      ctx.lineTo(left + w * 0.72, top + h);
      ctx.lineTo(left + w * 0.28, top + h);
      ctx.lineTo(left + w * 0.28, top + h * 0.4);
      ctx.lineTo(left, top + h * 0.4);
      ctx.closePath();
      break;
    case 'arrowDown':
      ctx.moveTo(left + w * 0.28, top);
      ctx.lineTo(left + w * 0.72, top);
      ctx.lineTo(left + w * 0.72, top + h * 0.6);
      ctx.lineTo(left + w, top + h * 0.6);
      ctx.lineTo(cx, top + h);
      ctx.lineTo(left, top + h * 0.6);
      ctx.lineTo(left + w * 0.28, top + h * 0.6);
      ctx.closePath();
      break;
    case 'callout': {
      const bodyH = h * 0.76;
      const r = Math.min(14, w * 0.16, bodyH * 0.2);
      ctx.moveTo(left + r, top);
      ctx.lineTo(left + w - r, top);
      ctx.quadraticCurveTo(left + w, top, left + w, top + r);
      ctx.lineTo(left + w, top + bodyH - r);
      ctx.quadraticCurveTo(left + w, top + bodyH, left + w - r, top + bodyH);
      ctx.lineTo(left + w * 0.42, top + bodyH);
      ctx.lineTo(left + w * 0.22, top + h);
      ctx.lineTo(left + w * 0.26, top + bodyH);
      ctx.lineTo(left + r, top + bodyH);
      ctx.quadraticCurveTo(left, top + bodyH, left, top + bodyH - r);
      ctx.lineTo(left, top + r);
      ctx.quadraticCurveTo(left, top, left + r, top);
      ctx.closePath();
      break;
    }
    case 'curveArc': {
      const ctrlX = (x1 + x2) / 2;
      const ctrlY = Math.min(y1, y2) - Math.max(24, Math.abs(x2 - x1) * 0.28);
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(ctrlX, ctrlY, x2, y2);
      break;
    }
    case 'axes': {
      ctx.moveTo(left, top);
      ctx.lineTo(left, top + h);
      ctx.lineTo(left + w, top + h);
      break;
    }
    case 'bracket': {
      const openRight = x2 >= x1;
      const edgeX = openRight ? left : left + w;
      const tipX = openRight ? left + w : left;
      const midX = (edgeX + tipX) / 2;
      ctx.moveTo(edgeX, top);
      ctx.quadraticCurveTo(midX, top, midX, top + h * 0.25);
      ctx.lineTo(midX, cy - h * 0.08);
      ctx.quadraticCurveTo(midX, cy, tipX, cy);
      ctx.quadraticCurveTo(midX, cy, midX, cy + h * 0.08);
      ctx.lineTo(midX, top + h * 0.75);
      ctx.quadraticCurveTo(midX, top + h, edgeX, top + h);
      break;
    }
    case 'line':
    case 'dashedLine':
    case 'arrow':
    case 'doubleArrow':
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      break;
  }
}

/** A curve through the middle between every two points: fast movements get no corners. */
function traceSmoothLine(ctx: CanvasRenderingContext2D, points: readonly InkPoint[], scaleX: number, scaleY: number): void {
  const last = points[points.length - 1];
  ctx.beginPath();
  ctx.moveTo(points[0].x * scaleX, points[0].y * scaleY);
  for (let i = 1; i < points.length - 1; i++) {
    const { x, y } = points[i];
    const next = points[i + 1];
    ctx.quadraticCurveTo(x * scaleX, y * scaleY, ((x + next.x) / 2) * scaleX, ((y + next.y) / 2) * scaleY);
  }
  // A single point is a dot
  const dot = points.length === 1 ? 0.5 : 0;
  ctx.lineTo(last.x * scaleX + dot, last.y * scaleY + dot);
}

export const hasPressure = (points: readonly InkPoint[]) => points.some((point) => point.p !== undefined);

/**
 * The outline of a pen stroke that is thin with little and thick with much pressure. All parts turn the same
 * way round, so they melt into one area and a see-through colour has no dark spots.
 */
function tracePressureLine(ctx: CanvasRenderingContext2D, points: readonly InkPoint[], size: number, scaleX: number, scaleY: number): void {
  const scale = (scaleX + scaleY) / 2;
  const radius = (point: InkPoint) => Math.max(0.35, (size * scale * (0.35 + 1.1 * (point.p ?? 0.5))) / 2);
  ctx.beginPath();
  points.forEach((point, i) => {
    const x = point.x * scaleX;
    const y = point.y * scaleY;
    const r = radius(point);
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
    const next = points[i + 1];
    if (!next) return;
    const nx = next.x * scaleX;
    const ny = next.y * scaleY;
    const length = Math.hypot(nx - x, ny - y);
    if (length < 0.01) return;
    const [ux, uy] = [(ny - y) / length, -(nx - x) / length];
    const nr = radius(next);
    ctx.moveTo(x + ux * r, y + uy * r);
    ctx.lineTo(nx + ux * nr, ny + uy * nr);
    ctx.lineTo(nx - ux * nr, ny - uy * nr);
    ctx.lineTo(x - ux * r, y - uy * r);
    ctx.closePath();
  });
}

/** Renders any PaintAction cleanly at screen scale (1,1) or HD export scale (scaleX, scaleY). */
export function drawActionOnContext(
  ctx: CanvasRenderingContext2D,
  action: PaintAction,
  scaleX = 1,
  scaleY = 1,
  onWhitePaper = false
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const avgScale = (scaleX + scaleY) / 2;

  if (isFreehandAction(action)) {
    if (action.points.length === 0) {
      ctx.restore();
      return;
    }
    const baseOpacity = typeof action.opacity === 'number' ? Math.max(0.08, Math.min(1, action.opacity)) : 1;

    // If user clicked Fill Bucket inside a closed hand-drawn pen loop, fill its interior first!
    if (action.kind === 'pen' && action.fillColor && action.points.length >= 3) {
      ctx.save();
      ctx.globalAlpha = baseOpacity;
      ctx.fillStyle = action.fillColor;
      ctx.beginPath();
      ctx.moveTo(action.points[0].x * scaleX, action.points[0].y * scaleY);
      for (let i = 1; i < action.points.length; i++) {
        ctx.lineTo(action.points[i].x * scaleX, action.points[i].y * scaleY);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const tracePolyline = () => traceSmoothLine(ctx, action.points, scaleX, scaleY);

    const style: BrushStyle =
      action.kind === 'highlighter' ? 'marker' : action.brushStyle ?? 'brush';

    if (action.kind === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = action.size * avgScale;
      tracePolyline();
      ctx.stroke();
    } else if (style === 'marker' || style === 'highlighter') {
      // Like a real highlighter: the letters below stay dark
      if (action.kind === 'highlighter' && onWhitePaper) ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = Math.min(0.62, baseOpacity * 0.56);
      ctx.lineCap = 'butt';
      ctx.strokeStyle = action.color;
      ctx.lineWidth = action.size * 2.8 * avgScale;
      tracePolyline();
      ctx.stroke();
    } else if (style === 'calligraphyBrush' || style === 'calligraphy') {
      // Angled wide nib ribbon stroke (distinct calligraphic thick/thin feel!)
      ctx.globalAlpha = baseOpacity;
      ctx.fillStyle = action.color;
      ctx.strokeStyle = action.color;
      const nibW = action.size * 1.15 * avgScale;
      const nibH = action.size * 0.42 * avgScale;
      for (let i = 0; i < action.points.length; i++) {
        const px = action.points[i].x * scaleX;
        const py = action.points[i].y * scaleY;
        const next = action.points[Math.min(action.points.length - 1, i + 1)];
        const nx = next.x * scaleX;
        const ny = next.y * scaleY;
        ctx.beginPath();
        ctx.moveTo(px - nibW, py + nibH);
        ctx.lineTo(px + nibW, py - nibH);
        ctx.lineTo(nx + nibW, ny - nibH);
        ctx.lineTo(nx - nibW, ny + nibH);
        ctx.closePath();
        ctx.fill();
      }
    } else if (style === 'calligraphyPen') {
      // Sharp tilted fine calligraphy pen
      ctx.globalAlpha = baseOpacity;
      ctx.fillStyle = action.color;
      const nibW = action.size * 0.72 * avgScale;
      const nibH = action.size * 0.72 * avgScale;
      for (let i = 0; i < action.points.length; i++) {
        const px = action.points[i].x * scaleX;
        const py = action.points[i].y * scaleY;
        const next = action.points[Math.min(action.points.length - 1, i + 1)];
        const nx = next.x * scaleX;
        const ny = next.y * scaleY;
        ctx.beginPath();
        ctx.moveTo(px - nibW, py - nibH * 0.35);
        ctx.lineTo(px + nibW, py + nibH * 0.35);
        ctx.lineTo(nx + nibW, ny + nibH * 0.35);
        ctx.lineTo(nx - nibW, ny - nibH * 0.35);
        ctx.closePath();
        ctx.fill();
      }
    } else if (style === 'airbrush') {
      // Deterministic non-flickering soft spray particle cloud!
      const radius = Math.max(6, action.size * 2.1 * avgScale);
      ctx.fillStyle = action.color;
      for (let i = 0; i < action.points.length; i++) {
        const px = action.points[i].x * scaleX;
        const py = action.points[i].y * scaleY;
        const dots = 12;
        for (let d = 0; d < dots; d++) {
          const seed = Math.sin((i + 1) * 127.1 + (d + 1) * 311.7) * 43758.5453;
          const r1 = seed - Math.floor(seed);
          const seed2 = Math.sin((i + 1) * 269.5 + (d + 1) * 183.3) * 43758.5453;
          const r2 = seed2 - Math.floor(seed2);
          const ang = r1 * Math.PI * 2;
          const dist = Math.sqrt(r2) * radius;
          ctx.globalAlpha = baseOpacity * (0.14 + (1 - dist / radius) * 0.24);
          ctx.fillRect(px + Math.cos(ang) * dist, py + Math.sin(ang) * dist, Math.max(1.4, avgScale * 1.6), Math.max(1.4, avgScale * 1.6));
        }
      }
    } else if (style === 'oilBrush') {
      // Rich layered bristle oil stroke
      ctx.strokeStyle = action.color;
      ctx.globalAlpha = baseOpacity * 0.78;
      ctx.lineWidth = action.size * 1.45 * avgScale;
      tracePolyline();
      ctx.stroke();
      const offsets = [-0.36, 0, 0.36];
      for (const off of offsets) {
        ctx.save();
        ctx.translate(off * action.size * avgScale, off * action.size * 0.65 * avgScale);
        ctx.globalAlpha = baseOpacity * 0.42;
        ctx.lineWidth = Math.max(1.5, action.size * 0.42 * avgScale);
        tracePolyline();
        ctx.stroke();
        ctx.restore();
      }
    } else if (style === 'crayon') {
      // Grainy wax crayon texture (deterministic stipple)
      ctx.strokeStyle = action.color;
      ctx.globalAlpha = baseOpacity * 0.62;
      ctx.lineWidth = action.size * 1.25 * avgScale;
      ctx.setLineDash([Math.max(2, action.size * 0.55 * avgScale), Math.max(1, action.size * 0.28 * avgScale)]);
      tracePolyline();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = action.color;
      const spread = action.size * 0.68 * avgScale;
      for (let i = 0; i < action.points.length; i++) {
        const px = action.points[i].x * scaleX;
        const py = action.points[i].y * scaleY;
        for (let d = 0; d < 5; d++) {
          const s1 = Math.sin((i + 3) * 73.1 + d * 199.3) * 9137.3;
          const s2 = Math.sin((i + 7) * 149.7 + d * 91.9) * 9137.3;
          const ox = ((s1 - Math.floor(s1)) * 2 - 1) * spread;
          const oy = ((s2 - Math.floor(s2)) * 2 - 1) * spread;
          ctx.globalAlpha = baseOpacity * 0.55;
          ctx.fillRect(px + ox, py + oy, Math.max(1.5, action.size * 0.28 * avgScale), Math.max(1.5, action.size * 0.28 * avgScale));
        }
      }
    } else if (style === 'naturalPencil') {
      // Fine graphite textured pencil
      ctx.strokeStyle = action.color;
      ctx.globalAlpha = baseOpacity * 0.76;
      ctx.lineWidth = Math.max(1.4, action.size * 0.58 * avgScale);
      tracePolyline();
      ctx.stroke();
      ctx.globalAlpha = baseOpacity * 0.34;
      ctx.lineWidth = Math.max(1, action.size * 0.35 * avgScale);
      ctx.setLineDash([Math.max(2, avgScale * 2.5), Math.max(1.5, avgScale * 1.5)]);
      tracePolyline();
      ctx.stroke();
    } else if (style === 'watercolor') {
      // Soft feathered layered translucent watercolor wash
      ctx.strokeStyle = action.color;
      ctx.globalAlpha = baseOpacity * 0.16;
      ctx.lineWidth = action.size * 2.6 * avgScale;
      tracePolyline();
      ctx.stroke();
      ctx.globalAlpha = baseOpacity * 0.24;
      ctx.lineWidth = action.size * 1.75 * avgScale;
      tracePolyline();
      ctx.stroke();
      ctx.globalAlpha = baseOpacity * 0.28;
      ctx.lineWidth = action.size * 1.05 * avgScale;
      tracePolyline();
      ctx.stroke();
    } else if (style === 'dashed') {
      ctx.globalAlpha = baseOpacity;
      ctx.setLineDash([action.size * 2.4 * avgScale, action.size * 1.8 * avgScale]);
      ctx.strokeStyle = action.color;
      ctx.lineWidth = action.size * avgScale;
      tracePolyline();
      ctx.stroke();
    } else if (hasPressure(action.points)) {
      ctx.globalAlpha = baseOpacity;
      ctx.fillStyle = action.color;
      tracePressureLine(ctx, action.points, action.size, scaleX, scaleY);
      ctx.fill();
    } else {
      // Default smooth round Brush / Pen
      ctx.globalAlpha = baseOpacity;
      ctx.strokeStyle = action.color;
      ctx.lineWidth = action.size * avgScale;
      tracePolyline();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (action.kind === 'text') {
    const lines = (action.text || '').split('\n');
    const fontSize = action.fontSize * avgScale;
    const lineHeight = lineStepOf(action) * avgScale;
    const padX = 10 * avgScale;
    const padY = 6 * avgScale;
    ctx.font = buildFontString(action, avgScale);
    ctx.textBaseline = 'top';

    let maxLineW = 0;
    const widths = lines.map((ln) => {
      const mw = ctx.measureText(ln || ' ').width;
      if (mw > maxLineW) maxLineW = mw;
      return mw;
    });
    const contentW = Math.max(maxLineW, (action.width ?? 0) * scaleX, 44 * avgScale);
    const boxX = action.x * scaleX;
    const boxY = action.y * scaleY;
    const boxW = contentW + padX * 2;
    const boxH = lines.length * lineHeight + padY * 2;

    if (action.bgFill || action.bgColor) {
      ctx.fillStyle =
        action.bgColor ||
        (onWhitePaper ? 'rgba(254, 249, 195, 0.92)' : 'rgba(10, 12, 20, 0.8)');
      const r = 8 * avgScale;
      ctx.beginPath();
      ctx.moveTo(boxX + r, boxY);
      ctx.lineTo(boxX + boxW - r, boxY);
      ctx.quadraticCurveTo(boxX + boxW, boxY, boxX + boxW, boxY + r);
      ctx.lineTo(boxX + boxW, boxY + boxH - r);
      ctx.quadraticCurveTo(boxX + boxW, boxY + boxH, boxX + boxW - r, boxY + boxH);
      ctx.lineTo(boxX + r, boxY + boxH);
      ctx.quadraticCurveTo(boxX, boxY + boxH, boxX, boxY + boxH - r);
      ctx.lineTo(boxX, boxY + r);
      ctx.quadraticCurveTo(boxX, boxY, boxX + r, boxY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = onWhitePaper ? 'rgba(234, 179, 8, 0.6)' : 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = Math.max(1, avgScale);
      ctx.stroke();
    }

    ctx.fillStyle = action.color;
    lines.forEach((ln, idx) => {
      const lw = widths[idx];
      let tx = boxX + padX;
      if (action.align === 'center') tx = boxX + padX + (contentW - lw) / 2;
      else if (action.align === 'right') tx = boxX + padX + (contentW - lw);
      const ty = boxY + padY + idx * lineHeight;

      if (!action.bgFill && !onWhitePaper) {
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 4 * avgScale;
      }
      ctx.fillText(ln, tx, ty);
      ctx.shadowBlur = 0;

      if (action.underline && lw > 0) {
        ctx.strokeStyle = action.color;
        ctx.lineWidth = Math.max(1.5, fontSize * 0.075);
        ctx.beginPath();
        ctx.moveTo(tx, ty + fontSize * 1.05);
        ctx.lineTo(tx + lw, ty + fontSize * 1.05);
        ctx.stroke();
      }
      if (action.strikethrough && lw > 0) {
        ctx.strokeStyle = action.color;
        ctx.lineWidth = Math.max(1.5, fontSize * 0.075);
        ctx.beginPath();
        ctx.moveTo(tx, ty + fontSize * 0.56);
        ctx.lineTo(tx + lw, ty + fontSize * 0.56);
        ctx.stroke();
      }
    });
    ctx.restore();
    return;
  }

  if (action.kind === 'image') {
    const ix = action.x * scaleX;
    const iy = action.y * scaleY;
    const iw = Math.max(12, action.w * scaleX);
    const ih = Math.max(12, action.h * scaleY);
    if (typeof action.opacity === 'number') {
      ctx.globalAlpha = Math.max(0.08, Math.min(1, action.opacity));
    }
    const img = getOrLoadActionImage(action.dataUrl);
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, ix, iy, iw, ih);
    } else {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.fillRect(ix, iy, iw, ih);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = Math.max(1, avgScale);
      ctx.strokeRect(ix, iy, iw, ih);
    }
    if (hasMoment(action)) drawTimePill(ctx, action, scaleX, scaleY, INK_FONTS);
    ctx.restore();
    return;
  }

  // Shapes
  if (!isShapeAction(action)) {
    ctx.restore();
    return;
  }
  const x1 = action.x1 * scaleX;
  const y1 = action.y1 * scaleY;
  const x2 = action.x2 * scaleX;
  const y2 = action.y2 * scaleY;
  if (typeof action.opacity === 'number') {
    ctx.globalAlpha = Math.max(0.08, Math.min(1, action.opacity));
  }
  ctx.strokeStyle = action.color;
  ctx.fillStyle = action.fillColor || action.color;
  ctx.lineWidth = action.size * avgScale;

  if (action.kind === 'dashedLine') {
    ctx.setLineDash([Math.max(8, action.size * 2.5) * avgScale, Math.max(6, action.size * 1.8) * avgScale]);
  }

  traceShapePath(ctx, action.kind, x1, y1, x2, y2);

  if (!isOpenLineLikeShape(action.kind)) {
    const mode = action.fillMode ?? 'none';
    if (mode === 'solid') {
      ctx.fill();
    } else if (mode === 'soft') {
      ctx.save();
      ctx.globalAlpha = 0.26;
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.stroke();
  ctx.setLineDash([]);

  const drawArrowHead = (tipX: number, tipY: number, angle: number) => {
    const headLen = Math.max(13, action.size * 3.5) * avgScale;
    ctx.fillStyle = action.color;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - headLen * Math.cos(angle - Math.PI / 6), tipY - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(tipX - headLen * Math.cos(angle + Math.PI / 6), tipY - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  };

  if (action.kind === 'arrow' || action.kind === 'doubleArrow') {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    drawArrowHead(x2, y2, angle);
    if (action.kind === 'doubleArrow') {
      drawArrowHead(x1, y1, angle + Math.PI);
    }
  } else if (action.kind === 'axes') {
    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const w = Math.max(2, Math.abs(x2 - x1));
    const h = Math.max(2, Math.abs(y2 - y1));
    drawArrowHead(left, top, -Math.PI / 2);
    drawArrowHead(left + w, top + h, 0);
  }

  ctx.restore();
}

/** `15%` is 0.15, `200+10%` is 220 like on a pocket calculator, and `17%5` is the rest of the division. */
export function evaluateMathExpression(expr: string): string {
  const cleaned = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!cleaned) return '0';
  if (!/^[0-9+\-*/().%^]+$/.test(cleaned)) return 'Error';
  const tokens = cleaned.match(/(\d+\.?\d*|\.\d+|[+\-*/()%^])/g);
  if (!tokens) return 'Error';

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];
  /** The last term was just a percentage, like the 10% in 200+10%. */
  let isShare = false;

  const parseExpr = (): number => {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const term = parseTerm();
      const rhs = isShare ? val * term : term;
      val = op === '+' ? val + rhs : val - rhs;
    }
    isShare = false;
    return val;
  };
  const parseTerm = (): number => {
    let val = parsePower();
    isShare = false;
    let single = true;
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      if (op === '%' && !/^[\d.(]/.test(peek() ?? '')) {
        val /= 100;
        isShare = single;
        continue;
      }
      const rhs = parsePower();
      isShare = single = false;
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
    if (tok && /^[\d.]+$/.test(tok)) {
      consume();
      return parseFloat(tok);
    }
    return NaN;
  };

  const result = parseExpr();
  if (!Number.isFinite(result) || pos < tokens.length) return 'Error';
  return String(Math.round(result * 1e10) / 1e10);
}

const actionImageCache = new Map<string, HTMLImageElement>();
const actionImageListeners = new Set<() => void>();

export function subscribeActionImageLoads(listener: () => void): () => void {
  actionImageListeners.add(listener);
  return () => actionImageListeners.delete(listener);
}

export function getOrLoadActionImage(dataUrl: string): HTMLImageElement | null {
  if (typeof Image === 'undefined' || !dataUrl) return null;
  const cached = actionImageCache.get(dataUrl);
  if (cached) return cached;
  const img = new Image();
  img.onload = () => {
    actionImageListeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
  };
  img.src = dataUrl;
  actionImageCache.set(dataUrl, img);
  return img;
}

export async function preloadActionImages(actions: readonly PaintAction[]): Promise<void> {
  if (typeof Image === 'undefined') return;
  const urls = Array.from(
    new Set(
      actions
        .filter((a): a is ImageAction => a.kind === 'image' && Boolean(a.dataUrl))
        .map((a) => a.dataUrl)
    )
  );
  await Promise.all(
    urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = getOrLoadActionImage(url);
          if (!img || img.complete) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        })
    )
  );
}

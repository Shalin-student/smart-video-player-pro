// Vector annotation engine for Fullscreen Pause Study Studio (MS Paint-style Ribbon)
// Supports Selection, Move, Resize, Re-Edit Rich Text, 15 Shapes, Fill Bucket, Brushes & PDF Export

export type BrushStyle = 'pen' | 'highlighter' | 'calligraphy' | 'dashed';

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
}

export type FreehandAction = StrokeBase & {
  kind: 'pen' | 'highlighter' | 'eraser';
  brushStyle?: BrushStyle;
  points: { x: number; y: number }[];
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
    text: string;
  };

export type PaintAction = FreehandAction | ShapeAction | TextAction;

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

export function isShapeTool(tool: PaintTool): tool is ShapeKind {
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

export function buildFontString(action: TextFormatting, scale = 1): string {
  const style = action.italic ? 'italic ' : '';
  const weight = action.bold ? '700 ' : '500 ';
  const px = Math.max(12, Math.round(action.fontSize * scale));
  return `${style}${weight}${px}px "Plus Jakarta Sans", "Segoe UI", sans-serif`;
}

/** Measures wrapped/multi-line bounds of a TextAction (works with or without a live 2D context). */
export function measureTextActionBounds(
  action: TextAction,
  ctx?: CanvasRenderingContext2D | null
): BoundingBox {
  const lines = (action.text || ' ').split('\n');
  const lineHeight = Math.round(action.fontSize * 1.32);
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
  if (act.kind === 'text') {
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

/** Finds ALL actions intersecting an MS-Paint rectangular marquee selection box (bottom-to-top order). */
export function hitTestAllActionsInMarquee(
  actions: PaintAction[],
  box: BoundingBox,
  ctx?: CanvasRenderingContext2D | null
): PaintAction[] {
  const rx1 = box.x;
  const ry1 = box.y;
  const rx2 = box.x + box.w;
  const ry2 = box.y + box.h;
  const matched: PaintAction[] = [];
  for (let i = 0; i < actions.length; i++) {
    const act = actions[i];
    if (act.kind === 'eraser') continue;
    const b = getActionBounds(act, ctx);
    const overlaps = b.x <= rx2 && b.x + b.w >= rx1 && b.y <= ry2 && b.y + b.h >= ry1;
    if (overlaps) matched.push(act);
  }
  return matched;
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
  actions: PaintAction[],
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
  if (action.kind === 'text') {
    return { ...action, x: action.x + dx, y: action.y + dy };
  }
  if (isFreehandAction(action)) {
    return {
      ...action,
      points: action.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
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
    if (action.kind === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = action.size * 3.4 * avgScale;
    } else if (action.kind === 'highlighter' || action.brushStyle === 'highlighter') {
      ctx.globalAlpha = 0.36;
      ctx.strokeStyle = action.color;
      ctx.lineWidth = action.size * 3.8 * avgScale;
    } else if (action.brushStyle === 'calligraphy') {
      ctx.lineCap = 'butt';
      ctx.strokeStyle = action.color;
      ctx.lineWidth = action.size * 1.8 * avgScale;
    } else if (action.brushStyle === 'dashed') {
      ctx.setLineDash([action.size * 2.4 * avgScale, action.size * 1.8 * avgScale]);
      ctx.strokeStyle = action.color;
      ctx.lineWidth = action.size * avgScale;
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
    ctx.restore();
    return;
  }

  if (action.kind === 'text') {
    const lines = (action.text || '').split('\n');
    const fontSize = Math.max(12, action.fontSize * avgScale);
    const lineHeight = fontSize * 1.32;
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

    if (action.bgFill) {
      ctx.fillStyle = onWhitePaper ? 'rgba(254, 249, 195, 0.92)' : 'rgba(10, 12, 20, 0.8)';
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

  // Shapes
  if (!isShapeAction(action)) {
    ctx.restore();
    return;
  }
  const x1 = action.x1 * scaleX;
  const y1 = action.y1 * scaleY;
  const x2 = action.x2 * scaleX;
  const y2 = action.y2 * scaleY;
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

export function evaluateMathExpression(expr: string): string {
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

// Vector annotation engine for Fullscreen Pause Study Studio (MS Paint-style Ribbon)
// Supports Selection, Move, Resize, Re-Edit Rich Text, 15 Shapes, Fill Bucket, Brushes & PDF Export

export type BrushStyle = 'pen' | 'highlighter' | 'calligraphy' | 'dashed';

export type ShapeFillMode = 'none' | 'soft' | 'solid';

export type TextAlignMode = 'left' | 'center' | 'right';

export type ShapeKind =
  | 'line'
  | 'arrow'
  | 'rect'
  | 'roundRect'
  | 'circle'
  | 'triangle'
  | 'rightTriangle'
  | 'diamond'
  | 'hexagon'
  | 'arrowRight'
  | 'arrowLeft'
  | 'arrowUp'
  | 'arrowDown'
  | 'star'
  | 'callout';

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
  'arrow',
  'circle',
  'rect',
  'roundRect',
  'rightTriangle',
  'triangle',
  'diamond',
  'hexagon',
  'arrowRight',
  'arrowLeft',
  'arrowUp',
  'arrowDown',
  'star',
  'callout',
];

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

/** Hit-tests from topmost action downward; returns matching action or null. */
export function hitTestActions(
  actions: PaintAction[],
  px: number,
  py: number,
  ctx?: CanvasRenderingContext2D | null
): PaintAction | null {
  for (let i = actions.length - 1; i >= 0; i--) {
    const act = actions[i];
    if (act.kind === 'eraser') continue;
    const b = getActionBounds(act, ctx);
    if (px >= b.x - 4 && px <= b.x + b.w + 4 && py >= b.y - 4 && py <= b.y + b.h + 4) {
      return act;
    }
  }
  return null;
}

/**
 * Hit-tests specifically the outer border/edge band of any element so hovering near
 * an element's edge lets the user grab & reposition it directly without changing tools.
 */
export function hitTestActionEdge(
  actions: PaintAction[],
  px: number,
  py: number,
  ctx?: CanvasRenderingContext2D | null,
  edgeThickness = 11
): PaintAction | null {
  for (let i = actions.length - 1; i >= 0; i--) {
    const act = actions[i];
    if (act.kind === 'eraser') continue;
    const b = getActionBounds(act, ctx);
    const insideOuter =
      px >= b.x - edgeThickness &&
      px <= b.x + b.w + edgeThickness &&
      py >= b.y - edgeThickness &&
      py <= b.y + b.h + edgeThickness;
    if (!insideOuter) continue;
    // Small elements (< 34px) treat entire bounds as edge-grabbable
    if (b.w <= edgeThickness * 2.6 || b.h <= edgeThickness * 2.6) {
      return act;
    }
    const insideInner =
      px > b.x + edgeThickness &&
      px < b.x + b.w - edgeThickness &&
      py > b.y + edgeThickness &&
      py < b.y + b.h - edgeThickness;
    if (!insideInner) {
      return act;
    }
  }
  return null;
}

/** Creates an independent deep clone of any PaintAction with a fresh ID and optional offset. */
export function cloneAction(action: PaintAction, dx = 0, dy = 0): PaintAction {
  const shifted = translateAction(action, dx, dy);
  return { ...shifted, id: makeActionId() };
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

/** Scales a PaintAction from any corner handle (NW / NE / SW / SE) relative to original bounds. */
export function resizeActionFromCorner(
  original: PaintAction,
  origBounds: BoundingBox,
  corner: ResizeCorner,
  dx: number,
  dy: number
): PaintAction {
  const isWest = corner === 'nw' || corner === 'sw';
  const isNorth = corner === 'nw' || corner === 'ne';
  const effDx = isWest ? -dx : dx;
  const effDy = isNorth ? -dy : dy;

  if (original.kind === 'text') {
    const scale = Math.max(0.55, Math.min(3.5, (origBounds.h + effDy) / Math.max(24, origBounds.h)));
    const nextFont = Math.max(12, Math.min(72, Math.round(original.fontSize * scale)));
    const nextWidth = Math.max(90, Math.round((original.width ?? origBounds.w - 20) + effDx));
    return {
      ...original,
      x: isWest ? original.x + dx : original.x,
      y: isNorth ? original.y + dy : original.y,
      fontSize: nextFont,
      width: nextWidth,
    };
  }

  if (isFreehandAction(original)) {
    const anchorX = isWest ? origBounds.x + origBounds.w : origBounds.x;
    const anchorY = isNorth ? origBounds.y + origBounds.h : origBounds.y;
    const sx = Math.max(0.25, (origBounds.w + effDx) / Math.max(16, origBounds.w));
    const sy = Math.max(0.25, (origBounds.h + effDy) / Math.max(16, origBounds.h));
    return {
      ...original,
      points: original.points.map((p) => ({
        x: anchorX + (p.x - anchorX) * sx,
        y: anchorY + (p.y - anchorY) * sy,
      })),
    };
  }

  if (!isShapeAction(original)) return original;
  const x1IsLeft = original.x1 <= original.x2;
  const y1IsTop = original.y1 <= original.y2;
  let { x1, y1, x2, y2 } = original;
  if (isWest) {
    if (x1IsLeft) x1 += dx;
    else x2 += dx;
  } else {
    if (x1IsLeft) x2 += dx;
    else x1 += dx;
  }
  if (isNorth) {
    if (y1IsTop) y1 += dy;
    else y2 += dy;
  } else {
    if (y1IsTop) y2 += dy;
    else y1 += dy;
  }
  return { ...original, x1, y1, x2, y2 };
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
    case 'line':
    case 'arrow':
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
  scaleY = 1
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
      ctx.fillStyle = 'rgba(10, 12, 20, 0.8)';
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
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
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

      if (!action.bgFill) {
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

  traceShapePath(ctx, action.kind, x1, y1, x2, y2);

  if (action.kind !== 'line' && action.kind !== 'arrow') {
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

  if (action.kind === 'arrow') {
    const headLen = Math.max(13, action.size * 3.5) * avgScale;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.fillStyle = action.color;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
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

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEXT_FORMAT,
  PaintAction,
  TextAction,
  cloneAction,
  getActionBounds,
  hitTestActionEdge,
  hitTestActions,
  makeActionId,
  resizeActionFromCorner,
  resizeActionFromSE,
  translateAction,
} from '../lib/pauseCanvas';

describe('pauseCanvas vector engine', () => {
  it('measures, hit-tests, moves, and resizes rich text annotations', () => {
    const textObj: TextAction = {
      id: makeActionId(),
      kind: 'text',
      x: 120,
      y: 200,
      width: 180,
      text: 'DAUGHTER -> EBVHIUFS',
      color: '#ffe033',
      size: 4,
      ...DEFAULT_TEXT_FORMAT,
      fontSize: 22,
      bold: true,
    };

    const bounds = getActionBounds(textObj);
    expect(bounds.x).toBe(120);
    expect(bounds.y).toBe(200);
    expect(bounds.w).toBeGreaterThanOrEqual(200);
    expect(bounds.h).toBeGreaterThan(28);

    // Hit test inside box succeeds; outside fails
    expect(hitTestActions([textObj], 160, 215)?.id).toBe(textObj.id);
    expect(hitTestActions([textObj], 10, 10)).toBeNull();

    // Drag-to-move translates coordinates cleanly
    const moved = translateAction(textObj, 85, -40) as TextAction;
    expect(moved.x).toBe(205);
    expect(moved.y).toBe(160);

    // Drag SE handle scales font size & width
    const resized = resizeActionFromSE(moved, getActionBounds(moved), 60, 25) as TextAction;
    expect(resized.fontSize).toBeGreaterThan(22);
    expect(resized.width).toBeGreaterThan(180);
  });

  it('hit-tests topmost object first and translates shapes accurately', () => {
    const rect: PaintAction = {
      id: 'rect-1',
      kind: 'rect',
      x1: 50,
      y1: 50,
      x2: 200,
      y2: 150,
      color: '#ef4444',
      size: 4,
    };
    const star: PaintAction = {
      id: 'star-2',
      kind: 'star',
      x1: 80,
      y1: 70,
      x2: 180,
      y2: 140,
      color: '#22c55e',
      size: 4,
      fillMode: 'soft',
    };

    expect(hitTestActions([rect, star], 120, 100)?.id).toBe('star-2');
    const movedStar = translateAction(star, 30, 20);
    expect(movedStar.kind === 'star' && movedStar.x1 === 110 && movedStar.y2 === 160).toBe(true);
  });

  it('detects element edges for hover-reposition and creates independent clones for Space-hand multi-copy', () => {
    const rect: PaintAction = {
      id: 'rect-edge',
      kind: 'rect',
      x1: 100,
      y1: 100,
      x2: 300,
      y2: 240,
      color: '#38bdf8',
      size: 4,
    };
    // Center of large rect is NOT edge; border IS edge
    expect(hitTestActionEdge([rect], 200, 170)).toBeNull();
    expect(hitTestActionEdge([rect], 102, 170)?.id).toBe('rect-edge');
    expect(hitTestActionEdge([rect], 298, 238)?.id).toBe('rect-edge');

    // Multiple clones have unique IDs and don't mutate original
    const copy1 = cloneAction(rect, 40, 20);
    const copy2 = cloneAction(rect, 90, 50);
    expect(copy1.id).not.toBe(rect.id);
    expect(copy2.id).not.toBe(copy1.id);
    expect(copy1.kind === 'rect' && copy1.x1 === 140).toBe(true);
    expect(copy2.kind === 'rect' && copy2.x1 === 190).toBe(true);
    expect(rect.x1).toBe(100);

    // NW corner resize adjusts top-left without shifting bottom-right
    const resizedNw = resizeActionFromCorner(rect, getActionBounds(rect), 'nw', -20, -15);
    expect(resizedNw.kind === 'rect' && resizedNw.x1 === 80 && resizedNw.y1 === 85 && resizedNw.x2 === 300).toBe(true);
  });
});

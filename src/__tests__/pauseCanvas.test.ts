import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEXT_FORMAT,
  MS_PAINT_BRUSHES,
  PaintAction,
  TextAction,
  cloneAction,
  extractMarqueeRegionActions,
  getActionBounds,
  getGroupBounds,
  hitTestActions,
  hitTestFillTarget,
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

  it('creates independent clones for Space-hand multi-copy and resizes from any corner', () => {
    const rect: PaintAction = {
      id: 'rect-clone',
      kind: 'rect',
      x1: 100,
      y1: 100,
      x2: 300,
      y2: 240,
      color: '#38bdf8',
      size: 4,
    };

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

  it('clips ONLY the exact red marquee region for crossing lines while ignoring outside circles (Image 3 fix)', () => {
    const leftCircle: PaintAction = {
      id: 'left-circle',
      kind: 'circle',
      x1: 40,
      y1: 220,
      x2: 460,
      y2: 640,
      color: '#f97316',
      size: 6,
      fillMode: 'none',
    };
    const rightCircle: PaintAction = {
      id: 'right-circle',
      kind: 'circle',
      x1: 620,
      y1: 120,
      x2: 1020,
      y2: 520,
      color: '#f97316',
      size: 6,
      fillMode: 'none',
    };
    const longLine: PaintAction = {
      id: 'long-line',
      kind: 'line',
      x1: 200,
      y1: 20,
      x2: 960,
      y2: 340,
      color: '#f97316',
      size: 6,
    };
    const redBox = { x: 470, y: 40, w: 130, h: 170 };
    const result = extractMarqueeRegionActions([leftCircle, rightCircle, longLine], redBox);

    expect(result.didSplit).toBe(true);
    // Neither outside giant circle should be selected!
    expect(result.selectedIds).not.toContain('left-circle');
    expect(result.selectedIds).not.toContain('right-circle');
    expect(result.selectedIds).toHaveLength(1);

    // Selected clipped segment must stay tightly within the red box (never ballooning to 960px wide!)
    const selBounds = getGroupBounds(result.nextActions, result.selectedIds);
    expect(selBounds).not.toBeNull();
    if (selBounds) {
      expect(selBounds.x).toBeGreaterThanOrEqual(redBox.x - 12);
      expect(selBounds.x + selBounds.w).toBeLessThanOrEqual(redBox.x + redBox.w + 12);
    }
  });

  it('fills hollow shapes & closed hand-drawn loops cleanly via hitTestFillTarget and exposes 9 MS-Paint brushes', () => {
    expect(MS_PAINT_BRUSHES).toHaveLength(9);

    const hollowCircle: PaintAction = {
      id: 'hollow-circle',
      kind: 'circle',
      x1: 100,
      y1: 100,
      x2: 300,
      y2: 300,
      color: '#ef4444',
      size: 5,
      fillMode: 'none',
    };
    // Center click inside hollow circle hits Fill Bucket target (even though idle hitTestActions skips interior!)
    expect(hitTestActions([hollowCircle], 200, 200)).toBeNull();
    expect(hitTestFillTarget([hollowCircle], 200, 200)?.id).toBe('hollow-circle');
    expect(hitTestFillTarget([hollowCircle], 20, 20)).toBeNull();

    const closedLoop: PaintAction = {
      id: 'pen-loop',
      kind: 'pen',
      color: '#22c55e',
      size: 5,
      points: [
        { x: 400, y: 100 },
        { x: 520, y: 100 },
        { x: 520, y: 220 },
        { x: 400, y: 220 },
        { x: 402, y: 104 },
      ],
    };
    expect(hitTestFillTarget([closedLoop], 460, 160)?.id).toBe('pen-loop');
  });
});

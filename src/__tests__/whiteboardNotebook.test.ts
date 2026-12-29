import { describe, expect, it } from 'vitest';
import { createBlankWhiteboardPage, isWhiteboardPageNonEmpty } from '../lib/whiteboardExport';
import { createDefaultState } from '../lib/storage';
import { createBackupFile, parseBackupText } from '../lib/backup';
import {
  ALL_RESIZE_HANDLES,
  PENCIL_CURSOR_CSS,
  SHAPE_KINDS,
  PaintAction,
  cloneActionsGroup,
  getGroupBounds,
  hitTestActions,
  hitTestActionsInMarquee,
  hitTestAllActionsInMarquee,
  isOpenLineLikeShape,
  resizeActionFromHandle,
} from '../lib/pauseCanvas';

describe('Fullscreen Whiteboard Notebook Pages, 24 MS-Paint Shapes & Backup Persistence', () => {
  it('supports 24 MS-Paint shapes, authentic pencil cursor SVG, and edge-accurate hit testing', () => {
    expect(SHAPE_KINDS.length).toBeGreaterThanOrEqual(24);
    expect(SHAPE_KINDS).toContain('dashedLine');
    expect(SHAPE_KINDS).toContain('doubleArrow');
    expect(SHAPE_KINDS).toContain('axes');
    expect(SHAPE_KINDS).toContain('bracket');
    expect(SHAPE_KINDS).toContain('pentagon');
    expect(SHAPE_KINDS).toContain('octagon');
    expect(isOpenLineLikeShape('dashedLine')).toBe(true);
    expect(isOpenLineLikeShape('rect')).toBe(false);
    expect(PENCIL_CURSOR_CSS).toContain('data:image/svg+xml');
    expect(PENCIL_CURSOR_CSS).toContain('1 22');

    const hollowBox: PaintAction = {
      id: 'box-1',
      kind: 'rect',
      color: '#2563eb',
      size: 6,
      x1: 100,
      y1: 100,
      x2: 600,
      y2: 500,
      fillMode: 'none',
    };
    const diagArrow: PaintAction = {
      id: 'arr-1',
      kind: 'arrow',
      color: '#dc2626',
      size: 6,
      x1: 50,
      y1: 50,
      x2: 550,
      y2: 550,
    };

    // Hollow interior of large box must NOT trigger accidental drag hits!
    expect(hitTestActions([hollowBox], 350, 300)).toBeNull();
    // Perimeter edge of hollow box hits cleanly!
    expect(hitTestActions([hollowBox], 102, 260)?.id).toBe('box-1');

    // Far corner of diagonal arrow's bounding box must NOT hit; shaft midpoint hits cleanly!
    expect(hitTestActions([diagArrow], 500, 100)).toBeNull();
    expect(hitTestActions([diagArrow], 300, 302)?.id).toBe('arr-1');

    // Strict MS-Paint rectangular marquee: tiny corner graze must NOT grab a giant box (Image 3 fix!),
    // while a marquee enclosing the items selects ALL of them & supports 8-handle group scaling!
    expect(ALL_RESIZE_HANDLES).toEqual(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']);
    expect(hitTestActionsInMarquee([hollowBox], { x: 80, y: 80, w: 50, h: 50 })).toBeNull();
    const multiHits = hitTestAllActionsInMarquee([hollowBox, diagArrow], { x: 40, y: 40, w: 580, h: 540 });
    expect(multiHits.map((m) => m.id)).toEqual(['box-1', 'arr-1']);

    const groupBounds = getGroupBounds([hollowBox, diagArrow], ['box-1', 'arr-1']);
    expect(groupBounds).not.toBeNull();
    if (groupBounds) {
      // East handle stretches X only, keeping Y untouched!
      const stretchedE = resizeActionFromHandle(hollowBox, groupBounds, 'e', 100, 80);
      if (stretchedE.kind === 'rect') {
        expect(stretchedE.x2).toBeGreaterThan(hollowBox.x2);
        expect(stretchedE.y1).toBe(hollowBox.y1);
        expect(stretchedE.y2).toBe(hollowBox.y2);
      }
      // South handle stretches Y only, keeping X untouched!
      const stretchedS = resizeActionFromHandle(hollowBox, groupBounds, 's', 100, 80);
      if (stretchedS.kind === 'rect') {
        expect(stretchedS.y2).toBeGreaterThan(hollowBox.y2);
        expect(stretchedS.x1).toBe(hollowBox.x1);
        expect(stretchedS.x2).toBe(hollowBox.x2);
      }
    }

    const cloned = cloneActionsGroup([hollowBox, diagArrow], 20, 30);
    expect(cloned).toHaveLength(2);
    expect(cloned[0].id).not.toBe('box-1');
    expect(cloned[1].id).not.toBe('arr-1');

    // ImageAction: bounds, hit-testing, move, and corner resize work seamlessly in Notebook Mode
    const imgAction: PaintAction = {
      id: 'img-1',
      kind: 'image',
      color: '#0f172a',
      size: 1,
      x: 120,
      y: 140,
      w: 320,
      h: 200,
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    };
    expect(hitTestActions([imgAction], 240, 220)?.id).toBe('img-1');
    expect(hitTestActions([imgAction], 50, 50)).toBeNull();
    const imgBounds = getGroupBounds([imgAction], ['img-1'])!;
    const resizedImg = resizeActionFromHandle(imgAction, imgBounds, 'se', 80, 50);
    expect(resizedImg.kind === 'image' && resizedImg.w === 400 && resizedImg.h === 250).toBe(true);
  });

  it('detects empty vs written/drawn whiteboard pages accurately', () => {
    const empty = createBlankWhiteboardPage('lined');
    expect(isWhiteboardPageNonEmpty(empty)).toBe(false);

    const typed = { ...empty, docText: 'Article 370 & Fundamental Rights' };
    expect(isWhiteboardPageNonEmpty(typed)).toBe(true);

    const drawn = {
      ...empty,
      actions: [
        {
          id: 'p1',
          kind: 'pen' as const,
          color: '#0f172a',
          size: 5,
          points: [
            { x: 10, y: 10 },
            { x: 80, y: 40 },
          ],
        },
      ],
    };
    expect(isWhiteboardPageNonEmpty(drawn)).toBe(true);
  });

  it('preserves exported whiteboardPages across Backup & Restore round-trip', async () => {
    const base = createDefaultState();
    const page1 = {
      ...createBlankWhiteboardPage('grid'),
      docText: 'Sin^2(theta) + Cos^2(theta) = 1',
      actions: [
        {
          id: 'shp-1',
          kind: 'rect' as const,
          color: '#2563eb',
          size: 4,
          x1: 20,
          y1: 20,
          x2: 200,
          y2: 120,
        },
      ],
    };

    const state = {
      ...base,
      playlists: [
        {
          id: 'pl-wb',
          name: 'Maths Notebook Course',
          description: '',
          accentColor: '#4452ff',
          createdAt: '2026-12-28T08:00:00.000Z',
          videos: [
            {
              id: 'vid-wb-1',
              title: '001 - Trigonometry',
              folder: 'Maths',
              sourceType: 'local' as const,
              src: '',
              duration: 600,
              lastPosition: 0,
              completed: false,
              watchTime: 0,
              subtitleTracks: [],
              chapters: [],
              whiteboardPages: [page1],
              addedAt: '2026-12-28T08:00:00.000Z',
            },
          ],
        },
      ],
      activePlaylistId: 'pl-wb',
      activeVideoId: 'vid-wb-1',
    };

    const exported = await createBackupFile(state);
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    const parsed = await parseBackupText(exported.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const restoredPages = parsed.data.playlists[0].videos[0].whiteboardPages;
    expect(restoredPages).toHaveLength(1);
    expect(restoredPages?.[0].paperStyle).toBe('grid');
    expect(restoredPages?.[0].docText).toBe('Sin^2(theta) + Cos^2(theta) = 1');
    expect(restoredPages?.[0].actions).toHaveLength(1);
  });
});

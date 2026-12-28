import { describe, expect, it } from 'vitest';
import { createBlankWhiteboardPage, isWhiteboardPageNonEmpty } from '../lib/whiteboardExport';
import { createDefaultState } from '../lib/storage';
import { createBackupFile, parseBackupText } from '../lib/backup';

describe('Fullscreen Whiteboard Notebook Pages & Backup Persistence', () => {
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

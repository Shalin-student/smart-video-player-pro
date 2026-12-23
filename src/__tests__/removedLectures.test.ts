import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLiveProgress, buildLiveProgress, onlyPlaybackChanged } from '../lib/liveProgress';
import { removeLecture, restoreLecture } from '../lib/removedLectures';
import { PlayerAppState } from '../types/player';
import { build86 } from './fixtures/syntheticLibrary';

const ids = (s: PlayerAppState) => s.playlists[0].videos.map((v) => v.id);
const open = (s: PlayerAppState, id: string): PlayerAppState => ({
  ...s,
  activePlaylistId: s.playlists[0].id,
  activeVideoId: id,
  playlists: s.playlists.map((pl, i) => (i === 0 ? { ...pl, lastVideoId: id } : pl)),
});
const take = (s: PlayerAppState, id: string) => {
  const result = removeLecture(s, id);
  if (!result) throw new Error('lecture not found');
  return result;
};

describe('remove a lecture', () => {
  it('takes out the lecture and only its own notes, captures, cards and plan entries', () => {
    const s = build86();
    const id = ids(s)[1];
    const { state } = take(s, id);
    expect(ids(state)).toEqual(ids(s).filter((x) => x !== id));
    for (const list of ['bookmarks', 'pdfQueue', 'flashcards', 'studyPlan'] as const) {
      expect(state[list]).toEqual((s[list] as { videoId: string }[]).filter((x) => x.videoId !== id));
    }
    expect(state.dailyStats).toBe(s.dailyStats);
    expect(removeLecture(state, id)).toBeNull();
  });

  it('opens the next lecture, or the previous one at the end of the list', () => {
    const s = build86();
    const list = ids(s);
    const middle = take(open(s, list[39]), list[39]).state;
    expect(middle.activeVideoId).toBe(list[40]);
    expect(middle.playlists[0].lastVideoId).toBe(list[40]);
    expect(take(open(s, list[85]), list[85]).state.activeVideoId).toBe(list[84]);
  });

  it('does not change the open lecture when another one is removed', () => {
    const s = build86();
    const list = ids(s);
    const { state } = take(open(s, list[10]), list[3]);
    expect(state.activeVideoId).toBe(list[10]);
    expect(state.playlists[0].lastVideoId).toBe(list[10]);
  });
});

describe('undo', () => {
  it('gives back exactly the same library for every lecture', () => {
    const base = build86();
    for (const id of ids(base)) {
      const s = open(base, id);
      const { state, removed } = take(s, id);
      expect(restoreLecture(state, removed)).toEqual(s);
    }
  });

  it('gives back several lectures, the last one first', () => {
    const base = build86();
    const list = ids(base);
    const s = open(base, list[1]);
    const a = take(s, list[1]);
    const b = take(a.state, list[2]);
    const c = take(b.state, list[0]);
    const back = [c, b, a].reduce((acc, x) => restoreLecture(acc, x.removed), c.state);
    expect(back).toEqual(s);
  });

  it('keeps everything that changed in the meantime', () => {
    const base = build86();
    const list = ids(base);
    const { state, removed } = take(open(base, list[5]), list[20]);
    const pl = state.playlists[0];
    const moved = [pl.videos[30], ...pl.videos.filter((_, i) => i !== 30)]; // another lecture goes to the top
    const later: PlayerAppState = {
      ...state,
      playlists: [
        {
          ...pl,
          videos: moved.map((v) => (v.id === list[5] ? { ...v, lastPosition: 777, completed: true } : v)),
        },
      ],
      bookmarks: [{ ...base.bookmarks[0], id: 'new-bookmark', videoId: list[5] }, ...state.bookmarks],
    };
    const back = restoreLecture(later, removed);
    const backIds = ids(back);
    expect(backIds).toHaveLength(86);
    expect(backIds[0]).toBe(moved[0].id);
    expect(backIds[backIds.indexOf(list[20]) - 1]).toBe(list[19]);
    expect(back.playlists[0].videos.find((v) => v.id === list[5])).toMatchObject({
      lastPosition: 777,
      completed: true,
    });
    expect(back.bookmarks).toHaveLength(base.bookmarks.length + 1);
    expect(back.activeVideoId).toBe(list[5]);
  });

  it('does not take the student away from another lecture', () => {
    const base = build86();
    const list = ids(base);
    const { state, removed } = take(open(base, list[7]), list[7]);
    const back = restoreLecture(open(state, list[50]), removed);
    expect(back.activeVideoId).toBe(list[50]);
    expect(back.playlists[0].lastVideoId).toBe(list[50]);
  });

  it('changes nothing when the playlist is gone or the lecture is already there', () => {
    const base = build86();
    const { state, removed } = take(base, ids(base)[4]);
    const gone = { ...state, playlists: [] };
    expect(restoreLecture(gone, removed)).toBe(gone);
    const back = restoreLecture(state, removed);
    expect(restoreLecture(back, removed)).toBe(back);
  });

  it('is saved like every real change, and an old progress note cannot bring a lecture back', () => {
    const base = build86();
    const id = ids(base)[4];
    const { state, removed } = take(base, id);
    expect(onlyPlaybackChanged(base, state)).toBe(false);
    expect(onlyPlaybackChanged(state, restoreLecture(state, removed))).toBe(false);
    const played = {
      ...base,
      playlists: base.playlists.map((pl) => ({
        ...pl,
        videos: pl.videos.map((v) => (v.id === id ? { ...v, lastPosition: 99 } : v)),
      })),
    };
    const note = buildLiveProgress(base, played, 5, 0);
    expect(ids(applyLiveProgress({ ...state, savedAt: 5 }, note))).not.toContain(id);
  });
});

describe('video copies of removed lectures', () => {
  /** Loads the modules again, like a new start of the app */
  async function start() {
    vi.resetModules();
    const vault = await import('../lib/mediaVault');
    const removed = await import('../lib/removedLectures');
    const { loadRemovedMediaIds } = await import('../lib/idbStore');
    return {
      ...vault,
      ...removed,
      listOnDisk: loadRemovedMediaIds,
      copies: async () => [...(await vault.listStoredMediaIds()).blobIds].sort(),
    };
  }

  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
  });

  it('are deleted only for lectures that are not in the library and not in "keep"', async () => {
    const app = await start();
    const s = build86();
    const [a, b, c] = ids(s);
    for (const id of [a, b, c, 'other']) await app.saveVideoBlob(id, new Blob(['x']));
    const library = take(take(s, a).state, b).state; // c is still there
    for (const id of [a, b, c]) await app.markMediaRemoved(id);

    await app.cleanRemovedMedia(library, [b]);
    expect(await app.copies()).toEqual([b, c, 'other'].sort());
    await app.cleanRemovedMedia(library);
    expect(await app.copies()).toEqual([c, 'other'].sort()); // never touches other copies
    expect(await app.listOnDisk()).toEqual([]);
  });

  it('stay after an undo', async () => {
    const app = await start();
    const s = build86();
    const [a] = ids(s);
    await app.saveVideoBlob(a, new Blob(['x']));
    void app.markMediaRemoved(a);
    await app.unmarkMediaRemoved(a);
    await app.cleanRemovedMedia(take(s, a).state);
    expect(await app.copies()).toEqual([a]);
  });

  it('are deleted at the next start when the app was closed during the undo time', async () => {
    const s = build86();
    const [a, b] = ids(s);
    const before = await start();
    await before.saveVideoBlob(a, new Blob(['x']));
    await before.saveVideoBlob(b, new Blob(['x']));
    await before.markMediaRemoved(a);
    await before.markMediaRemoved(b);

    const after = await start();
    // The last save before the crash had no time to remove b
    await after.cleanRemovedMedia(take(s, a).state);
    expect(await after.copies()).toEqual([b]);
    expect(await after.listOnDisk()).toEqual([]);
  });

  it('keep an unfinished list from the last session when another lecture is removed', async () => {
    const [a, b] = ids(build86());
    await (await start()).markMediaRemoved(a);
    const after = await start();
    await after.markMediaRemoved(b);
    expect((await after.listOnDisk()).sort()).toEqual([a, b].sort());
  });
});

import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addImagesFromFullCopy,
  applyLiveProgress,
  buildLiveProgress,
  IDLE_CLOCK,
  LIVE_MS,
  MAX_WAIT_MS,
  nextSave,
  PLAYBACK_QUIET_MS,
  onlyPlaybackChanged,
  QUIET_MS,
} from '../lib/liveProgress';
import {
  loadStateFromIndexedDb,
  replaceStateAtomically,
  resolveStartupDecision,
  saveLiveProgress,
  saveStateToIndexedDb,
} from '../lib/idbStore';
import { PlayerAppState } from '../types/player';
import { build86 } from './fixtures/syntheticLibrary';

const DAY = '2026-12-23';
const stats = (seconds: number, videosCompleted = 0) => ({
  date: DAY,
  seconds,
  videosCompleted,
  sessions: 1,
  speedSum: 1,
  speedSamples: 1,
});
const lib = (): PlayerAppState => ({ ...build86(), dailyStats: { [DAY]: stats(10) } });
/** The same change that handleVideoProgress makes */
const play = (s: PlayerAppState, position: number): PlayerAppState => ({
  ...s,
  playlists: s.playlists.map((pl) => ({
    ...pl,
    videos: pl.videos.map((v, i) =>
      i === 0 ? { ...v, lastPosition: position, watchTime: v.watchTime + 1 } : v
    ),
  })),
  dailyStats: { ...s.dailyStats, [DAY]: { ...s.dailyStats[DAY], seconds: s.dailyStats[DAY].seconds + 1 } },
});
const first = (s: Partial<PlayerAppState>) => s.playlists![0].videos[0];
const editFirst = (s: PlayerAppState, patch: object): PlayerAppState => ({
  ...s,
  playlists: s.playlists.map((pl, p) => ({
    ...pl,
    videos: pl.videos.map((v, i) => (p === 0 && i === 0 ? { ...v, ...patch } : v)),
  })),
});

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  globalThis.IDBKeyRange = IDBKeyRange;
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
});

describe('what counts as playback', () => {
  it('playing is playback, everything else is a real change', () => {
    const s = lib();
    expect(onlyPlaybackChanged(s, play(s, 5))).toBe(true);
    expect(onlyPlaybackChanged(s, editFirst(s, { heatmapBuckets: [1] }))).toBe(true);
    expect(onlyPlaybackChanged(s, editFirst(s, { completed: !first(s).completed }))).toBe(false);
    expect(onlyPlaybackChanged(s, editFirst(s, { notesMarkdown: 'new' }))).toBe(false);
    expect(onlyPlaybackChanged(s, { ...s, bookmarks: [] })).toBe(false);
    expect(onlyPlaybackChanged(s, { ...s, settings: { ...s.settings } })).toBe(false);
    expect(onlyPlaybackChanged(s, { ...s, dailyStats: {} })).toBe(false);
    expect(onlyPlaybackChanged(s, { ...s, playlists: s.playlists.slice(1) })).toBe(false);
    const swapped = s.playlists.map((p) => ({ ...p, videos: [...p.videos].reverse() }));
    expect(onlyPlaybackChanged(s, { ...s, playlists: swapped })).toBe(false);
  });
});

describe('when to save', () => {
  it('playback does not push back a real change', () => {
    let r = nextSave(IDLE_CLOCK, 'change', 1000);
    expect(r.clock.fullAt).toBe(1000 + QUIET_MS);
    r = nextSave(r.clock, 'playback', 2000);
    expect(r.clock.fullAt).toBe(1000 + QUIET_MS);
  });
  it('constant typing is saved after the longest wait', () => {
    let clock = IDLE_CLOCK;
    for (let t = 0; t <= 20_000; t += 500) clock = nextSave(clock, 'change', t).clock;
    expect(clock.fullAt).toBe(MAX_WAIT_MS);
  });
  it('the note is saved every few seconds, and a pause saves everything', () => {
    let clock = { ...IDLE_CLOCK, lastLiveAt: 0 };
    let notes = 0;
    for (let t = 1000; t <= 20_000; t += 1000) {
      const r = nextSave(clock, 'playback', t);
      clock = r.clock;
      if (r.saveLive) notes += 1;
      expect(r.clock.fullAt).toBe(t + PLAYBACK_QUIET_MS);
    }
    expect(notes).toBe(20_000 / LIVE_MS);
  });
});

describe('note and full copy', () => {
  it('a crash during playback keeps position, watch time and study time', async () => {
    const saved = lib();
    await saveStateToIndexedDb(saved, 0, { savedAt: 100 });
    const now = play(play(saved, 40), 41);
    const live = buildLiveProgress(saved, now, 100, 0);
    expect(Object.keys(live.videos)).toHaveLength(saved.playlists.length);
    await saveLiveProgress(live);
    const r = await loadStateFromIndexedDb();
    if (r.status !== 'ok') throw new Error(r.status);
    expect(first(r.state).lastPosition).toBe(41);
    expect(first(r.state).watchTime).toBe(first(saved).watchTime + 2);
    expect(r.state.dailyStats![DAY].seconds).toBe(12);
    expect(r.state.bookmarks).toEqual(saved.bookmarks);
  });
  it('a full save removes the note', async () => {
    const s = lib();
    await saveStateToIndexedDb(s, 0, { savedAt: 100 });
    await saveLiveProgress(buildLiveProgress(s, play(s, 9), 100, 0));
    await saveStateToIndexedDb(play(s, 3), 0, { savedAt: 200 });
    const r = await loadStateFromIndexedDb();
    expect(r.status === 'ok' && r.live).toBeNull();
    expect(r.status === 'ok' && first(r.state).lastPosition).toBe(3);
  });
  it('a note of another copy, another epoch or an older app version is ignored', () => {
    const s = lib();
    const live = buildLiveProgress(s, play(s, 9), 100, 7);
    expect(applyLiveProgress({ ...s, savedAt: 101, restoreEpoch: 7 }, live).playlists).toBe(s.playlists);
    expect(applyLiveProgress({ ...s, savedAt: 100, restoreEpoch: 8 }, live).playlists).toBe(s.playlists);
    expect(applyLiveProgress({ ...s, restoreEpoch: 7 }, live).playlists).toBe(s.playlists);
    expect(first(applyLiveProgress({ ...s, savedAt: 100, restoreEpoch: 7 }, live)).lastPosition).toBe(9);
  });
  it('a restore removes the note, and an old tab cannot write one', async () => {
    const s = lib();
    await saveStateToIndexedDb(s, 0, { savedAt: 100 });
    await saveLiveProgress(buildLiveProgress(s, play(s, 9), 100, 0));
    const done = await replaceStateAtomically({ next: s, sessionEpoch: 0, safetyCopy: null, journal: null });
    expect(done.ok).toBe(true);
    expect(await saveLiveProgress(buildLiveProgress(s, play(s, 8), 100, 0))).toBe('stale');
    const r = await loadStateFromIndexedDb();
    expect(r.status === 'ok' && r.live).toBeNull();
  });
});

describe('which copy is loaded', () => {
  const full = () => {
    const s = editFirst(lib(), {
      notebookSnapshots: [{ id: 'n', time: 1, url: 'data:image/png;base64,AA' }],
    });
    return { ...s, restoreEpoch: 5, savedAt: 100 };
  };
  const start = (mirrorSavedAt: number, mirrorEpoch = 5, journal: object | null = null) => {
    const f = full();
    const mirrorState = { ...editFirst(f, { lastPosition: 77, notebookSnapshots: undefined }), pdfQueue: [] };
    return resolveStartupDecision({
      localEpoch: 5,
      mirrorEpoch,
      mirrorSavedAt,
      mirrorState,
      loaded: { status: 'ok', state: f, meta: { epoch: 5, journal } as never },
    });
  };
  it('the newer small copy wins and gets its images back', () => {
    const d = start(200);
    expect(first(d.targetState).lastPosition).toBe(77);
    expect(first(d.targetState).notebookSnapshots).toHaveLength(1);
    expect(d.targetState.pdfQueue).toHaveLength(full().pdfQueue.length);
    expect(d.savedAt).toBe(200);
  });
  it('the full copy wins when both are equal, after a restore, or when the epoch is different', () => {
    expect(first(start(100).targetState).lastPosition).not.toBe(77);
    expect(first(start(200, 4).targetState).lastPosition).not.toBe(77);
    expect(first(start(200, 5, { status: 'awaiting-verification' }).targetState).lastPosition).not.toBe(77);
  });
  it('images of deleted lectures do not come back', () => {
    const f = full();
    const small = { ...f, playlists: f.playlists.map((p) => ({ ...p, videos: p.videos.slice(-1) })) };
    const ids = new Set(small.playlists.flatMap((p) => p.videos.map((v) => v.id)));
    expect(addImagesFromFullCopy(small, f).pdfQueue.every((q) => ids.has(q.videoId))).toBe(true);
  });
});

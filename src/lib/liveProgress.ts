import { DailyWatchStats, PlayerAppState, Playlist, VideoItem } from '../types/player';

/** Quiet time after a change before the whole library is saved. */
export const QUIET_MS = 1500;
/** The whole library is never kept unsaved longer than this after a real change. */
export const MAX_WAIT_MS = 10_000;
/** Playing reports its progress every 5 seconds. Only after a longer rest is the whole library saved. */
export const PLAYBACK_QUIET_MS = 8000;
/** The small progress note is saved with every report, but never more often than this. */
export const LIVE_MS = 4000;

/** A very small record: only what playback changes. It belongs to exactly one full copy (`base`). */
export interface LiveProgress {
  epoch: number;
  base: number;
  videos: Record<string, Pick<VideoItem, 'lastPosition' | 'watchTime' | 'heatmapBuckets' | 'seen'>>;
  days: Record<string, DailyWatchStats>;
}

const PLAYBACK_FIELDS = new Set(['lastPosition', 'watchTime', 'heatmapBuckets', 'seen']);

function sameExcept(a: object, b: object, skip: (key: string) => boolean): boolean {
  if (a === b) return true;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (!skip(key) && x[key] !== y[key]) return false;
  }
  return true;
}

const sameVideo = (a: VideoItem, b: VideoItem) => sameExcept(a, b, (k) => PLAYBACK_FIELDS.has(k));

function samePlaylist(a: Playlist, b: Playlist): boolean {
  if (a === b) return true;
  return (
    sameExcept(a, b, (k) => k === 'videos') &&
    a.videos.length === b.videos.length &&
    a.videos.every((v, i) => sameVideo(v, b.videos[i]))
  );
}

function sameDays(a: PlayerAppState['dailyStats'], b: PlayerAppState['dailyStats']): boolean {
  if (a === b) return true;
  const keys = Object.keys(b);
  return (
    keys.length === Object.keys(a).length &&
    keys.every((k) => a[k] !== undefined && a[k].videosCompleted === b[k].videosCompleted)
  );
}

/** True when only playback moved on. Everything else (notes, marks, order, settings) is a real change. */
export function onlyPlaybackChanged(prev: PlayerAppState, next: PlayerAppState): boolean {
  return (
    sameExcept(prev, next, (k) => k === 'playlists' || k === 'dailyStats') &&
    prev.playlists.length === next.playlists.length &&
    prev.playlists.every((pl, i) => samePlaylist(pl, next.playlists[i])) &&
    sameDays(prev.dailyStats, next.dailyStats)
  );
}

export function buildLiveProgress(
  saved: PlayerAppState,
  now: PlayerAppState,
  base: number,
  epoch: number
): LiveProgress {
  const live: LiveProgress = { epoch, base, videos: {}, days: {} };
  const before = new Map(saved.playlists.flatMap((p) => p.videos.map((v) => [v.id, v] as const)));
  for (const v of now.playlists.flatMap((p) => p.videos)) {
    if (before.get(v.id) === v) continue;
    live.videos[v.id] = {
      lastPosition: v.lastPosition,
      watchTime: v.watchTime,
      heatmapBuckets: v.heatmapBuckets,
      seen: v.seen,
    };
  }
  for (const [day, stats] of Object.entries(now.dailyStats)) {
    if (saved.dailyStats[day] !== stats) live.days[day] = stats;
  }
  return live;
}

/** Puts the progress note on top of the full copy it belongs to. Any other note is ignored. */
export function applyLiveProgress<
  T extends Partial<PlayerAppState> & { savedAt?: number; restoreEpoch?: number },
>(full: T, live: LiveProgress | null | undefined): T {
  if (!live || !full.savedAt || live.base !== full.savedAt || live.epoch !== (full.restoreEpoch ?? 0))
    return full;
  return {
    ...full,
    playlists: (full.playlists ?? []).map((pl) => ({
      ...pl,
      videos: (pl.videos ?? []).map((v) => (live.videos?.[v.id] ? { ...v, ...live.videos[v.id] } : v)),
    })),
    dailyStats: { ...full.dailyStats, ...live.days },
  };
}

export interface SaveClock {
  /** Time of the first real change that is not saved yet. */
  changedAt: number | null;
  /** When the next full save is due. */
  fullAt: number;
  lastLiveAt: number;
}

export const IDLE_CLOCK: SaveClock = { changedAt: null, fullAt: 0, lastLiveAt: 0 };

/** Decides what to save and when. Pure, so it can be tested without a browser. */
export function nextSave(
  clock: SaveClock,
  kind: 'change' | 'playback',
  now: number
): { clock: SaveClock; saveLive: boolean } {
  if (kind === 'change') {
    const changedAt = clock.changedAt ?? now;
    return {
      clock: { ...clock, changedAt, fullAt: Math.min(now + QUIET_MS, changedAt + MAX_WAIT_MS) },
      saveLive: false,
    };
  }
  // Playback must never push back the save of a real change.
  const fullAt = clock.changedAt !== null ? clock.fullAt : now + PLAYBACK_QUIET_MS;
  const saveLive = now - clock.lastLiveAt >= LIVE_MS;
  return { clock: { ...clock, fullAt, lastLiveAt: saveLive ? now : clock.lastLiveAt }, saveLive };
}

/** The small localStorage copy has no large images. Take them from the full copy. */
export function addImagesFromFullCopy(small: PlayerAppState, full: PlayerAppState): PlayerAppState {
  const playlists = new Map(full.playlists.map((p) => [p.id, p]));
  const videos = new Map(full.playlists.flatMap((p) => p.videos.map((v) => [v.id, v] as const)));
  const bookmarks = new Map(full.bookmarks.map((b) => [b.id, b]));
  const cards = new Map(full.flashcards.map((c) => [c.id, c]));
  const kept = new Set(small.playlists.flatMap((p) => p.videos.map((v) => v.id)));
  return {
    ...small,
    playlists: small.playlists.map((p) => ({
      ...p,
      coverThumbnail: p.coverThumbnail ?? playlists.get(p.id)?.coverThumbnail,
      videos: p.videos.map((v) => ({
        ...v,
        notebookSnapshots: v.notebookSnapshots ?? videos.get(v.id)?.notebookSnapshots,
        whiteboardPages: v.whiteboardPages ?? videos.get(v.id)?.whiteboardPages,
      })),
    })),
    bookmarks: small.bookmarks.map((b) => ({
      ...b,
      thumbnail: b.thumbnail ?? bookmarks.get(b.id)?.thumbnail,
    })),
    flashcards: small.flashcards.map((c) => ({ ...c, thumbnail: c.thumbnail ?? cards.get(c.id)?.thumbnail })),
    pdfQueue: full.pdfQueue.filter((q) => kept.has(q.videoId)),
    settings: {
      ...small.settings,
      profile: {
        ...small.settings.profile,
        avatarDataUrl: small.settings.profile.avatarDataUrl ?? full.settings.profile.avatarDataUrl,
      },
    },
  };
}

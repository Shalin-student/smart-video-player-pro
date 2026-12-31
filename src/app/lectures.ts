import { bumpHeatmapBucket } from '../lib/lectureIntelligence';
import { recordDailyPlaylistActivity } from '../lib/playlistAnalytics';
import { WatchProgress } from '../player/WatchRecorder';
import { PlayerAppState, Playlist, VideoItem } from '../types/player';

// Changes to the library, as plain functions. Whatever is not touched keeps its identity,
// so React and the saving code can see at once what is new.

type Change<T> = Partial<T> | ((item: T) => T);

function changed<T extends object>(item: T, change: Change<T>): T {
  if (typeof change === 'function') return change(item);
  const same = (Object.keys(change) as (keyof T)[]).every((key) => item[key] === change[key]);
  return same ? item : { ...item, ...change };
}

function mapChanged<T>(list: T[], change: (item: T) => T): T[] {
  let touched = false;
  const next = list.map((item) => {
    const after = change(item);
    if (after !== item) touched = true;
    return after;
  });
  return touched ? next : list;
}

export function changeAllVideos(state: PlayerAppState, change: (video: VideoItem, playlist: Playlist) => VideoItem): PlayerAppState {
  const playlists = mapChanged(state.playlists, (pl) => {
    const videos = mapChanged(pl.videos, (v) => change(v, pl));
    return videos === pl.videos ? pl : { ...pl, videos };
  });
  return playlists === state.playlists ? state : { ...state, playlists };
}

export function patchVideo(state: PlayerAppState, videoId: string, change: Change<VideoItem>): PlayerAppState {
  return changeAllVideos(state, (v) => (v.id === videoId ? changed(v, change) : v));
}

export function patchPlaylist(state: PlayerAppState, playlistId: string, change: Change<Playlist>): PlayerAppState {
  const playlists = mapChanged(state.playlists, (pl) => (pl.id === playlistId ? changed(pl, change) : pl));
  return playlists === state.playlists ? state : { ...state, playlists };
}

const ownerOf = (state: PlayerAppState, videoId: string) => state.playlists.find((pl) => pl.videos.some((v) => v.id === videoId))?.id;

export function openLecture(state: PlayerAppState, playlistId: string, videoId: string, now = new Date()): PlayerAppState {
  const next = patchPlaylist(state, playlistId, { lastVideoId: videoId, lastWatchedAt: now.toISOString() });
  return { ...next, activePlaylistId: playlistId, activeVideoId: videoId };
}

/** The lecture before or after this one, or null at the end of the playlist. */
export function neighbour(playlist: Playlist | undefined, videoId: string | undefined, step: 1 | -1, wrap: boolean): string | null {
  const videos = playlist?.videos ?? [];
  const at = videos.findIndex((v) => v.id === videoId);
  if (at === -1) return null;
  const to = at + step;
  if (to >= 0 && to < videos.length) return videos[to].id;
  return wrap ? videos[(to + videos.length) % videos.length].id : null;
}

/** Adds watched time. A lecture counts as finished when enough of it was reached while watching. */
export function applyProgress(state: PlayerAppState, progress: WatchProgress, today: string): PlayerAppState {
  const { videoId, position, watched, speed } = progress;
  let finishedNow = false;
  const next = patchVideo(state, videoId, (v) => {
    const duration = progress.duration > 0 ? progress.duration : v.duration;
    const looked = watched > 0 || position >= duration - 0.5;
    const finished = duration > 0 && looked && position / duration >= state.settings.autoCompleteThreshold;
    finishedNow = finished && !v.completed;
    return { ...v, duration, lastPosition: position, watchTime: v.watchTime + watched, completed: v.completed || finished };
  });
  if (next === state) return state;
  return {
    ...next,
    dailyStats: recordDailyPlaylistActivity(state.dailyStats, today, ownerOf(state, videoId), watched, finishedNow ? 1 : 0, speed),
    studyPlan: finishedNow ? state.studyPlan.map((item) => (item.videoId === videoId ? { ...item, status: 'completed' } : item)) : state.studyPlan,
  };
}

export function toggleComplete(state: PlayerAppState, videoId: string, today: string): PlayerAppState {
  let completed = false;
  const next = patchVideo(state, videoId, (v) => {
    completed = !v.completed;
    return { ...v, completed };
  });
  return {
    ...next,
    dailyStats: completed ? recordDailyPlaylistActivity(state.dailyStats, today, ownerOf(state, videoId), 0, 1, 1) : state.dailyStats,
    studyPlan: state.studyPlan.map((item) => (item.videoId === videoId ? { ...item, status: completed ? 'completed' : 'scheduled' } : item)),
  };
}

export const addReplay = (state: PlayerAppState, videoId: string, time: number, duration: number): PlayerAppState =>
  patchVideo(state, videoId, (v) => ({ ...v, heatmapBuckets: bumpHeatmapBucket(v.heatmapBuckets, time, duration, 2) }));

/** Only the open lecture has an address for its file. All others are opened when they are needed. */
export function setOpenFile(
  state: PlayerAppState,
  videoId: string | null,
  file: { url: string; size?: number; hasHandle?: boolean } | null
): PlayerAppState {
  return changeAllVideos(state, (v) => {
    if (v.sourceType !== 'local') return v;
    if (v.id !== videoId) return v.src ? { ...v, src: '' } : v;
    if (!file) return changed(v, { src: '', isEphemeral: true });
    return changed(v, {
      src: file.url,
      isEphemeral: false,
      fileSize: file.size ?? v.fileSize,
      hasFileHandle: file.hasHandle ?? v.hasFileHandle,
    });
  });
}

export function deletePlaylist(state: PlayerAppState, playlistId: string): PlayerAppState {
  const playlists = state.playlists.filter((pl) => pl.id !== playlistId);
  const wasOpen = state.activePlaylistId === playlistId;
  const other = <T extends { playlistId: string }>(list: T[]) => list.filter((item) => item.playlistId !== playlistId);
  return {
    ...state,
    playlists,
    activePlaylistId: wasOpen ? (playlists[0]?.id ?? '') : state.activePlaylistId,
    activeVideoId: wasOpen ? (playlists[0]?.videos[0]?.id ?? '') : state.activeVideoId,
    bookmarks: other(state.bookmarks),
    pdfQueue: other(state.pdfQueue),
    flashcards: other(state.flashcards),
    studyPlan: other(state.studyPlan),
  };
}

export interface CourseChapter {
  name: string;
  done: number;
  all: number;
}

const FOLDER_NAMES: Record<string, string> = { 'Local Imports': 'Single files', Videos: 'Links' };

/**
 * The folders of a course are its chapters. They are found by their first lecture. A playlist has none when all lectures come from
 * one folder, or when the student has mixed them.
 */
export function chaptersOf(videos: VideoItem[]): Map<string, CourseChapter> {
  const chapters = new Map<string, CourseChapter>();
  const seen = new Set<string>();
  let now: CourseChapter | undefined;
  let folder: string | null = null;
  for (const video of videos) {
    const place = video.folder || 'Videos';
    if (place !== folder || !now) {
      if (seen.has(place)) return new Map();
      folder = place;
      seen.add(folder);
      now = { name: FOLDER_NAMES[folder] ?? folder.split(/\s*\/\s*/).join(' › '), done: 0, all: 0 };
      chapters.set(video.id, now);
    }
    now.all++;
    if (video.completed) now.done++;
  }
  return chapters.size > 1 ? chapters : new Map();
}

import { PlayerAppState, VideoItem } from '../types/player';
import { loadRemovedMediaIds, saveRemovedMediaIds } from './idbStore';
import { deleteVideoAssets } from './mediaVault';

/** The student can bring a removed lecture back during this time. */
export const UNDO_MS = 10_000;

interface Placed<T> {
  at: number;
  item: T;
}

/** Everything that left the library together with one lecture. Kept in memory only. */
export interface RemovedLecture {
  playlistId: string;
  video: VideoItem;
  index: number;
  previousId: string | null;
  /** The lecture that took over "open" and "last opened", when the removed lecture had that role. */
  openedInstead: string | null;
  lastInstead: string | null;
  bookmarks: Placed<PlayerAppState['bookmarks'][number]>[];
  pdfQueue: Placed<PlayerAppState['pdfQueue'][number]>[];
  flashcards: Placed<PlayerAppState['flashcards'][number]>[];
  studyPlan: Placed<PlayerAppState['studyPlan'][number]>[];
}

function takeOut<T extends { videoId: string }>(list: T[], videoId: string): Placed<T>[] {
  return list.flatMap((item, at) => (item.videoId === videoId ? [{ at, item }] : []));
}

function without<T extends { videoId: string }>(list: T[], videoId: string): T[] {
  return list.some((x) => x.videoId === videoId) ? list.filter((x) => x.videoId !== videoId) : list;
}

function putBack<T>(list: T[], taken: Placed<T>[]): T[] {
  if (taken.length === 0) return list;
  const out = [...list];
  taken.forEach(({ at, item }) => out.splice(Math.min(at, out.length), 0, item));
  return out;
}

/** Takes one lecture out of the library. If it was open, the next lecture opens (or the previous one at the end). */
export function removeLecture(
  state: PlayerAppState,
  videoId: string
): { state: PlayerAppState; removed: RemovedLecture } | null {
  const playlist = state.playlists.find((pl) => pl.videos.some((v) => v.id === videoId));
  if (!playlist) return null;
  const index = playlist.videos.findIndex((v) => v.id === videoId);
  const videos = playlist.videos.filter((v) => v.id !== videoId);
  const neighbour = (videos[index] ?? videos[index - 1])?.id ?? '';
  const wasOpen = state.activeVideoId === videoId;
  const wasLast = playlist.lastVideoId === videoId;

  return {
    state: {
      ...state,
      playlists: state.playlists.map((pl) =>
        pl === playlist
          ? { ...pl, videos, lastVideoId: wasLast ? neighbour || undefined : pl.lastVideoId }
          : pl
      ),
      activeVideoId: wasOpen ? neighbour : state.activeVideoId,
      bookmarks: without(state.bookmarks, videoId),
      pdfQueue: without(state.pdfQueue, videoId),
      flashcards: without(state.flashcards, videoId),
      studyPlan: without(state.studyPlan, videoId),
    },
    removed: {
      playlistId: playlist.id,
      video: playlist.videos[index],
      index,
      previousId: playlist.videos[index - 1]?.id ?? null,
      openedInstead: wasOpen ? neighbour : null,
      lastInstead: wasLast ? neighbour : null,
      bookmarks: takeOut(state.bookmarks, videoId),
      pdfQueue: takeOut(state.pdfQueue, videoId),
      flashcards: takeOut(state.flashcards, videoId),
      studyPlan: takeOut(state.studyPlan, videoId),
    },
  };
}

/** Puts the lecture back. Everything that changed in the meantime stays as it is. */
export function restoreLecture(state: PlayerAppState, removed: RemovedLecture): PlayerAppState {
  const { playlistId, video, previousId, openedInstead, lastInstead } = removed;
  const playlist = state.playlists.find((pl) => pl.id === playlistId);
  if (!playlist || playlist.videos.some((v) => v.id === video.id)) return state;

  // The order may have changed: go behind the same lecture as before, if it is still there
  const previousAt = playlist.videos.findIndex((v) => v.id === previousId);
  const at =
    previousId === null
      ? 0
      : previousAt >= 0
        ? previousAt + 1
        : Math.min(removed.index, playlist.videos.length);
  const videos = [...playlist.videos];
  videos.splice(at, 0, video);

  const reopen = openedInstead !== null && state.activeVideoId === openedInstead;
  const lastAgain = lastInstead !== null && (playlist.lastVideoId ?? '') === lastInstead;

  return {
    ...state,
    playlists: state.playlists.map((pl) =>
      pl === playlist ? { ...pl, videos, lastVideoId: lastAgain ? video.id : pl.lastVideoId } : pl
    ),
    activeVideoId: reopen ? video.id : state.activeVideoId,
    bookmarks: putBack(state.bookmarks, removed.bookmarks),
    pdfQueue: putBack(state.pdfQueue, removed.pdfQueue),
    flashcards: putBack(state.flashcards, removed.flashcards),
    studyPlan: putBack(state.studyPlan, removed.studyPlan),
  };
}

// ---------------------------------------------------------------------------
// Video copies of removed lectures. A copy is deleted only after the undo time.
// The IDs are also on the disk, so that the next start can finish the work when
// the app was closed during the undo time.
// ---------------------------------------------------------------------------

const removedMedia = new Set<string>();
let listLoaded: Promise<void> | null = null;

function loadList(): Promise<void> {
  listLoaded ??= loadRemovedMediaIds().then((ids) => ids.forEach((id) => removedMedia.add(id)));
  return listLoaded;
}

export async function markMediaRemoved(videoId: string): Promise<void> {
  await loadList();
  removedMedia.add(videoId);
  await saveRemovedMediaIds([...removedMedia]);
}

export async function unmarkMediaRemoved(videoId: string): Promise<void> {
  await loadList();
  removedMedia.delete(videoId);
  await saveRemovedMediaIds([...removedMedia]);
}

export function lectureIds(state: PlayerAppState | null): string[] {
  return state ? state.playlists.flatMap((pl) => pl.videos.map((v) => v.id)) : [];
}

/**
 * Deletes the video copies of removed lectures.
 * A lecture of the current library never loses its copy. IDs in `keep` wait for the next call.
 */
export async function cleanRemovedMedia(state: PlayerAppState, keep: string[] = []): Promise<void> {
  await loadList();
  if (removedMedia.size === 0) return;
  const wait = new Set(keep);
  lectureIds(state).forEach((id) => removedMedia.delete(id));
  const gone = [...removedMedia].filter((id) => !wait.has(id));
  await deleteVideoAssets(gone);
  gone.forEach((id) => removedMedia.delete(id));
  await saveRemovedMediaIds([...removedMedia]);
}

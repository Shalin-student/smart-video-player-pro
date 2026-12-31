import { getDirectoryHandles, readFolders } from '../lib/fsHandles';
import {
  acquireVideoObjectUrl,
  checkLocalVideoAvailabilitySilently,
  registerSessionVideoFile,
  releaseUnusedVideoObjectUrls,
  saveFileHandlesBatch,
} from '../lib/mediaVault';
import { normalizeFolder, normalizeTitle, planFolderRelink, RelinkPair } from '../lib/relink';
import { PlayerAppState, SubtitleTrack } from '../types/player';
import { stripExtension } from '../utils/format';
import { changeAllVideos } from './lectures';

/** Same key as in `FolderRead.subtitles`: folder and name without the ending. */
export const captionKey = (folder: string | null | undefined, fileName: string) =>
  `${normalizeFolder(folder ?? '')}::${normalizeTitle(stripExtension(fileName))}`;

/** Remembers where the files are. The videos themselves are never copied into the browser. */
export async function keepHandles(pairs: RelinkPair[]): Promise<void> {
  const handles: { videoId: string; handle: FileSystemFileHandle }[] = [];
  for (const { videoId, found } of pairs) {
    registerSessionVideoFile(videoId, found.file);
    if (found.handle) handles.push({ videoId, handle: found.handle });
  }
  if (handles.length > 0) await saveFileHandlesBatch(handles);
}

interface FoundLecture {
  fileSize?: number;
  hasFileHandle: boolean;
  hasVaultBlob: boolean;
  captions?: SubtitleTrack[];
}

/**
 * At the start: connects lectures again whose folder or file may still be read without asking.
 * Returns the change for the library, or null when nothing was found.
 */
export async function findSavedFiles(state: PlayerAppState, isAlive: () => boolean): Promise<((state: PlayerAppState) => PlayerAppState) | null> {
  const found = new Map<string, FoundLecture>();
  for (const playlist of state.playlists) {
    const missing = playlist.videos.filter((v) => v.sourceType === 'local' && v.isEphemeral);
    if (missing.length === 0) continue;
    if (playlist.hasPersistentFolder) {
      const read = await readFolders(await getDirectoryHandles(playlist.id), false);
      if (!isAlive()) return null;
      const { links } = planFolderRelink(playlist.videos, read.files);
      await keepHandles(links);
      if (!isAlive()) return null;
      for (const { videoId, found: file } of links)
        found.set(videoId, {
          fileSize: file.file.size,
          hasFileHandle: Boolean(file.handle),
          hasVaultBlob: false,
          captions: read.subtitles.get(captionKey(file.folder, file.file.name)),
        });
    }
    for (const video of missing) {
      if (found.has(video.id)) continue;
      const file = await checkLocalVideoAvailabilitySilently(video.id);
      if (!isAlive()) return null;
      if (file.available) found.set(video.id, { fileSize: file.fileSize, hasFileHandle: file.hasFileHandle, hasVaultBlob: file.hasVaultBlob });
    }
  }
  if (found.size === 0) return null;

  // Only the open lecture gets an address for its file
  const openId = state.activeVideoId;
  const opened = found.has(openId) ? await acquireVideoObjectUrl(openId) : null;
  if (!isAlive()) return null;
  releaseUnusedVideoObjectUrls(opened ? [openId] : []);
  return (current) =>
    changeAllVideos(current, (v) => {
      const file = found.get(v.id);
      if (!file) return v;
      const captions = v.subtitleTracks.length === 0 && file.captions?.length ? file.captions : null;
      return {
        ...v,
        src: v.id === openId && opened ? opened.url : '',
        fileSize: file.fileSize ?? v.fileSize,
        isEphemeral: v.id === openId && !opened,
        hasFileHandle: file.hasFileHandle || Boolean(v.hasFileHandle),
        hasVaultBlob: file.hasVaultBlob,
        ...(captions ? { subtitleTracks: captions, activeSubtitleId: v.activeSubtitleId ?? captions[0].id } : {}),
      };
    });
}

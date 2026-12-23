import { SubtitleTrack, VideoItem } from '../types/player';
import {
  generateId,
  isSubtitleFile,
  isVideoFile,
  naturalCompare,
  sortLocalFilesSmart,
  stripExtension,
} from '../utils/format';
import { saveVideoBlob } from './mediaVault';
import { parseSubtitleText } from '../utils/subtitles';
import { FoundFile, normalizeFolder, normalizeTitle } from './relink';

const DB_NAME = 'smart-video-player-pro-fs';
const STORE_NAME = 'directoryHandles';

interface DirectoryHandleWithPermission extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  entries?: () => AsyncIterableIterator<[string, FileSystemHandle]>;
}

export function supportsFileSystemAccess(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

let cachedHandlesDb: Promise<IDBDatabase> | null = null;

function openHandlesDb(): Promise<IDBDatabase> {
  if (cachedHandlesDb) return cachedHandlesDb;
  cachedHandlesDb = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        cachedHandlesDb = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedHandlesDb = null;
      reject(req.error);
    };
  });
  return cachedHandlesDb;
}

export async function saveDirectoryHandle(playlistId: string, handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, playlistId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore IndexedDB errors in restricted contexts
  }
}

// The first folder keeps the old key (playlistId), so an older app version still finds it.
// More folders use `${playlistId}::folder:<n>`.
const extraKeys = (playlistId: string) =>
  IDBKeyRange.bound(`${playlistId}::folder:`, `${playlistId}::folder:\uffff`);
const MAX_FOLDERS_PER_PLAYLIST = 10;

export async function getDirectoryHandles(playlistId: string): Promise<DirectoryHandleWithPermission[]> {
  try {
    const db = await openHandlesDb();
    return await new Promise<DirectoryHandleWithPermission[]>((resolve, reject) => {
      const store = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME);
      const first = store.get(playlistId);
      const more = store.getAll(extraKeys(playlistId));
      more.onsuccess = () =>
        resolve([first.result, ...more.result].filter(Boolean) as DirectoryHandleWithPermission[]);
      more.onerror = () => reject(more.error);
    });
  } catch {
    return [];
  }
}

/** Remember one more folder. The same folder is never stored twice. */
export async function addDirectoryHandle(playlistId: string, handle: FileSystemDirectoryHandle): Promise<void> {
  const existing = await getDirectoryHandles(playlistId);
  for (const h of existing) {
    if (await h.isSameEntry(handle).catch(() => false)) return;
  }
  if (existing.length === 0) return saveDirectoryHandle(playlistId, handle);
  if (existing.length >= MAX_FOLDERS_PER_PLAYLIST) return;
  return saveDirectoryHandle(`${playlistId}::folder:${Date.now()}`, handle);
}

export async function deleteDirectoryHandle(playlistId: string): Promise<void> {
  try {
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(playlistId);
      tx.objectStore(STORE_NAME).delete(extraKeys(playlistId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function countStoredDirectoryHandles(): Promise<number> {
  try {
    const db = await openHandlesDb();
    return await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).count();
      req.onsuccess = () => resolve(req.result ?? 0);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return 0;
  }
}

export async function listDirectoryHandleIds(): Promise<Set<string>> {
  try {
    const db = await openHandlesDb();
    return await new Promise<Set<string>>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAllKeys();
      tx.oncomplete = () => resolve(new Set((req.result ?? []).map(String)));
      tx.onerror = () => resolve(new Set());
      tx.onabort = () => resolve(new Set());
    });
  } catch {
    return new Set();
  }
}

interface ScannedFileEntry {
  file: File;
  folder: string;
  relativePath: string;
}

async function walkDirectory(
  dirHandle: DirectoryHandleWithPermission,
  prefix = ''
): Promise<ScannedFileEntry[]> {
  const results: ScannedFileEntry[] = [];
  if (!dirHandle.entries) return results;

  for await (const [name, handle] of dirHandle.entries()) {
    const rel = prefix ? `${prefix}/${name}` : name;
    if (handle.kind === 'directory') {
      try {
        results.push(...(await walkDirectory(handle as DirectoryHandleWithPermission, rel)));
      } catch {
        // One unreadable subfolder must not stop the rest
      }
    } else if (handle.kind === 'file') {
      // Skip non-video/non-subtitle files before calling getFile() for fast directory scans
      if (!/\.(mp4|webm|ogv|ogg|mkv|mov|m4v|avi|3gp|srt|vtt)$/i.test(name)) continue;
      try {
        const file = await (handle as FileSystemFileHandle).getFile();
        results.push({
          file,
          folder: prefix || dirHandle.name || 'Local Course',
          relativePath: rel,
        });
      } catch {
        // Skip unreadable file
      }
    }
  }
  return results;
}

export async function scanDirectoryHandleToVideos(
  dirHandle: DirectoryHandleWithPermission,
  existingVideos: VideoItem[] = [],
  persistToVault = true
): Promise<VideoItem[]> {
  const entries = await walkDirectory(dirHandle);
  const rawVideoEntries = entries.filter((e) => isVideoFile(e.file));
  // Group by folder naturally, then apply smart numbering within each folder
  const sortedByFolder = [...rawVideoEntries].sort((a, b) => naturalCompare(a.folder, b.folder));
  const videoEntries = sortLocalFilesSmart(
    sortedByFolder.map((e) => ({ ...e, name: e.file.name }))
  );
  const subEntries = entries.filter((e) => isSubtitleFile(e.file));

  // Auto-match subtitle files by folder + normalized basename
  const subMap = new Map<string, SubtitleTrack[]>();
  for (const se of subEntries) {
    try {
      const text = await se.file.text();
      const cues = parseSubtitleText(text);
      if (cues.length > 0) {
        const key = `${se.folder.toLowerCase()}::${stripExtension(se.file.name).toLowerCase()}`;
        const list = subMap.get(key) ?? [];
        list.push({ id: generateId('sub'), label: se.file.name, lang: 'local', cues });
        subMap.set(key, list);
      }
    } catch {
      // Skip invalid subtitle
    }
  }

  // Match existing video metadata (watch position, completion, id) by relative path or title
  const existingByKey = new Map<string, VideoItem>();
  existingVideos.forEach((v) => {
    existingByKey.set(`${v.folder.toLowerCase()}::${v.title.toLowerCase()}`, v);
  });

  const now = new Date().toISOString();
  const outVideos = videoEntries.map((ve) => {
    const title = stripExtension(ve.file.name);
    const lookupKey = `${ve.folder.toLowerCase()}::${title.toLowerCase()}`;
    const prev = existingByKey.get(lookupKey);
    const matchedSubs = subMap.get(lookupKey) ?? [];
    const objectUrl = URL.createObjectURL(ve.file);

    if (prev) {
      const mergedSubs = prev.subtitleTracks.length > 0 ? prev.subtitleTracks : matchedSubs;
      return {
        video: {
          ...prev,
          src: objectUrl,
          isEphemeral: false,
          hasVaultBlob: true,
          fileSize: ve.file.size,
          subtitleTracks: mergedSubs,
          activeSubtitleId: prev.activeSubtitleId ?? mergedSubs[0]?.id,
        } as VideoItem,
        file: ve.file,
      };
    }

    return {
      video: {
        id: generateId('vid'),
        title,
        folder: ve.folder,
        sourceType: 'local' as const,
        src: objectUrl,
        duration: 0,
        lastPosition: 0,
        completed: false,
        watchTime: 0,
        subtitleTracks: matchedSubs,
        activeSubtitleId: matchedSubs[0]?.id,
        chapters: [],
        addedAt: now,
        fileSize: ve.file.size,
        isEphemeral: false,
        hasVaultBlob: true,
      } as VideoItem,
      file: ve.file,
    };
  });

  // Persist local video files in background into IndexedDB Media Vault so they never need re-linking!
  if (persistToVault) {
    Promise.resolve().then(async () => {
      for (const item of outVideos) {
        const ok = await saveVideoBlob(item.video.id, item.file, item.file.name);
        if (!ok) break; // Stop if browser quota reached; directory handle remains as fallback
      }
    });
  }

  return outVideos.map((x) => x.video);
}

export async function pickPersistentLocalFolder(): Promise<{
  handle: DirectoryHandleWithPermission;
  folderName: string;
  videos: VideoItem[];
} | null> {
  if (!supportsFileSystemAccess()) return null;
  try {
    const picker = (window as unknown as { showDirectoryPicker: () => Promise<DirectoryHandleWithPermission> }).showDirectoryPicker;
    const handle = await picker();
    const videos = await scanDirectoryHandleToVideos(handle);
    return {
      handle,
      folderName: handle.name || 'Local Course',
      videos,
    };
  } catch {
    return null;
  }
}

export async function rehydratePlaylistFromHandle(
  playlistId: string,
  existingVideos: VideoItem[]
): Promise<VideoItem[] | null> {
  const handle = (await getDirectoryHandles(playlistId))[0] ?? null;
  if (!handle) return null;
  try {
    const current = (await handle.queryPermission?.({ mode: 'read' })) ?? 'prompt';
    let granted = current === 'granted';
    if (!granted && handle.requestPermission) {
      const next = await handle.requestPermission({ mode: 'read' });
      granted = next === 'granted';
    }
    if (!granted) return null;
    return await scanDirectoryHandleToVideos(handle, existingVideos, true);
  } catch {
    return null;
  }
}

export interface FolderRead {
  files: FoundFile[];
  /** key: normalized folder + '::' + normalized title */
  subtitles: Map<string, SubtitleTrack[]>;
  /** Saved folders that still need one click for permission */
  locked: number;
  /** Saved folders that were moved, renamed or deleted, or that could not be read */
  gone: string[];
}

/** Reads folders. It creates no URLs, saves no videos and changes no playlist. */
export async function readFolders(handles: DirectoryHandleWithPermission[], ask: boolean): Promise<FolderRead> {
  const out: FolderRead = { files: [], subtitles: new Map(), locked: 0, gone: [] };
  let mayAsk = ask;
  for (const handle of handles) {
    try {
      let permission = (await handle.queryPermission?.({ mode: 'read' })) ?? 'granted';
      if (permission !== 'granted' && mayAsk) {
        mayAsk = false; // Chrome allows one question per click
        permission = (await handle.requestPermission?.({ mode: 'read' })) ?? 'denied';
      }
      if (permission !== 'granted') {
        out.locked += 1;
        continue;
      }
      for (const entry of await walkDirectory(handle)) {
        if (isVideoFile(entry.file)) out.files.push({ file: entry.file, folder: entry.folder });
        else if (isSubtitleFile(entry.file)) {
          try {
            const cues = parseSubtitleText(await entry.file.text());
            if (cues.length === 0) continue;
            const key = `${normalizeFolder(entry.folder)}::${normalizeTitle(stripExtension(entry.file.name))}`;
            const track = { id: generateId('sub'), label: entry.file.name, lang: 'local', cues };
            out.subtitles.set(key, [...(out.subtitles.get(key) ?? []), track]);
          } catch {
            // Skip invalid subtitle
          }
        }
      }
    } catch {
      out.gone.push(handle.name);
    }
  }
  return out;
}

/** Opens the folder window. Returns null when the student closes it. */
export async function chooseFolder(): Promise<DirectoryHandleWithPermission | null> {
  try {
    return await (
      window as unknown as { showDirectoryPicker: () => Promise<DirectoryHandleWithPermission> }
    ).showDirectoryPicker();
  } catch {
    return null;
  }
}

// Direct Handle-First Local Media Manager (File System Access Handles + On-Demand Object URLs)
// Default mode: Direct Folder Playback — stores ONLY lightweight directory/file handles in IndexedDB
// (0 bytes of duplicate video Blobs, File objects, or ArrayBuffers persisted in IndexedDB, Cache Storage, or OPFS).

export type LocalStorageMode = 'direct-handle';
export const DEFAULT_LOCAL_STORAGE_MODE: LocalStorageMode = 'direct-handle';

const MEDIA_DB_NAME = 'smart-video-player-pro-media';
const MEDIA_DB_VERSION = 1;
const BLOBS_STORE = 'blobs';
const FILE_HANDLES_STORE = 'fileHandles';

interface StoredBlobRecord {
  blob: Blob;
  name: string;
  size: number;
  type: string;
  savedAt: string;
}

interface FileHandleWithPermission extends FileSystemFileHandle {
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

let cachedMediaDb: Promise<IDBDatabase> | null = null;
let persistenceRequested = false;

// In-memory on-demand Object URL & volatile session-file registry (never persisted to disk/IndexedDB)
const activeVideoUrls = new Map<string, string>();
const sessionVideoFiles = new Map<string, File>();

export function registerSessionVideoFile(videoId: string, file: File): void {
  sessionVideoFiles.set(videoId, file);
}

export function getSessionVideoFile(videoId: string): File | undefined {
  return sessionVideoFiles.get(videoId);
}

export function unregisterSessionVideoFiles(videoIds: Iterable<string>): void {
  for (const id of videoIds) {
    sessionVideoFiles.delete(id);
  }
}

export function getActiveObjectUrlCount(): number {
  return activeVideoUrls.size;
}

export function getActiveObjectUrlForVideo(videoId: string): string | undefined {
  return activeVideoUrls.get(videoId);
}

export function revokeVideoObjectUrl(videoId: string): void {
  const existing = activeVideoUrls.get(videoId);
  if (!existing) return;
  activeVideoUrls.delete(videoId);
  try {
    URL.revokeObjectURL(existing);
  } catch {
    // ignore
  }
}

/**
 * Safely revokes all tracked video object URLs except those explicitly kept
 * (e.g. currently playing activeVideoId), preventing blob URL memory leaks across 250GB+ playlists.
 */
export function releaseUnusedVideoObjectUrls(keepVideoIds: Iterable<string>): number {
  const keep = new Set(keepVideoIds);
  let revoked = 0;
  for (const [vidId, url] of Array.from(activeVideoUrls.entries())) {
    if (!keep.has(vidId)) {
      activeVideoUrls.delete(vidId);
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
      revoked += 1;
    }
  }
  return revoked;
}

function trackVideoObjectUrl(videoId: string, blobOrFile: Blob): string {
  const existing = activeVideoUrls.get(videoId);
  if (existing) return existing;
  const url = URL.createObjectURL(blobOrFile);
  activeVideoUrls.set(videoId, url);
  return url;
}

export function supportsFilePicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker === 'function'
  );
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage) return false;
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
    }
    if (!persistenceRequested && typeof navigator.storage.persist === 'function') {
      persistenceRequested = true;
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore in restricted environments
  }
  return false;
}

function openMediaDb(): Promise<IDBDatabase> {
  if (cachedMediaDb) return cachedMediaDb;
  cachedMediaDb = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      cachedMediaDb = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(MEDIA_DB_NAME, MEDIA_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BLOBS_STORE)) {
        db.createObjectStore(BLOBS_STORE);
      }
      if (!db.objectStoreNames.contains(FILE_HANDLES_STORE)) {
        db.createObjectStore(FILE_HANDLES_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        cachedMediaDb = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedMediaDb = null;
      reject(req.error);
    };
  });
  return cachedMediaDb;
}

export async function saveVideoBlob(videoId: string, file: File | Blob, name?: string): Promise<boolean> {
  try {
    await requestPersistentStorage();
    // Guard against exceeding remaining browser quota
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      const usage = est.usage ?? 0;
      const quota = est.quota ?? 0;
      if (quota > 0 && usage + file.size + 40 * 1024 * 1024 > quota) {
        return false;
      }
    }
    const db = await openMediaDb();
    const record: StoredBlobRecord = {
      blob: file,
      name: name ?? (file instanceof File ? file.name : videoId),
      size: file.size,
      type: file.type || 'video/mp4',
      savedAt: new Date().toISOString(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOBS_STORE, 'readwrite');
      tx.objectStore(BLOBS_STORE).put(record, videoId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

export async function getVideoBlob(videoId: string): Promise<Blob | null> {
  try {
    const db = await openMediaDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(BLOBS_STORE, 'readonly');
      const req = tx.objectStore(BLOBS_STORE).get(videoId);
      req.onsuccess = () => {
        const res = req.result as StoredBlobRecord | Blob | undefined;
        if (!res) resolve(null);
        else if (res instanceof Blob) resolve(res);
        else resolve(res.blob ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteVideoBlob(videoId: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOBS_STORE, 'readwrite');
      tx.objectStore(BLOBS_STORE).delete(videoId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function deleteVideoAssets(videoIds: string[]): Promise<void> {
  if (videoIds.length === 0) return;
  videoIds.forEach((id) => revokeVideoObjectUrl(id));
  unregisterSessionVideoFiles(videoIds);
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([BLOBS_STORE, FILE_HANDLES_STORE], 'readwrite');
      const blobs = tx.objectStore(BLOBS_STORE);
      const handles = tx.objectStore(FILE_HANDLES_STORE);
      videoIds.forEach((id) => {
        blobs.delete(id);
        handles.delete(id);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function saveFileHandle(videoId: string, handle: FileSystemFileHandle): Promise<void> {
  try {
    void requestPersistentStorage();
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FILE_HANDLES_STORE, 'readwrite');
      tx.objectStore(FILE_HANDLES_STORE).put(handle, videoId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function saveFileHandlesBatch(
  entries: { videoId: string; handle: FileSystemFileHandle }[]
): Promise<boolean> {
  if (entries.length === 0) return true;
  try {
    void requestPersistentStorage();
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FILE_HANDLES_STORE, 'readwrite');
      const store = tx.objectStore(FILE_HANDLES_STORE);
      for (const { videoId, handle } of entries) {
        store.put(handle, videoId);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

export async function countStoredFileHandles(): Promise<number> {
  try {
    const db = await openMediaDb();
    return await new Promise<number>((resolve) => {
      const tx = db.transaction(FILE_HANDLES_STORE, 'readonly');
      const req = tx.objectStore(FILE_HANDLES_STORE).count();
      req.onsuccess = () => resolve(req.result ?? 0);
      req.onerror = () => resolve(0);
    });
  } catch {
    return 0;
  }
}

export async function getFileHandle(videoId: string): Promise<FileHandleWithPermission | null> {
  try {
    const db = await openMediaDb();
    return await new Promise<FileHandleWithPermission | null>((resolve, reject) => {
      const tx = db.transaction(FILE_HANDLES_STORE, 'readonly');
      const req = tx.objectStore(FILE_HANDLES_STORE).get(videoId);
      req.onsuccess = () => resolve((req.result as FileHandleWithPermission) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

/**
 * Checks whether a local video is silently readable right now (via granted FileSystemFileHandle
 * or pre-existing legacy cached blob) WITHOUT creating unnecessary object URLs for 100s of videos.
 */
export async function checkLocalVideoAvailabilitySilently(videoId: string): Promise<{
  available: boolean;
  hasFileHandle: boolean;
  hasVaultBlob: boolean;
  fileSize?: number;
}> {
  const handle = await getFileHandle(videoId);
  if (handle) {
    try {
      const perm = (await handle.queryPermission?.({ mode: 'read' })) ?? 'prompt';
      if (perm === 'granted') {
        // Verify underlying file is actually present on disk/external SSD!
        const file = await handle.getFile();
        return {
          available: true,
          hasFileHandle: true,
          hasVaultBlob: false,
          fileSize: file.size,
        };
      }
      sessionVideoFiles.delete(videoId);
    } catch {
      // File moved or external SSD disconnected -> clear any stale session File snapshot
      sessionVideoFiles.delete(videoId);
    }
  } else {
    // Non-Chromium <input type="file"> session-only fallback (when no FileSystemFileHandle exists)
    const sessionFile = sessionVideoFiles.get(videoId);
    if (sessionFile) {
      return {
        available: true,
        hasFileHandle: false,
        hasVaultBlob: false,
        fileSize: sessionFile.size,
      };
    }
  }

  // Legacy migration fallback: preserve readability of any pre-existing cached blob without deleting it automatically
  const legacyBlob = await getVideoBlob(videoId);
  if (legacyBlob && legacyBlob.size > 0) {
    return {
      available: true,
      hasFileHandle: Boolean(handle),
      hasVaultBlob: true,
      fileSize: legacyBlob.size,
    };
  }

  return {
    available: false,
    hasFileHandle: Boolean(handle),
    hasVaultBlob: false,
  };
}

/**
 * Loads a local video file strictly ON DEMAND via getFile() + URL.createObjectURL().
 * Never writes video bytes into IndexedDB, Cache Storage, or OPFS.
 */
export async function acquireVideoObjectUrl(videoId: string): Promise<{
  url: string;
  fileSize?: number;
  fromHandle: boolean;
  fromLegacyVault: boolean;
} | null> {
  const existingUrl = activeVideoUrls.get(videoId);
  if (existingUrl) {
    return { url: existingUrl, fromHandle: true, fromLegacyVault: false };
  }

  const handle = await getFileHandle(videoId);
  if (handle) {
    try {
      const perm = (await handle.queryPermission?.({ mode: 'read' })) ?? 'prompt';
      if (perm === 'granted') {
        const file = await handle.getFile();
        const url = trackVideoObjectUrl(videoId, file);
        return { url, fileSize: file.size, fromHandle: true, fromLegacyVault: false };
      }
      sessionVideoFiles.delete(videoId);
    } catch {
      // External SSD unplugged or file missing on disk -> clear any stale session File snapshot
      sessionVideoFiles.delete(videoId);
    }
  } else {
    // Non-Chromium <input type="file"> session-only fallback (when no FileSystemFileHandle exists)
    const sessionFile = sessionVideoFiles.get(videoId);
    if (sessionFile) {
      const url = trackVideoObjectUrl(videoId, sessionFile);
      return { url, fileSize: sessionFile.size, fromHandle: false, fromLegacyVault: false };
    }
  }

  // Legacy migration fallback (read-only; never writes new blobs)
  const legacyBlob = await getVideoBlob(videoId);
  if (legacyBlob && legacyBlob.size > 0) {
    const url = trackVideoObjectUrl(videoId, legacyBlob);
    return { url, fileSize: legacyBlob.size, fromHandle: false, fromLegacyVault: true };
  }

  return null;
}

// Silently rehydrate a single local video URL on demand from an already-permitted FileSystemFileHandle
// (or pre-existing legacy cached blob for seamless migration). Never writes duplicate blobs.
export async function rehydrateLocalVideoSilently(videoId: string): Promise<string | null> {
  const acquired = await acquireVideoObjectUrl(videoId);
  return acquired?.url ?? null;
}

// Rehydrate via user-gesture read-only permission prompt on a stored FileSystemFileHandle.
// NEVER calls saveVideoBlob — zero duplicate video copies in IndexedDB!
export async function rehydrateLocalVideoWithPermission(videoId: string): Promise<string | null> {
  const silent = await rehydrateLocalVideoSilently(videoId);
  if (silent) return silent;
  const handle = await getFileHandle(videoId);
  if (!handle) return null;
  try {
    const perm = (await handle.requestPermission?.({ mode: 'read' })) ?? 'denied';
    if (perm === 'granted') {
      const file = await handle.getFile();
      return trackVideoObjectUrl(videoId, file);
    }
  } catch {
    // External drive disconnected or file moved
  }
  return null;
}

export async function pickPersistentLocalFiles(): Promise<{ file: File; handle: FileSystemFileHandle }[] | null> {
  if (!supportsFilePicker()) return null;
  try {
    const picker = (
      window as unknown as {
        showOpenFilePicker: (opts: {
          multiple?: boolean;
          types?: { description: string; accept: Record<string, string[]> }[];
        }) => Promise<FileSystemFileHandle[]>;
      }
    ).showOpenFilePicker;
    const handles = await picker({
      multiple: true,
      types: [
        {
          description: 'Video Files',
          accept: {
            'video/*': ['.mp4', '.webm', '.mkv', '.mov', '.m4v', '.ogv', '.ogg', '.avi', '.3gp'],
          },
        },
      ],
    });
    const out: { file: File; handle: FileSystemFileHandle }[] = [];
    for (const handle of handles) {
      try {
        const file = await handle.getFile();
        out.push({ file, handle });
      } catch {
        // skip unreadable
      }
    }
    return out;
  } catch {
    return null;
  }
}

export async function getMediaVaultStats(): Promise<{ count: number; totalBytes: number; persistent: boolean }> {
  let persistent = false;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
      persistent = await navigator.storage.persisted();
    }
  } catch {
    // ignore
  }
  try {
    const db = await openMediaDb();
    return await new Promise<{ count: number; totalBytes: number; persistent: boolean }>((resolve) => {
      const tx = db.transaction(BLOBS_STORE, 'readonly');
      const store = tx.objectStore(BLOBS_STORE);
      let count = 0;
      let totalBytes = 0;
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          count += 1;
          const val = cursor.value as StoredBlobRecord | Blob;
          totalBytes += val instanceof Blob ? val.size : val?.size ?? val?.blob?.size ?? 0;
          cursor.continue();
        } else {
          resolve({ count, totalBytes, persistent });
        }
      };
      cursorReq.onerror = () => resolve({ count: 0, totalBytes: 0, persistent });
    });
  } catch {
    return { count: 0, totalBytes: 0, persistent };
  }
}

export async function listStoredMediaIds(): Promise<{
  blobIds: Set<string>;
  fileHandleIds: Set<string>;
}> {
  try {
    const db = await openMediaDb();
    return await new Promise<{ blobIds: Set<string>; fileHandleIds: Set<string> }>((resolve) => {
      const tx = db.transaction([BLOBS_STORE, FILE_HANDLES_STORE], 'readonly');
      const blobReq = tx.objectStore(BLOBS_STORE).getAllKeys();
      const handleReq = tx.objectStore(FILE_HANDLES_STORE).getAllKeys();
      tx.oncomplete = () => {
        resolve({
          blobIds: new Set((blobReq.result ?? []).map(String)),
          fileHandleIds: new Set((handleReq.result ?? []).map(String)),
        });
      };
      tx.onerror = () => resolve({ blobIds: new Set(), fileHandleIds: new Set() });
      tx.onabort = () => resolve({ blobIds: new Set(), fileHandleIds: new Set() });
    });
  } catch {
    return { blobIds: new Set(), fileHandleIds: new Set() };
  }
}

/**
 * Safe legacy cache cleanup action (Requirement 12):
 * Deletes ONLY duplicate cached video blobs from BLOBS_STORE while strictly preserving
 * all FileSystemFileHandles in FILE_HANDLES_STORE, directory handles, playlists, and study progress.
 */
export async function clearCachedVideoBlobsOnly(): Promise<{ clearedCount: number; freedBytes: number }> {
  const before = await getMediaVaultStats();
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOBS_STORE, 'readwrite');
      tx.objectStore(BLOBS_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return { clearedCount: before.count, freedBytes: before.totalBytes };
  } catch {
    return { clearedCount: 0, freedBytes: 0 };
  }
}

export async function clearMediaVault(): Promise<void> {
  releaseUnusedVideoObjectUrls([]);
  sessionVideoFiles.clear();
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([BLOBS_STORE, FILE_HANDLES_STORE], 'readwrite');
      tx.objectStore(BLOBS_STORE).clear();
      tx.objectStore(FILE_HANDLES_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

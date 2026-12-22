// Persistent Local Media Vault (IndexedDB Blob Store + FileSystemFileHandle Fallback + Persistent Storage)
// Ensures uploaded local videos & folders stay playable across reloads and days of inactivity without re-uploading.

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

// Silently rehydrate a local video URL from IndexedDB blob vault first (zero prompts!),
// or from an already-permitted FileSystemFileHandle.
export async function rehydrateLocalVideoSilently(videoId: string): Promise<string | null> {
  const blob = await getVideoBlob(videoId);
  if (blob && blob.size > 0) {
    return URL.createObjectURL(blob);
  }
  const handle = await getFileHandle(videoId);
  if (handle) {
    try {
      const perm = (await handle.queryPermission?.({ mode: 'read' })) ?? 'prompt';
      if (perm === 'granted') {
        const file = await handle.getFile();
        return URL.createObjectURL(file);
      }
    } catch {
      // ignore
    }
  }
  return null;
}

// Rehydrate via user-gesture permission prompt if the file was stored as a FileSystemFileHandle
export async function rehydrateLocalVideoWithPermission(videoId: string): Promise<string | null> {
  const silent = await rehydrateLocalVideoSilently(videoId);
  if (silent) return silent;
  const handle = await getFileHandle(videoId);
  if (!handle) return null;
  try {
    const perm = (await handle.requestPermission?.({ mode: 'read' })) ?? 'denied';
    if (perm === 'granted') {
      const file = await handle.getFile();
      // Opportunistically cache blob for future instant zero-prompt playback
      saveVideoBlob(videoId, file).catch(() => {});
      return URL.createObjectURL(file);
    }
  } catch {
    // ignore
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

export async function clearMediaVault(): Promise<void> {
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

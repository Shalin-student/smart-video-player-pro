import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatBytes } from '../utils/format';

const mockHandleRegistry = new Map<string, unknown>();
let mockHandleSeq = 0;

function registerMockHandle<T extends object>(handle: T): T {
  const id = `mock-handle-${++mockHandleSeq}`;
  Object.defineProperty(handle, '__mockHandleId', {
    value: id,
    enumerable: false,
    configurable: true,
  });
  mockHandleRegistry.set(id, handle);
  return handle;
}

function encodeForIdb(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(encodeForIdb);
  if (val && typeof val === 'object' && '__mockHandleId' in val) {
    return { __mockHandleId: (val as { __mockHandleId: string }).__mockHandleId };
  }
  return val;
}

function decodeFromIdb(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(decodeFromIdb);
  if (val && typeof val === 'object' && '__mockHandleId' in val) {
    const id = (val as { __mockHandleId: string }).__mockHandleId;
    return mockHandleRegistry.get(id) ?? val;
  }
  return val;
}

function wrapIdbRequest<T extends IDBRequest>(req: T): T {
  const proto = Object.getPrototypeOf(req);
  const desc = Object.getOwnPropertyDescriptor(proto, 'result');
  if (desc?.get) {
    Object.defineProperty(req, 'result', {
      configurable: true,
      get() {
        return decodeFromIdb(desc.get!.call(this));
      },
      ...(desc.set
        ? {
            set(v: unknown) {
              desc.set!.call(this, v);
            },
          }
        : {}),
    });
  }
  return req;
}

interface MockFileEntry {
  name: string;
  sizeBytes: number;
  folder?: string;
  permission?: 'granted' | 'prompt' | 'denied';
  disconnected?: boolean;
  subtitleText?: string;
}

function makeMockFileHandle(entry: MockFileEntry) {
  let perm: 'granted' | 'prompt' | 'denied' = entry.permission ?? 'granted';
  let disconnected = Boolean(entry.disconnected);

  // Lightweight File metadata mock representing multi-GB files without allocating GBs in RAM
  const makeMetadataOnlyFile = (): File => {
    const f = new File([entry.subtitleText ?? 'hdr'], entry.name, {
      type: entry.subtitleText ? 'text/vtt' : 'video/mp4',
      lastModified: 1735000000000,
    });
    if (!entry.subtitleText) {
      Object.defineProperty(f, 'size', { value: entry.sizeBytes, configurable: true });
    }
    return f;
  };

  const handle = {
    kind: 'file' as const,
    name: entry.name,
    setPermission(next: 'granted' | 'prompt' | 'denied') {
      perm = next;
    },
    setDisconnected(next: boolean) {
      disconnected = next;
    },
    queryPermission: vi.fn(async (_opts?: { mode?: 'read' | 'readwrite' }) => perm),
    requestPermission: vi.fn(async (_opts?: { mode?: 'read' | 'readwrite' }) => {
      if (perm === 'prompt') perm = 'granted';
      return perm;
    }),
    getFile: vi.fn(async () => {
      if (disconnected) {
        const err = new Error('The requested file could not be read (external drive disconnected).');
        err.name = 'NotReadableError';
        throw err;
      }
      if (perm !== 'granted') {
        const err = new Error('Permission not granted');
        err.name = 'NotAllowedError';
        throw err;
      }
      return makeMetadataOnlyFile();
    }),
  };

  return registerMockHandle(handle);
}

function makeMockDirectoryHandle(
  dirName: string,
  entries: MockFileEntry[],
  initialPerm: 'granted' | 'prompt' | 'denied' = 'granted'
) {
  let perm = initialPerm;
  let disconnected = false;
  const childHandles = entries.map((e) => ({ entry: e, handle: makeMockFileHandle(e) }));

  // Group into optional subfolders if entry.folder is specified
  const dirHandle = {
    kind: 'directory' as const,
    name: dirName,
    childHandles,
    setPermission(next: 'granted' | 'prompt' | 'denied') {
      perm = next;
      childHandles.forEach((c) => c.handle.setPermission(next));
    },
    setDisconnected(next: boolean) {
      disconnected = next;
      childHandles.forEach((c) => c.handle.setDisconnected(next));
    },
    isSameEntry: vi.fn(async (other: unknown) => other === dirHandle),
    queryPermission: vi.fn(async (_opts?: { mode?: 'read' | 'readwrite' }) => perm),
    requestPermission: vi.fn(async (_opts?: { mode?: 'read' | 'readwrite' }) => {
      if (perm === 'prompt') {
        perm = 'granted';
        childHandles.forEach((c) => c.handle.setPermission('granted'));
      }
      return perm;
    }),
    async *entries(): AsyncIterableIterator<[string, unknown]> {
      if (disconnected) {
        const err = new Error('External SSD disconnected or folder missing');
        err.name = 'NotFoundError';
        throw err;
      }
      for (const c of childHandles) {
        yield [c.entry.name, c.handle];
      }
    },
  };

  return registerMockHandle(dirHandle);
}

describe('Direct Folder Playback (250 GB zero-duplication storage architecture)', () => {
  const createdUrls = new Set<string>();
  const revokedUrls = new Set<string>();
  let urlSeq = 0;

  beforeEach(() => {
    vi.resetModules();
    mockHandleRegistry.clear();
    mockHandleSeq = 0;

    const idb = new IDBFactory();
    vi.stubGlobal('indexedDB', idb);

    // Bridge fake-indexeddb structuredClone so mock FileSystemHandle instances
    // serialize cleanly just like native Chromium C++ FileSystemHandle objects.
    const storeProto = IDBObjectStore.prototype;
    const origPut = storeProto.put;
    const origGet = storeProto.get;
    const origGetAll = storeProto.getAll;

    vi.spyOn(storeProto, 'put').mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      const encoded = encodeForIdb(value);
      return key !== undefined ? origPut.call(this, encoded, key) : origPut.call(this, encoded);
    });
    vi.spyOn(storeProto, 'get').mockImplementation(function (this: IDBObjectStore, query: IDBValidKey | IDBKeyRange) {
      return wrapIdbRequest(origGet.call(this, query));
    });
    vi.spyOn(storeProto, 'getAll').mockImplementation(function (
      this: IDBObjectStore,
      query?: IDBValidKey | IDBKeyRange | null,
      count?: number
    ) {
      return wrapIdbRequest(origGetAll.call(this, query, count));
    });

    createdUrls.clear();
    revokedUrls.clear();
    urlSeq = 0;

    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      const u = `blob:http://localhost:5199/direct-${++urlSeq}`;
      createdUrls.add(u);
      return u;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u: string) => {
      revokedUrls.add(u);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. imports 250 GB of linked videos via read-only showDirectoryPicker with 0 B duplicated in IndexedDB and 1 active object URL', async () => {
    const ONE_GB = 1024 * 1024 * 1024;
    const entries: MockFileEntry[] = Array.from({ length: 250 }, (_, i) => ({
      name: `${String(i + 1).padStart(3, '0')} - SSC Lecture ${i + 1}.mp4`,
      sizeBytes: ONE_GB, // 250 * 1 GiB = 250 GiB total!
    }));
    const mockDir = makeMockDirectoryHandle('SSC_250GB_Master_Batch', entries, 'granted');
    const pickerSpy = vi.fn(async (_opts?: { mode?: string }) => mockDir);
    vi.stubGlobal('window', { showDirectoryPicker: pickerSpy });

    const fsHandles = await import('../lib/fsHandles');
    const vault = await import('../lib/mediaVault');

    expect(vault.DEFAULT_LOCAL_STORAGE_MODE).toBe('direct-handle');

    const picked = await fsHandles.pickPersistentLocalFolder();
    expect(picked).not.toBeNull();
    // Must request read-only directory access (Requirement 3)
    expect(pickerSpy).toHaveBeenCalledWith({ mode: 'read' });

    const videos = picked!.videos;
    expect(videos).toHaveLength(250);

    const totalLinkedBytes = videos.reduce((acc, v) => acc + (v.fileSize ?? 0), 0);
    expect(totalLinkedBytes).toBe(250 * ONE_GB);
    expect(formatBytes(totalLinkedBytes)).toBe('250 GB');

    // Verify ZERO duplicate video blobs stored in IndexedDB!
    const vaultStats = await vault.getMediaVaultStats();
    expect(vaultStats.count).toBe(0);
    expect(vaultStats.totalBytes).toBe(0);

    // All 250 lightweight file handles ARE stored in FILE_HANDLES_STORE
    expect(await vault.countStoredFileHandles()).toBe(250);
    expect(videos.every((v) => v.hasVaultBlob === false && v.hasFileHandle === true && v.isEphemeral === false)).toBe(
      true
    );

    // Strictly 1 object URL allocated on demand (for video #1), NOT 250 URLs!
    expect(videos[0].src).toMatch(/^blob:/);
    expect(videos.slice(1).every((v) => v.src === '')).toBe(true);
    expect(vault.getActiveObjectUrlCount()).toBe(1);
  });

  it('2. loads videos on demand via getFile/createObjectURL, revokes previous object URLs, and never grows IndexedDB cache', async () => {
    const entries: MockFileEntry[] = [
      { name: '01 - Algebra.mp4', sizeBytes: 2 * 1024 * 1024 * 1024 },
      { name: '02 - Geometry.mp4', sizeBytes: 3 * 1024 * 1024 * 1024 },
      { name: '03 - Trigonometry.mp4', sizeBytes: 2 * 1024 * 1024 * 1024 },
    ];
    const mockDir = makeMockDirectoryHandle('Quant_7GB', entries, 'granted');
    const fsHandles = await import('../lib/fsHandles');
    const vault = await import('../lib/mediaVault');

    const videos = await fsHandles.scanDirectoryHandleToVideos(
      mockDir as unknown as FileSystemDirectoryHandle
    );
    const url1 = videos[0].src;
    expect(url1).toMatch(/^blob:/);

    // Simulate switching playback to video #2 -> acquires URL #2 and revokes URL #1
    const acq2 = await vault.acquireVideoObjectUrl(videos[1].id);
    expect(acq2?.url).toMatch(/^blob:/);
    vault.releaseUnusedVideoObjectUrls([videos[1].id]);

    expect(revokedUrls.has(url1)).toBe(true);
    expect(vault.getActiveObjectUrlCount()).toBe(1);

    // Simulate switching to video #3 -> acquires URL #3 and revokes URL #2
    const acq3 = await vault.acquireVideoObjectUrl(videos[2].id);
    expect(acq3?.url).toMatch(/^blob:/);
    vault.releaseUnusedVideoObjectUrls([videos[2].id]);

    expect(revokedUrls.has(acq2!.url)).toBe(true);
    expect(vault.getActiveObjectUrlCount()).toBe(1);

    // Persistent video blob cache remains strictly 0 B!
    expect((await vault.getMediaVaultStats()).totalBytes).toBe(0);
  });

  it('3. handles Chrome restart permission states (silent queryPermission vs 1-click requestPermission) and unplugged external SSDs gracefully', async () => {
    const entries: MockFileEntry[] = [
      { name: '01 - Polity Lecture.mp4', sizeBytes: 1500_000_000 },
      { name: '01 - Polity Lecture.vtt', sizeBytes: 512, subtitleText: 'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nArticle 21' },
    ];
    const mockDir = makeMockDirectoryHandle('External_SSD_Polity', entries, 'granted');

    const fsHandles = await import('../lib/fsHandles');
    const vault = await import('../lib/mediaVault');
    const { planFolderRelink } = await import('../lib/relink');

    const videos = await fsHandles.scanDirectoryHandleToVideos(
      mockDir as unknown as FileSystemDirectoryHandle
    );
    await fsHandles.addDirectoryHandle('pl-ssd', mockDir as unknown as FileSystemDirectoryHandle);

    // Simulate full browser restart: volatile session files cleared, permission resets to 'prompt', progress & notes preserved
    vault.releaseUnusedVideoObjectUrls([]);
    vault.unregisterSessionVideoFiles(videos.map((v) => v.id));
    mockDir.setPermission('prompt');

    const reloadedVideo = {
      ...videos[0],
      src: '',
      isEphemeral: true,
      lastPosition: 1845,
      watchTime: 2100,
      completed: false,
      heatmapBuckets: [0, 2, 4, 1],
    };

    // Silent startup check (ask = false) sees locked = 1 without prompting or throwing
    const storedHandles = await fsHandles.getDirectoryHandles('pl-ssd');
    const silentRead = await fsHandles.readFolders(storedHandles, false);
    expect(silentRead.locked).toBe(1);
    expect(silentRead.files).toHaveLength(0);
    expect((await vault.checkLocalVideoAvailabilitySilently(reloadedVideo.id)).available).toBe(false);

    // User clicks 1-click "Reconnect Folder" (ask = true -> calls requestPermission({ mode: 'read' }))
    const userClickRead = await fsHandles.readFolders(storedHandles, true);
    expect(mockDir.requestPermission).toHaveBeenCalledWith({ mode: 'read' });
    expect(userClickRead.locked).toBe(0);
    expect(userClickRead.files).toHaveLength(1);

    const plan = planFolderRelink([reloadedVideo], userClickRead.files);
    expect(plan.links).toHaveLength(1);
    expect(plan.links[0].videoId).toBe(reloadedVideo.id);

    // Individual handle permission rehydration also writes 0 B to BLOBS_STORE
    const streamUrl = await vault.rehydrateLocalVideoWithPermission(reloadedVideo.id);
    expect(streamUrl).toMatch(/^blob:/);
    expect((await vault.getMediaVaultStats()).totalBytes).toBe(0);

    // Now simulate unplugging the external SSD mid-session!
    vault.releaseUnusedVideoObjectUrls([]);
    mockDir.setDisconnected(true);

    const ssdRead = await fsHandles.readFolders(storedHandles, false);
    expect(ssdRead.gone).toEqual(['External_SSD_Polity']);
    expect(await vault.acquireVideoObjectUrl(reloadedVideo.id)).toBeNull();

    // Plug external SSD back in -> immediately reconnects with progress (1845s) intact!
    mockDir.setDisconnected(false);
    const reconnectedUrl = await vault.acquireVideoObjectUrl(reloadedVideo.id);
    expect(reconnectedUrl?.url).toMatch(/^blob:/);
    expect(reloadedVideo.lastPosition).toBe(1845);
    expect(reloadedVideo.heatmapBuckets).toEqual([0, 2, 4, 1]);
  });

  it('4. preserves pre-existing legacy cached videos on migration and provides safe cleanup that keeps all handles intact', async () => {
    const entries: MockFileEntry[] = [{ name: '01 - Legacy Lesson.mp4', sizeBytes: 50_000_000 }];
    const mockDir = makeMockDirectoryHandle('Legacy_Course', entries, 'granted');

    const fsHandles = await import('../lib/fsHandles');
    const vault = await import('../lib/mediaVault');

    const videos = await fsHandles.scanDirectoryHandleToVideos(
      mockDir as unknown as FileSystemDirectoryHandle
    );
    await fsHandles.addDirectoryHandle('pl-legacy', mockDir as unknown as FileSystemDirectoryHandle);

    // Simulate a legacy cached blob from an earlier app version
    await vault.saveVideoBlob('vid-old-cached', new Blob([new Uint8Array(4096)]), 'old.mp4');
    expect((await vault.getMediaVaultStats()).count).toBe(1);
    expect((await vault.getMediaVaultStats()).totalBytes).toBe(4096);

    // Legacy cached video is NOT auto-deleted and remains playable
    const legacyCheck = await vault.checkLocalVideoAvailabilitySilently('vid-old-cached');
    expect(legacyCheck.available).toBe(true);
    expect(legacyCheck.hasVaultBlob).toBe(true);

    // User triggers separate safe cleanup action (Requirement 12): clears ONLY BLOBS_STORE!
    const cleanup = await vault.clearCachedVideoBlobsOnly();
    expect(cleanup.clearedCount).toBe(1);
    expect(cleanup.freedBytes).toBe(4096);
    expect((await vault.getMediaVaultStats()).count).toBe(0);
    expect((await vault.getMediaVaultStats()).totalBytes).toBe(0);

    // File handles AND directory handles remain 100% intact and playable!
    expect(await vault.countStoredFileHandles()).toBe(1);
    expect(await fsHandles.countStoredDirectoryHandles()).toBe(1);
    vault.releaseUnusedVideoObjectUrls([]);
    vault.unregisterSessionVideoFiles([videos[0].id]);
    const stillPlayable = await vault.acquireVideoObjectUrl(videos[0].id);
    expect(stillPlayable?.url).toMatch(/^blob:/);
  });
});

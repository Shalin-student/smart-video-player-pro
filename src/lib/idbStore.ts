import { PlayerAppState } from '../types/player';
import { addImagesFromFullCopy, applyLiveProgress, LiveProgress } from './liveProgress';
import { readLocalEpoch, sanitizeAppState } from './storage';

const IDB_NAME = 'smart-video-player-pro-state';
const IDB_VERSION = 2;
const STATE_STORE = 'snapshots';
const WAVEFORM_STORE = 'waveforms';
const STATE_KEY = 'app-state-v2';
const META_KEY = 'restore-meta';
const SAFETY_PREFIX = 'safety-copy:';
const LIVE_KEY = 'live-progress';
const REMOVED_MEDIA_KEY = 'removed-media';
export const MAX_SAFETY_COPIES = 3;

export type PersistedState = PlayerAppState & { restoreEpoch?: number; savedAt?: number };
export type SaveResult = 'saved' | 'stale' | 'failed';

export interface RestoreJournal {
  status: 'awaiting-verification' | 'verified' | 'rolled-back' | 'unverified';
  kind: 'restore' | 'undo';
  epoch: number;
  startedAt: string;
  expectedFingerprint: string;
  safetyKey: string | null;
}

export interface RestoreMeta {
  epoch: number;
  journal: RestoreJournal | null;
}

export interface SafetyCopy {
  epoch: number;
  savedAt: string;
  reason: 'restore' | 'crash-reset';
  state: PlayerAppState;
}

export interface ReplaceRequest {
  next: PlayerAppState;
  sessionEpoch: number;
  safetyCopy: Omit<SafetyCopy, 'epoch'> | null;
  journal: Omit<RestoreJournal, 'epoch' | 'safetyKey'> | null;
  consumeSafetyKey?: string; // used by Undo
}

export type ReplaceResult =
  | { ok: true; epoch: number }
  | { ok: false; reason: 'stale' | 'storage-full' | 'failed' };

export type LoadResult =
  | { status: 'ok'; state: Partial<PersistedState>; meta: RestoreMeta | null; live?: LiveProgress | null }
  | { status: 'empty'; meta: RestoreMeta | null }
  | { status: 'unavailable' } // this browser has no IndexedDB: behave as today
  | { status: 'error' }; // IndexedDB exists but could not be read: never overwrite it blindly

let cachedDbPromise: Promise<IDBDatabase> | null = null;
let cachedIdbFactory: IDBFactory | null = null;

function openStateDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    cachedDbPromise = null;
    cachedIdbFactory = null;
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (cachedDbPromise && cachedIdbFactory === indexedDB) return cachedDbPromise;
  cachedIdbFactory = indexedDB;
  cachedDbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STATE_STORE)) {
        db.createObjectStore(STATE_STORE);
      }
      if (!db.objectStoreNames.contains(WAVEFORM_STORE)) {
        db.createObjectStore(WAVEFORM_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        cachedDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error);
    };
  });
  return cachedDbPromise;
}

// A full disk fires ONLY `abort` (no `error` event), so every write must listen for it.
function settled(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError'));
  });
}

export function saveStateToIndexedDb(
  state: PlayerAppState,
  sessionEpoch: number,
  options: { unloading?: boolean; savedAt?: number } = {}
): Promise<SaveResult> {
  const record: PersistedState = { ...state, restoreEpoch: sessionEpoch, savedAt: options.savedAt };
  return guardedWrite(sessionEpoch, options.unloading ?? false, 'relaxed', (store) => {
    store.put(record, STATE_KEY); // issue the write first: a closing page may never receive a read result
    store.delete(LIVE_KEY); // the full copy already contains it
  });
}

/** Very small and written to the disk at once ('strict'), so a power cut costs only seconds. */
export function saveLiveProgress(live: LiveProgress): Promise<SaveResult> {
  return guardedWrite(live.epoch, false, 'strict', (store) => {
    store.put(live, LIVE_KEY);
  });
}

/** IDs of removed lectures whose video copy must still be deleted. */
export async function loadRemovedMediaIds(): Promise<string[]> {
  try {
    const db = await openStateDb();
    const tx = db.transaction(STATE_STORE, 'readonly');
    const req = tx.objectStore(STATE_STORE).get(REMOVED_MEDIA_KEY);
    await settled(tx);
    const ids: unknown = req.result;
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveRemovedMediaIds(ids: string[]): Promise<void> {
  try {
    const db = await openStateDb();
    const tx = db.transaction(STATE_STORE, 'readwrite', { durability: 'strict' });
    const done = settled(tx);
    if (ids.length > 0) tx.objectStore(STATE_STORE).put(ids, REMOVED_MEDIA_KEY);
    else tx.objectStore(STATE_STORE).delete(REMOVED_MEDIA_KEY);
    await done;
  } catch {
    // storage is full or blocked: the list still works until the tab is closed
  }
}

async function guardedWrite(
  sessionEpoch: number,
  unloading: boolean,
  durability: IDBTransactionDurability,
  write: (store: IDBObjectStore) => void
): Promise<SaveResult> {
  if (readLocalEpoch() > sessionEpoch) return 'stale';
  let stale = false;
  try {
    const db = await openStateDb();
    const tx = db.transaction(STATE_STORE, 'readwrite', { durability });
    const done = settled(tx);
    const store = tx.objectStore(STATE_STORE);
    write(store);
    if (unloading) {
      tx.commit?.();
    } else {
      const metaReq = store.get(META_KEY);
      metaReq.onsuccess = () => {
        const storedEpoch = (metaReq.result as RestoreMeta | undefined)?.epoch ?? 0;
        if (storedEpoch > sessionEpoch) {
          stale = true;
          tx.abort(); // undoes the write above
        }
      };
    }
    await done;
    return 'saved';
  } catch {
    return stale ? 'stale' : 'failed';
  }
}

export async function replaceStateAtomically(req: ReplaceRequest): Promise<ReplaceResult> {
  let epoch = 0;
  let stale = false;
  try {
    const db = await openStateDb();
    const tx = db.transaction(STATE_STORE, 'readwrite', { durability: 'strict' });
    const done = settled(tx);
    const store = tx.objectStore(STATE_STORE);
    const metaReq = store.get(META_KEY);
    metaReq.onsuccess = () => {
      const storedEpoch = (metaReq.result as RestoreMeta | undefined)?.epoch ?? 0;
      if (storedEpoch > req.sessionEpoch) {
        stale = true;
        tx.abort();
        return;
      }
      epoch = Math.max(Date.now(), storedEpoch + 1, req.sessionEpoch + 1);
      const safetyKey = req.safetyCopy ? `${SAFETY_PREFIX}${epoch}` : null;
      if (req.safetyCopy && safetyKey) store.put({ ...req.safetyCopy, epoch }, safetyKey);
      if (req.consumeSafetyKey) store.delete(req.consumeSafetyKey);
      store.put({ ...req.next, restoreEpoch: epoch, savedAt: epoch } satisfies PersistedState, STATE_KEY);
      store.delete(LIVE_KEY);
      const meta: RestoreMeta = { epoch, journal: req.journal ? { ...req.journal, epoch, safetyKey } : null };
      store.put(meta, META_KEY);
      const keysReq = store.getAllKeys(IDBKeyRange.bound(SAFETY_PREFIX, `${SAFETY_PREFIX}\uffff`));
      keysReq.onsuccess = () => {
        keysReq.result.slice(0, -MAX_SAFETY_COPIES).forEach((key) => store.delete(key));
      };
    };
    await done;
    return { ok: true, epoch };
  } catch (err) {
    if (stale) return { ok: false, reason: 'stale' };
    const errName = (err as { name?: string } | null)?.name;
    const full = errName === 'QuotaExceededError';
    return { ok: false, reason: full ? 'storage-full' : 'failed' };
  }
}

export async function loadStateFromIndexedDb(): Promise<LoadResult> {
  if (typeof indexedDB === 'undefined') return { status: 'unavailable' };
  try {
    const db = await openStateDb();
    const tx = db.transaction(STATE_STORE, 'readonly');
    const done = settled(tx);
    const store = tx.objectStore(STATE_STORE);
    const stateReq = store.get(STATE_KEY); // both reads in ONE transaction, so they always belong together
    const metaReq = store.get(META_KEY);
    const liveReq = store.get(LIVE_KEY);
    await done;
    const meta = (metaReq.result as RestoreMeta | undefined) ?? null;
    const live = (liveReq.result as LiveProgress | undefined) ?? null;
    const state = stateReq.result as Partial<PersistedState> | undefined;
    return state
      ? { status: 'ok', state: applyLiveProgress(state, live), meta, live }
      : { status: 'empty', meta };
  } catch {
    return { status: 'error' };
  }
}

export async function setJournalStatus(
  epoch: number,
  status: RestoreJournal['status'] | 'dismissed'
): Promise<boolean> {
  try {
    const db = await openStateDb();
    const tx = db.transaction(STATE_STORE, 'readwrite');
    const done = settled(tx);
    const store = tx.objectStore(STATE_STORE);
    const metaReq = store.get(META_KEY);
    metaReq.onsuccess = () => {
      const meta = metaReq.result as RestoreMeta | undefined;
      if (!meta?.journal || meta.epoch !== epoch) return; // a newer restore owns the journal now
      const journal = status === 'dismissed' ? null : { ...meta.journal, status };
      store.put({ ...meta, journal } satisfies RestoreMeta, META_KEY);
    };
    await done;
    return true;
  } catch {
    return false;
  }
}

export async function loadLatestSafetyCopy(): Promise<{ key: string; copy: SafetyCopy } | null> {
  try {
    const db = await openStateDb();
    const tx = db.transaction(STATE_STORE, 'readonly');
    const done = settled(tx);
    const range = IDBKeyRange.bound(SAFETY_PREFIX, `${SAFETY_PREFIX}\uffff`);
    const cursorReq = tx.objectStore(STATE_STORE).openCursor(range, 'prev');
    let found: { key: string; copy: SafetyCopy } | null = null;
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) found = { key: String(cursor.key), copy: cursor.value as SafetyCopy };
    };
    await done;
    return found;
  } catch {
    return null;
  }
}

export async function loadSafetyCopyByKey(key: string): Promise<SafetyCopy | null> {
  try {
    const db = await openStateDb();
    const tx = db.transaction(STATE_STORE, 'readonly');
    const done = settled(tx);
    const req = tx.objectStore(STATE_STORE).get(key);
    await done;
    return (req.result as SafetyCopy | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function deleteAllSafetyCopies(): Promise<void> {
  try {
    const db = await openStateDb();
    const tx = db.transaction(STATE_STORE, 'readwrite');
    const done = settled(tx);
    tx.objectStore(STATE_STORE).delete(IDBKeyRange.bound(SAFETY_PREFIX, `${SAFETY_PREFIX}\uffff`));
    await done;
  } catch {
    // nothing else to clean
  }
}

// Pure start-up decision helpers (Section 6.4 steps 1-7 & 6.6) for direct unit testing without React.
export interface StartupSnapshotRead {
  localEpoch: number;
  mirrorEpoch: number;
  loaded: LoadResult;
}

export async function readStartupStorageInOrder(deps: {
  readLocalEpoch: () => number;
  readMirrorEpoch: () => number;
  loadStateFromIndexedDb: () => Promise<LoadResult>;
}): Promise<StartupSnapshotRead> {
  // Step 1: read localStorage BEFORE IndexedDB so a concurrent restore leaves this tab with the older epoch.
  const localEpoch = deps.readLocalEpoch();
  const mirrorEpoch = deps.readMirrorEpoch();
  // Step 2: read IndexedDB state + meta in one transaction.
  const loaded = await deps.loadStateFromIndexedDb();
  return { localEpoch, mirrorEpoch, loaded };
}

export interface StartupDecision {
  sessionEpoch: number;
  source: 'full' | 'mirror' | 'storage-error';
  /** When the loaded copy was saved. 0 = older version. */
  savedAt: number;
  targetState: PlayerAppState;
  needsVerification: boolean;
  journal: RestoreJournal | null;
}

export function resolveStartupDecision(input: {
  localEpoch: number;
  mirrorEpoch: number;
  mirrorSavedAt?: number;
  mirrorState: PlayerAppState;
  loaded: LoadResult;
  route?: { playlistId?: string; videoId?: string };
}): StartupDecision {
  const { localEpoch, mirrorEpoch, mirrorSavedAt = 0, mirrorState, loaded, route } = input;

  if (loaded.status === 'unavailable' || loaded.status === 'empty') {
    const metaEpoch = loaded.status === 'empty' ? loaded.meta?.epoch ?? 0 : 0;
    return {
      sessionEpoch: Math.max(localEpoch, metaEpoch),
      source: 'mirror',
      savedAt: mirrorSavedAt,
      targetState: mirrorState,
      needsVerification: false,
      journal: loaded.status === 'empty' ? loaded.meta?.journal ?? null : null,
    };
  }

  if (loaded.status === 'error') {
    return {
      sessionEpoch: Math.max(localEpoch, mirrorEpoch),
      source: 'storage-error',
      savedAt: 0,
      targetState: mirrorState,
      needsVerification: false,
      journal: null,
    };
  }

  const metaEpoch = loaded.meta?.epoch ?? 0;
  const sessionEpoch = Math.max(localEpoch, metaEpoch);
  const journal = loaded.meta?.journal ?? null;
  const needsVerification = journal?.status === 'awaiting-verification';
  const recordEpoch =
    typeof loaded.state.restoreEpoch === 'number' && Number.isFinite(loaded.state.restoreEpoch)
      ? loaded.state.restoreEpoch
      : 0;
  const hasFullPlaylists = Array.isArray(loaded.state.playlists) && loaded.state.playlists.length > 0;

  // Trap T7: accept an empty full copy when its epoch is newer than the localStorage mirror.
  const useFullCopy = hasFullPlaylists || recordEpoch > mirrorEpoch;

  if (!useFullCopy) {
    return {
      sessionEpoch,
      source: 'mirror',
      savedAt: mirrorSavedAt,
      targetState: mirrorState,
      needsVerification,
      journal,
    };
  }

  // Both copies get the same time in one save. A newer small copy means: the last full save did not finish.
  const fullSavedAt = loaded.state.savedAt ?? 0;
  const useNewerMirror = !needsVerification && mirrorEpoch === recordEpoch && mirrorSavedAt > fullSavedAt;
  const fullState = sanitizeAppState(loaded.state, true);
  const sanitized = useNewerMirror
    ? sanitizeAppState(
        applyLiveProgress(
          { ...addImagesFromFullCopy(mirrorState, fullState), savedAt: mirrorSavedAt, restoreEpoch: mirrorEpoch },
          loaded.live
        ),
        true
      )
    : fullState;
  let activePlaylistId = sanitized.activePlaylistId;
  let activeVideoId = sanitized.activeVideoId;
  if (route?.playlistId && sanitized.playlists.some((p) => p.id === route.playlistId)) {
    const pl = sanitized.playlists.find((p) => p.id === route.playlistId)!;
    activePlaylistId = pl.id;
    activeVideoId =
      route.videoId && pl.videos.some((v) => v.id === route.videoId)
        ? route.videoId
        : pl.lastVideoId || pl.videos[0]?.id || activeVideoId;
  }

  // Step 7 of 6.4: keep mirror theme only if mirrorEpoch === recordEpoch.
  const resolvedTheme =
    mirrorEpoch === recordEpoch ? mirrorState.settings.theme : sanitized.settings.theme;

  return {
    sessionEpoch,
    source: 'full',
    savedAt: useNewerMirror ? mirrorSavedAt : fullSavedAt,
    targetState: {
      ...sanitized,
      activePlaylistId,
      activeVideoId,
      settings: {
        ...sanitized.settings,
        theme: resolvedTheme,
      },
    },
    needsVerification,
    journal,
  };
}

export type VerificationDecision =
  | { action: 'none' }
  | { action: 'verified' }
  | { action: 'rollback'; safetyKey: string }
  | { action: 'unverified'; reason: 'epoch-mismatch' | 'no-safety-copy' };

export function evaluateVerificationDecision(input: {
  record: Partial<PersistedState>;
  meta: RestoreMeta | null;
  actualFingerprint: string;
  hasSafetyCopy: boolean;
}): VerificationDecision {
  const { record, meta, actualFingerprint, hasSafetyCopy } = input;
  if (!meta?.journal || meta.journal.status !== 'awaiting-verification') {
    return { action: 'none' };
  }
  const recordEpoch =
    typeof record.restoreEpoch === 'number' && Number.isFinite(record.restoreEpoch)
      ? record.restoreEpoch
      : 0;
  if (recordEpoch !== meta.epoch) {
    return { action: 'unverified', reason: 'epoch-mismatch' };
  }
  if (actualFingerprint === meta.journal.expectedFingerprint) {
    return { action: 'verified' };
  }
  if (hasSafetyCopy && meta.journal.safetyKey) {
    return { action: 'rollback', safetyKey: meta.journal.safetyKey };
  }
  return { action: 'unverified', reason: 'no-safety-copy' };
}

export async function loadWaveformFromIndexedDb(key: string): Promise<number[] | null> {
  try {
    const db = await openStateDb();
    return await new Promise<number[] | null>((resolve, reject) => {
      const tx = db.transaction(WAVEFORM_STORE, 'readonly');
      const req = tx.objectStore(WAVEFORM_STORE).get(key);
      req.onsuccess = () => resolve((req.result as number[]) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveWaveformToIndexedDb(key: string, peaks: number[]): Promise<void> {
  try {
    const db = await openStateDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(WAVEFORM_STORE, 'readwrite');
      tx.objectStore(WAVEFORM_STORE).put(peaks, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function getBrowserStorageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      return {
        usage: est.usage ?? 0,
        quota: est.quota ?? 100 * 1024 * 1024,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

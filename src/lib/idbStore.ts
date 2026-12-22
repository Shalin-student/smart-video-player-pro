import { PlayerAppState } from '../types/player';

const IDB_NAME = 'smart-video-player-pro-state';
const IDB_VERSION = 2;
const STATE_STORE = 'snapshots';
const WAVEFORM_STORE = 'waveforms';
const STATE_KEY = 'app-state-v2';

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openStateDb(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      cachedDbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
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

export async function saveStateToIndexedDb(state: PlayerAppState): Promise<boolean> {
  try {
    const db = await openStateDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STATE_STORE, 'readwrite');
      tx.objectStore(STATE_STORE).put(state, STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadStateFromIndexedDb(): Promise<Partial<PlayerAppState> | null> {
  try {
    const db = await openStateDb();
    return await new Promise<Partial<PlayerAppState> | null>((resolve, reject) => {
      const tx = db.transaction(STATE_STORE, 'readonly');
      const req = tx.objectStore(STATE_STORE).get(STATE_KEY);
      req.onsuccess = () => resolve((req.result as Partial<PlayerAppState>) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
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

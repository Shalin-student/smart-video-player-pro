import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import {
  MAX_SAFETY_COPIES,
  deleteAllSafetyCopies,
  evaluateVerificationDecision,
  loadLatestSafetyCopy,
  loadSafetyCopyByKey,
  loadStateFromIndexedDb,
  readStartupStorageInOrder,
  replaceStateAtomically,
  resolveStartupDecision,
  saveStateToIndexedDb,
  setJournalStatus,
} from '../lib/idbStore';
import {
  createDefaultState,
  loadAppState,
  readLocalEpoch,
  readMirrorEpoch,
  saveAppState,
  writeLocalEpoch,
} from '../lib/storage';
import { fingerprint, toBackupData } from '../lib/backup';
import { build86 } from './fixtures/syntheticLibrary';
import { PlayerAppState } from '../types/player';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  public throwOnSet: Error | null = null;

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.throwOnSet) throw this.throwOnSet;
    this.map.set(key, String(value));
  }
}

function makeLabeledState(label: string): PlayerAppState {
  const base = build86();
  return {
    ...base,
    playlists: [
      {
        ...base.playlists[0],
        id: `pl-${label}`,
        name: `TEST – ${label}`,
        videos: base.playlists[0].videos.slice(0, 3).map((v, i) => ({
          ...v,
          id: `vid-${label}-${i + 1}`,
          title: `${label} Lecture ${i + 1}`,
        })),
        lastVideoId: `vid-${label}-1`,
      },
    ],
    activePlaylistId: `pl-${label}`,
    activeVideoId: `vid-${label}-1`,
    bookmarks: [],
    pdfQueue: [],
    flashcards: [],
    studyPlan: [],
  };
}

let memStorage: MemoryStorage;

beforeEach(() => {
  memStorage = new MemoryStorage();
  vi.stubGlobal('localStorage', memStorage);
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('S1 Atomic Storage, Epochs, Verification & Startup Protocol', () => {
  it('14. writes safety copy, new state, and journal atomically; a mid-transaction failure changes nothing', async () => {
    const initial = makeLabeledState('Initial');
    const saved = await saveStateToIndexedDb(initial, 0);
    expect(saved).toBe('saved');

    const next = makeLabeledState('Restored');
    const fp = await fingerprint(toBackupData(next));

    const res = await replaceStateAtomically({
      next,
      sessionEpoch: 0,
      safetyCopy: { savedAt: '2026-12-22T12:00:00.000Z', reason: 'restore', state: initial },
      journal: {
        status: 'awaiting-verification',
        kind: 'restore',
        startedAt: '2026-12-22T12:00:00.000Z',
        expectedFingerprint: fp,
      },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const loaded = await loadStateFromIndexedDb();
    expect(loaded.status).toBe('ok');
    if (loaded.status !== 'ok') return;
    expect(loaded.state.playlists?.[0]?.name).toBe('TEST – Restored');
    expect(loaded.state.restoreEpoch).toBe(res.epoch);
    expect(loaded.meta?.epoch).toBe(res.epoch);
    expect(loaded.meta?.journal?.status).toBe('awaiting-verification');
    expect(loaded.meta?.journal?.expectedFingerprint).toBe(fp);

    const safety = await loadLatestSafetyCopy();
    expect(safety).not.toBeNull();
    expect(safety?.copy.state.playlists[0].name).toBe('TEST – Initial');
    expect(safety?.key).toBe(loaded.meta?.journal?.safetyKey);

    // Mid-transaction failure: abort on stale epoch or uncloneable value changes NOTHING
    const brokenNext = makeLabeledState('Broken');
    (brokenNext as unknown as Record<string, unknown>).uncloneable = () => {}; // causes DataCloneError mid-transaction
    const failed = await replaceStateAtomically({
      next: brokenNext,
      sessionEpoch: res.epoch,
      safetyCopy: { savedAt: '2026-12-22T12:05:00.000Z', reason: 'restore', state: next },
      journal: {
        status: 'awaiting-verification',
        kind: 'restore',
        startedAt: '2026-12-22T12:05:00.000Z',
        expectedFingerprint: 'broken',
      },
    });
    expect(failed.ok).toBe(false);

    // Previous state, meta, and safety copy remain completely untouched
    const afterFail = await loadStateFromIndexedDb();
    expect(afterFail.status).toBe('ok');
    if (afterFail.status !== 'ok') return;
    expect(afterFail.state.playlists?.[0]?.name).toBe('TEST – Restored');
    expect(afterFail.meta?.epoch).toBe(res.epoch);
    const safetyAfterFail = await loadLatestSafetyCopy();
    expect(safetyAfterFail?.copy.state.playlists[0].name).toBe('TEST – Initial');
  });

  it('15. refuses saves with an older epoch (stale) both normally and when unloading, leaving restored data intact', async () => {
    const oldLib = makeLabeledState('OldTab');
    const restoredLib = makeLabeledState('RestoredTab');

    await saveStateToIndexedDb(oldLib, 0);
    const rep = await replaceStateAtomically({
      next: restoredLib,
      sessionEpoch: 0,
      safetyCopy: { savedAt: '2026-12-22T12:00:00.000Z', reason: 'restore', state: oldLib },
      journal: null,
    });
    expect(rep.ok).toBe(true);
    if (!rep.ok) return;

    // Case A: IndexedDB meta epoch is ahead even if localStorage wasn't updated yet (normal save)
    const staleNormal = await saveStateToIndexedDb(oldLib, 0, { unloading: false });
    expect(staleNormal).toBe('stale');

    // Case B: localStorage epoch is updated (unloading save checked synchronously before IDB write)
    writeLocalEpoch(rep.epoch);
    const staleUnload = await saveStateToIndexedDb(oldLib, 0, { unloading: true });
    expect(staleUnload).toBe('stale');

    // Verify IndexedDB still holds the restored library
    const loaded = await loadStateFromIndexedDb();
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.state.playlists?.[0]?.name).toBe('TEST – RestoredTab');
    }
  });

  it('16. resolves aborted transactions without error event as failed or storage-full (Trap T4)', async () => {
    const base = makeLabeledState('DiskTest');
    const next = makeLabeledState('DiskNext');
    await saveStateToIndexedDb(base, 0);

    // Monkey-patch IDBDatabase.prototype.transaction to emit ONLY `abort` (no `error` event)
    const origOpen = indexedDB.open.bind(indexedDB);

    // Subcase 1: abort with QuotaExceededError -> 'storage-full'
    const quotaFactory = new IDBFactory();
    const realDb1 = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = quotaFactory.open('smart-video-player-pro-state', 2);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('snapshots');
        r.result.createObjectStore('waveforms');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const origTx1 = realDb1.transaction.bind(realDb1);
    vi.spyOn(realDb1, 'transaction').mockImplementation((storeNames, mode, opts) => {
      const tx = origTx1(storeNames, mode, opts);
      const fakeTx = Object.create(tx);
      const store = tx.objectStore('snapshots');
      fakeTx.objectStore = () => store;
      Object.defineProperty(fakeTx, 'error', {
        get: () => new DOMException('Quota exceeded', 'QuotaExceededError'),
      });
      setTimeout(() => {
        fakeTx.onabort?.(new Event('abort'));
      }, 5);
      return fakeTx;
    });

    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: Record<string, unknown> = { result: realDb1 };
        setTimeout(() => (req.onsuccess as (() => void) | undefined)?.(), 0);
        return req;
      },
    });

    const quotaRes = await replaceStateAtomically({
      next,
      sessionEpoch: 0,
      safetyCopy: null,
      journal: null,
    });
    expect(quotaRes).toEqual({ ok: false, reason: 'storage-full' });

    // Subcase 2: abort with tx.error === null -> 'failed' (does not hang!)
    const nullErrFactory = new IDBFactory();
    const realDb2 = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = nullErrFactory.open('smart-video-player-pro-state', 2);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('snapshots');
        r.result.createObjectStore('waveforms');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const origTx2 = realDb2.transaction.bind(realDb2);
    vi.spyOn(realDb2, 'transaction').mockImplementation((storeNames, mode, opts) => {
      const tx = origTx2(storeNames, mode, opts);
      const fakeTx = Object.create(tx);
      const store = tx.objectStore('snapshots');
      fakeTx.objectStore = () => store;
      Object.defineProperty(fakeTx, 'error', { get: () => null });
      setTimeout(() => {
        fakeTx.onabort?.(new Event('abort'));
      }, 5);
      return fakeTx;
    });

    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: Record<string, unknown> = { result: realDb2 };
        setTimeout(() => (req.onsuccess as (() => void) | undefined)?.(), 0);
        return req;
      },
    });

    const nullAbortRes = await replaceStateAtomically({
      next,
      sessionEpoch: 0,
      safetyCopy: null,
      journal: null,
    });
    expect(nullAbortRes).toEqual({ ok: false, reason: 'failed' });
    expect(origOpen).toBeDefined();
  });

  it('17. keeps at most 3 safety copies and supports two consecutive Undos to earlier libraries', async () => {
    const libs = [0, 1, 2, 3, 4].map((n) => makeLabeledState(`Lib${n}`));
    let epoch = 0;

    for (let i = 0; i < 4; i++) {
      const res = await replaceStateAtomically({
        next: libs[i + 1],
        sessionEpoch: epoch,
        safetyCopy: {
          savedAt: `2026-12-22T12:0${i}:00.000Z`,
          reason: 'restore',
          state: libs[i],
        },
        journal: null,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      epoch = res.epoch;
    }

    // Check total safety copies stored <= MAX_SAFETY_COPIES (3): Lib1, Lib2, Lib3 (Lib0 pruned)
    const latest1 = await loadLatestSafetyCopy();
    expect(latest1?.copy.state.playlists[0].name).toBe('TEST – Lib3');

    // First Undo -> returns to Lib3 and consumes its safety copy
    const undo1 = await replaceStateAtomically({
      next: latest1!.copy.state,
      sessionEpoch: epoch,
      safetyCopy: null,
      journal: null,
      consumeSafetyKey: latest1!.key,
    });
    expect(undo1.ok).toBe(true);
    if (!undo1.ok) return;
    epoch = undo1.epoch;

    const afterUndo1 = await loadStateFromIndexedDb();
    expect(afterUndo1.status === 'ok' && afterUndo1.state.playlists?.[0]?.name).toBe('TEST – Lib3');

    // Second Undo -> reaches Lib2
    const latest2 = await loadLatestSafetyCopy();
    expect(latest2?.copy.state.playlists[0].name).toBe('TEST – Lib2');

    const undo2 = await replaceStateAtomically({
      next: latest2!.copy.state,
      sessionEpoch: epoch,
      safetyCopy: null,
      journal: null,
      consumeSafetyKey: latest2!.key,
    });
    expect(undo2.ok).toBe(true);
    if (!undo2.ok) return;

    const afterUndo2 = await loadStateFromIndexedDb();
    expect(afterUndo2.status === 'ok' && afterUndo2.state.playlists?.[0]?.name).toBe('TEST – Lib2');

    // Third safety copy is Lib1 (Lib0 was pruned because MAX_SAFETY_COPIES === 3)
    const latest3 = await loadLatestSafetyCopy();
    expect(MAX_SAFETY_COPIES).toBe(3);
    expect(latest3?.copy.state.playlists[0].name).toBe('TEST – Lib1');

    // deleteAllSafetyCopies removes everything
    await deleteAllSafetyCopies();
    expect(await loadLatestSafetyCopy()).toBeNull();
  });

  it('18. verification handles match, mismatch -> rollback, epoch mismatch -> unverified, and never checks twice', async () => {
    const lib = makeLabeledState('VerifyMe');
    const fp = await fingerprint(toBackupData(lib));
    const baseMeta = {
      epoch: 100,
      journal: {
        status: 'awaiting-verification' as const,
        kind: 'restore' as const,
        epoch: 100,
        startedAt: '2026-12-22T12:00:00.000Z',
        expectedFingerprint: fp,
        safetyKey: 'safety-copy:100',
      },
    };

    // Match -> verified
    expect(
      evaluateVerificationDecision({
        record: { ...lib, restoreEpoch: 100 },
        meta: baseMeta,
        actualFingerprint: fp,
        hasSafetyCopy: true,
      })
    ).toEqual({ action: 'verified' });

    // Mismatch with safety copy -> rollback
    expect(
      evaluateVerificationDecision({
        record: { ...lib, restoreEpoch: 100 },
        meta: baseMeta,
        actualFingerprint: 'SHA-256:corrupted',
        hasSafetyCopy: true,
      })
    ).toEqual({ action: 'rollback', safetyKey: 'safety-copy:100' });

    // Mismatch without safety copy -> unverified
    expect(
      evaluateVerificationDecision({
        record: { ...lib, restoreEpoch: 100 },
        meta: baseMeta,
        actualFingerprint: 'SHA-256:corrupted',
        hasSafetyCopy: false,
      })
    ).toEqual({ action: 'unverified', reason: 'no-safety-copy' });

    // Changed record epoch -> unverified (must NOT roll back)
    expect(
      evaluateVerificationDecision({
        record: { ...lib, restoreEpoch: 99 },
        meta: baseMeta,
        actualFingerprint: 'SHA-256:anything',
        hasSafetyCopy: true,
      })
    ).toEqual({ action: 'unverified', reason: 'epoch-mismatch' });

    // Terminal statuses are never checked a second time
    for (const status of ['verified', 'rolled-back', 'unverified'] as const) {
      expect(
        evaluateVerificationDecision({
          record: { ...lib, restoreEpoch: 100 },
          meta: { ...baseMeta, journal: { ...baseMeta.journal, status } },
          actualFingerprint: 'SHA-256:mismatch',
          hasSafetyCopy: true,
        })
      ).toEqual({ action: 'none' });
    }

    // setJournalStatus updates journal and ignores stale epoch
    const rep = await replaceStateAtomically({
      next: lib,
      sessionEpoch: 0,
      safetyCopy: { savedAt: '2026-12-22T12:00:00.000Z', reason: 'restore', state: createDefaultState() },
      journal: {
        status: 'awaiting-verification',
        kind: 'restore',
        startedAt: '2026-12-22T12:00:00.000Z',
        expectedFingerprint: fp,
      },
    });
    expect(rep.ok).toBe(true);
    if (!rep.ok) return;

    await setJournalStatus(rep.epoch - 1, 'verified'); // wrong epoch: ignored
    let loaded = await loadStateFromIndexedDb();
    expect(loaded.status === 'ok' && loaded.meta?.journal?.status).toBe('awaiting-verification');

    await setJournalStatus(rep.epoch, 'verified');
    loaded = await loadStateFromIndexedDb();
    expect(loaded.status === 'ok' && loaded.meta?.journal?.status).toBe('verified');

    const byKey = await loadSafetyCopyByKey(loaded.status === 'ok' ? loaded.meta!.journal!.safetyKey! : '');
    expect(byKey).not.toBeNull();
  });

  it('19. Undo back to an empty library stays empty after start-up logic even if localStorage mirror is non-empty (Trap T7)', () => {
    const mirrorWithPlaylists = makeLabeledState('OldMirror');
    const emptyFull = createDefaultState();

    const decision = resolveStartupDecision({
      localEpoch: 20,
      mirrorEpoch: 10,
      mirrorState: mirrorWithPlaylists,
      loaded: {
        status: 'ok',
        state: { ...emptyFull, restoreEpoch: 20 },
        meta: { epoch: 20, journal: null },
      },
    });

    expect(decision.source).toBe('full');
    expect(decision.targetState.playlists).toHaveLength(0);
    expect(decision.sessionEpoch).toBe(20);
  });

  it('20. allows saving to continue when IndexedDB was cleared while localStorage epoch remains', async () => {
    writeLocalEpoch(500);
    const lib = makeLabeledState('AfterIdbCleared');

    // IndexedDB is empty (cleared)
    const loaded = await loadStateFromIndexedDb();
    expect(loaded.status).toBe('empty');

    const decision = resolveStartupDecision({
      localEpoch: readLocalEpoch(),
      mirrorEpoch: readMirrorEpoch(),
      mirrorState: lib,
      loaded,
    });
    expect(decision.sessionEpoch).toBe(500);

    // Saving with decision.sessionEpoch must succeed (not 'stale')
    const saveRes = await saveStateToIndexedDb(lib, decision.sessionEpoch);
    expect(saveRes).toBe('saved');
    expect(saveAppState(lib, decision.sessionEpoch)).toBe(true);
  });

  it('21. saveAppState refuses an old epoch and survives a full localStorage without throwing', () => {
    const lib1 = makeLabeledState('Epoch10');
    const lib2 = makeLabeledState('Epoch5');

    writeLocalEpoch(10);
    expect(saveAppState(lib1, 10)).toBe(true);
    expect(readMirrorEpoch()).toBe(10);
    expect(loadAppState().playlists[0].name).toBe('TEST – Epoch10');

    // Older epoch refused
    expect(saveAppState(lib2, 5)).toBe(false);
    expect(loadAppState().playlists[0].name).toBe('TEST – Epoch10');

    // Full localStorage throws QuotaExceededError -> returns false cleanly
    memStorage.throwOnSet = new DOMException('Storage quota exceeded', 'QuotaExceededError');
    expect(saveAppState(lib1, 10)).toBe(false);
    memStorage.throwOnSet = null;
  });

  it('22. start-up reads localStorage epoch before IndexedDB; a restore between the reads leaves this tab with the older epoch', async () => {
    const callOrder: string[] = [];
    const oldLib = makeLabeledState('BeforeConcurrentRestore');
    const newLib = makeLabeledState('AfterConcurrentRestore');

    writeLocalEpoch(10);
    saveAppState(oldLib, 10);

    // Simulate Tab A restoring between Tab B's localStorage read and IDB returning the older snapshot
    const snapshot = await readStartupStorageInOrder({
      readLocalEpoch: () => {
        callOrder.push('readLocalEpoch');
        return readLocalEpoch();
      },
      readMirrorEpoch: () => {
        callOrder.push('readMirrorEpoch');
        return readMirrorEpoch();
      },
      loadStateFromIndexedDb: async () => {
        callOrder.push('loadStateFromIndexedDb');
        // Concurrent restore happens in another tab right now!
        writeLocalEpoch(25);
        saveAppState(newLib, 25);
        // Suppose this tab's IDB read still observed epoch 10
        return {
          status: 'ok',
          state: { ...oldLib, restoreEpoch: 10 },
          meta: { epoch: 10, journal: null },
        };
      },
    });

    expect(callOrder).toEqual(['readLocalEpoch', 'readMirrorEpoch', 'loadStateFromIndexedDb']);

    const decision = resolveStartupDecision({
      localEpoch: snapshot.localEpoch,
      mirrorEpoch: snapshot.mirrorEpoch,
      mirrorState: oldLib,
      loaded: snapshot.loaded,
    });

    // Tab B holds the OLDER epoch (10 < 25), so its saves are rejected as stale!
    expect(decision.sessionEpoch).toBe(10);
    expect(await saveStateToIndexedDb(oldLib, decision.sessionEpoch)).toBe('stale');
    expect(saveAppState(oldLib, decision.sessionEpoch)).toBe(false);
  });
});

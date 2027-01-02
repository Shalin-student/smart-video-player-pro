import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { TabNoticeKind } from '../components/TabNotice';
import {
  deleteAllSafetyCopies,
  evaluateVerificationDecision,
  loadLatestSafetyCopy,
  loadSafetyCopyByKey,
  loadStateFromIndexedDb,
  readStartupStorageInOrder,
  replaceStateAtomically,
  resolveStartupDecision,
  saveLiveProgress,
  saveStateToIndexedDb,
  setJournalStatus,
} from '../lib/idbStore';
import { buildLiveProgress, IDLE_CLOCK, nextSave, onlyPlaybackChanged, SaveClock } from '../lib/liveProgress';
import {
  createDefaultState,
  loadAppState,
  readLocalEpoch,
  readMirrorEpoch,
  readMirrorSavedAt,
  sanitizeAppState,
  saveAppState,
  writeLocalEpoch,
} from '../lib/storage';
import {
  askOtherTabToRelease,
  claimThisTab,
  isAnotherTabOpen,
  onReplacedElsewhere,
  onTakenOver,
  ownsLibrary,
  registerTab,
  startTabPresence,
} from '../lib/tabSync';
import { isApp } from '../phone/bridge';
import { emptySafe, keepSafe, mended } from '../phone/safe';
import { clearPlans } from '../player/adaptive/speedMapStore';
import { PlayerAppState } from '../types/player';
import { readRoute } from './routes';
import { findSavedFiles } from './savedFiles';
import { Tone } from './toasts';

export interface RestoreNoticeInfo {
  status: 'verified' | 'rolled-back' | 'unverified';
  kind: 'restore' | 'undo';
  epoch: number;
  playlists: number;
  lectures: number;
  bookmarks: number;
}

export type CommitReplacementResult = { ok: true } | { ok: false; reason: 'other-tab' | 'stale' | 'storage-full' | 'failed'; message: string };

export type UpdateLibrary = (change: (state: PlayerAppState) => PlayerAppState) => void;

interface LibraryOptions {
  notify: (text: string, tone?: Tone) => void;
  /** Pauses the video because this tab must stop. */
  pausePlayer: () => void;
  /** Reports the watched seconds that are not in the library yet. */
  collectProgress: () => void;
}

const TOASTED_JOURNAL_KEY = 'smart-video-player-pro:toasted-journal-epoch';
let verifiedEpochThisPageLoad: number | null = null;

function wasToasted(epoch: number): boolean {
  try {
    return localStorage.getItem(TOASTED_JOURNAL_KEY) === String(epoch);
  } catch {
    return false;
  }
}

function rememberToast(epoch: number): void {
  try {
    localStorage.setItem(TOASTED_JOURNAL_KEY, String(epoch));
  } catch {
    // only a message would come twice
  }
}

function firstState(): PlayerAppState {
  const loaded = loadAppState();
  const { playlistId, videoId } = readRoute();
  const playlist = loaded.playlists.find((p) => p.id === playlistId);
  if (!playlist) return loaded;
  const known = playlist.videos.some((v) => v.id === videoId);
  return {
    ...loaded,
    activePlaylistId: playlist.id,
    activeVideoId: (known && videoId) || playlist.lastVideoId || playlist.videos[0]?.id || loaded.activeVideoId,
  };
}

/** Only a restore needs it, so it is loaded then. */
async function fingerprintOf(state: PlayerAppState): Promise<string> {
  const { fingerprint, toBackupData } = await import('../lib/backup');
  return fingerprint(toBackupData(state));
}

const countLectures = (state: PlayerAppState) => state.playlists.reduce((sum, p) => sum + p.videos.length, 0);

/** The student's library: loading, saving, one active tab, restore and undo of a restore. */
export function useLibrary({ notify, pausePlayer, collectProgress }: LibraryOptions) {
  const [state, setState] = useState<PlayerAppState>(firstState);
  /** Always the newest library, also before React has drawn it. */
  const latest = useRef(state);
  const update = useCallback<UpdateLibrary>((change) => {
    const next = change(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setState(next);
  }, []);

  const [isHydrated, setIsHydrated] = useState(false);
  const [mediaCheckDone, setMediaCheckDone] = useState(false);
  const [restoreNotice, setRestoreNotice] = useState<RestoreNoticeInfo | null>(null);
  const [tabNotice, setTabNotice] = useState<TabNoticeKind | null>(null);
  const [takingOver, setTakingOver] = useState(false);
  const [mirrorSavedAt] = useState(readMirrorSavedAt); // read together with the small copy
  const epochRef = useRef(0);
  const lockRef = useRef(false);
  const emergencyRef = useRef(false);
  const toastedEpoch = useRef<number | null>(null);
  const tabReadyRef = useRef(false);
  const continueAnyway = useRef<(() => void) | null>(null);
  /** The full copy that is on the disk now. The progress note belongs to it. */
  const savedCopy = useRef<{ state: PlayerAppState | null; savedAt: number }>({ state: null, savedAt: 0 });

  /* ---------- Loading ---------- */

  useEffect(() => {
    let active = true;

    const connectFiles = async (target: PlayerAppState) => {
      try {
        const change = await findSavedFiles(target, () => active);
        if (change && active) update(change);
      } finally {
        if (active) setMediaCheckDone(true);
      }
    };

    const tellAboutRestore = (status: RestoreNoticeInfo['status'], kind: RestoreNoticeInfo['kind'], epoch: number, target: PlayerAppState) => {
      const lectures = countLectures(target);
      setRestoreNotice({ status, kind, epoch, playlists: target.playlists.length, lectures, bookmarks: target.bookmarks.length });
      if (toastedEpoch.current === epoch || wasToasted(epoch)) return;
      toastedEpoch.current = epoch;
      rememberToast(epoch);
      const size = `${target.playlists.length} playlists, ${lectures} lectures.`;
      if (status === 'verified')
        notify(kind === 'undo' ? `Your earlier library is back: ${size}` : `Restore complete and checked: ${size}`, 'success');
      else if (status === 'rolled-back') notify('Restore check failed; your earlier library was put back.', 'info');
      else notify('Restore finished, but could not be checked. Review your playlists.', 'info');
    };

    const load = isApp ? async () => mended(await loadStateFromIndexedDb()) : loadStateFromIndexedDb;
    const readStorage = () => readStartupStorageInOrder({ readLocalEpoch, readMirrorEpoch, loadStateFromIndexedDb: load });

    void (async () => {
      let start = await readStorage();
      if (!active) return;
      if (start.loaded.status === 'error') {
        await new Promise((done) => window.setTimeout(done, 500));
        if (!active) return;
        start = await readStorage();
        if (!active) return;
      }
      const { localEpoch, mirrorEpoch, loaded } = start;

      if (loaded.status === 'error') {
        lockRef.current = true;
        continueAnyway.current = () => {
          epochRef.current = Math.max(readLocalEpoch(), readMirrorEpoch());
          lockRef.current = false;
          emergencyRef.current = true;
          setTabNotice(null);
          setIsHydrated(true);
          void connectFiles(latest.current);
        };
        setTabNotice('storage-error');
        return;
      }

      const decision = resolveStartupDecision({
        localEpoch,
        mirrorEpoch,
        mirrorSavedAt,
        mirrorState: latest.current,
        loaded,
        route: readRoute(),
      });
      epochRef.current = decision.sessionEpoch;
      savedCopy.current = { state: decision.targetState, savedAt: decision.savedAt };

      // After a restore: check that what was written is what was meant
      if (loaded.status === 'ok' && decision.needsVerification && loaded.meta?.journal) {
        const { journal, epoch } = loaded.meta;
        const actual = await fingerprintOf(sanitizeAppState(loaded.state, true));
        if (!active) return;
        const safetyCopy = journal.safetyKey ? await loadSafetyCopyByKey(journal.safetyKey) : null;
        if (!active) return;
        const check = evaluateVerificationDecision({
          record: loaded.state,
          meta: loaded.meta,
          actualFingerprint: actual,
          hasSafetyCopy: Boolean(safetyCopy),
        });
        if (check.action === 'verified') {
          verifiedEpochThisPageLoad = epoch;
          await setJournalStatus(epoch, 'verified');
          if (!active) return;
          tellAboutRestore('verified', journal.kind, epoch, decision.targetState);
        } else if (check.action === 'rollback' && safetyCopy) {
          lockRef.current = true;
          const earlier = sanitizeAppState(safetyCopy.state, true);
          const back = await replaceStateAtomically({
            next: earlier,
            sessionEpoch: decision.sessionEpoch,
            safetyCopy: null,
            journal: { status: 'rolled-back', kind: journal.kind, startedAt: new Date().toISOString(), expectedFingerprint: '' },
            consumeSafetyKey: check.safetyKey,
          });
          if (!active) return;
          if (back.ok) {
            writeLocalEpoch(back.epoch);
            saveAppState(earlier, back.epoch);
            window.history.replaceState(null, '', '#analytics');
            window.location.reload();
            return;
          }
          // The rollback did not work: keep the current data and say so
          lockRef.current = false;
          await setJournalStatus(epoch, 'unverified');
          if (!active) return;
          tellAboutRestore('unverified', journal.kind, epoch, decision.targetState);
        } else if (check.action === 'unverified') {
          await setJournalStatus(epoch, 'unverified');
          if (!active) return;
          tellAboutRestore('unverified', journal.kind, epoch, decision.targetState);
        }
      } else if (decision.journal) {
        const { status, kind, epoch } = decision.journal;
        if (status === 'rolled-back' || status === 'unverified' || (status === 'verified' && verifiedEpochThisPageLoad === epoch))
          tellAboutRestore(status, kind, epoch, decision.targetState);
      }

      if (decision.source === 'full') update(() => decision.targetState);
      setIsHydrated(true);
      await connectFiles(decision.targetState);
    })();

    return () => {
      active = false;
    };
  }, [notify, update, mirrorSavedAt]);

  /* ---------- Saving ---------- */

  // A real change saves the whole library after a short quiet time, even while a video plays.
  // Playback alone saves only a very small progress note every few seconds.
  const saveTimer = useRef(0);
  const saveClock = useRef<SaveClock>(IDLE_CLOCK);
  const lastSeen = useRef<PlayerAppState | null>(null);

  const stopThisTab = useCallback(
    (kind: TabNoticeKind) => {
      if (lockRef.current) return;
      lockRef.current = true;
      pausePlayer();
      setTabNotice(kind);
    },
    [pausePlayer]
  );

  const maySave = useCallback((): boolean => {
    if (!isHydrated || lockRef.current || !tabReadyRef.current) return false;
    if (ownsLibrary()) return true;
    stopThisTab('moved');
    return false;
  }, [isHydrated, stopThisTab]);

  const saveAll = useCallback(
    async (unloading = false): Promise<void> => {
      collectProgress();
      if (!maySave()) return;
      const epoch = epochRef.current;
      const before = savedCopy.current;
      const now = latest.current;
      const savedAt = Math.max(Date.now(), before.savedAt + 1);
      const mirrorSaved = saveAppState(now, epoch, savedAt);
      if (!mirrorSaved && readLocalEpoch() > epoch) {
        stopThisTab('stale');
        return;
      }
      saveClock.current = { ...IDLE_CLOCK, lastLiveAt: Date.now() };
      savedCopy.current = { state: now, savedAt };
      const result = await saveStateToIndexedDb(now, epoch, { unloading, savedAt });
      if (result === 'stale' && epochRef.current === epoch) stopThisTab('stale');
      // Neither copy was saved: the next progress note still belongs to the earlier copy
      if (result === 'failed' && !mirrorSaved && savedCopy.current.savedAt === savedAt) savedCopy.current = before;
      if (isApp && unloading && result !== 'stale') keepSafe({ ...now, restoreEpoch: epoch, savedAt });
    },
    [collectProgress, maySave, stopThisTab]
  );

  const saveNote = useCallback(async (): Promise<void> => {
    const { state: saved, savedAt } = savedCopy.current;
    if (!saved || savedAt === 0 || !maySave()) return;
    const epoch = epochRef.current;
    const result = await saveLiveProgress(buildLiveProgress(saved, latest.current, savedAt, epoch));
    if (result === 'stale' && epochRef.current === epoch) stopThisTab('stale');
  }, [maySave, stopThisTab]);

  useEffect(() => {
    if (!isHydrated || lockRef.current) return;
    const before = lastSeen.current;
    lastSeen.current = state;
    if (before === state) return;
    const now = Date.now();
    const next = nextSave(saveClock.current, before !== null && onlyPlaybackChanged(before, state) ? 'playback' : 'change', now);
    saveClock.current = next.clock;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveAll(), Math.max(0, next.clock.fullAt - now));
    if (next.saveLive) void saveNote();
  }, [state, isHydrated, saveAll, saveNote]);
  useEffect(() => () => window.clearTimeout(saveTimer.current), []);

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') void saveAll(true);
    };
    const onLeave = () => void saveAll(true);
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('beforeunload', onLeave);
    // Phones often close a page without `beforeunload`
    window.addEventListener('pagehide', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('beforeunload', onLeave);
      window.removeEventListener('pagehide', onLeave);
    };
  }, [saveAll]);

  /* ---------- Only one tab is active ---------- */

  useEffect(() => {
    startTabPresence();
    return onReplacedElsewhere(
      () => epochRef.current,
      () => stopThisTab('stale')
    );
  }, [stopThisTab]);

  useEffect(() => {
    let alive = true;
    const stopListening = onTakenOver(() => {
      if (tabReadyRef.current) stopThisTab('moved');
    });
    const unregister = registerTab(
      () => tabReadyRef.current && !lockRef.current,
      async () => {
        pausePlayer();
        await saveAll();
        stopThisTab('moved');
      }
    );
    if (!tabReadyRef.current) {
      void isAnotherTabOpen().then((other) => {
        if (!alive || tabReadyRef.current) return;
        if (other) {
          stopThisTab('other-tab');
          return;
        }
        claimThisTab();
        tabReadyRef.current = true;
      });
    }
    return () => {
      alive = false;
      stopListening();
      unregister();
    };
  }, [saveAll, stopThisTab, pausePlayer]);

  const useThisTab = useCallback(async () => {
    setTakingOver(true);
    if (await isAnotherTabOpen()) await askOtherTabToRelease();
    claimThisTab();
    window.location.reload(); // start again with what the other tab saved
  }, []);

  /* ---------- Replacing the whole library ---------- */

  const replaceLibrary = useCallback(
    async (candidate: PlayerAppState, kind: 'restore' | 'undo', consumeSafetyKey?: string): Promise<CommitReplacementResult> => {
      if (await isAnotherTabOpen())
        return { ok: false, reason: 'other-tab', message: 'The app is open in another tab. Close the other tabs, then try again.' };
      pausePlayer();
      collectProgress();
      lockRef.current = true;
      window.clearTimeout(saveTimer.current);

      const unchanged = (reason: 'failed' | 'storage-full'): CommitReplacementResult => {
        lockRef.current = false;
        void saveAll();
        return {
          ok: false,
          reason,
          message:
            reason === 'storage-full'
              ? 'There is not enough storage space. Your library was not changed. Free some disk space, then try again.'
              : 'The restore did not work. Your library was not changed.',
        };
      };

      let expectedFingerprint: string;
      try {
        expectedFingerprint = await fingerprintOf(candidate);
      } catch {
        return unchanged('failed');
      }
      const result = await replaceStateAtomically({
        next: candidate,
        sessionEpoch: epochRef.current,
        safetyCopy: kind === 'restore' ? { savedAt: new Date().toISOString(), reason: 'restore', state: latest.current } : null,
        journal: { status: 'awaiting-verification', kind, startedAt: new Date().toISOString(), expectedFingerprint },
        consumeSafetyKey,
      });
      if (!result.ok) {
        if (result.reason !== 'stale') return unchanged(result.reason);
        setTabNotice('stale');
        return { ok: false, reason: 'stale', message: 'This tab is out of date. Reload to continue.' };
      }
      writeLocalEpoch(result.epoch);
      saveAppState(candidate, result.epoch);
      // Saving stays locked until the page has started again with the new library
      window.history.replaceState(null, '', '#analytics');
      window.location.reload();
      return { ok: true };
    },
    [saveAll, pausePlayer, collectProgress]
  );

  const undoRestore = useCallback(async (): Promise<CommitReplacementResult> => {
    const copy = await loadLatestSafetyCopy();
    if (!copy) return { ok: false, reason: 'failed', message: 'No safety copy was found to restore.' };
    return replaceLibrary(sanitizeAppState(copy.copy.state, true), 'undo', copy.key);
  }, [replaceLibrary]);

  const closeRestoreNotice = useCallback(async () => {
    const notice = restoreNotice;
    setRestoreNotice(null);
    if (notice) await setJournalStatus(notice.epoch, 'dismissed');
  }, [restoreNotice]);

  /** Deletes everything and starts with an empty library. */
  const resetLibrary = useCallback(async (): Promise<boolean> => {
    lockRef.current = true;
    window.clearTimeout(saveTimer.current);
    const fresh = createDefaultState();
    const result = await replaceStateAtomically({ next: fresh, sessionEpoch: epochRef.current, safetyCopy: null, journal: null });
    if (!result.ok) {
      if (result.reason === 'stale') setTabNotice('stale');
      else {
        lockRef.current = false;
        notify('Could not reset all data. Your library was not changed.', 'info');
      }
      return false;
    }
    writeLocalEpoch(result.epoch);
    epochRef.current = result.epoch;
    saveAppState(fresh, result.epoch);
    update(() => fresh);
    setRestoreNotice(null);
    await Promise.all([deleteAllSafetyCopies(), clearPlans()]);
    if (isApp) emptySafe();
    lockRef.current = false;
    return true;
  }, [notify, update]);

  return {
    state,
    latest: latest as RefObject<PlayerAppState>,
    update,
    isHydrated,
    mediaCheckDone,
    isLocked: useCallback(() => lockRef.current, []),
    isEmergency: useCallback(() => emergencyRef.current, []),
    maySave,
    savedState: useCallback(() => savedCopy.current.state, []),
    restoreNotice,
    closeRestoreNotice,
    restore: useCallback((candidate: PlayerAppState) => replaceLibrary(candidate, 'restore'), [replaceLibrary]),
    undoRestore,
    resetLibrary,
    tabNotice,
    takingOver,
    useThisTab,
    continueWithoutStorage: () => continueAnyway.current?.(),
  };
}

export type Library = ReturnType<typeof useLibrary>;

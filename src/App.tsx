import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  Download,
  Home,
  Search,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AppView,
  Bookmark,
  BookmarkTag,
  LoopMode,
  PdfQueueItem,
  PlanStatus,
  PlayerAppState,
  PlayerSettings,
  Playlist,
  StudyPlanItem,
  ThemeMode,
  VideoItem,
} from './types/player';
import {
  buildSampleDailyStats,
  buildStressTest50Playlists,
  buildStressTest50VideosPlaylist,
  calculateStreaks,
  createDefaultState,
  loadAppState,
  readLocalEpoch,
  readMirrorEpoch,
  readMirrorSavedAt,
  sanitizeAppState,
  saveAppState,
  writeLocalEpoch,
} from './lib/storage';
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
} from './lib/idbStore';
import { fingerprint, toBackupData } from './lib/backup';
import {
  askOtherTabToRelease,
  claimThisTab,
  isAnotherTabOpen,
  onReplacedElsewhere,
  onTakenOver,
  ownsLibrary,
  registerTab,
  startTabPresence,
} from './lib/tabSync';
import {
  buildLiveProgress,
  IDLE_CLOCK,
  nextSave,
  onlyPlaybackChanged,
  SaveClock,
} from './lib/liveProgress';
import { bumpHeatmapBucket } from './lib/lectureIntelligence';
import { reorderArray } from './lib/miniPlayer';
import {
  addDirectoryHandle,
  chooseFolder,
  deleteDirectoryHandle,
  FolderRead,
  getDirectoryHandles,
  readFolders,
  supportsFileSystemAccess,
} from './lib/fsHandles';
import {
  FoundFile,
  normalizeFolder,
  normalizeTitle,
  planFolderRelink,
  planPickedRelink,
  RelinkPair,
} from './lib/relink';
import {
  acquireVideoObjectUrl,
  checkLocalVideoAvailabilitySilently,
  clearCachedVideoBlobsOnly,
  deleteVideoAssets,
  getSessionVideoFile,
  registerSessionVideoFile,
  rehydrateLocalVideoWithPermission,
  releaseUnusedVideoObjectUrls,
  revokeVideoObjectUrl,
  saveFileHandlesBatch,
  unregisterSessionVideoFiles,
} from './lib/mediaVault';
import { downloadStudyPdf, normalizeImageToJpeg, PdfCaptureItem } from './lib/pdfExport';
import {
  formatBytes,
  formatTime,
  generateId,
  isSubtitleFile,
  isVideoFile,
  probeFileDurationsPooled,
  probeVideoDurationsPooled,
  sortLocalFilesSmart,
  stripExtension,
  toLocalDateKey,
} from './utils/format';
import {
  parseAndMatchSubtitleEntries,
  pickSubtitleFolderEntries,
  SubtitleFileEntry,
} from './lib/subtitleMatcher';
import { recordDailyPlaylistActivity } from './lib/playlistAnalytics';
import { VideoPlayerController, VideoPlayerStage } from './components/VideoPlayerStage';
import { SleepBreakOverlay } from './components/SleepBreakOverlay';
import { PlaylistSidebar } from './components/PlaylistSidebar';
import { StudyTimerState } from './components/InspectorPanel';
import { HomeView } from './components/HomeView';
import { AnalyticsView } from './components/AnalyticsView';
import { PlanningView } from './components/PlanningView';
import { DocsAndShortcutsView } from './components/DocsAndShortcutsView';
import { ImportModal } from './components/ImportModal';
import { CommandPalette } from './components/CommandPalette';
import { CustomizeModal } from './components/CustomizeModal';
import { PlaylistEditorModal } from './components/PlaylistEditorModal';
import { LocalLoginScreen } from './components/LocalLoginScreen';
import { TabNotice, TabNoticeKind } from './components/TabNotice';
import { UndoBar, UndoItem } from './components/UndoBar';
import {
  cleanRemovedMedia,
  lectureIds,
  markMediaRemoved,
  removeLecture,
  restoreLecture,
  unmarkMediaRemoved,
} from './lib/removedLectures';
import { BackupRestorePanel } from './components/BackupRestorePanel';
import { ReconnectDialog, ReconnectResult } from './components/ReconnectDialog';
import { PwaInstallModal } from './components/PwaInstallModal';
import { usePwaInstall } from './lib/pwaInstall';

export interface RestoreNoticeInfo {
  status: 'verified' | 'rolled-back' | 'unverified';
  kind: 'restore' | 'undo';
  epoch: number;
  playlists: number;
  lectures: number;
  bookmarks: number;
}

export type CommitReplacementResult =
  | { ok: true }
  | { ok: false; reason: 'other-tab' | 'stale' | 'storage-full' | 'failed'; message: string };

const CONFETTI_PIECES = [
  { dx: '-95px', dy: '75px', rot: '160deg', color: '#ffe033' },
  { dx: '-65px', dy: '110px', rot: '-140deg', color: '#ff6b9d' },
  { dx: '-30px', dy: '95px', rot: '210deg', color: '#4ade80' },
  { dx: '10px', dy: '120px', rot: '-180deg', color: '#1e4ee8' },
  { dx: '45px', dy: '95px', rot: '130deg', color: '#ffe033' },
  { dx: '85px', dy: '75px', rot: '-120deg', color: '#ff6b9d' },
  { dx: '-115px', dy: '45px', rot: '95deg', color: '#c4b5fd' },
  { dx: '110px', dy: '50px', rot: '-160deg', color: '#4ade80' },
  { dx: '-45px', dy: '140px', rot: '240deg', color: '#1e4ee8' },
  { dx: '55px', dy: '135px', rot: '-210deg', color: '#c4b5fd' },
  { dx: '-15px', dy: '65px', rot: '190deg', color: '#ffe033' },
  { dx: '30px', dy: '65px', rot: '-110deg', color: '#ff6b9d' },
];

const THEME_OPTIONS: { id: ThemeMode; label: string; swatches: [string, string, string] }[] = [
  { id: 'neobrutalism', label: 'Neo', swatches: ['#f5f0e4', '#4452ff', '#ffe033'] },
  { id: 'obsidian', label: 'Obsidian', swatches: ['#0c0d10', '#6366f1', '#f59e0b'] },
  { id: 'alabaster', label: 'Alabaster', swatches: ['#f7f7f5', '#2563eb', '#0f172a'] },
  { id: 'oled', label: 'OLED', swatches: ['#000000', '#38bdf8', '#34d399'] },
];

const TOASTED_JOURNAL_KEY = 'smart-video-player-pro:toasted-journal-epoch';
let verifiedEpochThisPageLoad: number | null = null;

function hasToastedJournalEpoch(epoch: number): boolean {
  try {
    return localStorage.getItem(TOASTED_JOURNAL_KEY) === String(epoch);
  } catch {
    return false;
  }
}

function markToastedJournalEpoch(epoch: number): void {
  try {
    localStorage.setItem(TOASTED_JOURNAL_KEY, String(epoch));
  } catch {
    // ignore storage restrictions
  }
}

/** Stores lightweight FileSystemFileHandles + volatile session references only (NEVER duplicates video blobs in IndexedDB!). */
async function saveHandlesOnly(pairs: RelinkPair[]): Promise<void> {
  const handleEntries: { videoId: string; handle: FileSystemFileHandle }[] = [];
  for (const { videoId, found } of pairs) {
    registerSessionVideoFile(videoId, found.file);
    if (found.handle) {
      handleEntries.push({ videoId, handle: found.handle });
    }
  }
  if (handleEntries.length > 0) {
    await saveFileHandlesBatch(handleEntries);
  }
}

function parseHashRoute(): { view: AppView; playlistId?: string; videoId?: string } {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { view: 'home' };
  const parts = raw.split('/').map(decodeURIComponent);
  const head = parts[0];
  if (head === 'home' || head === 'library') return { view: 'home' };
  if (head === 'analytics' || head === 'dashboard') return { view: 'analytics' };
  if (head === 'planning' || head === 'planner') return { view: 'planning' };
  if (head === 'docs' || head === 'guide') return { view: 'docs' };
  if (head === 'player') {
    return { view: 'player', playlistId: parts[1], videoId: parts[2] };
  }
  return { view: 'home' };
}

export function App() {
  const [state, setState] = useState<PlayerAppState>(() => {
    const loaded = loadAppState();
    const route = parseHashRoute();
    if (route.playlistId && loaded.playlists.some((p) => p.id === route.playlistId)) {
      const pl = loaded.playlists.find((p) => p.id === route.playlistId)!;
      const vidId = route.videoId && pl.videos.some((v) => v.id === route.videoId)
        ? route.videoId
        : pl.lastVideoId || pl.videos[0]?.id || loaded.activeVideoId;
      return { ...loaded, activePlaylistId: pl.id, activeVideoId: vidId };
    }
    return loaded;
  });
  const [view, setView] = useState<AppView>(() => parseHashRoute().view);
  const [analyticsPlaylistId, setAnalyticsPlaylistId] = useState<string>('all');
  const [theaterMode, setTheaterMode] = useState(false);
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [miniPos, setMiniPos] = useState<{ x: number; y: number } | null>(null);
  const [miniDragging, setMiniDragging] = useState(false);
  const [miniSize, setMiniSize] = useState<'compact' | 'medium'>('compact');
  const miniHostRef = useRef<HTMLDivElement | null>(null);
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const [loopMode, setLoopMode] = useState<LoopMode>('playlist');
  const [abRange, setAbRange] = useState<{ a: number | null; b: number | null }>({ a: null, b: null });
  /** null = closed, 'new' = new playlist, otherwise a playlist ID */
  const [importTarget, setImportTarget] = useState<string | null>(null);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [customizeModalTab, setCustomizeModalTab] = useState<'hub' | 'profile' | null>(null);
  const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
  const [showSignInScreen, setShowSignInScreen] = useState<boolean>(() =>
    Boolean(state.settings.profile.pinEnabled && state.settings.profile.pinCode)
  );
  const { canPrompt: pwaCanPrompt, isInstalled: pwaInstalled, triggerInstall: triggerPwaInstallPrompt } = usePwaInstall();
  const [showPwaInstallModal, setShowPwaInstallModal] = useState(false);
  const [, setLiveTime] = useState(0);
  const [livePlaying, setLivePlaying] = useState(false);
  const [miniActive, setMiniActive] = useState(false);
  const [confettiKey, setConfettiKey] = useState<number | null>(null);
  const [toasts, setToasts] = useState<{ id: number; text: string; tone: 'default' | 'success' | 'info' }[]>([]);
  const [removedLectures, setRemovedLectures] = useState<UndoItem[]>([]);
  const removedLecturesRef = useRef(removedLectures);
  removedLecturesRef.current = removedLectures;
  const [isHydrated, setIsHydrated] = useState(false);
  const [mediaCheckDone, setMediaCheckDone] = useState(false);
  const [restoreNotice, setRestoreNotice] = useState<RestoreNoticeInfo | null>(null);
  const [tabNotice, setTabNotice] = useState<TabNoticeKind | null>(null);
  const [backupDialogOpen, setBackupDialogOpen] = useState(false);
  const sessionEpochRef = useRef<number>(0);
  const persistenceLockRef = useRef<boolean>(false);
  const emergencyBackupModeRef = useRef<boolean>(false);
  const toastedJournalEpochRef = useRef<number | null>(null);
  const [mirrorSavedAt] = useState(readMirrorSavedAt); // read together with the small copy
  /** The full copy that is on the disk now. The progress note belongs to it. */
  const savedCopyRef = useRef<{ state: PlayerAppState | null; savedAt: number }>({ state: null, savedAt: 0 });
  const tabReadyRef = useRef(false);
  const [takingOver, setTakingOver] = useState(false);
  const reconnectBusyRef = useRef(false);
  const [reconnectBusy, setReconnectBusy] = useState(false);
  const [reconnectResult, setReconnectResult] = useState<ReconnectResult | null>(null);
  const continueAfterStorageErrorRef = useRef<(() => void) | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  // Lifted wall-clock Study / Sleep Timer (survives closing Studio Drawer and playback re-renders!)
  const [studyTimer, setStudyTimer] = useState<StudyTimerState>({
    durationMin: 25,
    remainingSec: 25 * 60,
    running: false,
    pauseOnEnd: true,
  });
  const [sleepBreakOverlay, setSleepBreakOverlay] = useState<{ durationMin: number } | null>(null);
  const [isDocFullscreen, setIsDocFullscreen] = useState(false);
  const timerTargetEndRef = useRef<number | null>(null);
  const studyTimerRef = useRef(studyTimer);
  studyTimerRef.current = studyTimer;

  useEffect(() => {
    const onFsChange = () => setIsDocFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const notify = useCallback((text: string, tone: 'default' | 'success' | 'info' = 'default') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  // Hydrate full IndexedDB state, verify any pending restore, and silently reconnect saved folders/handles via queryPermission (0 video duplication!)
  useEffect(() => {
    let active = true;

    const rehydrateLocalVideos = async (targetState: PlayerAppState) => {
      try {
        const playlistsWithEphemeral = targetState.playlists.filter((pl) =>
          pl.videos.some((v) => v.sourceType === 'local' && v.isEphemeral)
        );
        if (playlistsWithEphemeral.length === 0) return;

        const connectedMetaMap = new Map<
          string,
          { fileSize?: number; hasFileHandle: boolean; hasVaultBlob: boolean; subs?: VideoItem['subtitleTracks'] }
        >();

        for (const pl of playlistsWithEphemeral) {
          // 1. Automatically reconnect saved folders using read-only queryPermission (Requirement 9)
          if (pl.hasPersistentFolder) {
            const read = await readFolders(await getDirectoryHandles(pl.id), false);
            if (!active) return;
            if (read.files.length > 0) {
              const plan = planFolderRelink(pl.videos, read.files);
              // Only files of known lectures are used. New files are ignored at start-up.
              await saveHandlesOnly(plan.links);
              if (!active) return;
              for (const l of plan.links) {
                const subKey = `${normalizeFolder(l.found.folder ?? '')}::${normalizeTitle(
                  stripExtension(l.found.file.name)
                )}`;
                connectedMetaMap.set(l.videoId, {
                  fileSize: l.found.file.size,
                  hasFileHandle: Boolean(l.found.handle),
                  hasVaultBlob: false,
                  subs: read.subtitles.get(subKey),
                });
              }
            }
          }

          // 2. Check individual stored FileSystemFileHandles (or legacy pre-existing cached blobs) without creating 100s of object URLs
          for (const v of pl.videos) {
            if (v.sourceType === 'local' && v.isEphemeral && !connectedMetaMap.has(v.id)) {
              const avail = await checkLocalVideoAvailabilitySilently(v.id);
              if (!active) return;
              if (avail.available) {
                connectedMetaMap.set(v.id, {
                  fileSize: avail.fileSize ?? v.fileSize,
                  hasFileHandle: avail.hasFileHandle,
                  hasVaultBlob: avail.hasVaultBlob,
                });
              }
            }
          }
        }

        if (connectedMetaMap.size > 0 && active) {
          // Allocate on-demand object URL ONLY for the currently active video!
          const activeId = targetState.activeVideoId;
          const activeAcquired = connectedMetaMap.has(activeId)
            ? await acquireVideoObjectUrl(activeId)
            : null;
          if (!active) return;
          releaseUnusedVideoObjectUrls(activeAcquired ? [activeId] : []);

          setState((prev) => ({
            ...prev,
            playlists: prev.playlists.map((pl) => ({
              ...pl,
              videos: pl.videos.map((v) => {
                const meta = connectedMetaMap.get(v.id);
                if (!meta) return v;
                const addSubs = v.subtitleTracks.length === 0 && Boolean(meta.subs && meta.subs.length > 0);
                return {
                  ...v,
                  src: v.id === activeId && activeAcquired ? activeAcquired.url : '',
                  fileSize: meta.fileSize ?? v.fileSize,
                  isEphemeral: v.id === activeId && !activeAcquired ? true : false,
                  hasFileHandle: meta.hasFileHandle || Boolean(v.hasFileHandle),
                  hasVaultBlob: meta.hasVaultBlob,
                  ...(addSubs && meta.subs
                    ? { subtitleTracks: meta.subs, activeSubtitleId: v.activeSubtitleId ?? meta.subs[0].id }
                    : {}),
                };
              }),
            })),
          }));
        }
      } finally {
        if (active) setMediaCheckDone(true);
      }
    };

    const showNoticeForJournal = (
      status: 'verified' | 'rolled-back' | 'unverified',
      kind: 'restore' | 'undo',
      epoch: number,
      targetState: PlayerAppState
    ) => {
      const lectures = targetState.playlists.reduce((acc, p) => acc + p.videos.length, 0);
      setRestoreNotice({
        status,
        kind,
        epoch,
        playlists: targetState.playlists.length,
        lectures,
        bookmarks: targetState.bookmarks.length,
      });
      if (toastedJournalEpochRef.current !== epoch && !hasToastedJournalEpoch(epoch)) {
        toastedJournalEpochRef.current = epoch;
        markToastedJournalEpoch(epoch);
        if (status === 'verified') {
          notify(
            kind === 'undo'
              ? `Your earlier library is back: ${targetState.playlists.length} playlists, ${lectures} lectures.`
              : `Restore complete and checked: ${targetState.playlists.length} playlists, ${lectures} lectures.`,
            'success'
          );
        } else if (status === 'rolled-back') {
          notify('Restore check failed; your earlier library was put back.', 'info');
        } else {
          notify('Restore finished, but could not be checked. Review your playlists.', 'info');
        }
      }
    };

    (async () => {
      // Steps 1-2: read localStorage epoch BEFORE IndexedDB
      const initial = await readStartupStorageInOrder({
        readLocalEpoch,
        readMirrorEpoch,
        loadStateFromIndexedDb,
      });
      if (!active) return;

      let { localEpoch, mirrorEpoch, loaded } = initial;

      // Step 3: retry once after 500ms if IndexedDB returned an error
      if (loaded.status === 'error') {
        await new Promise((r) => window.setTimeout(r, 500));
        if (!active) return;
        const retry = await readStartupStorageInOrder({
          readLocalEpoch,
          readMirrorEpoch,
          loadStateFromIndexedDb,
        });
        if (!active) return;
        localEpoch = retry.localEpoch;
        mirrorEpoch = retry.mirrorEpoch;
        loaded = retry.loaded;
      }

      if (loaded.status === 'error') {
        persistenceLockRef.current = true;
        continueAfterStorageErrorRef.current = () => {
          sessionEpochRef.current = Math.max(readLocalEpoch(), readMirrorEpoch());
          persistenceLockRef.current = false;
          emergencyBackupModeRef.current = true;
          setTabNotice(null);
          setIsHydrated(true);
          void rehydrateLocalVideos(stateRef.current);
        };
        setTabNotice('storage-error');
        return;
      }

      // Step 4 & 6-7: pure startup decision
      const decision = resolveStartupDecision({
        localEpoch,
        mirrorEpoch,
        mirrorSavedAt,
        mirrorState: stateRef.current,
        loaded,
        route: parseHashRoute(),
      });
      sessionEpochRef.current = decision.sessionEpoch;
      savedCopyRef.current = { state: decision.targetState, savedAt: decision.savedAt };

      // Step 5: verification after reload (before setIsHydrated(true))
      if (loaded.status === 'ok' && decision.needsVerification && loaded.meta?.journal) {
        const journal = loaded.meta.journal;
        const sanitizedForFp = sanitizeAppState(loaded.state, true);
        const actualFp = await fingerprint(toBackupData(sanitizedForFp));
        if (!active) return;
        const safetyCopy = journal.safetyKey ? await loadSafetyCopyByKey(journal.safetyKey) : null;
        if (!active) return;

        const ver = evaluateVerificationDecision({
          record: loaded.state,
          meta: loaded.meta,
          actualFingerprint: actualFp,
          hasSafetyCopy: Boolean(safetyCopy),
        });

        if (ver.action === 'verified') {
          verifiedEpochThisPageLoad = loaded.meta.epoch;
          await setJournalStatus(loaded.meta.epoch, 'verified');
          if (!active) return;
          showNoticeForJournal('verified', journal.kind, loaded.meta.epoch, decision.targetState);
        } else if (ver.action === 'rollback' && safetyCopy) {
          persistenceLockRef.current = true;
          const rolledBackState = sanitizeAppState(safetyCopy.state, true);
          const rb = await replaceStateAtomically({
            next: rolledBackState,
            sessionEpoch: decision.sessionEpoch,
            safetyCopy: null,
            journal: {
              status: 'rolled-back',
              kind: journal.kind,
              startedAt: new Date().toISOString(),
              expectedFingerprint: '',
            },
            consumeSafetyKey: ver.safetyKey,
          });
          if (!active) return;
          if (rb.ok) {
            writeLocalEpoch(rb.epoch);
            saveAppState(rolledBackState, rb.epoch);
            window.history.replaceState(null, '', '#analytics');
            window.location.reload();
            return;
          }
          // Rollback transaction failed; mark unverified and keep current data
          persistenceLockRef.current = false;
          await setJournalStatus(loaded.meta.epoch, 'unverified');
          if (!active) return;
          showNoticeForJournal('unverified', journal.kind, loaded.meta.epoch, decision.targetState);
        } else if (ver.action === 'unverified') {
          await setJournalStatus(loaded.meta.epoch, 'unverified');
          if (!active) return;
          showNoticeForJournal('unverified', journal.kind, loaded.meta.epoch, decision.targetState);
        }
      } else if (
        decision.journal &&
        (decision.journal.status === 'rolled-back' ||
          decision.journal.status === 'unverified' ||
          (decision.journal.status === 'verified' &&
            verifiedEpochThisPageLoad === decision.journal.epoch))
      ) {
        showNoticeForJournal(
          decision.journal.status,
          decision.journal.kind,
          decision.journal.epoch,
          decision.targetState
        );
      }

      if (decision.source === 'full') {
        setState(decision.targetState);
      }
      setIsHydrated(true);

      await rehydrateLocalVideos(decision.targetState);
    })();

    return () => {
      active = false;
    };
  }, [notify, mirrorSavedAt]);

  // Tab presence & cross-tab replacement listener (Section 6.7)
  useEffect(() => {
    startTabPresence();
    return onReplacedElsewhere(
      () => sessionEpochRef.current,
      () => {
        if (persistenceLockRef.current) return;
        persistenceLockRef.current = true;
        playerControllerRef.current?.pause();
        setTabNotice('stale');
      }
    );
  }, []);

  // True 60fps Free-Draggable Mini-Player (move anywhere on screen, clamped cleanly to viewport!)
  const handleMiniDragStart = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const host = miniHostRef.current;
    if (!host) return;
    e.preventDefault();
    const rect = host.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    setMiniDragging(true);
    setMiniPos({ x: rect.left, y: rect.top });

    const onMove = (moveEvent: PointerEvent) => {
      const w = host.offsetWidth || rect.width;
      const h = host.offsetHeight || rect.height;
      const maxX = Math.max(12, window.innerWidth - w - 12);
      const maxY = Math.max(12, window.innerHeight - h - 12);
      const nextX = Math.max(12, Math.min(maxX, moveEvent.clientX - offsetX));
      const nextY = Math.max(12, Math.min(maxY, moveEvent.clientY - offsetY));
      setMiniPos({ x: nextX, y: nextY });
    };
    const onUp = () => {
      setMiniDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, []);

  // Keep dragged Mini-Player safely inside viewport on window resize
  useEffect(() => {
    if (!miniPos) return;
    const onResize = () => {
      const host = miniHostRef.current;
      const w = host?.offsetWidth ?? 340;
      const h = host?.offsetHeight ?? 240;
      setMiniPos((prev) =>
        prev
          ? {
              x: Math.max(12, Math.min(window.innerWidth - w - 12, prev.x)),
              y: Math.max(12, Math.min(window.innerHeight - h - 12, prev.y)),
            }
          : null
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [miniPos]);

  // Capture PWA Install Prompt
  const triggerConfetti = useCallback(() => {
    setConfettiKey(Date.now());
    window.setTimeout(() => setConfettiKey(null), 950);
  }, []);

  const handleInstallPwaClick = useCallback(async () => {
    if (pwaInstalled) {
      notify('Smart Video Player Pro is already installed as an app.', 'info');
      return;
    }
    if (pwaCanPrompt) {
      const outcome = await triggerPwaInstallPrompt();
      if (outcome === 'accepted') {
        triggerConfetti();
        notify('App installed! Launch Smart Video Player Pro from your desktop anytime.', 'success');
      } else if (outcome === 'unavailable') {
        setShowPwaInstallModal(true);
      }
      return;
    }
    setShowPwaInstallModal(true);
  }, [pwaInstalled, pwaCanPrompt, triggerPwaInstallPrompt, notify, triggerConfetti]);

  const playerControllerRef = useRef<VideoPlayerController | null>(null);
  const pendingSeekRef = useRef<number | null>(null);

  // Sync URL hash for Back/Forward navigation & deep-linking
  useEffect(() => {
    const targetHash =
      view === 'player'
        ? `#player/${encodeURIComponent(state.activePlaylistId)}/${encodeURIComponent(state.activeVideoId)}`
        : `#${view}`;
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', targetHash);
    }
  }, [view, state.activePlaylistId, state.activeVideoId]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute();
      setView(parsed.view);
      if (parsed.playlistId) {
        setState((prev) => {
          const pl = prev.playlists.find((p) => p.id === parsed.playlistId);
          if (!pl) return prev;
          const vidId =
            parsed.videoId && pl.videos.some((v) => v.id === parsed.videoId)
              ? parsed.videoId
              : pl.lastVideoId || pl.videos[0]?.id || prev.activeVideoId;
          return { ...prev, activePlaylistId: pl.id, activeVideoId: vidId };
        });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Activate persistent Mini-Player automatically whenever playback is active and user navigates away
  useEffect(() => {
    if (livePlaying) {
      setMiniActive(true);
    }
  }, [livePlaying]);

  const navigateView = useCallback((nextView: AppView) => {
    setView(nextView);
    const targetHash =
      nextView === 'player'
        ? `#player/${encodeURIComponent(state.activePlaylistId)}/${encodeURIComponent(state.activeVideoId)}`
        : `#${nextView}`;
    if (window.location.hash !== targetHash) {
      window.history.pushState(null, '', targetHash);
    }
  }, [state.activePlaylistId, state.activeVideoId]);

  // Saving. A real change saves the whole library after a short quiet time, even while a video plays.
  // Playback alone saves only a very small progress note every few seconds.
  const saveTimerRef = useRef<number | null>(null);
  const saveClockRef = useRef<SaveClock>(IDLE_CLOCK);
  const lastSeenStateRef = useRef<PlayerAppState | null>(null);

  const stopThisTab = useCallback((kind: TabNoticeKind) => {
    if (persistenceLockRef.current) return;
    persistenceLockRef.current = true;
    playerControllerRef.current?.pause();
    setTabNotice(kind);
  }, []);

  const maySave = useCallback((): boolean => {
    if (!isHydrated || persistenceLockRef.current || !tabReadyRef.current) return false;
    if (ownsLibrary()) return true;
    stopThisTab('moved');
    return false;
  }, [isHydrated, stopThisTab]);

  const flushPersistence = useCallback(
    async (unloading = false): Promise<void> => {
      if (!maySave()) return;
      const epoch = sessionEpochRef.current;
      const latest = stateRef.current;
      const before = savedCopyRef.current;
      const savedAt = Math.max(Date.now(), before.savedAt + 1);
      const mirrorSaved = saveAppState(latest, epoch, savedAt);
      if (!mirrorSaved && readLocalEpoch() > epoch) {
        stopThisTab('stale');
        return;
      }
      saveClockRef.current = { ...IDLE_CLOCK, lastLiveAt: Date.now() };
      savedCopyRef.current = { state: latest, savedAt };
      const res = await saveStateToIndexedDb(latest, epoch, { unloading, savedAt });
      if (res === 'stale' && sessionEpochRef.current === epoch) stopThisTab('stale');
      // Neither copy was saved: the next progress note still belongs to the earlier copy
      if (res === 'failed' && !mirrorSaved && savedCopyRef.current.savedAt === savedAt) {
        savedCopyRef.current = before;
      }
    },
    [maySave, stopThisTab]
  );

  const savePlaybackNote = useCallback(async (): Promise<void> => {
    const { state: saved, savedAt } = savedCopyRef.current;
    if (!saved || savedAt === 0 || !maySave()) return;
    const epoch = sessionEpochRef.current;
    const res = await saveLiveProgress(buildLiveProgress(saved, stateRef.current, savedAt, epoch));
    if (res === 'stale' && sessionEpochRef.current === epoch) stopThisTab('stale');
  }, [maySave, stopThisTab]);

  useEffect(() => {
    if (!isHydrated || persistenceLockRef.current) return;
    const prev = lastSeenStateRef.current;
    lastSeenStateRef.current = state;
    const now = Date.now();
    const next = nextSave(
      saveClockRef.current,
      prev !== null && onlyPlaybackChanged(prev, state) ? 'playback' : 'change',
      now
    );
    saveClockRef.current = next.clock;
    saveTimerRef.current = window.setTimeout(
      () => {
        saveTimerRef.current = null;
        void flushPersistence(false);
      },
      Math.max(0, next.clock.fullAt - now)
    );
    if (next.saveLive) void savePlaybackNote();
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [state, isHydrated, flushPersistence, savePlaybackNote]);

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') void flushPersistence(true);
    };
    const onBeforeUnload = () => void flushPersistence(true);
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [flushPersistence]);

  // Only one tab is active. A second tab waits until the student chooses it.
  useEffect(() => {
    let alive = true;
    const stopListening = onTakenOver(() => {
      if (tabReadyRef.current) stopThisTab('moved');
    });
    const unregister = registerTab(
      () => tabReadyRef.current && !persistenceLockRef.current,
      async () => {
        playerControllerRef.current?.pause();
        await new Promise((r) => window.setTimeout(r, 60)); // let the pause reach the state
        await flushPersistence(false);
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
  }, [flushPersistence, stopThisTab]);

  const handleUseThisTab = useCallback(async () => {
    setTakingOver(true);
    if (await isAnotherTabOpen()) await askOtherTabToRelease();
    claimThisTab();
    window.location.reload(); // start again with what the other tab saved
  }, []);

  // Atomic library replacement for Restore and Undo (Sections 6.5 & 6.8)
  const commitReplacement = useCallback(
    async (
      candidate: PlayerAppState,
      kind: 'restore' | 'undo',
      options: { consumeSafetyKey?: string } = {}
    ): Promise<CommitReplacementResult> => {
      const otherOpen = await isAnotherTabOpen();
      if (otherOpen) {
        return {
          ok: false,
          reason: 'other-tab',
          message: 'The app is open in another tab. Close the other tabs, then try again.',
        };
      }

      playerControllerRef.current?.pause();
      setMiniActive(false);

      persistenceLockRef.current = true;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      const safetyCopy =
        kind === 'restore'
          ? {
              savedAt: new Date().toISOString(),
              reason: 'restore' as const,
              state: stateRef.current,
            }
          : null;

      let expectedFingerprint: string;
      try {
        expectedFingerprint = await fingerprint(toBackupData(candidate));
      } catch {
        persistenceLockRef.current = false;
        return {
          ok: false,
          reason: 'failed',
          message: 'The restore did not work. Your library was not changed.',
        };
      }

      const res = await replaceStateAtomically({
        next: candidate,
        sessionEpoch: sessionEpochRef.current,
        safetyCopy,
        journal: {
          status: 'awaiting-verification',
          kind,
          startedAt: new Date().toISOString(),
          expectedFingerprint,
        },
        consumeSafetyKey: options.consumeSafetyKey,
      });

      if (!res.ok) {
        if (res.reason === 'stale') {
          setTabNotice('stale');
          return {
            ok: false,
            reason: 'stale',
            message: 'This tab is out of date. Reload to continue.',
          };
        }
        persistenceLockRef.current = false;
        flushPersistence(false);
        return {
          ok: false,
          reason: res.reason,
          message:
            res.reason === 'storage-full'
              ? 'There is not enough storage space. Your library was not changed. Free some disk space, then try again.'
              : 'The restore did not work. Your library was not changed.',
        };
      }

      // Step 7: update local epoch + small copy (continue even if small copy fails)
      writeLocalEpoch(res.epoch);
      saveAppState(candidate, res.epoch);

      // Step 8: navigate hash to #analytics and reload while keeping persistence lock ON (Trap T1)
      window.history.replaceState(null, '', '#analytics');
      window.location.reload();
      return { ok: true };
    },
    [flushPersistence]
  );

  const handleUndoRestore = useCallback(async (): Promise<CommitReplacementResult> => {
    const latest = await loadLatestSafetyCopy();
    if (!latest) {
      return {
        ok: false,
        reason: 'failed',
        message: 'No safety copy was found to restore.',
      };
    }
    const candidate = sanitizeAppState(latest.copy.state, true);
    return commitReplacement(candidate, 'undo', { consumeSafetyKey: latest.key });
  }, [commitReplacement]);

  const handleDismissRestoreNotice = useCallback(async () => {
    const current = restoreNotice;
    setRestoreNotice(null);
    if (current) {
      await setJournalStatus(current.epoch, 'dismissed');
    }
  }, [restoreNotice]);

  // Wall-clock Study / Sleep Timer ticker (immune to video playback renders & drawer collapse)
  useEffect(() => {
    if (!studyTimer.running) {
      timerTargetEndRef.current = null;
      return;
    }
    if (!timerTargetEndRef.current) {
      timerTargetEndRef.current = Date.now() + studyTimer.remainingSec * 1000;
    }
    const id = window.setInterval(() => {
      if (!timerTargetEndRef.current) return;
      const left = Math.max(0, Math.ceil((timerTargetEndRef.current - Date.now()) / 1000));
      if (left <= 0) {
        timerTargetEndRef.current = null;
        const completedMin = studyTimerRef.current.durationMin;
        // Pause screen completely & erupt inside-out Break Reveal immediately in front of the user
        playerControllerRef.current?.pause();
        setStudyTimer((prev) => ({ ...prev, running: false, remainingSec: 0 }));
        setSleepBreakOverlay({ durationMin: completedMin });
      } else {
        setStudyTimer((prev) => (prev.remainingSec === left ? prev : { ...prev, remainingSec: left }));
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [studyTimer.running]);

  // Sync theme attribute & browser theme-color meta to <html>
  useEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const colorMap: Record<ThemeMode, string> = {
        neobrutalism: '#4452ff',
        obsidian: '#0c0d10',
        alabaster: '#f7f7f5',
        oled: '#000000',
      };
      meta.setAttribute('content', colorMap[state.settings.theme] ?? '#4452ff');
    }
  }, [state.settings.theme]);

  // Global Ctrl+K Command Palette, Escape overlay dismissal, & Alt+1..5 view switch
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (backupDialogOpen || reconnectResult !== null || tabNotice !== null) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (showQuickMenu) setShowQuickMenu(false);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') navigateView('player');
        if (e.key === '2') navigateView('home');
        if (e.key === '3') navigateView('analytics');
        if (e.key === '4') navigateView('planning');
        if (e.key === '5') navigateView('docs');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showQuickMenu, navigateView, backupDialogOpen, reconnectResult, tabNotice]);

  const activePlaylist = useMemo(
    () => state.playlists.find((p) => p.id === state.activePlaylistId) ?? state.playlists[0],
    [state.playlists, state.activePlaylistId]
  );

  const activeVideo = useMemo(
    () => activePlaylist?.videos.find((v) => v.id === state.activeVideoId) ?? activePlaylist?.videos[0] ?? null,
    [activePlaylist, state.activeVideoId]
  );

  const updateSettings = useCallback((updater: (prev: PlayerSettings) => PlayerSettings) => {
    setState((prev) => ({
      ...prev,
      settings: updater(prev.settings),
    }));
  }, []);

  const selectVideo = useCallback(
    (playlistId: string, videoId: string, seekTimestamp?: number, keepCurrentView = false) => {
      setAbRange({ a: null, b: null });
      const isSameVideo =
        stateRef.current.activePlaylistId === playlistId && stateRef.current.activeVideoId === videoId;
      if (typeof seekTimestamp === 'number') {
        if (isSameVideo) {
          pendingSeekRef.current = null;
          playerControllerRef.current?.seekTo(seekTimestamp);
        } else {
          // Consumed deterministically by VideoPlayerStage on loadedmetadata / YT onReady
          pendingSeekRef.current = seekTimestamp;
        }
      } else {
        pendingSeekRef.current = null;
      }
      setState((prev) => ({
        ...prev,
        activePlaylistId: playlistId,
        activeVideoId: videoId,
        playlists: prev.playlists.map((pl) =>
          pl.id === playlistId
            ? { ...pl, lastVideoId: videoId, lastWatchedAt: new Date().toISOString() }
            : pl
        ),
      }));
      if (!keepCurrentView) {
        setView('player');
      }
    },
    []
  );

  const handleVideoProgress = useCallback(
    (videoId: string, position: number, duration: number, deltaWatchSec: number, speed: number) => {
      const todayKey = toLocalDateKey();
      setState((prev) => {
        let newlyCompleted = false;
        let ownerPlaylistId: string | undefined;
        const playlists = prev.playlists.map((pl) => ({
          ...pl,
          videos: pl.videos.map((v) => {
            if (v.id !== videoId) return v;
            ownerPlaylistId = pl.id;
            const effectiveDur = duration > 0 ? duration : v.duration;
            const autoDone =
              effectiveDur > 0 && position / effectiveDur >= prev.settings.autoCompleteThreshold;
            if (autoDone && !v.completed) newlyCompleted = true;
            return {
              ...v,
              duration: effectiveDur,
              lastPosition: position,
              watchTime: v.watchTime + deltaWatchSec,
              completed: v.completed || autoDone,
            };
          }),
        }));

        const dailyStats = recordDailyPlaylistActivity(
          prev.dailyStats,
          todayKey,
          ownerPlaylistId,
          deltaWatchSec,
          newlyCompleted ? 1 : 0,
          speed
        );

        const studyPlan = newlyCompleted
          ? prev.studyPlan.map((item) =>
              item.videoId === videoId ? { ...item, status: 'completed' as PlanStatus } : item
            )
          : prev.studyPlan;

        return { ...prev, playlists, dailyStats, studyPlan };
      });
    },
    []
  );

  const navigateRelativeVideo = useCallback(
    (step: 1 | -1, keepCurrentView = false) => {
      if (!activePlaylist || activePlaylist.videos.length === 0) return;
      const idx = activePlaylist.videos.findIndex((v) => v.id === activeVideo?.id);
      if (idx === -1) return;
      let nextIdx = idx + step;
      if (nextIdx >= activePlaylist.videos.length) {
        if (loopMode === 'playlist') nextIdx = 0;
        else return;
      }
      if (nextIdx < 0) nextIdx = activePlaylist.videos.length - 1;
      selectVideo(activePlaylist.id, activePlaylist.videos[nextIdx].id, undefined, keepCurrentView);
    },
    [activePlaylist, activeVideo?.id, loopMode, selectVideo]
  );

  const handleVideoEnded = useCallback(() => {
    if (state.settings.autoPlayNext || loopMode === 'playlist') {
      navigateRelativeVideo(1, view !== 'player');
    }
  }, [state.settings.autoPlayNext, loopMode, navigateRelativeVideo, view]);

  const streaks = useMemo(() => calculateStreaks(state.dailyStats), [state.dailyStats]);

  const handleUpdateBookmark = useCallback(
    (id: string, patch: { title: string; note: string; tag: BookmarkTag }) => {
      setState((prev) => ({
        ...prev,
        bookmarks: prev.bookmarks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      }));
    },
    []
  );

  // Probe durations asynchronously with concurrency limit (3 decoders max) and immediate temporary object URL revocation!
  const probeAndPatchDurations = useCallback((videos: VideoItem[]) => {
    const fileCandidates: { id: string; file: File }[] = [];
    const handleBackedIds: string[] = [];
    const srcCandidates: { id: string; src: string }[] = [];
    for (const v of videos) {
      if (v.sourceType !== 'local' || v.duration > 0) continue;
      const sessionFile = getSessionVideoFile(v.id);
      if (sessionFile) {
        fileCandidates.push({ id: v.id, file: sessionFile });
        if (v.hasFileHandle) handleBackedIds.push(v.id);
      } else if (v.src) {
        srcCandidates.push({ id: v.id, src: v.src });
      }
    }
    const patchDuration = (vidId: string, dur: number) => {
      if (dur <= 0) return;
      setState((prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) => ({
          ...pl,
          videos: pl.videos.map((v) => (v.id === vidId && v.duration <= 0 ? { ...v, duration: dur } : v)),
        })),
      }));
    };
    if (fileCandidates.length > 0) {
      probeFileDurationsPooled(fileCandidates, patchDuration, 3)
        .catch(() => {})
        .finally(() => {
          if (handleBackedIds.length > 0) unregisterSessionVideoFiles(handleBackedIds);
        });
    }
    if (srcCandidates.length > 0) {
      probeVideoDurationsPooled(srcCandidates, patchDuration, 3).catch(() => {});
    }
  }, []);

  const handleImportPersistentFolder = useCallback(
    (
      folderName: string,
      videos: VideoItem[],
      targetPlaylistId: string | 'new',
      newPlaylistName: string | undefined,
      onPlaylistReady: (playlistId: string) => void
    ) => {
      const now = new Date().toISOString();
      if (targetPlaylistId === 'new') {
        const newId = generateId('pl');
        const newPl: Playlist = {
          id: newId,
          name: newPlaylistName || folderName,
          description: `Persistent local folder (${videos.length} videos) linked via File System Access API & IndexedDB.`,
          accentColor: '#1e4ee8',
          videos,
          createdAt: now,
          lastWatchedAt: now,
          lastVideoId: videos[0].id,
          hasPersistentFolder: true,
        };
        setState((prev) => ({
          ...prev,
          playlists: [newPl, ...prev.playlists],
          activePlaylistId: newId,
          activeVideoId: videos[0].id,
        }));
        onPlaylistReady(newId);
      } else {
        setState((prev) => ({
          ...prev,
          playlists: prev.playlists.map((pl) =>
            pl.id === targetPlaylistId
              ? {
                  ...pl,
                  videos: [...pl.videos, ...videos],
                  lastVideoId: videos[0].id,
                  lastWatchedAt: now,
                  hasPersistentFolder: true,
                }
              : pl
          ),
          activePlaylistId: targetPlaylistId,
          activeVideoId: videos[0].id,
        }));
        onPlaylistReady(targetPlaylistId);
      }
      probeAndPatchDurations(videos);
      setView('player');
    },
    [probeAndPatchDurations]
  );

  /** Connects files to lectures that are still missing (handle-only, on-demand object URL for active lecture!). */
  const applyLinks = useCallback((playlistId: string, pairs: RelinkPair[], read?: FolderRead): number => {
    const playlist = stateRef.current.playlists.find((p) => p.id === playlistId);
    const missing = new Set(
      (playlist?.videos ?? []).filter((v) => v.sourceType === 'local' && v.isEphemeral).map((v) => v.id)
    );
    const useful = pairs.filter((l) => missing.has(l.videoId));
    if (useful.length === 0) return 0;

    void saveHandlesOnly(useful);

    const activeId = stateRef.current.activeVideoId;
    const byId = new Map(
      useful.map((l) => {
        const key = `${normalizeFolder(l.found.folder ?? '')}::${normalizeTitle(stripExtension(l.found.file.name))}`;
        return [
          l.videoId,
          {
            size: l.found.file.size,
            hasHandle: Boolean(l.found.handle),
            subs: read?.subtitles.get(key) ?? [],
          },
        ] as const;
      })
    );

    setState((prev) => ({
      ...prev,
      playlists: prev.playlists.map((pl) =>
        pl.id !== playlistId
          ? pl
          : {
              ...pl,
              videos: pl.videos.map((v) => {
                const hit = byId.get(v.id);
                if (!hit || !v.isEphemeral) return v;
                const addSubs = v.subtitleTracks.length === 0 && hit.subs.length > 0;
                return {
                  ...v,
                  src: v.id === activeId ? v.src : '',
                  fileSize: hit.size,
                  isEphemeral: false,
                  hasVaultBlob: Boolean(v.hasVaultBlob),
                  hasFileHandle: hit.hasHandle || Boolean(v.hasFileHandle),
                  ...(addSubs
                    ? { subtitleTracks: hit.subs, activeSubtitleId: v.activeSubtitleId ?? hit.subs[0].id }
                    : {}),
                };
              }),
            }
      ),
    }));
    probeAndPatchDurations((playlist?.videos ?? []).filter((v) => byId.has(v.id)));
    return useful.length;
  }, [probeAndPatchDurations]);

  const rememberFolder = useCallback((playlistId: string, handle: FileSystemDirectoryHandle) => {
    void addDirectoryHandle(playlistId, handle);
    setState((prev) => ({
      ...prev,
      playlists: prev.playlists.map((pl) =>
        pl.id === playlistId && !pl.hasPersistentFolder ? { ...pl, hasPersistentFolder: true } : pl
      ),
    }));
  }, []);

  const reconnect = useCallback(
    async (playlistId: string, mode: 'saved' | 'choose') => {
      if (reconnectBusyRef.current) return;
      reconnectBusyRef.current = true;
      try {
        const chosen = mode === 'choose' ? await chooseFolder() : null;
        if (mode === 'choose' && !chosen) return;
        setReconnectBusy(true);
        const handles = chosen ? [chosen] : await getDirectoryHandles(playlistId);
        const read = await readFolders(handles, true);
        // Read the newest library now, not the one from before the scan
        const playlist = stateRef.current.playlists.find((p) => p.id === playlistId);
        if (!playlist || persistenceLockRef.current) return;
        const plan = planFolderRelink(playlist.videos, read.files);
        const connected = applyLinks(playlistId, plan.links, read);
        if (chosen && connected > 0) rememberFolder(playlistId, chosen);
        // A chosen folder without any known lecture is probably the wrong folder: do not offer its videos
        const newFiles = mode === 'saved' || plan.recognized > 0 ? plan.newFiles : [];
        if (connected > 0 && plan.notFound.length === 0 && newFiles.length === 0) {
          setReconnectResult(null);
          notify(
            `Reconnected ${connected} lecture${connected === 1 ? '' : 's'}. Your order and progress did not change.`,
            'success'
          );
          return;
        }
        setReconnectResult({
          playlistId,
          connected,
          notFound: plan.notFound,
          unclear: plan.unclear,
          newFiles,
          locked: read.locked,
          gone: read.gone,
          noFolder: handles.length === 0,
          chosen,
          read,
        });
      } finally {
        reconnectBusyRef.current = false;
        setReconnectBusy(false);
      }
    },
    [applyLinks, notify, rememberFolder]
  );

  // Must be stable: the dialog moves the focus again when this function changes
  const closeReconnect = useCallback(() => setReconnectResult(null), []);

  const handleAddNewFiles = useCallback(
    (playlistId: string, files: FoundFile[], read: FolderRead) => {
      const now = new Date().toISOString();
      const added = files.map((f) => {
        const title = stripExtension(f.file.name);
        const subs = read.subtitles.get(`${normalizeFolder(f.folder ?? '')}::${normalizeTitle(title)}`) ?? [];
        const video: VideoItem = {
          id: generateId('vid'),
          title,
          folder: f.folder ?? 'Local Imports',
          sourceType: 'local',
          src: '',
          duration: 0,
          lastPosition: 0,
          completed: false,
          watchTime: 0,
          subtitleTracks: subs,
          activeSubtitleId: subs[0]?.id,
          chapters: [],
          addedAt: now,
          fileSize: f.file.size,
          isEphemeral: false,
          hasVaultBlob: false,
          hasFileHandle: Boolean(f.handle),
        };
        return { video, found: f };
      });
      void saveHandlesOnly(added.map((a) => ({ videoId: a.video.id, found: a.found })));
      setState((prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) =>
          pl.id === playlistId ? { ...pl, videos: [...pl.videos, ...added.map((a) => a.video)] } : pl
        ),
      }));
      probeAndPatchDurations(added.map((a) => a.video));
      notify(`Added ${added.length} new lecture${added.length === 1 ? '' : 's'} at the end.`, 'success');
    },
    [notify, probeAndPatchDurations]
  );

  const handleToggleComplete = useCallback((videoId: string) => {
    const todayKey = toLocalDateKey();
    const targetVideo = stateRef.current.playlists
      .flatMap((pl) => pl.videos)
      .find((v) => v.id === videoId);
    const willBeCompleted = targetVideo ? !targetVideo.completed : false;

    setState((prev) => {
      let ownerPlaylistId: string | undefined;
      const playlists = prev.playlists.map((pl) => ({
        ...pl,
        videos: pl.videos.map((v) => {
          if (v.id !== videoId) return v;
          ownerPlaylistId = pl.id;
          return { ...v, completed: !v.completed };
        }),
      }));

      const dailyStats = willBeCompleted
        ? recordDailyPlaylistActivity(prev.dailyStats, todayKey, ownerPlaylistId, 0, 1, 1)
        : prev.dailyStats;

      const studyPlan = prev.studyPlan.map((item) =>
        item.videoId === videoId
          ? { ...item, status: (willBeCompleted ? 'completed' : 'scheduled') as PlanStatus }
          : item
      );

      return { ...prev, playlists, dailyStats, studyPlan };
    });

    if (willBeCompleted) {
      triggerConfetti();
      notify('Lesson Completed! Streak Updated 🔥', 'success');
    }
  }, [triggerConfetti, notify]);

  const handleUnlockLocalFile = useCallback(
    async (videoId: string) => {
      const url = await rehydrateLocalVideoWithPermission(videoId);
      if (!url) {
        notify('Could not reconnect saved file handle — check if the drive is connected or choose the folder.', 'info');
        return;
      }
      releaseUnusedVideoObjectUrls([videoId]);
      setState((prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) => ({
          ...pl,
          videos: pl.videos.map((v) =>
            v.id === videoId
              ? { ...v, src: url, isEphemeral: false, hasFileHandle: true }
              : v.sourceType === 'local' && v.src
              ? { ...v, src: '' }
              : v
          ),
        })),
      }));
      notify('Local video reconnected for direct playback (0 B duplicated)!', 'success');
    },
    [notify]
  );

  // Gracefully handles external SSD unplugging, moved files, or mid-session revoked permissions (Requirement 14)
  const handleLocalMediaDisconnected = useCallback(
    async (videoId: string) => {
      revokeVideoObjectUrl(videoId);
      unregisterSessionVideoFiles([videoId]);
      const retry = await acquireVideoObjectUrl(videoId);
      if (retry) {
        setState((prev) => ({
          ...prev,
          playlists: prev.playlists.map((pl) => ({
            ...pl,
            videos: pl.videos.map((v) => (v.id === videoId ? { ...v, src: retry.url, isEphemeral: false } : v)),
          })),
        }));
        return;
      }
      setState((prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) => ({
          ...pl,
          videos: pl.videos.map((v) => (v.id === videoId ? { ...v, src: '', isEphemeral: true } : v)),
        })),
      }));
      notify('Video folder or external drive disconnected. Reconnect when ready — your progress is safe.', 'info');
    },
    [notify]
  );

  // Safe legacy cache cleanup action: deletes ONLY duplicate cached blobs while preserving all handles & study progress (Requirement 12)
  const handleClearCachedVideos = useCallback(async () => {
    const { clearedCount, freedBytes } = await clearCachedVideoBlobsOnly();
    setState((prev) => ({
      ...prev,
      playlists: prev.playlists.map((pl) => ({
        ...pl,
        videos: pl.videos.map((v) => {
          if (v.sourceType !== 'local' || !v.hasVaultBlob) return v;
          const stillHasSource = Boolean(v.hasFileHandle || pl.hasPersistentFolder || getSessionVideoFile(v.id));
          if (!stillHasSource) {
            revokeVideoObjectUrl(v.id);
          }
          return {
            ...v,
            hasVaultBlob: false,
            ...(stillHasSource ? {} : { src: '', isEphemeral: true }),
          };
        }),
      })),
    }));
    notify(
      clearedCount > 0
        ? `Freed ${formatBytes(freedBytes) || '0 B'} of cached video copies (${clearedCount} ${
            clearedCount === 1 ? 'file' : 'files'
          }). All handles & progress preserved!`
        : 'No duplicate cached video copies found — Direct Folder Playback uses 0 B!',
      'success'
    );
  }, [notify]);

  // On-Demand Local Video Object URL Loader + Safe Unused Object URL Revocation (Requirement 8)
  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;
    const currentVid = activeVideo;

    if (!currentVid || currentVid.sourceType !== 'local') {
      releaseUnusedVideoObjectUrls([]);
      setState((prev) => {
        const hasAnyLocalSrc = prev.playlists.some((pl) =>
          pl.videos.some((v) => v.sourceType === 'local' && Boolean(v.src))
        );
        if (!hasAnyLocalSrc) return prev;
        return {
          ...prev,
          playlists: prev.playlists.map((pl) => ({
            ...pl,
            videos: pl.videos.map((v) => (v.sourceType === 'local' && v.src ? { ...v, src: '' } : v)),
          })),
        };
      });
      return;
    }

    releaseUnusedVideoObjectUrls([currentVid.id]);

    if (currentVid.isEphemeral) {
      return;
    }

    if (currentVid.src) {
      setState((prev) => {
        const hasInactiveLocalSrc = prev.playlists.some((pl) =>
          pl.videos.some((v) => v.sourceType === 'local' && v.id !== currentVid.id && Boolean(v.src))
        );
        if (!hasInactiveLocalSrc) return prev;
        return {
          ...prev,
          playlists: prev.playlists.map((pl) => ({
            ...pl,
            videos: pl.videos.map((v) =>
              v.sourceType === 'local' && v.id !== currentVid.id && v.src ? { ...v, src: '' } : v
            ),
          })),
        };
      });
      return;
    }

    void acquireVideoObjectUrl(currentVid.id).then((acquired) => {
      if (cancelled) return;
      if (acquired) {
        releaseUnusedVideoObjectUrls([currentVid.id]);
        setState((prev) => ({
          ...prev,
          playlists: prev.playlists.map((pl) => ({
            ...pl,
            videos: pl.videos.map((v) => {
              if (v.id === currentVid.id) {
                return {
                  ...v,
                  src: acquired.url,
                  isEphemeral: false,
                  fileSize: acquired.fileSize ?? v.fileSize,
                };
              }
              return v.sourceType === 'local' && v.src ? { ...v, src: '' } : v;
            }),
          })),
        }));
      } else {
        setState((prev) => ({
          ...prev,
          playlists: prev.playlists.map((pl) => ({
            ...pl,
            videos: pl.videos.map((v) =>
              v.id === currentVid.id ? { ...v, src: '', isEphemeral: true } : v
            ),
          })),
        }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isHydrated, activeVideo?.id, activeVideo?.sourceType, activeVideo?.isEphemeral, activeVideo?.src]);

  const handleQueuePdfCaptures = useCallback(
    (items: Omit<PdfQueueItem, 'id' | 'videoId' | 'playlistId' | 'createdAt'>[]) => {
      if (!activeVideo || !activePlaylist || items.length === 0) return;
      const now = new Date().toISOString();
      const additions: PdfQueueItem[] = items.map((it) => ({
        ...it,
        id: generateId('pdfq'),
        videoId: activeVideo.id,
        playlistId: activePlaylist.id,
        createdAt: now,
      }));
      setState((prev) => ({
        ...prev,
        pdfQueue: [...prev.pdfQueue, ...additions],
      }));
    },
    [activeVideo, activePlaylist]
  );

  const handleDeletePdfQueueItem = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      pdfQueue: prev.pdfQueue.filter((q) => q.id !== id),
    }));
  }, []);

  // Export ALL Queued Pause Edits & Bookmarks for the active video as 1 Pro Landscape PDF in natural creation order (never scrambled by video timing!)
  const handleExportCombinedPdf = useCallback(
    async (extraCaptures?: Omit<PdfQueueItem, 'id' | 'videoId' | 'playlistId' | 'createdAt'>[]) => {
      if (!activeVideo || !activePlaylist) return;
      const curr = stateRef.current;
      const vidBookmarks = curr.bookmarks.filter((b) => b.videoId === activeVideo.id);
      const vidQueued = curr.pdfQueue.filter((q) => q.videoId === activeVideo.id);

      type CombinedEntry = {
        id: string;
        label: string;
        note?: string;
        rawImg?: string;
        width?: number;
        height?: number;
      };

      const entries: CombinedEntry[] = [
        ...vidQueued.map((q, idx) => ({
          id: q.id,
          label: q.label || `Slide ${idx + 1}`,
          note: q.note,
          rawImg: q.jpegDataUrl,
          width: q.width,
          height: q.height,
        })),
        ...(extraCaptures ?? []).map((ex, idx) => ({
          id: `extra-${idx}`,
          label: ex.label || `Slide ${vidQueued.length + idx + 1}`,
          note: ex.note,
          rawImg: ex.jpegDataUrl,
          width: ex.width,
          height: ex.height,
        })),
        ...vidBookmarks.map((b, idx) => ({
          id: b.id,
          label: b.title || `Note ${idx + 1}`,
          note: b.note || b.title,
          rawImg: b.thumbnail,
        })),
      ];

      if (entries.length === 0) {
        notify('No bookmarks or pause captures to export yet.', 'info');
        return;
      }

      const pdfCaptures: PdfCaptureItem[] = [];
      const textOnlyNotes: string[] = [];

      for (const entry of entries) {
        if (entry.rawImg) {
          const normalized = await normalizeImageToJpeg(entry.rawImg, 1600);
          if (normalized) {
            pdfCaptures.push({
              id: entry.id,
              label: entry.label,
              note: entry.note,
              jpegDataUrl: normalized.jpegDataUrl,
              width: normalized.width,
              height: normalized.height,
            });
            continue;
          }
        }
        if (entry.note) {
          textOnlyNotes.push(entry.note);
        }
      }

      downloadStudyPdf({
        videoTitle: activeVideo.title,
        playlistName: activePlaylist.name,
        noteText: textOnlyNotes.join('\n\n'),
        captures: pdfCaptures,
      });
      notify(
        `Exported 1 combined PDF with ${pdfCaptures.length} image capture${pdfCaptures.length === 1 ? '' : 's'}!`,
        'success'
      );
    },
    [activeVideo, activePlaylist, notify]
  );

  const handleBumpHeatmap = useCallback(
    (videoId: string, timeSec: number, durSec: number, weight = 1) => {
      setState((prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) => ({
          ...pl,
          videos: pl.videos.map((v) =>
            v.id === videoId
              ? { ...v, heatmapBuckets: bumpHeatmapBucket(v.heatmapBuckets, timeSec, durSec, weight) }
              : v
          ),
        })),
      }));
    },
    []
  );

  const handleReorderVideo = useCallback(
    (fromVideoId: string, toVideoId: string) => {
      if (!activePlaylist) return;
      setState((prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) => {
          if (pl.id !== activePlaylist.id) return pl;
          const fromIdx = pl.videos.findIndex((v) => v.id === fromVideoId);
          const toIdx = pl.videos.findIndex((v) => v.id === toVideoId);
          if (fromIdx === -1 || toIdx === -1) return pl;
          return { ...pl, videos: reorderArray(pl.videos, fromIdx, toIdx) };
        }),
      }));
      notify('Playlist order updated', 'info');
    },
    [activePlaylist, notify]
  );

  const handleSetPlaylistCover = useCallback(() => {
    if (!activePlaylist) return;
    const thumb = playerControllerRef.current?.captureThumbnail();
    if (!thumb) {
      notify('Load or play a local/demo video to capture cover art', 'info');
      return;
    }
    setState((prev) => ({
      ...prev,
      playlists: prev.playlists.map((pl) =>
        pl.id === activePlaylist.id ? { ...pl, coverThumbnail: thumb } : pl
      ),
    }));
    notify('Updated course cover art on My Playlists Hub!', 'success');
  }, [activePlaylist, notify]);

  // Removing a lecture. It leaves the library at once, but its video copy stays until the undo time is over.
  const handleDeleteVideo = useCallback((videoId: string, byKeyboard: boolean) => {
    const result = removeLecture(stateRef.current, videoId);
    if (!result) return;
    if (result.removed.openedInstead !== null) {
      setAbRange({ a: null, b: null });
      pendingSeekRef.current = null;
    }
    void markMediaRemoved(videoId);
    setRemovedLectures((prev) => [...prev, { ...result.removed, byKeyboard }]);
    setState((prev) => removeLecture(prev, videoId)?.state ?? prev);
  }, []);

  // The last removed lecture comes back first. Without its playlist, a lecture cannot come back.
  const undoItems = useMemo(
    () => removedLectures.filter((r) => state.playlists.some((pl) => pl.id === r.playlistId)),
    [removedLectures, state.playlists]
  );
  const undoItem = undoItems[undoItems.length - 1];

  const handleUndoRemove = useCallback(
    (item: UndoItem) => {
      if (persistenceLockRef.current) return;
      void unmarkMediaRemoved(item.video.id);
      if (stateRef.current.activeVideoId === item.openedInstead) {
        setAbRange({ a: null, b: null });
        pendingSeekRef.current = null;
      }
      setRemovedLectures((prev) => prev.filter((r) => r !== item));
      setState((prev) => restoreLecture(prev, item));
      notify(`"${item.video.title}" is back.`, 'success');
    },
    [notify]
  );

  const handleUndoTimeOver = useCallback(() => {
    removedLecturesRef.current.forEach((r) => {
      revokeVideoObjectUrl(r.video.id);
      unregisterSessionVideoFiles([r.video.id]);
      if (r.video.src.startsWith('blob:')) URL.revokeObjectURL(r.video.src);
    });
    setRemovedLectures([]);
    // During a restore or after a storage error, the next start decides
    if (backupDialogOpen || persistenceLockRef.current || emergencyBackupModeRef.current) return;
    void cleanRemovedMedia(stateRef.current, lectureIds(savedCopyRef.current.state));
  }, [backupDialogOpen]);

  // The app was closed during the undo time: delete the video copies now
  useEffect(() => {
    if (!mediaCheckDone || backupDialogOpen || emergencyBackupModeRef.current) return;
    const id = window.setTimeout(() => {
      if (!maySave()) return;
      void cleanRemovedMedia(
        stateRef.current,
        removedLecturesRef.current.map((r) => r.video.id)
      );
    }, 3000);
    return () => window.clearTimeout(id);
  }, [mediaCheckDone, backupDialogOpen, maySave]);

  const handleAddBookmark = useCallback(
    (data: { timestamp: number; title: string; note: string; tag: BookmarkTag; thumbnail?: string }) => {
      if (!activeVideo || !activePlaylist) return;
      const bm: Bookmark = {
        id: generateId('bm'),
        videoId: activeVideo.id,
        playlistId: activePlaylist.id,
        timestamp: data.timestamp,
        title: data.title,
        note: data.note,
        tag: data.tag,
        thumbnail: data.thumbnail,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, bookmarks: [bm, ...prev.bookmarks] }));
    },
    [activeVideo, activePlaylist]
  );

  const handleBulkImportSubtitles = useCallback(
    async (
      rawEntries: SubtitleFileEntry[] | FileList | File[],
      targetPlaylistId?: string
    ) => {
      const curr = stateRef.current;
      const targetPl =
        (targetPlaylistId && targetPlaylistId !== 'new'
          ? curr.playlists.find((p) => p.id === targetPlaylistId)
          : undefined) ??
        curr.playlists.find((p) => p.id === curr.activePlaylistId) ??
        curr.playlists[0];

      if (!targetPl || targetPl.videos.length === 0) {
        notify('Load a video playlist first before attaching .SRT / .VTT captions.', 'info');
        return;
      }

      const entries: SubtitleFileEntry[] = Array.isArray(rawEntries) && rawEntries.length > 0 && 'file' in rawEntries[0]
        ? (rawEntries as SubtitleFileEntry[])
        : Array.from(rawEntries as FileList | File[])
            .filter(isSubtitleFile)
            .map((file) => ({ file }));

      if (entries.length === 0) {
        notify('No .SRT or .VTT subtitle files found.', 'info');
        return;
      }

      const result = await parseAndMatchSubtitleEntries(targetPl.videos, entries);
      if (result.matchedTracksCount === 0) {
        notify(
          `Could not match ${entries.length} subtitle ${entries.length === 1 ? 'file' : 'files'} to videos in "${targetPl.name}". Check numbering or titles.`,
          'info'
        );
        return;
      }

      setState((prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) => {
          if (pl.id !== targetPl.id) return pl;
          // Re-run pure merge against latest playlist videos so concurrent duration probes are never overwritten
          return {
            ...pl,
            videos: pl.videos.map((v) => {
              const updated = result.updatedVideos.find((uv) => uv.id === v.id);
              return updated
                ? {
                    ...v,
                    subtitleTracks: updated.subtitleTracks,
                    activeSubtitleId: updated.activeSubtitleId,
                  }
                : v;
            }),
          };
        }),
      }));

      const unmatchedNote =
        result.unmatchedFileNames.length > 0
          ? ` (${result.unmatchedFileNames.length} unmatched)`
          : '';
      notify(
        `Attached ${result.matchedTracksCount} caption ${result.matchedTracksCount === 1 ? 'track' : 'tracks'} across ${result.matchedVideosCount}/${targetPl.videos.length} videos!${unmatchedNote}`,
        'success'
      );
    },
    [notify]
  );

  const handleQuickPickSubtitleFolder = useCallback(
    async (targetPlaylistId?: string) => {
      if (!supportsFileSystemAccess()) {
        setImportTarget(targetPlaylistId ?? (stateRef.current.activePlaylistId || 'new'));
        return;
      }
      const picked = await pickSubtitleFolderEntries();
      if (!picked) return;
      if (picked.entries.length === 0) {
        notify(`No .SRT or .VTT files found in "${picked.folderName}".`, 'info');
        return;
      }
      await handleBulkImportSubtitles(picked.entries, targetPlaylistId);
    },
    [handleBulkImportSubtitles, notify]
  );

  const handleImportLocalFiles = useCallback(
    async (
      files: FileList | File[],
      targetPlaylistId: string | 'new',
      newPlaylistName?: string,
      fileHandles?: Map<File, FileSystemFileHandle>
    ) => {
      const fileArray = Array.from(files);
      const subtitleFiles = fileArray.filter(isSubtitleFile);
      // Smart ordering: numbered files sort numerically; random-named files keep EXACT user selection order!
      const videoFiles = sortLocalFilesSmart(fileArray.filter(isVideoFile));
      if (videoFiles.length === 0) {
        if (subtitleFiles.length > 0) {
          await handleBulkImportSubtitles(
            subtitleFiles,
            targetPlaylistId !== 'new' ? targetPlaylistId : undefined
          );
        }
        return;
      }

      const now = new Date().toISOString();
      const targetExistingPl =
        targetPlaylistId !== 'new'
          ? stateRef.current.playlists.find((p) => p.id === targetPlaylistId)
          : undefined;

      // Connect missing lectures first. Only files that belong to no missing lecture are added as new.
      const folderOf = (file: File): string | null => {
        const parts = ((file as File & { webkitRelativePath?: string }).webkitRelativePath || '').split('/').filter(Boolean);
        return parts.length > 2 ? parts.slice(1, -1).join(' / ') : parts.length === 2 ? parts[0] : null;
      };
      const picked = planPickedRelink(
        targetExistingPl?.videos ?? [],
        videoFiles.map((file) => ({ file, folder: folderOf(file) })),
        stateRef.current.activeVideoId
      );
      const relinkMap = new Map<string, { file: File; handle?: FileSystemFileHandle }>();
      picked.links.forEach((l) =>
        relinkMap.set(l.videoId, {
          file: l.found.file,
          handle: fileHandles?.get(l.found.file),
        })
      );
      const unclearText = `${picked.unclear.length} file${picked.unclear.length === 1 ? ' was' : 's were'} not added: more than one lecture has this name. Use Choose Folder.`;
      if (picked.links.length === 0 && picked.newFiles.length === 0) {
        notify(unclearText, 'info');
        return;
      }
      const brandNewEntries: { video: VideoItem; file: File; handle?: FileSystemFileHandle }[] = [];

      picked.newFiles.forEach(({ file, folder: knownFolder }) => {
        const folder = knownFolder ?? 'Local Imports';
        const base = stripExtension(file.name);
        const handle = fileHandles?.get(file);

        const vid: VideoItem = {
          id: generateId('vid'),
          title: base,
          folder,
          sourceType: 'local',
          src: '',
          duration: 0,
          lastPosition: 0,
          completed: false,
          watchTime: 0,
          subtitleTracks: [],
          chapters: [],
          addedAt: now,
          fileSize: file.size,
          isEphemeral: false,
          hasVaultBlob: false,
          hasFileHandle: Boolean(handle),
        };
        brandNewEntries.push({ video: vid, file, handle });
      });

      let newVideos = brandNewEntries.map((x) => x.video);
      let preMatchedExistingMap: Map<string, { subtitleTracks: VideoItem['subtitleTracks']; activeSubtitleId?: string }> | null = null;
      if (subtitleFiles.length > 0) {
        const candidatePool = [...(targetExistingPl?.videos ?? []), ...newVideos];
        const subResult = await parseAndMatchSubtitleEntries(
          candidatePool,
          subtitleFiles.map((file) => ({ file }))
        );
        if (subResult.matchedTracksCount > 0) {
          const updatedById = new Map(subResult.updatedVideos.map((v) => [v.id, v]));
          newVideos = newVideos.map((nv) => updatedById.get(nv.id) ?? nv);
          preMatchedExistingMap = new Map();
          for (const ev of targetExistingPl?.videos ?? []) {
            const u = updatedById.get(ev.id);
            if (u && u.subtitleTracks !== ev.subtitleTracks) {
              preMatchedExistingMap.set(ev.id, {
                subtitleTracks: u.subtitleTracks,
                activeSubtitleId: u.activeSubtitleId,
              });
            }
          }
        }
      }

      // Store ONLY lightweight FileSystemFileHandles in IndexedDB (or volatile session File references when handles are unavailable)
      const handleBatch: { videoId: string; handle: FileSystemFileHandle }[] = [];
      for (const [vidId, entry] of relinkMap.entries()) {
        if (entry.handle) handleBatch.push({ videoId: vidId, handle: entry.handle });
        else registerSessionVideoFile(vidId, entry.file);
      }
      for (const entry of brandNewEntries) {
        if (entry.handle) handleBatch.push({ videoId: entry.video.id, handle: entry.handle });
        else registerSessionVideoFile(entry.video.id, entry.file);
      }
      if (handleBatch.length > 0) {
        void saveFileHandlesBatch(handleBatch);
      }

      setState((prev) => {
        const shouldCreateNew =
          targetPlaylistId === 'new' || !prev.playlists.some((p) => p.id === targetPlaylistId);
        if (shouldCreateNew) {
          const firstRel = (videoFiles[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
          const inferredName = newPlaylistName || firstRel.split('/')[0] || `Local Playlist (${newVideos.length} videos)`;
          const newPl: Playlist = {
            id: generateId('pl'),
            name: inferredName,
            description: '',
            accentColor: '#4452ff',
            videos: newVideos,
            createdAt: now,
            lastVideoId: newVideos[0].id,
          };
          return {
            ...prev,
            playlists: [newPl, ...prev.playlists],
            activePlaylistId: newPl.id,
            activeVideoId: newVideos[0].id,
          };
        }

        const playlists = prev.playlists.map((pl) => {
          if (pl.id !== targetPlaylistId) return pl;
          const updatedExisting = pl.videos.map((v) => {
            const relinked = relinkMap.get(v.id);
            const subPatch = preMatchedExistingMap?.get(v.id);
            if (!relinked && !subPatch) return v;
            return {
              ...v,
              ...(relinked
                ? {
                    src: '',
                    fileSize: relinked.file.size,
                    isEphemeral: false,
                    hasVaultBlob: Boolean(v.hasVaultBlob),
                    hasFileHandle: Boolean(relinked.handle) || Boolean(v.hasFileHandle),
                  }
                : {}),
              ...(subPatch ?? {}),
            };
          });
          const merged = [...updatedExisting, ...newVideos];
          const nextActiveId = newVideos[0]?.id ?? pl.lastVideoId ?? merged[0]?.id ?? '';
          return {
            ...pl,
            videos: merged,
            lastVideoId: nextActiveId,
          };
        });
        const targetAfter = playlists.find((p) => p.id === targetPlaylistId);
        return {
          ...prev,
          playlists,
          activePlaylistId: targetPlaylistId,
          activeVideoId: newVideos[0]?.id ?? targetAfter?.lastVideoId ?? targetAfter?.videos[0]?.id ?? prev.activeVideoId,
        };
      });

      const relinkedVideosForProbe = (targetExistingPl?.videos ?? []).filter((v) => relinkMap.has(v.id));
      probeAndPatchDurations([...relinkedVideosForProbe, ...newVideos]);
      notify(
        relinkMap.size > 0 && newVideos.length === 0
          ? `Reconnected ${relinkMap.size} local video${relinkMap.size === 1 ? '' : 's'} for direct playback (0 B duplicated)!`
          : `Linked ${newVideos.length + relinkMap.size} local video${newVideos.length + relinkMap.size === 1 ? '' : 's'} for direct playback (0 B duplicated)!`,
        'success'
      );
      if (picked.unclear.length > 0) notify(unclearText, 'info');
      setView('player');
    },
    [probeAndPatchDurations, notify, handleBulkImportSubtitles]
  );

  const handleImportUrls = useCallback(
    (
      items: { url: string; title: string; youtubeId?: string; thumbnailUrl?: string }[],
      targetPlaylistId: string | 'new',
      newPlaylistName?: string
    ) => {
      if (items.length === 0) return;
      const now = new Date().toISOString();
      const newVideos: VideoItem[] = items.map((item) => ({
        id: generateId('vid'),
        title: item.title,
        folder: 'Videos',
        sourceType: item.youtubeId ? 'youtube' : 'url',
        src: item.url,
        youtubeId: item.youtubeId,
        duration: 0,
        lastPosition: 0,
        completed: false,
        watchTime: 0,
        subtitleTracks: [],
        chapters: [],
        addedAt: now,
      }));
      const firstThumb = items.find((i) => i.thumbnailUrl)?.thumbnailUrl;
      const hasYt = items.some((i) => Boolean(i.youtubeId));

      setState((prev) => {
        const shouldCreateNew =
          targetPlaylistId === 'new' || !prev.playlists.some((p) => p.id === targetPlaylistId);
        if (shouldCreateNew) {
          const newPl: Playlist = {
            id: generateId('pl'),
            name: newPlaylistName || (newVideos.length === 1 ? newVideos[0].title : `Web Playlist (${newVideos.length} videos)`),
            description: hasYt ? 'YouTube study playlist' : 'Direct external video playlist',
            accentColor: hasYt ? '#e11d48' : '#8b68cc',
            coverThumbnail: firstThumb,
            videos: newVideos,
            createdAt: now,
            lastWatchedAt: now,
            lastVideoId: newVideos[0].id,
          };
          return {
            ...prev,
            playlists: [newPl, ...prev.playlists],
            activePlaylistId: newPl.id,
            activeVideoId: newVideos[0].id,
          };
        }
        return {
          ...prev,
          playlists: prev.playlists.map((pl) =>
            pl.id === targetPlaylistId
              ? {
                  ...pl,
                  coverThumbnail: pl.coverThumbnail || firstThumb,
                  videos: [...pl.videos, ...newVideos],
                  lastVideoId: newVideos[0].id,
                  lastWatchedAt: now,
                }
              : pl
          ),
          activePlaylistId: targetPlaylistId,
          activeVideoId: newVideos[0].id,
        };
      });
      notify(
        newVideos.length === 1 ? `Added "${newVideos[0].title}"` : `Added ${newVideos.length} video links!`,
        'success'
      );
      setView('player');
    },
    [notify]
  );

  const handleSelectTheme = (next: ThemeMode) => {
    updateSettings((prev) => ({ ...prev, theme: next }));
    const label = THEME_OPTIONS.find((t) => t.id === next)?.label ?? next;
    notify(`Theme switched to ${label}`, 'info');
  };

  const handleCycleLoopMode = () => {
    const order: LoopMode[] = ['off', 'single', 'playlist'];
    const idx = order.indexOf(loopMode === 'ab' ? 'off' : loopMode);
    setLoopMode(order[(idx + 1) % order.length]);
  };

  // Study Timer controls
  const handleToggleTimerRun = useCallback(() => {
    setStudyTimer((prev) => {
      if (prev.running) {
        timerTargetEndRef.current = null;
        return { ...prev, running: false };
      }
      const nextRemaining = prev.remainingSec > 0 ? prev.remainingSec : prev.durationMin * 60;
      timerTargetEndRef.current = Date.now() + nextRemaining * 1000;
      return { ...prev, running: true, remainingSec: nextRemaining };
    });
  }, []);

  const handleResetTimer = useCallback(() => {
    timerTargetEndRef.current = null;
    setStudyTimer((prev) => ({ ...prev, running: false, remainingSec: prev.durationMin * 60 }));
  }, []);

  const handleSelectTimerMinutes = useCallback((minutes: number) => {
    timerTargetEndRef.current = null;
    setStudyTimer((prev) => ({
      ...prev,
      durationMin: minutes,
      remainingSec: minutes * 60,
      running: false,
    }));
  }, []);

  const handleToggleTimerPauseOnEnd = useCallback((pauseOnEnd: boolean) => {
    setStudyTimer((prev) => ({ ...prev, pauseOnEnd }));
  }, []);

  const handleSleepBreakStayPaused = useCallback(() => {
    setSleepBreakOverlay(null);
    timerTargetEndRef.current = null;
    setStudyTimer((prev) => ({ ...prev, running: false, remainingSec: prev.durationMin * 60 }));
  }, []);

  const handleSleepBreakResume = useCallback(() => {
    setSleepBreakOverlay(null);
    timerTargetEndRef.current = null;
    setStudyTimer((prev) => ({ ...prev, running: false, remainingSec: prev.durationMin * 60 }));
    playerControllerRef.current?.play();
  }, []);

  const handleSleepBreakExtend15 = useCallback(() => {
    setSleepBreakOverlay(null);
    timerTargetEndRef.current = Date.now() + 15 * 60 * 1000;
    setStudyTimer((prev) => ({
      ...prev,
      durationMin: 15,
      remainingSec: 15 * 60,
      running: true,
    }));
    playerControllerRef.current?.play();
    notify('Sleep timer extended by +15 min', 'info');
  }, [notify]);

  const handleDeletePlaylist = useCallback(
    (plId: string) => {
      const curr = stateRef.current;
      const targetPl = curr.playlists.find((p) => p.id === plId);
      if (!targetPl) return;
      if (!window.confirm(`Delete "${targetPl.name}" and its linked bookmarks/flashcards?`)) {
        return;
      }
      // Revoke all local blob URLs & free Permanent Media Vault blobs for deleted playlist
      targetPl.videos.forEach((v) => {
        if (v.src.startsWith('blob:')) URL.revokeObjectURL(v.src);
      });
      deleteVideoAssets(targetPl.videos.map((v) => v.id)).catch(() => {});
      deleteDirectoryHandle(plId).catch(() => {});
      setState((prev) => {
        const remaining = prev.playlists.filter((p) => p.id !== plId);
        const nextPl = remaining[0];
        return {
          ...prev,
          playlists: remaining,
          activePlaylistId: prev.activePlaylistId === plId ? nextPl?.id ?? '' : prev.activePlaylistId,
          activeVideoId: prev.activePlaylistId === plId ? nextPl?.videos[0]?.id ?? '' : prev.activeVideoId,
          bookmarks: prev.bookmarks.filter((b) => b.playlistId !== plId),
          pdfQueue: prev.pdfQueue.filter((q) => q.playlistId !== plId),
          flashcards: prev.flashcards.filter((c) => c.playlistId !== plId),
          studyPlan: prev.studyPlan.filter((s) => s.playlistId !== plId),
        };
      });
      if (curr.playlists.length <= 1) {
        setMiniActive(false);
        setView('home');
      }
      notify(`Deleted "${targetPl.name}"`, 'info');
    },
    [notify]
  );

  const handleUpdatePlaylistMeta = useCallback(
    (
      playlistId: string,
      patch: { name: string; description: string; coverThumbnail?: string; accentColor: string }
    ) => {
      setState((prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) =>
          pl.id === playlistId ? { ...pl, ...patch } : pl
        ),
      }));
      notify('Playlist details & cover updated!', 'success');
    },
    [notify]
  );

  const hasStressDemos = useMemo(
    () => state.playlists.some((p) => p.id.startsWith('pl-stress-')),
    [state.playlists]
  );

  const handleLoadStress50Videos = useCallback(() => {
    const stressPl = buildStressTest50VideosPlaylist();
    setState((prev) => ({
      ...prev,
      playlists: [stressPl, ...prev.playlists.filter((p) => p.id !== stressPl.id)],
      activePlaylistId: stressPl.id,
      activeVideoId: stressPl.lastVideoId || stressPl.videos[0].id,
    }));
    notify('Added 50-Video copyright-free demo playlist!', 'success');
  }, [notify]);

  const handleLoadStress50Playlists = useCallback(() => {
    const stressLists = buildStressTest50Playlists();
    setState((prev) => {
      const keep = prev.playlists.filter((p) => !p.id.startsWith('pl-stress-grid-'));
      return {
        ...prev,
        playlists: [...keep, ...stressLists],
        activePlaylistId: prev.activePlaylistId || stressLists[0].id,
        activeVideoId: prev.activeVideoId || stressLists[0].videos[0].id,
      };
    });
    notify('Added 50 copyright-free demo playlists!', 'success');
  }, [notify]);

  const handleClearStressDemos = useCallback(() => {
    setState((prev) => {
      const remaining = prev.playlists.filter((p) => !p.id.startsWith('pl-stress-'));
      const validPlIds = new Set(remaining.map((p) => p.id));
      const nextPl = remaining[0];
      return {
        ...prev,
        playlists: remaining,
        activePlaylistId: validPlIds.has(prev.activePlaylistId) ? prev.activePlaylistId : nextPl?.id ?? '',
        activeVideoId: validPlIds.has(prev.activePlaylistId) ? prev.activeVideoId : nextPl?.videos[0]?.id ?? '',
        bookmarks: prev.bookmarks.filter((b) => validPlIds.has(b.playlistId)),
        flashcards: prev.flashcards.filter((c) => validPlIds.has(c.playlistId)),
        studyPlan: prev.studyPlan.filter((s) => validPlIds.has(s.playlistId)),
      };
    });
    notify('Removed all demo stress-test playlists', 'info');
  }, [notify]);

  const editingPlaylist = useMemo(
    () => (editingPlaylistId ? state.playlists.find((p) => p.id === editingPlaylistId) ?? null : null),
    [editingPlaylistId, state.playlists]
  );

  const anyModalOpen = Boolean(
    importTarget !== null ||
      showCommandPalette ||
      showQuickMenu ||
      customizeModalTab !== null ||
      editingPlaylistId !== null ||
      showSignInScreen ||
      showPwaInstallModal ||
      backupDialogOpen ||
      reconnectResult !== null ||
      tabNotice !== null ||
      sleepBreakOverlay !== null
  );

  const activeThemeId = state.settings.theme;

  if (showSignInScreen) {
    return (
      <>
        <LocalLoginScreen
          settings={state.settings}
          playlistCount={state.playlists.length}
          bookmarkCount={state.bookmarks.length}
          onSignIn={(displayName, studyGoal) => {
            updateSettings((prev) => ({
              ...prev,
              profile: { ...prev.profile, displayName, studyGoal, signedIn: true },
            }));
            setShowSignInScreen(false);
            notify(`Welcome back, ${displayName}!`, 'success');
          }}
          onSelectTheme={handleSelectTheme}
          onResetLocalPin={() => {
            updateSettings((prev) => ({
              ...prev,
              profile: { ...prev.profile, pinEnabled: false, pinCode: undefined },
            }));
            notify('Local PIN lock removed (all courses & notes intact)', 'info');
          }}
        />
        <TabNotice
          kind={tabNotice}
          onReload={() => window.location.reload()}
          onUseThisTab={handleUseThisTab}
          busy={takingOver}
          onContinueAnyway={
            tabNotice === 'storage-error' ? () => continueAfterStorageErrorRef.current?.() : undefined
          }
        />
      </>
    );
  }

  return (
    <div className="app-shell">
      {/* Desktop / PC / Laptop Only Guard (Shown automatically on Mobile & Tablet screens < 1024px) */}
      <div className="desktop-only-guard" role="alert" aria-live="polite">
        <div className="desktop-only-card">
          <div className="desktop-only-badge">PC · DESKTOP · LAPTOP ONLY</div>
          <h1>Open on Desktop or Laptop</h1>
          <p>
            Smart Video Player Pro is designed exclusively for PC, Desktop, and Laptop screens (1024px+).
            Mobile phones and tablets are not supported — please open this app on your computer.
          </p>
        </div>
      </div>

      {/* Persistent Player Workspace — Calm 2-Column with Mini-Rail Collapse & Free-Draggable Mini-Player */}
      {activePlaylist && (
        <div
          ref={miniHostRef}
          className={
            view === 'player'
              ? `sp-player-shell ${theaterMode ? 'theater' : ''} ${
                  !showLeftPanel ? 'sidebar-collapsed' : ''
                }`
              : miniActive
              ? `player-mini-host size-${miniSize} ${miniPos ? 'is-custom-pos' : 'corner-bottom-right'} ${
                  miniDragging ? 'is-dragging' : ''
                }`
              : 'player-mini-host is-hidden'
          }
          style={
            view !== 'player' && miniActive && miniPos
              ? { left: miniPos.x, top: miniPos.y, right: 'auto', bottom: 'auto' }
              : undefined
          }
          role={view === 'player' ? 'main' : undefined}
        >
          {view === 'player' && (
            <div className={`sp-sidebar-slide-wrap ${showLeftPanel && !theaterMode ? 'is-open' : 'is-collapsed'}`}>
              <PlaylistSidebar
                playlists={state.playlists}
                activePlaylist={activePlaylist}
                activeVideoId={activeVideo?.id ?? ''}
                collapsed={theaterMode || !showLeftPanel}
                mediaCheckDone={mediaCheckDone}
                onGoHome={() => navigateView('home')}
                onToggleCollapse={() => {
                  if (theaterMode) {
                    setTheaterMode(false);
                    setShowLeftPanel(true);
                  } else {
                    setShowLeftPanel((v) => !v);
                  }
                }}
                onSelectPlaylist={(plId) => {
                  const pl = state.playlists.find((p) => p.id === plId);
                  if (pl && pl.videos[0]) selectVideo(pl.id, pl.lastVideoId || pl.videos[0].id);
                }}
                onSelectVideo={(vidId) => selectVideo(activePlaylist.id, vidId)}
                onReorderVideo={handleReorderVideo}
                onToggleComplete={handleToggleComplete}
                onDeleteVideo={handleDeleteVideo}
                onOpenImportModal={() => setImportTarget(activePlaylist.id)}
                onBulkLoadSubtitleFolder={() => void handleQuickPickSubtitleFolder(activePlaylist.id)}
                onDropFiles={(files) => handleImportLocalFiles(files, activePlaylist.id)}
              />
            </div>
          )}

          <VideoPlayerStage
            key="persistent-video-stage"
            playlist={activePlaylist}
            video={activeVideo}
            playlistName={activePlaylist.name}
            streakCount={streaks.current}
            skipIntroSeconds={activePlaylist.skipIntroSeconds ?? 0}
            skipOutroSeconds={activePlaylist.skipOutroSeconds ?? 0}
            hasPersistentFolder={Boolean(activePlaylist.hasPersistentFolder)}
            miniMode={view !== 'player'}
            miniSize={miniSize}
            onMiniDragStart={handleMiniDragStart}
            onMiniDragReset={() => setMiniPos(null)}
            bookmarks={state.bookmarks}
            pdfQueue={state.pdfQueue}
            settings={state.settings}
            theaterMode={theaterMode}
            showLeftPanel={showLeftPanel}
            loopMode={loopMode}
            abRange={abRange}
            studyTimer={studyTimer}
            onToggleTimerRun={handleToggleTimerRun}
            onResetTimer={handleResetTimer}
            onSelectTimerMinutes={handleSelectTimerMinutes}
            onToggleTimerPauseOnEnd={handleToggleTimerPauseOnEnd}
            sleepBreakDurationMin={sleepBreakOverlay?.durationMin ?? null}
            onSleepBreakStayPaused={handleSleepBreakStayPaused}
            onSleepBreakResume={handleSleepBreakResume}
            onSleepBreakExtend15={handleSleepBreakExtend15}
            shortcutsDisabled={anyModalOpen}
            pendingSeekRef={pendingSeekRef}
            controllerRef={playerControllerRef}
            onUpdateSettings={updateSettings}
            onToggleTheater={() => {
              setTheaterMode((t) => !t);
            }}
            onToggleLeftPanel={() => {
              setTheaterMode(false);
              setShowLeftPanel((v) => !v);
            }}
            onBumpHeatmap={handleBumpHeatmap}
            onToggleMiniSize={() => setMiniSize((s) => (s === 'compact' ? 'medium' : 'compact'))}
            onActivateMiniFallback={() => {
              setMiniActive(true);
              navigateView('home');
            }}
            onCycleLoopMode={handleCycleLoopMode}
            onSetAbRange={setAbRange}
            onVideoProgress={handleVideoProgress}
            onVideoEnded={handleVideoEnded}
            onPrevVideo={() => navigateRelativeVideo(-1)}
            onNextVideo={() => navigateRelativeVideo(1)}
            onSaveBookmarkNote={handleAddBookmark}
            onUpdateBookmark={handleUpdateBookmark}
            onDeleteBookmark={(id) =>
              setState((prev) => ({ ...prev, bookmarks: prev.bookmarks.filter((b) => b.id !== id) }))
            }
            onQueuePdfCaptures={handleQueuePdfCaptures}
            onDeletePdfQueueItem={handleDeletePdfQueueItem}
            onExportCombinedPdf={handleExportCombinedPdf}
            onToggleComplete={handleToggleComplete}
            onRegrantFolderAccess={() => reconnect(activePlaylist.id, 'saved')}
            onChooseFolder={() => reconnect(activePlaylist.id, 'choose')}
            reconnectBusy={reconnectBusy}
            onUnlockLocalFile={handleUnlockLocalFile}
            onLocalMediaDisconnected={handleLocalMediaDisconnected}
            onExpandFromMini={() => navigateView('player')}
            onCloseMini={() => {
              playerControllerRef.current?.pause();
              setMiniActive(false);
            }}
            onDropFiles={(files) => handleImportLocalFiles(files, activePlaylist.id)}
            onOpenImportModal={() => setImportTarget(activePlaylist.id)}
            onOpenShortcuts={() => navigateView('docs')}
            onOpenQuickMenu={() => setShowQuickMenu(true)}
            onUpdateVideoTitle={(videoId, nextTitle) => {
              setState((prev) => ({
                ...prev,
                playlists: prev.playlists.map((pl) => ({
                  ...pl,
                  videos: pl.videos.map((v) => (v.id === videoId ? { ...v, title: nextTitle } : v)),
                })),
              }));
            }}
            onAddSubtitleTrack={(videoId, track) => {
              setState((prev) => ({
                ...prev,
                playlists: prev.playlists.map((pl) => ({
                  ...pl,
                  videos: pl.videos.map((v) =>
                    v.id === videoId
                      ? {
                          ...v,
                          subtitleTracks: [...v.subtitleTracks, track],
                          activeSubtitleId: track.id,
                        }
                      : v
                  ),
                })),
              }));
            }}
            onSelectSubtitleTrack={(videoId, trackId) => {
              setState((prev) => ({
                ...prev,
                playlists: prev.playlists.map((pl) => ({
                  ...pl,
                  videos: pl.videos.map((v) =>
                    v.id === videoId ? { ...v, activeSubtitleId: trackId } : v
                  ),
                })),
              }));
            }}
            onBulkImportSubtitles={(files) => void handleBulkImportSubtitles(files, activePlaylist.id)}
            onPickBulkSubtitleFolder={() => void handleQuickPickSubtitleFolder(activePlaylist.id)}
            onSaveWhiteboardPages={(videoId, pages) => {
              setState((prev) => ({
                ...prev,
                playlists: prev.playlists.map((pl) => ({
                  ...pl,
                  videos: pl.videos.map((v) =>
                    v.id === videoId ? { ...v, whiteboardPages: pages } : v
                  ),
                })),
              }));
            }}
            onNotify={notify}
            playlistStats={{
              index: Math.max(0, activePlaylist.videos.findIndex((v) => v.id === activeVideo?.id)),
              total: activePlaylist.videos.length,
              completed: activePlaylist.videos.filter((v) => v.completed).length,
              pct:
                activePlaylist.videos.length > 0
                  ? Math.round(
                      (activePlaylist.videos.filter((v) => v.completed).length /
                        activePlaylist.videos.length) *
                        100
                    )
                  : 0,
            }}
            onTimeUpdateExternal={(t, _d, playing) => {
              setLiveTime(t);
              setLivePlaying(playing);
            }}
          />
        </div>
      )}

      {(view === 'home' || (view === 'player' && !activePlaylist)) && (
        <main>
          <HomeView
            playlists={state.playlists}
            activePlaylistId={state.activePlaylistId}
            activeVideoId={state.activeVideoId}
            bookmarks={state.bookmarks}
            dailyStats={state.dailyStats}
            dailyGoalMinutes={state.settings.dailyGoalMinutes}
            profile={state.settings.profile}
            hub={state.settings.hub}
            onOpenVideo={(plId, vidId) => selectVideo(plId, vidId)}
            onOpenPlaylistAnalytics={(plId) => {
              setAnalyticsPlaylistId(plId);
              navigateView('analytics');
            }}
            onEditPlaylist={(plId) => setEditingPlaylistId(plId)}
            onDeletePlaylist={handleDeletePlaylist}
            onOpenImport={() => setImportTarget('new')}
            onQuickImportLocalFiles={(files, folderName) => handleImportLocalFiles(files, 'new', folderName)}
            onQuickImportPersistentFolder={(folderName, videos, onReady) =>
              handleImportPersistentFolder(folderName, videos, 'new', undefined, onReady)
            }
            onOpenCustomize={(tab = 'hub') => setCustomizeModalTab(tab)}
            onOpenSignIn={() => {
              playerControllerRef.current?.pause();
              setShowSignInScreen(true);
            }}
            onOpenQuickMenu={() => setShowQuickMenu(true)}
            onOpenCommandPalette={() => setShowCommandPalette(true)}
            canInstallPwa={!pwaInstalled}
            pwaPromptReady={pwaCanPrompt}
            onInstallPwa={() => void handleInstallPwaClick()}
            onNavigate={navigateView}
          />
        </main>
      )}

      {view === 'analytics' && (
        <main>
          <AnalyticsView
            state={state}
            playlists={state.playlists}
            bookmarks={state.bookmarks}
            dailyStats={state.dailyStats}
            dailyGoalMinutes={state.settings.dailyGoalMinutes}
            selectedPlaylistId={analyticsPlaylistId}
            onSelectPlaylistId={setAnalyticsPlaylistId}
            onChangeDailyGoal={(mins) => updateSettings((prev) => ({ ...prev, dailyGoalMinutes: mins }))}
            onClearBookmarks={() => setState((prev) => ({ ...prev, bookmarks: [], pdfQueue: [] }))}
            onClearWatchHistory={() => setState((prev) => ({ ...prev, dailyStats: {} }))}
            onClearCachedVideos={handleClearCachedVideos}
            onLoadSampleHistory={() => {
              setState((prev) => ({ ...prev, dailyStats: buildSampleDailyStats(prev.playlists) }));
              notify('Loaded 45-day sample study history', 'info');
            }}
            onResetAllData={async () => {
              persistenceLockRef.current = true;
              if (saveTimerRef.current) {
                window.clearTimeout(saveTimerRef.current);
                saveTimerRef.current = null;
              }
              const fresh = createDefaultState();
              const res = await replaceStateAtomically({
                next: fresh,
                sessionEpoch: sessionEpochRef.current,
                safetyCopy: null,
                journal: null,
              });
              if (!res.ok) {
                if (res.reason === 'stale') {
                  setTabNotice('stale');
                } else {
                  persistenceLockRef.current = false;
                  notify('Could not reset all data. Your library was not changed.', 'info');
                }
                return false;
              }
              writeLocalEpoch(res.epoch);
              sessionEpochRef.current = res.epoch;
              saveAppState(fresh, res.epoch);
              setState(fresh);
              setRestoreNotice(null);
              setMiniActive(false);
              setAbRange({ a: null, b: null });
              setView('home');
              await deleteAllSafetyCopies();
              persistenceLockRef.current = false;
              return true;
            }}
            onGoHome={() => navigateView('home')}
            onOpenQuickMenu={() => setShowQuickMenu(true)}
            backupSection={
              <BackupRestorePanel
                state={state}
                getLatestState={() => stateRef.current}
                isHydrated={isHydrated}
                mediaCheckDone={mediaCheckDone}
                emergencyMode={emergencyBackupModeRef.current}
                restoreNotice={restoreNotice}
                onDismissRestoreNotice={handleDismissRestoreNotice}
                onCommitRestore={(candidate) => commitReplacement(candidate, 'restore')}
                onCommitUndo={handleUndoRestore}
                onDialogOpenChange={setBackupDialogOpen}
              />
            }
          />
        </main>
      )}

      {view === 'planning' && (
        <main>
          <PlanningView
            playlists={state.playlists}
            studyPlan={state.studyPlan}
            onAddPlanItems={(items: StudyPlanItem[]) =>
              setState((prev) => ({ ...prev, studyPlan: [...prev.studyPlan, ...items] }))
            }
            onUpdateStatus={(id: string, status: PlanStatus) =>
              setState((prev) => ({
                ...prev,
                studyPlan: prev.studyPlan.map((p) => (p.id === id ? { ...p, status } : p)),
              }))
            }
            onRescheduleMissedToToday={() => {
              const todayKey = toLocalDateKey();
              setState((prev) => ({
                ...prev,
                studyPlan: prev.studyPlan.map((p) =>
                  p.status === 'missed' || (p.status === 'scheduled' && p.date < todayKey)
                    ? { ...p, date: todayKey, status: 'scheduled' as PlanStatus }
                    : p
                ),
              }));
              notify('Rescheduled all missed lessons to today!', 'success');
            }}
            onDeletePlanItem={(id: string) =>
              setState((prev) => ({ ...prev, studyPlan: prev.studyPlan.filter((p) => p.id !== id) }))
            }
            onOpenVideo={(plId, vidId) => selectVideo(plId, vidId)}
            onGoHome={() => navigateView('home')}
            onOpenQuickMenu={() => setShowQuickMenu(true)}
          />
        </main>
      )}

      {view === 'docs' && (
        <main>
          <DocsAndShortcutsView
            onGoHome={() => navigateView('home')}
            onOpenQuickMenu={() => setShowQuickMenu(true)}
          />
        </main>
      )}

      {/* Quick Menu is cleanly docked in the topbar/banner of every view (never floating over the video Fullscreen button!) */}

      {/* Quick Actions Overlay */}
      {showQuickMenu && (
        <div className="modal-backdrop" onClick={() => setShowQuickMenu(false)}>
          <div
            className="sp-quick-menu-card"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Quick Actions Menu"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <span style={{ fontWeight: 900, fontSize: 13, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                QUICK ACTIONS
              </span>
              <button className="sp-sidebar-icon-btn" onClick={() => setShowQuickMenu(false)} title="Close">
                <X size={16} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                className="sp-quick-btn blue"
                onClick={() => {
                  setShowQuickMenu(false);
                  navigateView('home');
                }}
              >
                <Home size={16} /> MY PLAYLISTS
              </button>
              <button
                className="sp-quick-btn mint"
                onClick={() => {
                  setShowQuickMenu(false);
                  navigateView('analytics');
                }}
              >
                <BarChart3 size={16} /> SEE MY PROGRESS
              </button>
              <button
                className="sp-quick-btn lavender"
                onClick={() => {
                  setShowQuickMenu(false);
                  navigateView('planning');
                }}
              >
                <Calendar size={16} /> VIDEO PLANNING
              </button>
              {!pwaInstalled && (
                <button
                  className="sp-quick-btn mint"
                  onClick={() => {
                    setShowQuickMenu(false);
                    void handleInstallPwaClick();
                  }}
                >
                  <Download size={16} /> INSTALL DESKTOP APP
                </button>
              )}
              <button
                className="sp-quick-btn white"
                onClick={() => {
                  setShowQuickMenu(false);
                  setCustomizeModalTab('hub');
                }}
              >
                <Sliders size={16} /> CUSTOMIZE &amp; PROFILE
              </button>
              <button
                className="sp-quick-btn white"
                onClick={() => {
                  setShowQuickMenu(false);
                  setShowCommandPalette(true);
                }}
              >
                <Search size={16} /> GLOBAL SEARCH (CTRL+K)
              </button>
              <button
                className="sp-quick-btn white"
                onClick={() => {
                  setShowQuickMenu(false);
                  navigateView('docs');
                }}
              >
                <BookOpen size={15} /> GUIDE
              </button>
              <div style={{ paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8 }}>
                  Studio Theme
                </div>
                <div className="theme-swatch-grid">
                  {THEME_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      className={`theme-swatch-btn ${activeThemeId === t.id ? 'active' : ''}`}
                      onClick={() => handleSelectTheme(t.id)}
                    >
                      <span className="theme-swatch-dots">
                        {t.swatches.map((hex, i) => (
                          <span key={i} style={{ background: hex }} />
                        ))}
                      </span>
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {importTarget !== null && (
        <ImportModal
          playlists={state.playlists}
          initialTarget={importTarget}
          onClose={() => setImportTarget(null)}
          onImportLocalFiles={handleImportLocalFiles}
          onImportPersistentFolder={handleImportPersistentFolder}
          onImportUrls={handleImportUrls}
          onBulkImportSubtitles={handleBulkImportSubtitles}
        />
      )}

      {customizeModalTab && (
        <CustomizeModal
          initialTab={customizeModalTab}
          settings={state.settings}
          hasStressDemos={hasStressDemos}
          onUpdateSettings={updateSettings}
          onOpenSignInScreen={() => {
            playerControllerRef.current?.pause();
            setShowSignInScreen(true);
          }}
          onLoadStress50Videos={handleLoadStress50Videos}
          onLoadStress50Playlists={handleLoadStress50Playlists}
          onClearStressDemos={handleClearStressDemos}
          onClose={() => setCustomizeModalTab(null)}
          onNotify={notify}
        />
      )}

      {editingPlaylist && (
        <PlaylistEditorModal
          playlist={editingPlaylist}
          onSave={handleUpdatePlaylistMeta}
          onClose={() => setEditingPlaylistId(null)}
        />
      )}

      {showCommandPalette && (
        <CommandPalette
          playlists={state.playlists}
          bookmarks={state.bookmarks}
          onClose={() => setShowCommandPalette(false)}
          onJumpToVideo={(plId, vidId, ts) => selectVideo(plId, vidId, ts)}
          onNavigate={navigateView}
          onOpenImport={() => setImportTarget(view === 'player' && activePlaylist ? activePlaylist.id : 'new')}
          canInstallPwa={!pwaInstalled}
          onInstallPwa={() => void handleInstallPwaClick()}
          onSelectTheme={handleSelectTheme}
          onSetSpeed={(rate) => {
            updateSettings((prev) => ({
              ...prev,
              playbackRate: rate,
              audioEq: prev.audioEq.silenceSkip
                ? { ...prev.audioEq, silenceSkip: false }
                : prev.audioEq,
            }));
            notify(`Playback speed set to ${rate}×`, 'info');
          }}
        />
      )}

      {showPwaInstallModal && (
        <PwaInstallModal
          canPrompt={pwaCanPrompt}
          isInstalled={pwaInstalled}
          onTriggerNativeInstall={() => {
            setShowPwaInstallModal(false);
            void handleInstallPwaClick();
          }}
          onClose={() => setShowPwaInstallModal(false)}
        />
      )}

      {/* Neo-Brutalist Geometric Confetti Burst */}
      {confettiKey && (
        <div key={confettiKey} className="confetti-layer" aria-hidden="true">
          {CONFETTI_PIECES.map((p, idx) => (
            <span
              key={idx}
              className="confetti-piece"
              style={
                {
                  background: p.color,
                  '--dx': p.dx,
                  '--dy': p.dy,
                  '--rot': p.rot,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* Live Toast Notifications. The box is always there, so that screen readers announce new messages. */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast-item ${t.tone}`}>
            <Sparkles size={14} />
            <span>{t.text}</span>
          </div>
        ))}
        {undoItem && (
          <UndoBar
            item={undoItem}
            more={undoItems.length - 1}
            onUndo={() => handleUndoRemove(undoItem)}
            onTimeOver={handleUndoTimeOver}
          />
        )}
      </div>

      {reconnectResult && (
        <ReconnectDialog
          result={reconnectResult}
          videos={state.playlists.find((p) => p.id === reconnectResult.playlistId)?.videos ?? []}
          busy={reconnectBusy}
          canChooseFolder={supportsFileSystemAccess()}
          onAddNew={() => {
            handleAddNewFiles(reconnectResult.playlistId, reconnectResult.newFiles, reconnectResult.read);
            if (reconnectResult.chosen) rememberFolder(reconnectResult.playlistId, reconnectResult.chosen);
            setReconnectResult({ ...reconnectResult, newFiles: [] });
          }}
          onUnlockNext={() => void reconnect(reconnectResult.playlistId, 'saved')}
          onChooseFolder={() => void reconnect(reconnectResult.playlistId, 'choose')}
          onClose={closeReconnect}
        />
      )}

      {sleepBreakOverlay && !(isDocFullscreen && view === 'player' && Boolean(activePlaylist)) && (
        <SleepBreakOverlay
          durationMin={sleepBreakOverlay.durationMin}
          containedInStage={false}
          onStayPaused={handleSleepBreakStayPaused}
          onResumeVideo={handleSleepBreakResume}
          onExtend15Min={handleSleepBreakExtend15}
        />
      )}

      <TabNotice
        kind={tabNotice}
        onReload={() => window.location.reload()}
        onUseThisTab={handleUseThisTab}
        busy={takingOver}
        onContinueAnyway={
          tabNotice === 'storage-error' ? () => continueAfterStorageErrorRef.current?.() : undefined
        }
      />
    </div>
  );
}

export default App;

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BreakMessage } from './app/BreakMessage';
import { exportLectureNotes } from './app/exportNotes';
import { addReplay, applyProgress, deletePlaylist, neighbour, openLecture, patchPlaylist, patchVideo, toggleComplete } from './app/lectures';
import { QuickMenu, THEMES } from './app/QuickMenu';
import { part } from './app/part';
import { hashFor, readRoute, Route } from './app/routes';
import type { Cheers as CheersCard } from './app/Cheers';
import { StudyTimer, useTimer } from './app/StudyTimer';
import { Confetti, ToastStack, ToastStore, Tone } from './app/toasts';
import { useLibrary } from './app/useLibrary';
import { useLocalFiles } from './app/useLocalFiles';
import { usePlaces } from './app/usePlaces';
import { useUndoRemove } from './app/useUndoRemove';
import maker from './assets/maker/shalin-small.webp';
import type { CardDraft } from './components/Flashcards';
import { HomeView } from './components/HomeView';
import { TabNotice } from './components/TabNotice';
import { UndoBar } from './components/UndoBar';
import { Window } from './components/Window';
import { marked, monkEnded, noted, openDay, readNews, reviewed, studied, withoutHistory } from './game/engine';
import { itemOf } from './game/items';
import { MonkMode, useMonk } from './game/MonkMode';
import { deleteDirectoryHandle, supportsFileSystemAccess } from './lib/fsHandles';
import { deleteVideoAssets } from './lib/mediaVault';
import { isApp, onPhone } from './phone/bridge';
import { tellForLater } from './phone/later';
import { SAVED, SavedEvent } from './phone/saving';
import { SHARED, takeShared, WISHED } from './phone/start';
import { useOpened } from './phone/useOpened';
import { reorderArray } from './lib/miniPlayer';
import { usePwaInstall } from './lib/pwaInstall';
import { isFlashcardDue, scheduleSm2Card } from './lib/spacedRepetition';
import { calculateStreaks } from './lib/storage';
import { currentPlan } from './lib/studyPlan';
import { useDrag } from './player/useDrag';
import type { LoopRange, StartRequest } from './player/usePlayback';
import type { StageActions, StageController, StageTogether } from './player/VideoStage';
import { useTogether } from './together/useTogether';
import { AppView, Flashcard, LoopMode, PlayerSettings, ThemeMode } from './types/player';
import { generateId, toLocalDateKey } from './utils/format';

// Every screen is its own small file: the app starts fast and loads the rest when it is needed
const loadPlaylistSidebar = () => import('./components/PlaylistSidebar');
const PlaylistSidebar = part(() => loadPlaylistSidebar().then((m) => m.PlaylistSidebar));
const VideoStage = part(() => Promise.all([import('./player/VideoStage'), loadPlaylistSidebar()]).then(([m]) => m.VideoStage));
// Without it, only a nice message is missing
const Cheers = lazy(() =>
  import('./app/Cheers').then(
    (m) => ({ default: m.Cheers }),
    () => ({ default: (() => null) as typeof CheersCard })
  )
);
const ProgressView = part(() => import('./components/progress/ProgressView').then((m) => m.ProgressView));
const BackupRestorePanel = lazy(() => import('./components/BackupRestorePanel').then((m) => ({ default: m.BackupRestorePanel })));
const RankView = part(() => import('./components/rank/RankView').then((m) => m.RankView));
const UniverseView = part(() => import('./universe/UniverseView').then((m) => m.UniverseView));
const PlanningView = part(() => import('./components/PlanningView').then((m) => m.PlanningView));
const Guide = part(() => import('./components/Guide').then((m) => m.Guide));
const StoryView = lazy(async () => {
  const { StoryView, chalk } = await import('./components/maker/StoryView');
  await chalk();
  return { default: StoryView };
});
const ImportModal = part(() => import('./components/ImportModal').then((m) => m.ImportModal));
const CommandPalette = part(() => import('./components/CommandPalette').then((m) => m.CommandPalette));
const CustomizeModal = part(() => import('./components/CustomizeModal').then((m) => m.CustomizeModal));
const PlaylistEditorModal = lazy(() => import('./components/PlaylistEditorModal').then((m) => ({ default: m.PlaylistEditorModal })));
const DeletePlaylist = lazy(() => import('./components/DeletePlaylist').then((m) => ({ default: m.DeletePlaylist })));
const LocalLoginScreen = lazy(() => import('./components/LocalLoginScreen').then((m) => ({ default: m.LocalLoginScreen })));
const PwaInstallModal = lazy(() => import('./components/PwaInstallModal').then((m) => ({ default: m.PwaInstallModal })));
const Flashcards = lazy(() => import('./components/Flashcards').then((m) => ({ default: m.Flashcards })));
const ReconnectDialog = lazy(() => import('./components/ReconnectDialog').then((m) => ({ default: m.ReconnectDialog })));
const TogetherPanel = lazy(() => import('./together/TogetherPanel').then((m) => ({ default: m.TogetherPanel })));
const RoomChip = lazy(() => import('./together/RoomLayer').then((m) => ({ default: m.RoomChip })));

/** In the Android app, these parts lie on the phone already, so they are ready before the first tap. */
const SOON = [VideoStage, PlaylistSidebar, ImportModal, ProgressView, RankView, PlanningView, Guide, CommandPalette, CustomizeModal, UniverseView];

const NO_RANGE: LoopRange = { a: null, b: null };
const LOOP_ORDER: LoopMode[] = ['off', 'single', 'playlist'];
const VIEW_KEYS: Record<string, AppView> = {
  '1': 'player',
  '2': 'home',
  '3': 'analytics',
  '4': 'planning',
  '5': 'docs',
  '6': 'rank',
  '7': 'universe',
};
/** What a lecture does when it is opened. */
interface OpenHow {
  /** The second where it starts. Without it, it goes on where the student stopped. */
  at?: number | null;
  play?: boolean;
  /** Only change the lecture, for example in the mini player. */
  stay?: boolean;
  /** Open this page of its notebook. */
  page?: number;
}
const isDemo = (playlist: { id: string }) => playlist.id.startsWith('pl-stress-');
/** Videos that came through a room are kept here. */
const TOGETHER_LIST = 'Watched together';

export function App() {
  const [toasts] = useState(() => new ToastStore());
  const isPlaying = useRef(false);
  const monkRef = useRef<MonkMode | null>(null);
  const notify = useCallback(
    (text: string, tone?: Tone) => {
      // In Monk Mode, nothing comes up while a lecture plays
      if (!(monkRef.current?.get().on && isPlaying.current)) toasts.show(text, tone);
    },
    [toasts]
  );

  /* ---------- Player, library and files ---------- */

  const player = useRef<StageController | null>(null);
  const start = useRef<StartRequest | null>(null);
  /** A page of a notebook that should open together with its lecture. */
  const startPage = useRef<{ videoId: string; page: number } | null>(null);
  /** The rank page opens at the student's place on the way: he just got a new rank. */
  const atMyPlace = useRef(false);
  const [remote] = useState(() => ({
    play: () => player.current?.play(),
    pause: () => player.current?.pause(),
    saveProgress: () => player.current?.saveProgress(),
    keepDrawing: () => player.current?.keepDrawing(),
  }));
  const library = useLibrary({ notify, pausePlayer: remote.pause, collectProgress: remote.saveProgress });
  const { state, latest, update, isHydrated, mediaCheckDone, tabNotice } = library;
  const { settings } = state;

  const [timer] = useState(
    () =>
      new StudyTimer((minutes, pause) => {
        if (pause) remote.pause();
        else notify(`Your ${minutes}-minute session is over. Time for a short break.`, 'success');
      })
  );
  const onBreak = useTimer(timer, (t) => t.breakMinutes !== null);

  /* ---------- Rating and quests ---------- */

  const [monk] = useState(
    () =>
      new MonkMode((minutes, how) => {
        update((s) => monkEnded(s, minutes, how === 'pure', new Date()));
        if (how === 'away') notify('Your Monk session ended, because you left the lecture. A new one starts now.', 'info');
        else if (how === 'pause') notify('Your Monk session ended after a long pause. A new one starts now.', 'info');
      })
  );
  monkRef.current = monk;
  const [playing, setPlaying] = useState(false);
  /** A lecture is over and no other one follows by itself. */
  const [resting, setResting] = useState(false);
  // A new day starts at midnight, also while the app is open. A backup of an older version has no game yet
  const hasGame = state.game !== undefined;
  useEffect(() => {
    if (!isHydrated) return;
    const look = () => update((s) => openDay(s, new Date()));
    look();
    const timer = window.setInterval(look, 30_000);
    return () => window.clearInterval(timer);
  }, [isHydrated, hasGame, update]);

  /* ---------- Which screen is open ---------- */

  const [view, setView] = useState<AppView>(() => readRoute().view);
  const viewRef = useRef(view);
  viewRef.current = view;
  const goTo = usePlaces(view);
  const go = useCallback(
    (next: AppView) => {
      const { activePlaylistId, activeVideoId } = latest.current;
      setView(next);
      if (next !== 'rank') atMyPlace.current = false;
      if (viewRef.current !== next) goTo(hashFor(next, activePlaylistId, activeVideoId));
    },
    [latest, goTo]
  );
  const showPlayer = useCallback(() => go('player'), [go]);
  const goHome = useCallback(() => go('home'), [go]);

  useEffect(() => {
    const show = (route: Route) => {
      setView(route.view);
      const playlist = latest.current.playlists.find((p) => p.id === route.playlistId);
      if (!playlist) return;
      const known = playlist.videos.some((v) => v.id === route.videoId);
      const videoId = (known && route.videoId) || playlist.lastVideoId || playlist.videos[0]?.id;
      if (videoId !== latest.current.activeVideoId) remote.keepDrawing();
      if (videoId) update((s) => (s.activeVideoId === videoId && s.activePlaylistId === playlist.id ? s : openLecture(s, playlist.id, videoId)));
    };
    // The app may have written its own address again before this event comes, so only the event knows the new one for sure
    const onHashChange = ({ newURL }: HashChangeEvent) => show(readRoute(new URL(newURL).hash));
    window.addEventListener('hashchange', onHashChange);
    // The address was changed while the app was starting
    if (readRoute().view !== viewRef.current) show(readRoute());
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [latest, update, remote]);

  useEffect(() => {
    const hash = hashFor(view, state.activePlaylistId, state.activeVideoId);
    if (window.location.hash !== hash) window.history.replaceState(window.history.state, '', hash);
  }, [view, state.activePlaylistId, state.activeVideoId]);

  const playlist = useMemo(
    () => state.playlists.find((p) => p.id === state.activePlaylistId) ?? state.playlists[0],
    [state.playlists, state.activePlaylistId]
  );
  const video = useMemo(
    () => playlist?.videos.find((v) => v.id === state.activeVideoId) ?? playlist?.videos[0] ?? null,
    [playlist, state.activeVideoId]
  );
  const playerView = view === 'player' && Boolean(playlist);
  useEffect(() => {
    const look = () => monk.setAway(!playerView || document.visibilityState === 'hidden');
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [monk, playerView]);

  // The player starts with its first use and then stays: the video goes on in the mini player
  const [playerUsed, setPlayerUsed] = useState(false);
  useEffect(() => {
    if (playerView) setPlayerUsed(true);
  }, [playerView]);

  /* ---------- Windows and layout ---------- */

  const [importTarget, setImportTarget] = useState<string | null>(null);
  /** A link that came from another app on the phone. */
  const [sharedLink, setSharedLink] = useState<string>();
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [customizeTab, setCustomizeTab] = useState<'hub' | 'profile' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  /** Flashcards window: closed, open, or open with a new card. */
  const [cards, setCards] = useState<'open' | CardDraft | null>(null);
  const [signInOpen, setSignInOpen] = useState(() => Boolean(settings.profile.pinEnabled && settings.profile.pinCode));
  const [analyticsId, setAnalyticsId] = useState('all');
  const [theater, setTheater] = useState(false);
  // Monk Mode takes the list of lectures away, and gives it back at the end
  const monkOn = useMonk(monk, (m) => m.on);
  const wide = useRef(theater);
  wide.current = theater;
  useEffect(() => {
    if (!monkOn) return;
    const before = wide.current;
    setTheater(true);
    return () => setTheater(before);
  }, [monkOn]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loopMode, setLoopMode] = useState<LoopMode>('playlist');
  const [range, setRange] = useState<LoopRange>(NO_RANGE);
  const [burst, setBurst] = useState(0);
  const openMenu = useCallback(() => setMenuOpen(true), []);

  const [miniOpen, setMiniOpen] = useState(false);
  const [miniSize, setMiniSize] = useState<'compact' | 'medium'>('compact');
  const miniHost = useRef<HTMLDivElement | null>(null);
  const miniDrag = useDrag(miniHost, 'window', 8);
  const mini = playerUsed && !playerView;

  const files = useLocalFiles({
    latest,
    update,
    isHydrated,
    isLocked: library.isLocked,
    openVideo: video,
    notify,
    showPlayer,
    openImport: setImportTarget,
  });

  const forgetPosition = useCallback(() => {
    setRange(NO_RANGE);
    start.current = null;
  }, []);
  const removal = useUndoRemove({ ...library, backupOpen, onReopened: forgetPosition, notify });

  /* ---------- Lectures ---------- */

  const open = useCallback(
    (playlistId: string, videoId: string, { at = null, play = false, stay = false, page }: OpenHow = {}) => {
      const { activePlaylistId, activeVideoId } = latest.current;
      const isOpen = activePlaylistId === playlistId && activeVideoId === videoId;
      if (isOpen && player.current) player.current.begin(at, play);
      else start.current = { videoId, at, play };
      startPage.current = page === undefined ? null : { videoId, page };
      if (!isOpen) {
        setRange(NO_RANGE);
        remote.saveProgress();
        remote.keepDrawing();
      }
      update((s) => openLecture(s, playlistId, videoId));
      if (!stay) go('player');
    },
    [latest, update, go, remote]
  );

  const loopRef = useRef(loopMode);
  loopRef.current = loopMode;
  /** Opens the lecture before or after this one. False when there is none. */
  const step = useCallback(
    (by: 1 | -1): boolean => {
      const { playlists, activePlaylistId, activeVideoId } = latest.current;
      const current = playlists.find((p) => p.id === activePlaylistId);
      const next = neighbour(current, activeVideoId, by, loopRef.current === 'playlist');
      if (current && next) open(current.id, next, { play: true, stay: viewRef.current !== 'player' });
      else notify(by === 1 ? 'This is the last lecture of the playlist.' : 'This is the first lecture of the playlist.', 'info');
      return Boolean(current && next);
    },
    [latest, open, notify]
  );

  const updateSettings = useCallback(
    (change: (settings: PlayerSettings) => PlayerSettings) => update((s) => ({ ...s, settings: change(s.settings) })),
    [update]
  );

  const complete = useCallback(
    (videoId: string) => {
      const find = () => latest.current.playlists.flatMap((p) => p.videos).find((v) => v.id === videoId);
      const wasDone = find()?.completed;
      update((s) => marked(toggleComplete(s, videoId, toLocalDateKey()), videoId, new Date()));
      if (wasDone) return;
      setBurst((n) => n + 1);
      notify(find()?.earned ? 'Lecture finished. Well done!' : 'Marked as finished. Rating comes only from really watching it.', 'success');
    },
    [latest, update, notify]
  );

  const { drag, resetDrag } = { drag: miniDrag.startDrag, resetDrag: miniDrag.reset };
  const { handleLost, unlockFile, reconnect, importCaptions, importCaptionFolder, importFiles } = files;
  const actions = useMemo<StageActions>(() => {
    const here = () => latest.current.activePlaylistId;
    return {
      updateSettings,
      toggleTheater: () => setTheater((on) => !on),
      cycleLoop: () => setLoopMode((mode) => LOOP_ORDER[(LOOP_ORDER.indexOf(mode) + 1) % LOOP_ORDER.length]),
      setRange,
      progress: (progress) => {
        update((s) => studied(applyProgress(s, progress, toLocalDateKey()), progress, new Date()));
        monk.add(progress.focus);
      },
      playing: (now) => {
        isPlaying.current = now;
        setPlaying(now);
        monk.setPlaying(now);
        if (!now) return;
        setMiniOpen(true);
        setResting(false);
      },
      ended: () => setResting(!(latest.current.settings.autoPlayNext && step(1))),
      replayed: (videoId, time, duration) => update((s) => addReplay(s, videoId, time, duration)),
      next: () => void step(1),
      previous: () => void step(-1),
      toggleComplete: complete,
      addBookmark: (note) =>
        update((s) => {
          const bookmark = {
            ...note,
            id: generateId('bm'),
            videoId: s.activeVideoId,
            playlistId: s.activePlaylistId,
            createdAt: new Date().toISOString(),
          };
          return noted({ ...s, bookmarks: [bookmark, ...s.bookmarks] }, 1, new Date());
        }),
      captured: () => update((s) => noted(s, 1, new Date())),
      updateBookmark: (id, patch) => update((s) => ({ ...s, bookmarks: s.bookmarks.map((b) => (b.id === id ? { ...b, ...patch } : b)) })),
      deleteBookmark: (id) => update((s) => ({ ...s, bookmarks: s.bookmarks.filter((b) => b.id !== id) })),
      makeCard: ({ videoId, playlistId, timestamp, title, note, thumbnail }) => {
        const [first, ...rest] = (note || title).split('\n');
        setCards({ videoId, playlistId, timestamp, front: first, back: rest.join('\n').trim(), thumbnail });
      },
      queuePages: (pages) =>
        pages.length > 0 &&
        update((s) => {
          const more = pages.map((page) => ({
            ...page,
            id: generateId('pdfq'),
            videoId: s.activeVideoId,
            playlistId: s.activePlaylistId,
            createdAt: new Date().toISOString(),
          }));
          return noted({ ...s, pdfQueue: [...s.pdfQueue, ...more] }, pages.length, new Date());
        }),
      deletePage: (id) => update((s) => ({ ...s, pdfQueue: s.pdfQueue.filter((page) => page.id !== id) })),
      exportPdf: (pages) =>
        void exportLectureNotes(latest.current, pages).then(
          (count) =>
            notify(
              count ? `Saved a PDF with ${count} ${count === 1 ? 'note' : 'notes'}.` : 'There are no notes to export yet.',
              count ? 'success' : 'info'
            ),
          () => notify('The PDF could not be made. Please try again.', 'info')
        ),
      reconnectFolder: () => void reconnect(here(), 'saved'),
      chooseFolder: () => void reconnect(here(), 'choose'),
      unlockFile: (videoId) => void unlockFile(videoId),
      lost: (videoId) => void handleLost(videoId),
      rename: (videoId, title) => update((s) => patchVideo(s, videoId, { title })),
      addCaptions: (videoId, track) =>
        update((s) => patchVideo(s, videoId, (v) => ({ ...v, subtitleTracks: [...v.subtitleTracks, track], activeSubtitleId: track.id }))),
      pickCaptions: (videoId, trackId) => update((s) => patchVideo(s, videoId, { activeSubtitleId: trackId })),
      importCaptions: (captionFiles) => void importCaptions(captionFiles, here()),
      importCaptionFolder: () => void importCaptionFolder(here()),
      saveNotebook: (videoId, pages) => update((s) => patchVideo(s, videoId, { whiteboardPages: pages })),
      openMoment: ({ videoId, time }) => {
        const playlist = latest.current.playlists.find((p) => p.videos.some((v) => v.id === videoId));
        if (playlist) open(playlist.id, videoId, { at: time, play: true });
        else notify('This lecture is not in your library any more.', 'info');
      },
      dropFiles: (dropped) => void importFiles(dropped, here() || 'new'),
      openImport: () => setImportTarget(here() || 'new'),
      openShortcuts: () => go('docs'),
      openQuickMenu: openMenu,
      openMini: () => {
        setMiniOpen(true);
        go('home');
      },
      expandMini: showPlayer,
      closeMini: () => {
        remote.pause();
        setMiniOpen(false);
      },
      toggleMiniSize: () => setMiniSize((size) => (size === 'compact' ? 'medium' : 'compact')),
      dragMini: drag,
      resetMini: resetDrag,
      notify,
    };
  }, [
    latest,
    update,
    updateSettings,
    step,
    complete,
    reconnect,
    unlockFile,
    handleLost,
    importCaptions,
    importCaptionFolder,
    importFiles,
    go,
    openMenu,
    showPlayer,
    remote,
    open,
    drag,
    resetDrag,
    notify,
    monk,
  ]);

  const removePlaylist = useCallback(
    (playlistId: string) => {
      const target = latest.current.playlists.find((p) => p.id === playlistId);
      if (!target) return;
      void deleteVideoAssets(target.videos.map((v) => v.id)).catch(() => {});
      void deleteDirectoryHandle(playlistId).catch(() => {});
      update((s) => deletePlaylist(s, playlistId));
      if (latest.current.playlists.length === 0) {
        setMiniOpen(false);
        go('home');
      }
      notify(`Deleted "${target.name}"`, 'info');
    },
    [latest, update, notify, go]
  );

  /* ---------- Watching with friends ---------- */

  const together = useTogether({
    playlists: state.playlists,
    video: playerUsed ? video : null,
    open: (playlistId, videoId) => open(playlistId, videoId),
    addLink: (item) => files.importLinks([item], togetherList(), TOGETHER_LIST),
    addFiles: (picked, handles) => files.importFiles(picked, togetherList(), TOGETHER_LIST, handles),
    notify,
  });
  const togetherList = () => latest.current.playlists.find((p) => p.name === TOGETHER_LIST)?.id ?? 'new';
  const { room, isOpen: togetherOpen, isLed, away, setOpen: openTogether } = together;
  // Next to the player it is a panel. On another page it would be a window that nobody has asked for
  const wasInPlayer = useRef(playerView);
  useEffect(() => {
    if (wasInPlayer.current && !playerView) openTogether(false);
    wasInPlayer.current = playerView;
  }, [playerView, openTogether]);
  const stageTogether = useMemo<StageTogether>(
    () => ({
      room,
      isLed,
      away,
      panel: togetherOpen ? (
        <Suspense fallback={null}>
          <TogetherPanel together={together} profileName={settings.profile.displayName} />
        </Suspense>
      ) : null,
      onToggle: () => openTogether(!togetherOpen),
    }),
    [room, isLed, away, together, togetherOpen, openTogether, settings.profile.displayName]
  );

  /* ---------- Theme, install, keyboard ---------- */

  // A palette from the store changes the colours of the Neobrutalism look
  const palette = settings.theme === 'neobrutalism' ? itemOf(state.game?.wears.palette)?.colors : undefined;
  useEffect(() => {
    const { style } = document.documentElement;
    for (const [name, color] of Object.entries(palette ?? {})) style.setProperty(`--${name}`, color);
    if (palette) style.setProperty('--sunken', palette.canvas);
    return () => ['sunken', ...Object.keys(palette ?? {})].forEach((name) => style.removeProperty(`--${name}`));
  }, [palette]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    try {
      // index.html reads it before the app is loaded, so that a dark look does not begin with a bright flash
      localStorage.setItem('svpp-theme', settings.theme);
    } catch {
      // only the flash stays
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES.find((t) => t.id === settings.theme)?.bar ?? '#4452ff');
  }, [settings.theme]);
  const pickTheme = (theme: ThemeMode) => updateSettings((s) => ({ ...s, theme }));

  const { canPrompt, isInstalled, triggerInstall } = usePwaInstall();
  const install = async () => {
    if (!canPrompt) {
      setInstallOpen(true);
      return;
    }
    const outcome = await triggerInstall();
    if (outcome === 'unavailable') setInstallOpen(true);
    if (outcome === 'accepted') notify('The app is installed. You can open it from your home screen or desktop.', 'success');
  };

  const locked = backupOpen || files.reconnectResult !== null || tabNotice !== null;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (locked) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((on) => !on);
      } else if (event.key === 'Escape' && menuOpen) {
        event.preventDefault();
        setMenuOpen(false);
      } else if (event.altKey && !event.ctrlKey && !event.metaKey && VIEW_KEYS[event.key]) {
        event.preventDefault();
        go(VIEW_KEYS[event.key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [locked, menuOpen, go]);

  /* ---------- Only in the Android app ---------- */

  useEffect(() => {
    if (!isApp || !isHydrated) return;
    let isHere = true;
    void (async () => {
      for (const one of SOON) {
        await new Promise((done) => requestIdleCallback(done));
        if (isHere) await one.load();
      }
    })().catch(() => {}); // Then it is loaded when it is needed
    return () => {
      isHere = false;
    };
  }, [isHydrated]);
  // `isApp` never changes, so this is the same hook every time
  if (isApp)
    useOpened(isHydrated, { playlists: state.playlists, importFiles, open: (playlistId, videoId) => open(playlistId, videoId, { play: true }) });
  useEffect(() => {
    if (!isApp || !isHydrated) return;
    const say = () => tellForLater(state);
    window.addEventListener(WISHED, say);
    const stop = onPhone('hidden', say);
    return () => {
      window.removeEventListener(WISHED, say);
      stop();
    };
  }, [isHydrated, state]);
  useEffect(() => {
    if (!isApp || !isHydrated) return;
    const onShared = () => {
      const link = takeShared();
      if (!link) return;
      setSharedLink(link);
      setImportTarget('new');
    };
    const onSaved = (event: Event) => {
      const { detail } = event as SavedEvent;
      if ('failed' in detail) toasts.show(`${detail.name} could not be saved. Is there enough space on your phone?`, 'info');
      else toasts.show(`Saved in your downloads: ${detail.name}`, 'success', { label: 'Open', run: detail.open });
    };
    onShared();
    window.addEventListener(SHARED, onShared);
    window.addEventListener(SAVED, onSaved);
    return () => {
      window.removeEventListener(SHARED, onShared);
      window.removeEventListener(SAVED, onSaved);
    };
  }, [isHydrated, toasts]);

  const today = toLocalDateKey();
  const plannedToday = useMemo(
    () =>
      state.studyPlan.length === 0
        ? 0
        : currentPlan(state.studyPlan, state.playlists, today).filter((item) => item.date === today && item.status !== 'completed').length,
    [state.studyPlan, state.playlists, today]
  );
  const dueCards = useMemo(() => state.flashcards.filter((card) => isFlashcardDue(card)).length, [state.flashcards]);
  const frozen = state.game?.frozen;
  const streak = useMemo(() => calculateStreaks(state.dailyStats, undefined, undefined, frozen).current, [state.dailyStats, frozen]);
  const editing = editingId ? state.playlists.find((p) => p.id === editingId) : undefined;
  const windowOpen =
    locked ||
    importTarget !== null ||
    paletteOpen ||
    menuOpen ||
    customizeTab !== null ||
    editing !== undefined ||
    deletingId !== null ||
    installOpen ||
    cards !== null ||
    (!playerView && together.isOpen) ||
    onBreak;

  const tabMessage = (
    <TabNotice
      kind={tabNotice}
      onReload={() => window.location.reload()}
      onUseThisTab={library.useThisTab}
      busy={library.takingOver}
      onContinueAnyway={tabNotice === 'storage-error' ? library.continueWithoutStorage : undefined}
    />
  );

  if (signInOpen) {
    return (
      <Suspense fallback={null}>
        <LocalLoginScreen
          settings={settings}
          onSignIn={(displayName, studyGoal) => {
            updateSettings((s) => ({ ...s, profile: { ...s.profile, displayName, studyGoal, signedIn: true } }));
            setSignInOpen(false);
            notify(`Welcome back, ${displayName}!`, 'success');
          }}
          onResetLocalPin={() => updateSettings((s) => ({ ...s, profile: { ...s.profile, pinEnabled: false, pinCode: undefined } }))}
        />
        {tabMessage}
      </Suspense>
    );
  }
  const openSignIn = () => {
    remote.pause();
    setSignInOpen(true);
  };

  return (
    <div className="app-shell">
      {playlist && (playerView || playerUsed) && (
        <div
          ref={miniHost}
          className={
            playerView
              ? `study ${theater ? 'is-theater' : ''} ${sidebarOpen && !theater ? '' : 'is-folded'}`
              : `mini-host is-${miniSize} ${miniDrag.dragging ? 'is-dragging' : ''} ${miniOpen ? '' : 'is-hidden'}`
          }
          style={
            !playerView && miniOpen && miniDrag.place ? { left: miniDrag.place.x, top: miniDrag.place.y, right: 'auto', bottom: 'auto' } : undefined
          }
          role={playerView ? 'main' : undefined}
        >
          {playerView && (
            <Suspense fallback={null}>
              <PlaylistSidebar
                playlists={state.playlists}
                activePlaylist={playlist}
                activeVideoId={video?.id ?? ''}
                collapsed={theater || !sidebarOpen}
                mediaCheckDone={mediaCheckDone}
                onGoHome={goHome}
                onToggleCollapse={() => {
                  setSidebarOpen(theater || !sidebarOpen);
                  setTheater(false);
                }}
                onSelectPlaylist={(id) => {
                  const next = state.playlists.find((p) => p.id === id);
                  const videoId = next?.lastVideoId || next?.videos[0]?.id;
                  if (next && videoId) open(next.id, videoId);
                }}
                onSelectVideo={(videoId) => open(playlist.id, videoId, { play: true })}
                onReorderVideo={(from, to) =>
                  update((s) =>
                    patchPlaylist(s, playlist.id, (pl) => {
                      const at = (id: string) => pl.videos.findIndex((v) => v.id === id);
                      return at(from) < 0 || at(to) < 0 ? pl : { ...pl, videos: reorderArray(pl.videos, at(from), at(to)) };
                    })
                  )
                }
                onToggleComplete={complete}
                onDeleteVideo={removal.remove}
                onOpenImportModal={actions.openImport}
                onBulkLoadSubtitleFolder={actions.importCaptionFolder}
                onDropFiles={actions.dropFiles}
              />
            </Suspense>
          )}
          <Suspense fallback={<div className="player" />}>
            <VideoStage
              playlist={playlist}
              video={video}
              bookmarks={state.bookmarks}
              pdfQueue={state.pdfQueue}
              settings={settings}
              streak={streak}
              mini={mini}
              miniSize={miniSize}
              theater={theater}
              loopMode={loopMode}
              range={range}
              timer={timer}
              monk={monk}
              game={state.game}
              shortcutsOff={windowOpen}
              reconnecting={files.reconnecting}
              start={start}
              startPage={startPage}
              controller={player}
              actions={actions}
              together={stageTogether}
            />
          </Suspense>
        </div>
      )}

      {(view === 'home' || (view === 'player' && !playlist)) && (
        <main>
          <HomeView
            playlists={state.playlists}
            activePlaylistId={state.activePlaylistId}
            activeVideoId={state.activeVideoId}
            bookmarks={state.bookmarks}
            dailyStats={state.dailyStats}
            game={state.game}
            dailyGoalMinutes={settings.dailyGoalMinutes}
            profile={settings.profile}
            hub={settings.hub}
            plannedToday={plannedToday}
            dueCards={dueCards}
            onOpenCards={() => setCards('open')}
            onOpenVideo={(playlistId, videoId, play) => open(playlistId, videoId, { play })}
            onOpenPlaylistAnalytics={(id) => {
              setAnalyticsId(id);
              go('analytics');
            }}
            onEditPlaylist={setEditingId}
            onDeletePlaylist={setDeletingId}
            onOpenImport={() => setImportTarget('new')}
            onDropFiles={(dropped) => void files.importFiles(dropped, 'new')}
            onOpenCustomize={setCustomizeTab}
            onOpenSignIn={openSignIn}
            onOpenQuickMenu={openMenu}
            onOpenCommandPalette={() => setPaletteOpen(true)}
            onNavigate={go}
          />
        </main>
      )}

      <Suspense fallback={<main aria-busy="true" />}>
        {view === 'analytics' && (
          <main>
            <ProgressView
              state={state}
              scope={analyticsId}
              onScope={setAnalyticsId}
              onOpenRank={() => go('rank')}
              onGoal={(dailyGoalMinutes) => updateSettings((s) => ({ ...s, dailyGoalMinutes }))}
              onOpenVideo={(playlistId, videoId, at) => open(playlistId, videoId, { at, play: true })}
              onClearNotes={() => update((s) => ({ ...s, bookmarks: [], pdfQueue: [] }))}
              onClearHistory={() => update(withoutHistory)}
              onClearCopies={files.clearCopies}
              onReset={async () => {
                const done = await library.resetLibrary();
                if (!done) return false;
                setMiniOpen(false);
                forgetPosition();
                go('home');
                return true;
              }}
              onGoHome={goHome}
              onOpenQuickMenu={openMenu}
              backup={
                <BackupRestorePanel
                  state={state}
                  getLatestState={() => latest.current}
                  isHydrated={isHydrated}
                  mediaCheckDone={mediaCheckDone}
                  emergencyMode={library.isEmergency()}
                  restoreNotice={library.restoreNotice}
                  onDismissRestoreNotice={library.closeRestoreNotice}
                  onCommitRestore={library.restore}
                  onCommitUndo={library.undoRestore}
                  onDialogOpenChange={setBackupOpen}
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
              dailyStats={state.dailyStats}
              onAdd={(items) => {
                update((s) => ({ ...s, studyPlan: [...s.studyPlan, ...items] }));
                notify(items.length === 1 ? 'Added to your plan.' : `${items.length} lectures added to your plan.`, 'success');
              }}
              onMove={(dates) =>
                update((s) => ({
                  ...s,
                  studyPlan: s.studyPlan.map((item) => (dates.has(item.id) ? { ...item, date: dates.get(item.id)!, status: 'scheduled' } : item)),
                }))
              }
              onDelete={(ids) => {
                const gone = new Set(ids);
                update((s) => ({ ...s, studyPlan: s.studyPlan.filter((item) => !gone.has(item.id)) }));
              }}
              onToggleDone={complete}
              onOpenVideo={(playlistId, videoId) => open(playlistId, videoId, { play: true })}
              onGoHome={goHome}
              onOpenQuickMenu={openMenu}
            />
          </main>
        )}

        {view === 'rank' && (
          <main>
            <RankView
              state={state}
              update={update}
              monk={monk}
              isAtMyPlace={atMyPlace.current}
              onStudy={(minutes) => {
                if (minutes) monk.start(minutes);
                if (playlist && video) open(playlist.id, video.id, { play: true });
                else setImportTarget('new');
              }}
              onOpenVideo={(playlistId, videoId) => open(playlistId, videoId, { play: true })}
              onNotify={notify}
              onGoHome={goHome}
              onOpenQuickMenu={openMenu}
            />
          </main>
        )}

        {view === 'universe' && (
          <main>
            <UniverseView
              state={state}
              isCovered={windowOpen}
              onOpen={open}
              onNavigate={go}
              onTravelled={(playlistId, look) => update((s) => patchPlaylist(s, playlistId, look))}
              onOpenImport={() => setImportTarget('new')}
              onOpenQuickMenu={openMenu}
            />
          </main>
        )}

        {view === 'story' && (
          <main>
            <StoryView onGoHome={goHome} onOpenQuickMenu={openMenu} />
          </main>
        )}
        {view === 'docs' && (
          <main>
            <Guide onGoHome={goHome} onOpenQuickMenu={openMenu} onFilm={remote.pause} />
          </main>
        )}
      </Suspense>

      {/* The player and the sky fill the whole window */}
      {view !== 'player' && view !== 'universe' && (
        <footer className="credit" aria-label="Copyright">
          <span>© {new Date().getFullYear()} · made with ❤️ and ☕ by Shalin</span>
          {view !== 'story' && (
            <a
              href="#story"
              onClick={(event) => {
                if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                event.preventDefault();
                go('story');
              }}
            >
              <img src={maker} width="112" height="112" alt="" loading="lazy" decoding="async" />
              Watch Shalin’s story
            </a>
          )}
        </footer>
      )}

      {menuOpen && (
        <QuickMenu
          theme={settings.theme}
          canInstall={!isInstalled}
          onClose={() => setMenuOpen(false)}
          onNavigate={go}
          onInstall={() => void install()}
          onCustomize={() => setCustomizeTab('hub')}
          onSearch={() => setPaletteOpen(true)}
          onCards={() => setCards('open')}
          onTogether={() => openTogether(true)}
          onTheme={pickTheme}
        />
      )}

      <Suspense fallback={null}>
        {!playerView && togetherOpen && (
          <Window title="Watch together" onClose={() => openTogether(false)} testId="together-window">
            <div className="tg-window">
              <TogetherPanel together={together} profileName={settings.profile.displayName} isInWindow />
            </div>
          </Window>
        )}
        {!playerView && !togetherOpen && room && <RoomChip room={room} isFloating onClick={() => openTogether(true)} />}
        {importTarget !== null && (
          <ImportModal
            playlists={state.playlists}
            key={sharedLink}
            initialTarget={importTarget}
            link={sharedLink}
            onClose={() => {
              setImportTarget(null);
              setSharedLink(undefined);
            }}
            onImportLocalFiles={files.importFiles}
            onImportPersistentFolder={files.importFolder}
            onImportUrls={files.importLinks}
            onBulkImportSubtitles={files.importCaptions}
          />
        )}
        {customizeTab && (
          <CustomizeModal
            initialTab={customizeTab}
            settings={settings}
            hasDemos={state.playlists.some(isDemo)}
            onUpdateSettings={updateSettings}
            onOpenSignInScreen={openSignIn}
            onClearDemos={() => {
              update((s) => s.playlists.filter(isDemo).reduce((next, demo) => deletePlaylist(next, demo.id), s));
              notify('The demo playlists are removed.', 'info');
            }}
            onClose={() => setCustomizeTab(null)}
            onNotify={notify}
          />
        )}
        {editing && (
          <PlaylistEditorModal
            playlist={editing}
            onSave={(id, patch) => {
              update((s) => patchPlaylist(s, id, patch));
              notify('Playlist saved.', 'success');
            }}
            onClose={() => setEditingId(null)}
          />
        )}
        {deletingId !== null && (
          <DeletePlaylist state={state} playlistId={deletingId} onDelete={() => removePlaylist(deletingId)} onClose={() => setDeletingId(null)} />
        )}
        {paletteOpen && (
          <CommandPalette
            playlists={state.playlists}
            bookmarks={state.bookmarks}
            onClose={() => setPaletteOpen(false)}
            onJumpToVideo={(playlistId, videoId, at) => open(playlistId, videoId, { at: at ?? null, play: true })}
            onNavigate={go}
            onOpenImport={() => (playerView ? actions.openImport() : setImportTarget('new'))}
            onOpenCards={() => setCards('open')}
            onTogether={() => openTogether(true)}
            canInstall={!isInstalled}
            onInstall={() => void install()}
            onSelectTheme={pickTheme}
            onSetSpeed={(playbackRate) => {
              updateSettings((s) => ({ ...s, playbackRate, audioEq: { ...s.audioEq, silenceSkip: false } }));
              notify(`Speed ${playbackRate}×`, 'info');
            }}
          />
        )}
        {cards !== null && (
          <Flashcards
            cards={state.flashcards}
            playlists={state.playlists}
            draft={cards === 'open' ? null : cards}
            current={video && playlist ? { playlistId: playlist.id, videoId: video.id } : null}
            onSave={({ id, ...card }) => {
              update((s) => {
                if (id) return { ...s, flashcards: s.flashcards.map((c) => (c.id === id ? { ...c, ...card } : c)) };
                const fresh: Flashcard = { ...card, id: generateId('fc'), status: 'new', reviews: 0, createdAt: new Date().toISOString() };
                return noted({ ...s, flashcards: [fresh, ...s.flashcards] }, 1, new Date());
              });
              notify(id ? 'Card changed.' : 'Card saved. You will see it when it is time to repeat it.', 'success');
            }}
            onDelete={(id) => update((s) => ({ ...s, flashcards: s.flashcards.filter((c) => c.id !== id) }))}
            onGrade={(id, grade) =>
              update((s) => reviewed({ ...s, flashcards: s.flashcards.map((c) => (c.id === id ? scheduleSm2Card(c, grade) : c)) }, new Date()))
            }
            onOpenVideo={(playlistId, videoId, at) => {
              setCards(null);
              open(playlistId, videoId, { at, play: true });
            }}
            onClose={() => setCards(null)}
          />
        )}
        {installOpen && (
          <PwaInstallModal
            canPrompt={canPrompt}
            isInstalled={isInstalled}
            onTriggerNativeInstall={() => {
              setInstallOpen(false);
              void install();
            }}
            onClose={() => setInstallOpen(false)}
          />
        )}
        {files.reconnectResult && (
          <ReconnectDialog
            result={files.reconnectResult}
            videos={state.playlists.find((p) => p.id === files.reconnectResult?.playlistId)?.videos ?? []}
            busy={files.reconnecting}
            canChooseFolder={supportsFileSystemAccess()}
            onAddNew={files.acceptNewFiles}
            onUnlockNext={() => void files.reconnect(files.reconnectResult!.playlistId, 'saved')}
            onChooseFolder={() => void files.reconnect(files.reconnectResult!.playlistId, 'choose')}
            onClose={files.closeReconnect}
          />
        )}
      </Suspense>

      <Confetti burst={burst} />
      {/* Never over a lecture: only when one is over, or on the other pages */}
      {state.game && state.game.news.length > 0 && (
        <Suspense fallback={null}>
          <Cheers
            news={state.game.news}
            rating={state.game.rating}
            isQuiet={playing || windowOpen || !isHydrated || (playerView && !resting)}
            onRead={(until) => update((s) => readNews(s, until))}
            onOpenRank={
              view === 'rank'
                ? undefined
                : (isNewRank) => {
                    atMyPlace.current = isNewRank;
                    go('rank');
                  }
            }
          />
        </Suspense>
      )}
      <ToastStack store={toasts}>
        {removal.item && <UndoBar item={removal.item} more={removal.more} onUndo={() => removal.undo(removal.item!)} onTimeOver={removal.timeOver} />}
      </ToastStack>
      <BreakMessage timer={timer} onPlay={remote.play} />
      {tabMessage}
    </div>
  );
}

export default App;

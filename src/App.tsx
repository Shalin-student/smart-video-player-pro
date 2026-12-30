import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BreakMessage } from './app/BreakMessage';
import { exportLectureNotes } from './app/exportNotes';
import { addReplay, applyProgress, deletePlaylist, neighbour, openLecture, patchPlaylist, patchVideo, toggleComplete } from './app/lectures';
import { QuickMenu, THEMES } from './app/QuickMenu';
import { hashFor, readRoute } from './app/routes';
import { StudyTimer, useTimer } from './app/StudyTimer';
import { Confetti, ToastStack, ToastStore } from './app/toasts';
import { useLibrary } from './app/useLibrary';
import { useLocalFiles } from './app/useLocalFiles';
import { useUndoRemove } from './app/useUndoRemove';
import type { CardDraft } from './components/Flashcards';
import { HomeView } from './components/HomeView';
import { PlaylistSidebar } from './components/PlaylistSidebar';
import { TabNotice } from './components/TabNotice';
import { UndoBar } from './components/UndoBar';
import { deleteDirectoryHandle, supportsFileSystemAccess } from './lib/fsHandles';
import { deleteVideoAssets } from './lib/mediaVault';
import { reorderArray } from './lib/miniPlayer';
import { usePwaInstall } from './lib/pwaInstall';
import { isFlashcardDue, scheduleSm2Card } from './lib/spacedRepetition';
import { calculateStreaks } from './lib/storage';
import { currentPlan } from './lib/studyPlan';
import { useDrag } from './player/useDrag';
import type { LoopRange, StartRequest } from './player/usePlayback';
import type { StageActions, StageController } from './player/VideoStage';
import { AppView, LoopMode, PlayerSettings, ThemeMode } from './types/player';
import { generateId, toLocalDateKey } from './utils/format';

// Every screen is its own small file: the app starts fast and loads the rest when it is needed
const VideoStage = lazy(() => import('./player/VideoStage').then((m) => ({ default: m.VideoStage })));
const ProgressView = lazy(() => import('./components/progress/ProgressView').then((m) => ({ default: m.ProgressView })));
const BackupRestorePanel = lazy(() => import('./components/BackupRestorePanel').then((m) => ({ default: m.BackupRestorePanel })));
const PlanningView = lazy(() => import('./components/PlanningView').then((m) => ({ default: m.PlanningView })));
const Guide = lazy(() => import('./components/Guide').then((m) => ({ default: m.Guide })));
const ImportModal = lazy(() => import('./components/ImportModal').then((m) => ({ default: m.ImportModal })));
const CommandPalette = lazy(() => import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })));
const CustomizeModal = lazy(() => import('./components/CustomizeModal').then((m) => ({ default: m.CustomizeModal })));
const PlaylistEditorModal = lazy(() => import('./components/PlaylistEditorModal').then((m) => ({ default: m.PlaylistEditorModal })));
const DeletePlaylist = lazy(() => import('./components/DeletePlaylist').then((m) => ({ default: m.DeletePlaylist })));
const LocalLoginScreen = lazy(() => import('./components/LocalLoginScreen').then((m) => ({ default: m.LocalLoginScreen })));
const PwaInstallModal = lazy(() => import('./components/PwaInstallModal').then((m) => ({ default: m.PwaInstallModal })));
const Flashcards = lazy(() => import('./components/Flashcards').then((m) => ({ default: m.Flashcards })));
const ReconnectDialog = lazy(() => import('./components/ReconnectDialog').then((m) => ({ default: m.ReconnectDialog })));

const NO_RANGE: LoopRange = { a: null, b: null };
const LOOP_ORDER: LoopMode[] = ['off', 'single', 'playlist'];
const VIEW_KEYS: Record<string, AppView> = { '1': 'player', '2': 'home', '3': 'analytics', '4': 'planning', '5': 'docs' };
const isDemo = (playlist: { id: string }) => playlist.id.startsWith('pl-stress-');

export function App() {
  const [toasts] = useState(() => new ToastStore());
  const notify = toasts.show;

  /* ---------- Player, library and files ---------- */

  const player = useRef<StageController | null>(null);
  const start = useRef<StartRequest | null>(null);
  const [remote] = useState(() => ({
    play: () => player.current?.play(),
    pause: () => player.current?.pause(),
    saveProgress: () => player.current?.saveProgress(),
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

  /* ---------- Which screen is open ---------- */

  const [view, setView] = useState<AppView>(() => readRoute().view);
  const viewRef = useRef(view);
  viewRef.current = view;
  const go = useCallback(
    (next: AppView) => {
      const { activePlaylistId, activeVideoId } = latest.current;
      setView(next);
      // A new entry in the history, so that Back on a phone goes to the last screen
      if (viewRef.current !== next) window.history.pushState(null, '', hashFor(next, activePlaylistId, activeVideoId));
    },
    [latest]
  );
  const showPlayer = useCallback(() => go('player'), [go]);
  const goHome = useCallback(() => go('home'), [go]);

  useEffect(() => {
    const hash = hashFor(view, state.activePlaylistId, state.activeVideoId);
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [view, state.activePlaylistId, state.activeVideoId]);

  useEffect(() => {
    const onHashChange = () => {
      const route = readRoute();
      setView(route.view);
      const playlist = latest.current.playlists.find((p) => p.id === route.playlistId);
      if (!playlist) return;
      const known = playlist.videos.some((v) => v.id === route.videoId);
      const videoId = (known && route.videoId) || playlist.lastVideoId || playlist.videos[0]?.id;
      if (videoId) update((s) => (s.activeVideoId === videoId && s.activePlaylistId === playlist.id ? s : openLecture(s, playlist.id, videoId)));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [latest, update]);

  const playlist = useMemo(
    () => state.playlists.find((p) => p.id === state.activePlaylistId) ?? state.playlists[0],
    [state.playlists, state.activePlaylistId]
  );
  const video = useMemo(
    () => playlist?.videos.find((v) => v.id === state.activeVideoId) ?? playlist?.videos[0] ?? null,
    [playlist, state.activeVideoId]
  );
  const playerView = view === 'player' && Boolean(playlist);

  // The player starts with its first use and then stays: the video goes on in the mini player
  const [playerUsed, setPlayerUsed] = useState(false);
  useEffect(() => {
    if (playerView) setPlayerUsed(true);
  }, [playerView]);

  /* ---------- Windows and layout ---------- */

  const [importTarget, setImportTarget] = useState<string | null>(null);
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
    (playlistId: string, videoId: string, { at = null, play = false, stay = false }: { at?: number | null; play?: boolean; stay?: boolean } = {}) => {
      const { activePlaylistId, activeVideoId } = latest.current;
      const isOpen = activePlaylistId === playlistId && activeVideoId === videoId;
      if (isOpen && player.current) player.current.begin(at, play);
      else start.current = { videoId, at, play };
      if (!isOpen) {
        setRange(NO_RANGE);
        remote.saveProgress();
      }
      update((s) => openLecture(s, playlistId, videoId));
      if (!stay) go('player');
    },
    [latest, update, go, remote]
  );

  const loopRef = useRef(loopMode);
  loopRef.current = loopMode;
  const step = useCallback(
    (by: 1 | -1) => {
      const { playlists, activePlaylistId, activeVideoId } = latest.current;
      const current = playlists.find((p) => p.id === activePlaylistId);
      const next = neighbour(current, activeVideoId, by, loopRef.current === 'playlist');
      if (current && next) open(current.id, next, { play: true, stay: viewRef.current !== 'player' });
      else notify(by === 1 ? 'This is the last lecture of the playlist.' : 'This is the first lecture of the playlist.', 'info');
    },
    [latest, open, notify]
  );

  const updateSettings = useCallback(
    (change: (settings: PlayerSettings) => PlayerSettings) => update((s) => ({ ...s, settings: change(s.settings) })),
    [update]
  );

  const complete = useCallback(
    (videoId: string) => {
      const wasDone = latest.current.playlists.some((p) => p.videos.some((v) => v.id === videoId && v.completed));
      update((s) => toggleComplete(s, videoId, toLocalDateKey()));
      if (wasDone) return;
      setBurst((n) => n + 1);
      notify('Lecture finished. Well done!', 'success');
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
      progress: (progress) => update((s) => applyProgress(s, progress, toLocalDateKey())),
      playing: (playing) => playing && setMiniOpen(true),
      ended: () => latest.current.settings.autoPlayNext && step(1),
      replayed: (videoId, time, duration) => update((s) => addReplay(s, videoId, time, duration)),
      next: () => step(1),
      previous: () => step(-1),
      toggleComplete: complete,
      addBookmark: (note) =>
        update((s) => ({
          ...s,
          bookmarks: [
            { ...note, id: generateId('bm'), videoId: s.activeVideoId, playlistId: s.activePlaylistId, createdAt: new Date().toISOString() },
            ...s.bookmarks,
          ],
        })),
      updateBookmark: (id, patch) => update((s) => ({ ...s, bookmarks: s.bookmarks.map((b) => (b.id === id ? { ...b, ...patch } : b)) })),
      deleteBookmark: (id) => update((s) => ({ ...s, bookmarks: s.bookmarks.filter((b) => b.id !== id) })),
      makeCard: ({ videoId, playlistId, timestamp, title, note, thumbnail }) => {
        const [first, ...rest] = (note || title).split('\n');
        setCards({ videoId, playlistId, timestamp, front: first, back: rest.join('\n').trim(), thumbnail });
      },
      queuePages: (pages) =>
        pages.length > 0 &&
        update((s) => ({
          ...s,
          pdfQueue: [
            ...s.pdfQueue,
            ...pages.map((page) => ({
              ...page,
              id: generateId('pdfq'),
              videoId: s.activeVideoId,
              playlistId: s.activePlaylistId,
              createdAt: new Date().toISOString(),
            })),
          ],
        })),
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

  /* ---------- Theme, install, keyboard ---------- */

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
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
      } else if (event.key === 'Escape') setMenuOpen(false);
      else if (event.altKey && !event.ctrlKey && !event.metaKey && VIEW_KEYS[event.key]) {
        event.preventDefault();
        go(VIEW_KEYS[event.key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [locked, go]);

  const today = toLocalDateKey();
  const plannedToday = useMemo(
    () =>
      state.studyPlan.length === 0
        ? 0
        : currentPlan(state.studyPlan, state.playlists, today).filter((item) => item.date === today && item.status !== 'completed').length,
    [state.studyPlan, state.playlists, today]
  );
  const dueCards = useMemo(() => state.flashcards.filter((card) => isFlashcardDue(card)).length, [state.flashcards]);
  const streak = useMemo(() => calculateStreaks(state.dailyStats).current, [state.dailyStats]);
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
              shortcutsOff={windowOpen}
              reconnecting={files.reconnecting}
              start={start}
              controller={player}
              actions={actions}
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
              onGoal={(dailyGoalMinutes) => updateSettings((s) => ({ ...s, dailyGoalMinutes }))}
              onOpenVideo={(playlistId, videoId, at) => open(playlistId, videoId, { at, play: true })}
              onClearNotes={() => update((s) => ({ ...s, bookmarks: [], pdfQueue: [] }))}
              onClearHistory={() => update((s) => ({ ...s, dailyStats: {} }))}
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

        {view === 'docs' && (
          <main>
            <Guide onGoHome={goHome} onOpenQuickMenu={openMenu} />
          </main>
        )}
      </Suspense>

      {view !== 'player' && (
        <footer className="credit" aria-label="Copyright">
          © {new Date().getFullYear()} · made with ❤️ and ☕ by Shalin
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
          onTheme={pickTheme}
        />
      )}

      <Suspense fallback={null}>
        {importTarget !== null && (
          <ImportModal
            playlists={state.playlists}
            initialTarget={importTarget}
            onClose={() => setImportTarget(null)}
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
              update((s) => ({
                ...s,
                flashcards: id
                  ? s.flashcards.map((c) => (c.id === id ? { ...c, ...card } : c))
                  : [{ ...card, id: generateId('fc'), status: 'new', reviews: 0, createdAt: new Date().toISOString() }, ...s.flashcards],
              }));
              notify(id ? 'Card changed.' : 'Card saved. You will see it when it is time to repeat it.', 'success');
            }}
            onDelete={(id) => update((s) => ({ ...s, flashcards: s.flashcards.filter((c) => c.id !== id) }))}
            onGrade={(id, grade) => update((s) => ({ ...s, flashcards: s.flashcards.map((c) => (c.id === id ? scheduleSm2Card(c, grade) : c)) }))}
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
      <ToastStack store={toasts}>
        {removal.item && <UndoBar item={removal.item} more={removal.more} onUndo={() => removal.undo(removal.item!)} onTimeOver={removal.timeOver} />}
      </ToastStack>
      <BreakMessage timer={timer} onPlay={remote.play} />
      {tabMessage}
    </div>
  );
}

export default App;

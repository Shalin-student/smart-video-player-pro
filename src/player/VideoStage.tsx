import React, { lazy, memo, MutableRefObject, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark as BookmarkIcon,
  Flame,
  ImageDown,
  Menu,
  NotebookText,
  Pencil,
  PictureInPicture2,
  Sliders,
  Timer,
  Upload,
  Users,
  Zap,
} from 'lucide-react';
import { DigitalClock } from '../components/DigitalClock';
import { neighbour } from '../app/lectures';
import { StudyTimer, useTimer } from '../app/StudyTimer';
import type { RibbonRoom } from '../draw/Ribbon';
import { coverage } from '../game/honest';
import type { MonkMode } from '../game/MonkMode';
import { partyOf } from '../game/parties';
import type { GameState } from '../game/types';
import { MISSING } from '../lib/damage';
import type { Moment } from '../lib/pauseCanvas';
import { bindMediaSessionHandlers, updateMediaSessionMetadata, updateMediaSessionPosition } from '../lib/mediaSession';
import { ask, isApp } from '../phone/bridge';
import { levels, setLevel as setPhoneLevel } from '../phone/levels';
import { tellPicture } from '../phone/playing';
import { BACK, readWishes, saveWishes, Wishes } from '../phone/start';
import {
  Bookmark,
  BookmarkTag,
  LoopMode,
  PdfQueueItem,
  PlayerSettings,
  Playlist,
  SubtitleTrack,
  VideoFilters,
  VideoItem,
  WhiteboardPage,
} from '../types/player';
import { formatTime, generateId } from '../utils/format';
import { parseSubtitleText } from '../utils/subtitles';
import { parseSubtitleFilename } from '../lib/subtitleMatcher';
import { useSmartAdaptive } from './adaptive/useSmartAdaptive';
import { CaptionMenu } from './CaptionMenu';
import { Captions } from './Captions';
import { captureFrame, captureYouTubePoster, downloadUrl, fileNamePart, youTubePoster } from './capture';
import { PlaybackClock } from './clock';
import { Controls, StageMenu } from './Controls';
import { PlayIcon } from './icons';
import { PhoneControls } from './PhoneControls';
import { PhoneAction, PhoneSettings } from './PhoneSettings';
import { useMedia } from '../app/useMedia';
import { Popover } from './Popover';
import '../styles/player.css';
import { cleanSpeed, SpeedController } from './speed/SpeedController';
import { formatSpeed, useSpeed } from './speed/useSpeed';
import { MonkChip, MonkSwitch } from './MonkSwitch';
import { heldText, SpeedMenu } from './SpeedMenu';
import {
  ConnectVideoCard,
  LectureDone,
  LoopBar,
  MiniPlayerBar,
  MiniScrubBar,
  NotebookPip,
  PipSize,
  QuickNoteBox,
  QuickNoteDraft,
  StatsHud,
} from './StageParts';
import type { StudyTab } from './StudySidebar';
import type { AnyRoom } from '../together/Room';
import { useFriendsDraw } from '../together/useRoom';
import type { Together } from '../together/useTogether';
import type { StudioHandle } from './studio/PauseStudio';
import { Timeline } from './Timeline';
import { useCut } from './cut/useCut';
import { useAmbientGlow } from './useAmbientGlow';
import { useAudioFx } from './useAudioFx';
import { useClipRecorder } from './useClipRecorder';
import { useDrag } from './useDrag';
import { useFlash } from './useFlash';
import { useFullscreen } from './useFullscreen';
import { LoopRange, StartRequest, usePlayback } from './usePlayback';
import { PlayerActions, usePlayerShortcuts } from './usePlayerShortcuts';
import { useRoomPlayer } from './useRoomPlayer';
import { useStageGestures } from './useStageGestures';
import { IN_BOX, VideoBox } from './VideoBox';
import { WatchProgress } from './WatchRecorder';
import { YouTubeScreen } from './YouTubeScreen';

const loadCutBox = () => import('./cut/CutBox');
const loadStudio = () => import('./studio/PauseStudio');
const loadNotebook = () => import('../notebook/Notebook');
const loadSidebar = () => import('./StudySidebar');
const CutBox = lazy(loadCutBox);
const PauseStudio = lazy(loadStudio);
const Notebook = lazy(loadNotebook);
const StudySidebar = lazy(() => loadSidebar().then((m) => ({ default: m.StudySidebar })));
const RoomLayer = lazy(() => import('../together/RoomLayer').then((m) => ({ default: m.RoomLayer })));
const RoomChip = lazy(() => import('../together/RoomLayer').then((m) => ({ default: m.RoomChip })));
const FriendsInk = lazy(() => import('../together/FriendsInk').then((m) => ({ default: m.FriendsInk })));

type NewPage = Omit<PdfQueueItem, 'id' | 'videoId' | 'playlistId' | 'createdAt'>;
type Tone = 'default' | 'success' | 'info';

/** What the rest of the app can do with the player. */
export interface StageController {
  /** For the lecture that is open already. */
  begin: (at: number | null, play: boolean) => void;
  play: () => void;
  pause: () => void;
  saveProgress: () => void;
  /** Another lecture opens: what was drawn on the picture of this one goes into its PDF. */
  keepDrawing: () => void;
}

export interface StageActions {
  updateSettings: (change: (settings: PlayerSettings) => PlayerSettings) => void;
  toggleTheater: () => void;
  cycleLoop: () => void;
  setRange: (range: LoopRange) => void;
  progress: (progress: WatchProgress) => void;
  playing: (playing: boolean) => void;
  ended: () => void;
  replayed: (videoId: string, time: number, duration: number) => void;
  next: () => void;
  previous: () => void;
  toggleComplete: (videoId: string) => void;
  /** A picture of the lecture was put into the notebook. */
  captured: () => void;
  addBookmark: (note: { timestamp: number; title: string; note: string; tag: BookmarkTag; thumbnail?: string }) => void;
  updateBookmark: (id: string, patch: { title: string; note: string; tag: BookmarkTag }) => void;
  deleteBookmark: (id: string) => void;
  makeCard: (bookmark: Bookmark) => void;
  queuePages: (pages: NewPage[]) => void;
  deletePage: (id: string) => void;
  exportPdf: (pages?: NewPage[]) => void;
  reconnectFolder: () => void;
  chooseFolder: () => void;
  unlockFile: (videoId: string) => void;
  lost: (videoId: string) => void;
  rename: (videoId: string, title: string) => void;
  addCaptions: (videoId: string, track: SubtitleTrack) => void;
  pickCaptions: (videoId: string, trackId: string) => void;
  importCaptions: (files: File[]) => void;
  importCaptionFolder: () => void;
  saveNotebook: (videoId: string, pages: WhiteboardPage[]) => void;
  /** Opens a lecture at a time that is written in a notebook. */
  openMoment: (moment: Moment) => void;
  dropFiles: (files: FileList | File[]) => void;
  openImport: () => void;
  openShortcuts: () => void;
  openQuickMenu: () => void;
  openMini: () => void;
  expandMini: () => void;
  closeMini: () => void;
  toggleMiniSize: () => void;
  dragMini: (event: React.PointerEvent<HTMLElement>) => void;
  resetMini: () => void;
  notify: (text: string, tone?: Tone) => void;
}

interface VideoStageProps {
  playlist: Playlist;
  video: VideoItem | null;
  bookmarks: Bookmark[];
  pdfQueue: PdfQueueItem[];
  settings: PlayerSettings;
  streak: number;
  mini: boolean;
  miniSize: 'compact' | 'medium';
  theater: boolean;
  loopMode: LoopMode;
  range: LoopRange;
  timer: StudyTimer;
  monk: MonkMode;
  game: GameState | undefined;
  shortcutsOff: boolean;
  reconnecting: boolean;
  start: MutableRefObject<StartRequest | null>;
  startPage: MutableRefObject<{ videoId: string; page: number } | null>;
  controller: MutableRefObject<StageController | null>;
  actions: StageActions;
  together: StageTogether;
}

/** Watching with friends. The room itself belongs to the app, because it goes on when another page is open. */
export interface StageTogether {
  room: AnyRoom | null;
  /** The friend who leads decides what this player does. */
  isLed: boolean;
  /** The others watch something that is not open here. */
  away: Together['away'];
  /** The panel with the friends, when it is open. */
  panel: React.ReactNode;
  onToggle: () => void;
}

const QUICK_SPEEDS = [1, 1.25, 1.5, 1.75, 2];
const NO_RANGE: LoopRange = { a: null, b: null };
const HIDE_CONTROLS_MS = 2600;
const NEXT_AFTER_MS = 1900;

function filterStyle(f: VideoFilters): React.CSSProperties {
  const filters = [
    f.brightness !== 100 && `brightness(${f.brightness}%)`,
    f.contrast !== 100 && `contrast(${f.contrast}%)`,
    f.saturate !== 100 && `saturate(${f.saturate}%)`,
    f.sepia > 0 && `sepia(${f.sepia}%)`,
    f.invert > 0 && `invert(${f.invert}%)`,
  ].filter(Boolean);
  const moved = f.zoom !== 100 || f.rotate !== 0 || f.flipH;
  return {
    filter: filters.length > 0 ? filters.join(' ') : undefined,
    transform: moved ? `scale(${(f.flipH ? -f.zoom : f.zoom) / 100}, ${f.zoom / 100}) rotate(${f.rotate}deg)` : undefined,
  };
}

let volumeIsLocked: boolean | null = null;
/** iPhone and iPad ignore volume changes from a page. */
function isVolumeLocked(): boolean {
  if (volumeIsLocked === null) {
    const probe = document.createElement('video');
    probe.volume = 0.5;
    volumeIsLocked = probe.volume !== 0.5;
  }
  return volumeIsLocked;
}

function useDelayed(value: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!value) {
      setLate(false);
      return;
    }
    const timer = window.setTimeout(() => setLate(true), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return value && late;
}

export const VideoStage: React.FC<VideoStageProps> = memo((props) => {
  const { playlist, video, settings, mini, theater, loopMode, range, timer, monk, game, actions, controller, start, startPage, together } = props;
  const { room, isLed } = together;
  const stage = useRef<HTMLDivElement | null>(null);
  const picture = useRef<HTMLDivElement | null>(null);
  const glow = useRef<HTMLDivElement | null>(null);
  const captionFile = useRef<HTMLInputElement | null>(null);
  const captionFiles = useRef<HTMLInputElement | null>(null);
  const studio = useRef<StudioHandle | null>(null);
  const keeper = useRef<(() => void) | null>(null);
  const [hasDrawing, setHasDrawing] = useState(false);
  const isMini = useRef(mini);
  isMini.current = mini;

  const [osd, say] = useFlash<string>(1300);
  const [stamp, showStamp] = useFlash<{ id: number; side: 'left' | 'center' | 'right'; text: string; seconds: number }>(650);
  const stampRef = useRef(stamp);
  stampRef.current = stamp;
  const [visible, setVisible] = useState(true);
  const [menu, setMenu] = useState<StageMenu | null>(null);
  const [note, setNote] = useState<QuickNoteDraft | null>(null);
  const [stats, setStats] = useState(false);
  const [loopBar, setLoopBar] = useState(false);
  const [sidebar, setSidebar] = useState<StudyTab | null>(null);
  /** Opened from the menu, the study tools stay while the video plays. Those of the studio go with it. */
  const [sidebarStays, setSidebarStays] = useState(false);
  const chooseSidebar = useCallback((tab: StudyTab | null) => {
    setSidebar(tab);
    if (!tab) setSidebarStays(false);
  }, []);
  /** On a small screen the drawing tools only come when the student asks for them. */
  const [writing, setWriting] = useState(false);
  const [studioRoom, setStudioRoom] = useState<RibbonRoom | null>(null);
  const [inNotebook, setInNotebook] = useState(false);
  const [pip, setPip] = useState<{ open: boolean; size: PipSize }>({ open: true, size: 'normal' });
  const [holding, setHolding] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [wishes, setWishes] = useState(() => (isApp ? readWishes() : null));
  const wish = (change: Partial<Wishes>) => setWishes(saveWishes(change));

  const screen = useFullscreen(stage, !mini && Boolean(video && !video.isEphemeral));
  /** The student leaves on purpose. When the browser ends the fullscreen by itself, a drawing stays open. */
  const leaveFullscreen = useCallback(() => {
    keeper.current?.();
    screen.setSticky(false);
    screen.exit();
  }, [screen.setSticky, screen.exit]);
  const toggleFullscreen = useCallback(() => (screen.active ? leaveFullscreen() : screen.enter()), [screen.active, leaveFullscreen, screen.enter]);
  const pipDrag = useDrag(picture, 'parent', 52);
  const isYouTube = video?.sourceType === 'youtube';
  const isWebLink = video?.sourceType === 'url';
  const connected = Boolean(video && !video.isEphemeral);
  const onBreak = useTimer(timer, (t) => t.breakMinutes !== null);
  const timerRunning = useTimer(timer, (t) => t.running);

  /* ---------- Speed, clock and playback ---------- */

  const { notify } = actions;
  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  const [clock] = useState(() => new PlaybackClock());
  const [speed] = useState(() => new SpeedController(settings.playbackRate));
  useEffect(() => speed.setManual(settings.playbackRate), [speed, settings.playbackRate]);
  const speedHeld = useSpeed(speed, (s) => s.heldAt !== null);
  useEffect(() => {
    if (speedHeld) notifyRef.current(`${heldText(speed.getSnapshot().heldAt!)} Open the speed menu to see what helps.`, 'info');
  }, [speedHeld, speed]);
  const adaptiveOn = settings.audioEq.silenceSkip;

  const nextTimer = useRef(0);
  const cancelNext = useCallback(() => {
    window.clearTimeout(nextTimer.current);
    setDone(null);
  }, []);

  const adaptiveRef = useRef<ReturnType<typeof useSmartAdaptive> | null>(null);
  const showPosition = useCallback(
    (playing: boolean) => updateMediaSessionPosition(clock.duration, clock.time, speed.wanted(), playing),
    [clock, speed]
  );

  const own = usePlayback({
    video,
    clock,
    speed,
    start,
    // The buttons of a phone change the volume of the phone
    volume: isApp ? 1 : settings.volume,
    muted: settings.muted,
    range: isLed ? NO_RANGE : range,
    skipIntro: isLed ? 0 : (playlist.skipIntroSeconds ?? 0),
    skipOutro: isLed ? 0 : (playlist.skipOutroSeconds ?? 0),
    onProgress: actions.progress,
    onSeeked: (from, to) => {
      cancelNext();
      adaptiveRef.current?.seeked(from, to);
      showPosition(player.isPlaying());
    },
    onEnded: () => {
      if (!video) return;
      setDone(video.title);
      window.clearTimeout(nextTimer.current);
      nextTimer.current = window.setTimeout(() => {
        setDone(null);
        // In a room, the next lecture comes from the friend who leads
        if (isLed) return;
        if (loopMode === 'single') {
          player.seek(0);
          player.play();
        } else actions.ended();
      }, NEXT_AFTER_MS);
    },
    onLost: actions.lost,
    onTitle: actions.rename,
    say,
  });
  const player = useRoomPlayer(own, {
    room,
    isConnected: connected,
    isYouTube,
    isMuted: settings.muted || settings.volume === 0,
    speed,
    clock,
    beforePlay: () => {
      cancelNext();
      keepDrawings();
    },
    pickSpeed: (rate) => pickSpeed(rate),
    hold: (on) => setHold(on),
  });
  const { playing, seek } = player;
  useEffect(() => () => window.clearTimeout(nextTimer.current), [video?.id]);

  const track = useMemo(
    () => video?.subtitleTracks.find((t) => t.id === video.activeSubtitleId) ?? video?.subtitleTracks[0] ?? null,
    [video?.subtitleTracks, video?.activeSubtitleId]
  );
  const adaptive = useSmartAdaptive({
    on: adaptiveOn && connected && !isLed,
    speed,
    video,
    playing,
    cues: track?.cues,
    cueOffset: settings.subtitleStyle.timeOffset,
    getTime: player.getTime,
  });
  adaptiveRef.current = adaptive;

  const clip = useClipRecorder(player.videoRef, speed, say);
  const { getBars } = useAudioFx(player.videoRef, isWebLink ? 'link' : 'file', settings.audioEq, connected && !isYouTube && !isWebLink);
  const glowOn = settings.ambientGlow && !mini && !screen.active && connected;
  useAmbientGlow(glowOn, playing, glow, player.videoRef, isYouTube && video?.youtubeId ? youTubePoster(video.youtubeId) : null);

  // A new lecture starts without anything of the last one
  const { cancel: cancelClip } = clip;
  useEffect(() => {
    setNote(null);
    setMenu(null);
    chooseSidebar(null);
    setLoopBar(false);
    setDone(null);
    return cancelClip;
  }, [video?.id, cancelClip, chooseSidebar]);

  /* ---------- Controls that hide by themselves ---------- */

  const hideTimer = useRef(0);
  const wake = useCallback(() => {
    setVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setVisible(false), HIDE_CONTROLS_MS);
  }, []);
  useEffect(() => {
    wake();
    return () => window.clearTimeout(hideTimer.current);
  }, [playing, screen.active, wake]);
  const friendsDraw = useFriendsDraw(room);
  useEffect(() => {
    if (friendsDraw) setVisible(false);
  }, [friendsDraw]);
  /** The student is looking for the start or the end of the part, so the buttons for it stay. */
  const isMarking = (loopBar || range.a !== null) && (range.a === null || range.b === null);
  const controlsShown = visible || (!playing && !friendsDraw) || menu !== null || isMarking;

  /* ---------- Actions ---------- */

  const play = useCallback(() => {
    cancelNext();
    player.play();
  }, [cancelNext, player.play]);

  const toggle = useCallback(() => {
    if (player.isPlaying()) {
      player.pause();
      showStamp({ id: Date.now(), side: 'center', text: 'Pause', seconds: 0 });
      return;
    }
    if (studio.current) studio.current.resume();
    else play();
  }, [player.isPlaying, player.pause, play, showStamp]);

  const { replayed } = actions;
  const videoId = video?.id;
  const seekBy = useCallback(
    (seconds: number) => {
      const to = Math.max(0, player.getTime() + seconds);
      seek(to);
      wake();
      if (seconds < 0 && videoId && clock.duration > 0) replayed(videoId, to, clock.duration);
      const side = seconds < 0 ? 'left' : 'right';
      const total = seconds + (stampRef.current?.side === side ? stampRef.current.seconds : 0);
      showStamp({ id: Date.now(), side, text: `${total > 0 ? '+' : '−'}${Math.abs(total)}s`, seconds: total });
    },
    [player.getTime, seek, wake, videoId, clock, replayed, showStamp]
  );
  const { updateSettings } = actions;
  const shared = room?.playback;
  const pickSpeed = useCallback(
    (wanted: number) => {
      const rate = cleanSpeed(isYouTube ? Math.min(2, wanted) : wanted);
      if (shared?.pickSpeed(rate)) return;
      speed.setAdaptive(false);
      speed.setManual(rate);
      updateSettings((s) => ({
        ...s,
        playbackRate: rate,
        audioEq: s.audioEq.silenceSkip ? { ...s.audioEq, silenceSkip: false } : s.audioEq,
      }));
      say(isYouTube && wanted > 2 ? 'YouTube allows up to 2×' : `Speed ${formatSpeed(rate)}`);
    },
    [isYouTube, speed, updateSettings, say, shared]
  );
  const setAdaptive = useCallback(
    (on: boolean) => {
      if (isLed) {
        say('In a room, everybody has the same speed');
        return;
      }
      updateSettings((s) => ({ ...s, audioEq: { ...s.audioEq, silenceSkip: on } }));
      say(on ? 'Smart Adaptive on' : `Smart Adaptive off · ${formatSpeed(speed.getSnapshot().manual)}`);
    },
    [updateSettings, say, speed, isLed]
  );
  const setHold = useCallback(
    (on: boolean) => {
      if (shared?.hold(on)) return;
      const hold = on && player.isPlaying();
      speed.setHold(hold);
      setHolding(hold);
    },
    [speed, player.isPlaying, shared]
  );

  const setVolume = useCallback(
    (wanted: number) => {
      if (isApp) {
        const level = setPhoneLevel('volume', wanted);
        if (settings.muted) updateSettings((s) => ({ ...s, muted: false }));
        return say(level === 0 ? 'Sound off' : `Volume ${Math.round(level * 100)}%`);
      }
      const volume = Math.max(0, Math.min(1, Math.round(wanted * 100) / 100));
      updateSettings((s) => ({ ...s, volume, muted: volume === 0 }));
      say(volume === 0 ? 'Sound off' : `Volume ${Math.round(volume * 100)}%`);
    },
    [settings.muted, updateSettings, say]
  );
  const setBrightness = useCallback(
    (wanted: number) => {
      if (isApp) return say(`Brightness ${Math.round(setPhoneLevel('brightness', wanted / 100) * 100)}%`);
      const brightness = Math.max(35, Math.min(180, Math.round(wanted)));
      updateSettings((s) => ({ ...s, filters: { ...s.filters, brightness } }));
      say(`Brightness ${brightness}%`);
    },
    [updateSettings, say]
  );
  const toggleMute = useCallback(() => {
    const muted = !(settings.muted || settings.volume === 0);
    updateSettings((s) => ({ ...s, muted, volume: !muted && s.volume === 0 ? 0.5 : s.volume }));
    say(muted ? 'Sound off' : 'Sound on');
  }, [settings.muted, settings.volume, updateSettings, say]);

  const openNote = useCallback(() => {
    if (!connected || !video) return;
    player.pause();
    setMenu(null);
    setNote({
      time: player.getTime(),
      thumbnail: isYouTube && video.youtubeId ? youTubePoster(video.youtubeId) : captureFrame(player.videoRef.current, 480, 'image/jpeg'),
    });
  }, [connected, video, isYouTube, player.pause, player.getTime, player.videoRef]);

  const saveNote = (text: string) => {
    if (!note) return;
    const clean = text.trim();
    actions.addBookmark({
      timestamp: note.time,
      title: clean ? clean.slice(0, 64) : `Bookmark at ${formatTime(note.time)}`,
      note: clean,
      tag: 'concept',
      thumbnail: note.thumbnail,
    });
    setNote(null);
    say(`Note saved at ${formatTime(note.time)}`);
    play();
  };

  const takeSnapshot = async () => {
    if (!video) return;
    const time = player.getTime();
    const image =
      isYouTube && video.youtubeId ? await captureYouTubePoster(video.youtubeId, time) : captureFrame(player.videoRef.current, 7680, 'image/png');
    if (!image) {
      say(isWebLink ? 'Pictures of web videos cannot be saved' : 'Play the video first, then save a picture');
      return;
    }
    downloadUrl(image, `${fileNamePart(video.title)}_${formatTime(time).replace(/:/g, '-')}.png`);
    say('Picture saved');
  };

  const [captionsWanted, setCaptionsWanted] = useState<boolean | null>(null);
  const captionsOn = captionsWanted ?? (video?.subtitleTracks.length ?? 0) > 0;
  const toggleCaptions = useCallback(() => {
    setCaptionsWanted(!captionsOn);
    say(captionsOn ? 'Captions off' : 'Captions on');
  }, [captionsOn, say]);
  const { player: youTubePlayer } = player.youTube;
  useEffect(() => {
    if (!isYouTube) return;
    try {
      if (captionsOn) youTubePlayer.current?.loadModule?.('captions');
      else youTubePlayer.current?.unloadModule?.('captions');
    } catch {
      // not every YouTube video has captions
    }
  }, [captionsOn, isYouTube, youTubePlayer, player.started]);

  const loadCaptionFile = async (file: File | undefined) => {
    if (!file || !video) return;
    const cues = parseSubtitleText(await file.text().catch(() => ''));
    if (cues.length === 0) {
      notify('No captions were found in that file.', 'info');
      return;
    }
    const { trackLabel, langCode } = parseSubtitleFilename(file.name);
    actions.addCaptions(video.id, { id: generateId('sub'), label: trackLabel, lang: langCode, cues });
    setCaptionsWanted(true);
    setMenu(null);
    say(`${cues.length} captions loaded`);
  };

  const { openMini } = actions;
  const togglePip = useCallback(async () => {
    const el = player.videoRef.current;
    try {
      if (isApp && !isYouTube && (await ask<boolean>('shrink'))) return;
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (el && !isYouTube && el.readyState > 0 && document.pictureInPictureEnabled) await el.requestPictureInPicture();
      else openMini();
    } catch {
      openMini();
    }
  }, [player.videoRef, isYouTube, openMini]);

  const { toggleTheater: flipTheater, cycleLoop } = actions;
  const toggleTheater = useCallback(() => {
    leaveFullscreen();
    flipTheater();
  }, [leaveFullscreen, flipTheater]);
  const changeLoop = useCallback(() => {
    cycleLoop();
    say(loopMode === 'off' ? 'Repeat this lecture' : loopMode === 'single' ? 'Repeat the playlist' : 'Repeat off');
  }, [cycleLoop, loopMode, say]);

  const { setRange } = actions;
  const setLoopA = () => {
    const a = player.getTime();
    setRange({ a, b: range.b !== null && range.b > a ? range.b : null });
    setLoopBar(true);
    say(`Repeat from ${formatTime(a)}`);
  };
  const setLoopB = () => {
    const b = player.getTime();
    const a = range.a !== null && range.a < b - 0.3 ? range.a : Math.max(0, b - 10);
    setRange({ a, b });
    setLoopBar(true);
    say(`Repeat ${formatTime(a)} to ${formatTime(b)}`);
  };
  const clearLoop = () => {
    setRange({ a: null, b: null });
    setLoopBar(false);
    say('Repeat part off');
  };

  const smallScreen = useMedia('(max-width: 680px), (max-height: 480px)');
  /** Fingers, or not much room: the buttons lie on the picture itself. */
  const phone = useMedia('(hover: none) and (pointer: coarse)') || smallScreen || isApp;

  // On a small screen, panels lie over the lower half. Who goes to fullscreen or to the notebook wants to see all of it.
  const needsAll = smallScreen && (screen.active || inNotebook);
  const friends = useRef(together);
  friends.current = together;
  useEffect(() => {
    if (!needsAll) return;
    chooseSidebar(null);
    if (friends.current.panel) friends.current.onToggle();
  }, [needsAll, chooseSidebar]);

  /* ---------- Notebook ---------- */

  const cut = useCut({
    video,
    area: picture,
    element: player.videoRef,
    getTime: player.getTime,
    isPlaying: player.isPlaying,
    play,
    pause: player.pause,
    seek,
    filters: settings.filters,
    notebookOpen: inNotebook,
    onPlaced: actions.captured,
    onMessage: inNotebook ? (text) => notify(text, 'info') : say,
  });
  const cutting = cut.step !== null;
  const startCut = () => {
    setMenu(null);
    void cut.begin();
  };
  /** From a time in the notebook back to that second of the video. */
  const jumpTo = (moment: Moment) => {
    if (moment.videoId !== videoId) {
      actions.openMoment(moment);
      return;
    }
    seek(moment.time);
    setPip((p) => ({ open: true, size: p.size === 'minimized' ? 'normal' : p.size }));
    play();
  };

  const { setSticky, enter: enterScreen, exit: leaveScreen } = screen;
  useEffect(() => setSticky((inNotebook || hasDrawing) && !mini), [inNotebook, hasDrawing, mini, setSticky]);
  // The Back button of a phone can open another page while the player fills the screen
  const noted = useRef(inNotebook);
  noted.current = inNotebook;
  useEffect(() => {
    if (mini) leaveScreen();
    else if (noted.current) enterScreen();
  }, [mini, enterScreen, leaveScreen]);
  /** The page of the notebook that shows first. Null: where the student was. */
  const [firstPage, setFirstPage] = useState<number | null>(null);
  /** The screen was full already when the notebook was opened. */
  const wasFull = useRef(false);
  const openNotebook = (page: number | null = null) => {
    wasFull.current = screen.active;
    setFirstPage(page);
    setMenu(null);
    chooseSidebar(null);
    setInNotebook(true);
    setPip((p) => ({ open: true, size: smallScreen ? 'minimized' : p.size === 'minimized' ? 'normal' : p.size }));
    screen.enter();
  };
  // Somebody clicked on a page of this notebook, for example in the universe
  useEffect(() => {
    const wanted = startPage.current;
    if (mini || !connected || !wanted) return;
    startPage.current = null;
    if (wanted.videoId === videoId) openNotebook(wanted.page);
    // Only when the lecture opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mini, connected, videoId]);
  const backToVideo = useCallback(() => {
    setInNotebook(false);
    pipDrag.reset();
    screen.enter();
    play();
  }, [pipDrag.reset, screen.enter, play]);
  useEffect(() => {
    if (!isApp || !inNotebook) return;
    const onBack = (event: Event) => {
      event.preventDefault();
      setInNotebook(false);
      if (!wasFull.current) screen.exit();
    };
    window.addEventListener(BACK, onBack);
    return () => window.removeEventListener(BACK, onBack);
  }, [inNotebook, screen.exit]);

  /* ---------- Pause Studio ---------- */

  const mayWrite =
    screen.active && !mini && connected && !playing && !player.starting && !note && !player.error && !inNotebook && done === null && !onBreak;
  const studioOpen = useDelayed(mayWrite && (writing || !smallScreen), 80);
  useEffect(() => {
    if (!studioOpen && !sidebarStays) setSidebar(null);
  }, [studioOpen, sidebarStays]);
  useEffect(() => {
    if (playing) setWriting(false);
  }, [playing]);
  const writeOnVideo = () => {
    setMenu(null);
    player.pause();
    setWriting(true);
    screen.enter();
  };

  // What was drawn together goes into the PDF of everybody, also when somebody else plays on
  const shots = useRef<typeof import('./studio/shot') | null>(null);
  useEffect(() => {
    if (room) void import('./studio/shot').then((m) => (shots.current = m)).catch(() => {});
  }, [room]);
  const keepDrawings = () => {
    if (studio.current) {
      studio.current.keep();
      return;
    }
    const layers = room?.board.layers() ?? [];
    if (layers.length === 0 || !shots.current || !video) return;
    const { FRAME_W, takeShot } = shots.current;
    const el = isYouTube ? null : player.videoRef.current;
    const time = player.getTime();
    const label = formatTime(time);
    const frameHeight = Math.round((FRAME_W * (el?.videoHeight || 9)) / (el?.videoWidth || 16));
    const shot = takeShot({ video: el, poster: null, filters: settings.filters, frameHeight, time: label }, layers, 1280 / FRAME_W);
    if (!shot) return;
    actions.queuePages([
      { timestamp: time, timestampLabel: label, label: 'Drawn together', jpegDataUrl: shot.jpeg, width: shot.width, height: shot.height },
    ]);
    say('The drawing is saved for your PDF');
  };

  // Get the heavy tools while nothing else happens, so they open at once later (also without internet)
  useEffect(() => {
    if (!player.started) return;
    const later = window.setTimeout(() => void Promise.all([loadCutBox(), loadStudio(), loadNotebook(), loadSidebar()]).catch(() => {}), 4000);
    return () => window.clearTimeout(later);
  }, [player.started]);

  /* ---------- Keyboard, mouse, fingers ---------- */

  const escape = () => {
    if (menu) setMenu(null);
    else if (sidebar) chooseSidebar(null);
    else if (stats) setStats(false);
    else if (screen.active) leaveFullscreen();
    else return false;
    return true;
  };
  const shortcuts: PlayerActions = {
    togglePlay: toggle,
    setHold,
    seekBy,
    seekToPart: (part) => seek(clock.duration * part),
    stepFrame: (direction) => {
      player.pause();
      seek(player.getTime() + direction / 30);
      say(formatTime(player.getTime(), true));
    },
    stepSpeed: (direction) => pickSpeed(speed.getSnapshot().manual + direction * 0.25),
    changeVolume: (step) => setVolume((settings.muted ? 0 : settings.volume) + step),
    changeBrightness: (step) => setBrightness(settings.filters.brightness + step),
    toggleMute,
    toggleFullscreen,
    toggleTheater,
    togglePip: () => void togglePip(),
    toggleCaptions,
    openQuickNote: openNote,
    cutToNotebook: startCut,
    takeSnapshot: () => void takeSnapshot(),
    setLoopStart: setLoopA,
    setLoopEnd: setLoopB,
    clearLoop,
    next: actions.next,
    previous: actions.previous,
    toggleComplete: () => {
      if (!video) return;
      say(video.completed ? 'Marked as not finished' : 'Lecture finished');
      actions.toggleComplete(video.id);
    },
    toggleStats: () => setStats((on) => !on),
    openShortcuts: actions.openShortcuts,
    escape,
  };
  const keysOn = !mini && !props.shortcutsOff && !inNotebook && !note && !cutting && connected;
  usePlayerShortcuts(keysOn, shortcuts, () => studio.current);

  useStageGestures(picture, !mini && !inNotebook && connected && !note && !cutting, {
    swipes: screen.active,
    onTap: () => (visible && playing ? setVisible(false) : wake()),
    onClick: toggle,
    onDoubleTap: (side) => (side === 'center' ? toggleFullscreen() : seekBy(side === 'left' ? -10 : 10)),
    onHold: setHold,
    getLevel: (kind) =>
      isApp
        ? kind === 'volume'
          ? levels.volume
          : levels.brightness * 100
        : kind === 'volume'
          ? settings.muted
            ? 0
            : settings.volume
          : settings.filters.brightness,
    setLevel: (kind, value) => (kind === 'volume' ? setVolume(value) : setBrightness(value)),
    onWheelSeek: (direction) => seekBy(direction * 5),
  });

  /* ---------- The rest of the app and the system ---------- */

  const { playing: reportPlaying } = actions;
  useEffect(() => {
    reportPlaying(playing);
    showPosition(playing);
  }, [playing, reportPlaying, showPosition]);

  useEffect(() => {
    controller.current = {
      begin: player.begin,
      play,
      pause: player.pause,
      saveProgress: player.saveProgress,
      keepDrawing: () => keeper.current?.(),
    };
    return () => {
      controller.current = null;
    };
  }, [controller, player.begin, play, player.pause, player.saveProgress]);

  useEffect(() => {
    if (video) updateMediaSessionMetadata(video.title, playlist.name, video.folder || 'Smart Video Player Pro');
  }, [video?.title, video?.folder, playlist.name]);
  // Android shows the picture of a file in its small window. YouTube does not allow that
  useEffect(() => {
    if (isApp) tellPicture(connected && !isYouTube ? player.videoRef.current : null);
  }, [connected, isYouTube, video?.src, playing, player.videoRef]);
  const { next, previous } = actions;
  useEffect(
    () =>
      bindMediaSessionHandlers({
        onPlay: play,
        onPause: player.pause,
        onPrev: previous,
        onNext: next,
        onSeekRelative: seekBy,
        onSeekTo: seek,
      }),
    [play, player.pause, previous, next, seekBy, seek]
  );

  const videoStyle = useMemo(() => ({ ...IN_BOX, ...filterStyle(settings.filters) }), [settings.filters]);
  const ownBookmarks = useMemo(() => props.bookmarks.filter((b) => b.videoId === videoId), [props.bookmarks, videoId]);
  const ownPages = useMemo(() => props.pdfQueue.filter((page) => page.videoId === videoId), [props.pdfQueue, videoId]);
  const showPicture = connected && (isYouTube || Boolean(video?.src));

  /* ---------- Menus: the same parts for computers and phones ---------- */

  const closeMenu = useCallback(() => setMenu(null), []);
  const openTogether = () => {
    setMenu(null);
    chooseSidebar(null);
    together.onToggle();
  };
  const openTools = (tab: StudyTab) => {
    setMenu(null);
    if (together.panel) together.onToggle();
    setSidebar(tab);
    setSidebarStays(true);
  };
  const autoPlay = {
    label: 'Auto-play next',
    on: settings.autoPlayNext,
    onChange: (on: boolean) => updateSettings((s) => ({ ...s, autoPlayNext: on })),
  };
  const toggles = [
    ...(isYouTube
      ? [
          {
            label: 'Best YouTube quality',
            note: <small>Up to 4K. It needs more internet data</small>,
            on: !settings.youTubeSavesData,
            onChange: (on: boolean) => updateSettings((s) => ({ ...s, youTubeSavesData: !on })),
          },
        ]
      : []),
    { label: 'Ambient glow', on: settings.ambientGlow, onChange: (on: boolean) => updateSettings((s) => ({ ...s, ambientGlow: on })) },
    { label: 'Repeat a part (A–B)', on: loopBar || range.a !== null, onChange: (on: boolean) => (on ? setLoopBar(true) : clearLoop()) },
    { label: 'Stats for nerds', on: stats, onChange: setStats },
    ...(isApp && wishes && !isYouTube
      ? [
          { label: 'Small window when you leave the app', on: wishes.window, onChange: (on: boolean) => wish({ window: on }) },
          { label: 'Sound goes on with the screen off', on: wishes.sound, onChange: (on: boolean) => wish({ sound: on }) },
        ]
      : []),
  ];
  const phoneActions: PhoneAction[] = [
    { label: 'Watch together', icon: <Users size={20} />, run: openTogether },
    { label: 'Notebook', icon: <BookOpen size={20} />, run: () => openNotebook() },
    { label: 'Write on video', icon: <Pencil size={20} />, run: writeOnVideo },
    { label: 'Quick note', icon: <BookmarkIcon size={20} />, run: openNote },
    { label: 'Save picture', icon: <ImageDown size={20} />, run: () => void takeSnapshot() },
    { label: 'Notes, pages', icon: <NotebookText size={20} />, run: () => openTools('notes') },
    { label: 'Picture, sound', icon: <Sliders size={20} />, run: () => openTools('fx') },
    { label: 'Timer', icon: <Timer size={20} />, run: () => openTools('timer') },
    { label: 'Small window', icon: <PictureInPicture2 size={20} />, run: () => void togglePip() },
  ].map((action) => ({
    ...action,
    run: () => {
      setMenu(null);
      action.run();
    },
  }));
  const monkSwitch = <MonkSwitch monk={monk} iron={game?.iron ?? 0} />;
  const hasLecture = (by: 1 | -1) => neighbour(playlist, videoId ?? '', by, loopMode === 'playlist') !== null;
  const timeline = video && (
    <Timeline
      clock={clock}
      video={video}
      bookmarks={ownBookmarks}
      abRange={range}
      showPreview={settings.showThumbPreview}
      asleep={!controlsShown}
      onSeek={seek}
      onSeekBy={seekBy}
    />
  );
  const hasClip = !isYouTube && !isWebLink && video && range.a !== null && range.b !== null;
  const repeatBar = (loopBar || range.a !== null) && connected && !mini && !inNotebook && !studioOpen && (
    <LoopBar
      a={range.a}
      b={range.b}
      recording={clip.recording}
      onA={setLoopA}
      onB={setLoopB}
      onClip={hasClip ? () => clip.record(video.title, range.a!, range.b!) : null}
      onClose={clearLoop}
    />
  );
  const captionMenu = video && (
    <CaptionMenu
      on={captionsOn}
      tracks={video.subtitleTracks}
      activeTrackId={track?.id}
      style={settings.subtitleStyle}
      onToggle={toggleCaptions}
      onStyle={(patch) => updateSettings((s) => ({ ...s, subtitleStyle: { ...s.subtitleStyle, ...patch } }))}
      onPickTrack={(id) => {
        actions.pickCaptions(video.id, id);
        setCaptionsWanted(true);
      }}
      onLoadFile={() => captionFile.current?.click()}
      onLoadFolder={() => {
        setCaptionsWanted(null);
        setMenu(null);
        actions.importCaptionFolder();
      }}
      onLoadMany={() => captionFiles.current?.click()}
    />
  );

  /* ---------- Layout ---------- */

  const pipStyle: React.CSSProperties | undefined =
    inNotebook && pip.open && pipDrag.place ? { left: pipDrag.place.x, top: pipDrag.place.y, right: 'auto', bottom: 'auto' } : undefined;

  return (
    <div className={`player ${mini ? 'is-mini' : (sidebar || together.panel) && !screen.active ? 'has-side' : ''}`}>
      {!mini && video && <h1 className="sr-only">{video.title}</h1>}
      {mini && video && (
        <MiniPlayerBar
          title={video.title}
          playing={playing}
          size={props.miniSize}
          onTogglePlay={toggle}
          onToggleSize={actions.toggleMiniSize}
          onExpand={actions.expandMini}
          onClose={actions.closeMini}
          onDragStart={actions.dragMini}
          onDragReset={actions.resetMini}
        />
      )}

      {!mini && (
        <div className="player-top">
          <div className="player-top-left">
            <span className="chip is-yellow streak" title="Study streak in days">
              <Flame size={16} fill="currentColor" /> <span className="num">{props.streak}</span>
            </span>
            <MonkChip monk={monk} />
            {room && (
              <Suspense fallback={null}>
                <RoomChip room={room} onClick={openTogether} />
              </Suspense>
            )}
          </div>
          <DigitalClock variant="compact" />
          <button className="btn is-icon is-small" onClick={actions.openQuickMenu} aria-label="Open menu">
            <Menu size={18} strokeWidth={2.4} />
          </button>
        </div>
      )}

      <div ref={stage} className={`player-frame ${screen.active ? 'is-full' : ''}`}>
        <div className={`stage-place ${glowOn ? 'has-glow' : ''}`}>
          {glowOn && <div ref={glow} className="stage-glow" />}
          <div
            className={`stage ${inNotebook ? 'in-notebook' : ''} ${studioOpen ? 'in-studio' : ''} ${
              playing && !controlsShown && !inNotebook ? 'is-idle' : ''
            }`}
            data-room={studioOpen ? (studioRoom ?? undefined) : undefined}
            onPointerMove={(event) => event.pointerType !== 'touch' && wake()}
            onPointerLeave={(event) => event.pointerType === 'mouse' && setVisible(false)}
            onDragOver={(event) => {
              if (inNotebook || !event.dataTransfer.types.includes('Files')) return;
              event.preventDefault();
              setDropping(true);
            }}
            onDragLeave={() => setDropping(false)}
            onDrop={(event) => {
              setDropping(false);
              if (inNotebook || event.dataTransfer.files.length === 0) return;
              event.preventDefault();
              actions.dropFiles(event.dataTransfer.files);
            }}
          >
            {dropping && (
              <div className="stage-card is-drop">
                <Upload size={36} />
                <h2>Drop videos or captions here</h2>
                <p>They stay on your device. Nothing is uploaded or copied.</p>
              </div>
            )}

            <div
              ref={picture}
              className={`picture ${inNotebook && !cut.inFront ? (pip.open ? `is-pip is-pip-${pip.size} ${pipDrag.dragging ? 'is-dragging' : ''}` : 'is-away') : ''}`}
              style={pipStyle}
              onClick={mini && connected ? toggle : undefined}
            >
              {inNotebook && !cut.inFront && pip.open && connected && (
                <NotebookPip
                  size={pip.size}
                  playing={playing}
                  onSize={(size) => setPip({ open: true, size })}
                  onDragStart={pipDrag.startDrag}
                  onDragReset={pipDrag.reset}
                  onTogglePlay={toggle}
                  onSeekBy={seekBy}
                  onExpand={backToVideo}
                  onClose={() => {
                    setPip((p) => ({ ...p, open: false }));
                    player.pause();
                  }}
                />
              )}

              {!video && (
                <div className="stage-card">
                  <h2>No lecture yet</h2>
                  <p>Add videos from your device, a whole course folder, or a YouTube link.</p>
                  <button className="btn is-yellow" onClick={actions.openImport}>
                    <Upload size={15} /> Add lectures
                  </button>
                </div>
              )}

              {video?.isEphemeral && !mini && (
                <ConnectVideoCard
                  video={video}
                  hasFolder={Boolean(playlist.hasPersistentFolder)}
                  busy={props.reconnecting}
                  onReconnect={actions.reconnectFolder}
                  onChooseFolder={actions.chooseFolder}
                  onUnlockFile={() => actions.unlockFile(video.id)}
                  onImport={actions.openImport}
                  onFiles={actions.dropFiles}
                />
              )}

              {video && !isYouTube && (
                <VideoBox hidden={!showPicture}>
                  <video
                    key={isWebLink ? 'link' : 'file'}
                    ref={player.bindVideo}
                    style={videoStyle}
                    src={video.src || undefined}
                    playsInline
                    {...player.videoEvents}
                  />
                </VideoBox>
              )}
              {connected && !isYouTube && !video?.src && <div className="stage-wait">Opening your video…</div>}

              {video && isYouTube && connected && (
                <div className="youtube" style={{ filter: videoStyle.filter }}>
                  <YouTubeScreen isBest={!settings.youTubeSavesData} isPhone={phone}>
                    {player.youTube.apiMissing ? (
                      <iframe
                        ref={player.bindEmbed}
                        src={`https://www.youtube-nocookie.com/embed/${video.youtubeId}?controls=0&rel=0&modestbranding=1&disablekb=1&fs=0&iv_load_policy=3&playsinline=1&enablejsapi=1`}
                        title={video.title}
                        allow="autoplay; encrypted-media; picture-in-picture"
                      />
                    ) : (
                      <div ref={player.youTubeHost} className="youtube-host" />
                    )}
                  </YouTubeScreen>
                  {!player.started && <img src={youTubePoster(video.youtubeId ?? '')} alt="" referrerPolicy="no-referrer" />}
                  <div className="youtube-shield" data-picture />
                </div>
              )}

              {room && connected && !mini && !inNotebook && (
                <Suspense fallback={null}>
                  <FriendsInk room={room} picture={picture} video={player.videoRef} playing={playing} />
                </Suspense>
              )}

              {player.error && video && !mini && (
                <div className="stage-card" role="alert">
                  <h2>{player.error.title}</h2>
                  <p>{player.error.text}</p>
                  <div className="stage-card-actions">
                    {isYouTube && (
                      <a
                        className="btn is-yellow"
                        href={`https://www.youtube.com/watch?v=${video.youtubeId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open on YouTube
                      </a>
                    )}
                    <button className="btn" onClick={actions.openImport}>
                      <Upload size={14} /> Add another video
                    </button>
                  </div>
                </div>
              )}
            </div>

            {player.missing && !player.error && !mini && (
              <div className="stage-card" role="alert">
                <h2>{MISSING[player.missing].title}</h2>
                <p>{MISSING[player.missing].text}</p>
                <div className="stage-card-actions">
                  <button className="btn is-yellow" onClick={play}>
                    {MISSING[player.missing].button}
                  </button>
                </div>
              </div>
            )}

            {!mini && !studioOpen && !inNotebook && (
              <div className={`stage-title ${phone ? 'is-phone' : ''} ${controlsShown || !connected ? '' : 'is-hidden'}`}>
                {connected && <span className="is-cut">{video?.title}</span>}
                {/* A phone held sideways has no room for the bar above the video */}
                <button className="btn is-icon is-small stage-menu" onClick={actions.openQuickMenu} aria-label="Open menu">
                  <Menu size={18} strokeWidth={2.4} />
                </button>
              </div>
            )}

            <input
              ref={captionFile}
              type="file"
              accept=".srt,.vtt,text/vtt"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                void loadCaptionFile(file);
                event.target.value = '';
              }}
            />
            <input
              ref={captionFiles}
              type="file"
              multiple
              accept=".srt,.vtt,text/vtt,application/x-subrip"
              hidden
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = '';
                if (files.length === 0) return;
                setCaptionsWanted(null);
                setMenu(null);
                actions.importCaptions(files);
              }}
            />

            {captionsOn && connected && !mini && !studioOpen && !inNotebook && (
              <Captions
                clock={clock}
                video={player.videoRef}
                track={track}
                style={settings.subtitleStyle}
                place={menu === 'captions' ? 'top' : !controlsShown ? 'low' : phone ? 'behind' : repeatBar ? 'high' : 'raised'}
                onLoadFile={() => captionFile.current?.click()}
              />
            )}

            {screen.active && connected && !mini && (
              <Suspense fallback={null}>
                <PauseStudio
                  open={studioOpen}
                  handle={studio}
                  keeper={keeper}
                  playing={playing}
                  isNative={screen.native}
                  video={player.videoRef}
                  picture={picture}
                  youtubeId={isYouTube ? video?.youtubeId : undefined}
                  filters={settings.filters}
                  clock={clock}
                  queued={ownPages.length}
                  notes={ownBookmarks.length + ownPages.length}
                  timerRunning={timerRunning}
                  sidebar={sidebar}
                  onSidebar={chooseSidebar}
                  onQueue={actions.queuePages}
                  onExportPdf={actions.exportPdf}
                  onCut={(drawing) => void cut.begin(drawing)}
                  onResume={play}
                  onLeave={smallScreen ? () => setWriting(false) : leaveFullscreen}
                  onRoom={setStudioRoom}
                  onWork={setHasDrawing}
                  onVolume={(step) => setVolume(settings.volume + step)}
                  onBrightness={(step) => setBrightness(settings.filters.brightness + step)}
                  onSay={(text) => (isMini.current ? notify(text, 'success') : say(text))}
                  board={room?.board ?? null}
                />
              </Suspense>
            )}
            {room && !mini && (
              <Suspense fallback={null}>
                <RoomLayer room={room} away={together.away} isPanelOpen={Boolean(together.panel)} onOpen={openTogether} onSay={say} />
              </Suspense>
            )}

            {showPicture && !phone && !mini && !playing && !player.started && !player.starting && !studioOpen && !inNotebook && !player.error && (
              <button className="start-play" onClick={toggle} aria-label="Play lecture">
                <PlayIcon size={38} />
              </button>
            )}
            {mayWrite && smallScreen && !studioOpen && player.started && (
              <button className="btn is-small is-yellow write-here" onClick={() => setWriting(true)}>
                <Pencil size={16} /> Write on the video
              </button>
            )}

            {stamp && !mini && (
              <div key={stamp.id} className={`stamp is-${stamp.side}`}>
                {stamp.text}
              </div>
            )}
            {done && !mini && video && (
              <LectureDone
                title={done}
                gain={game?.news.find((news) => news.kind === 'gain' && news.title === done)}
                part={video.completed && !video.earned ? coverage(video.seen, video.duration) : undefined}
                party={partyOf(game?.wears.party)}
              />
            )}
            {clip.recording && !mini && <div className="osd is-recording">● Recording clip…</div>}
            {osd && !mini && <div className="osd">{osd}</div>}
            {holding && !mini && (
              <div className="osd">
                <Zap size={15} fill="currentColor" /> 2× while you hold
              </div>
            )}
            {!phone && controlsShown && repeatBar}
            {stats && video && !mini && (
              <StatsHud
                clock={clock}
                speed={speed}
                video={player.videoRef}
                youTube={isYouTube ? player.youTube.player : null}
                source={video.sourceType}
                boost={settings.audioEq.volumeBoost}
                onClose={() => setStats(false)}
              />
            )}

            {video && connected && phone && !mini && !inNotebook && !studioOpen && !note && done === null && (
              <PhoneControls
                clock={clock}
                speed={speed}
                visible={controlsShown}
                playing={playing}
                repeat={repeatBar}
                isMarking={isMarking}
                adaptiveOn={adaptiveOn}
                captionsOn={captionsOn}
                fullscreen={screen.active}
                hasPrevious={hasLecture(-1)}
                hasNext={hasLecture(1)}
                timeline={timeline}
                onTogglePlay={toggle}
                onPrevious={actions.previous}
                onNext={actions.next}
                onCut={startCut}
                onNotebook={() => openNotebook()}
                onCaptions={() => (isYouTube || track ? toggleCaptions() : setMenu('captions'))}
                onSettings={() => setMenu('more')}
                onFullscreen={toggleFullscreen}
              />
            )}
            {video && connected && phone && !mini && menu && (
              <Popover label="Speed and settings" sheet onClose={closeMenu}>
                <PhoneSettings
                  page={menu}
                  speed={speed}
                  adaptive={adaptive}
                  adaptiveOn={adaptiveOn}
                  isYouTube={isYouTube}
                  captions={captionsOn ? (track?.label ?? 'On') : 'Off'}
                  loopMode={loopMode}
                  autoPlay={autoPlay}
                  toggles={toggles}
                  actions={phoneActions}
                  captionMenu={captionMenu}
                  monkSwitch={monkSwitch}
                  onPage={setMenu}
                  onPick={pickSpeed}
                  onAdaptive={setAdaptive}
                  onLoop={changeLoop}
                />
              </Popover>
            )}
            {video && connected && !phone && !mini && !inNotebook && !(studioOpen && studioRoom) && (
              <Controls
                clock={clock}
                speed={speed}
                visible={controlsShown}
                playing={playing}
                volume={settings.volume}
                muted={settings.muted}
                volumeLocked={isVolumeLocked()}
                boost={settings.audioEq.enabled ? settings.audioEq.volumeBoost : 100}
                adaptiveOn={adaptiveOn}
                captionsOn={captionsOn}
                loopMode={loopMode}
                theater={theater}
                fullscreen={screen.active}
                menu={menu}
                onMenu={setMenu}
                speedMenu={
                  <SpeedMenu
                    speed={speed}
                    adaptive={adaptive}
                    adaptiveOn={adaptiveOn}
                    isYouTube={isYouTube}
                    onPick={pickSpeed}
                    onAdaptive={setAdaptive}
                    timer={timer}
                    monkSwitch={monkSwitch}
                    onTools={openTools}
                    toggles={[autoPlay, ...toggles]}
                  />
                }
                captionMenu={captionMenu}
                timeline={timeline}
                onTogglePlay={toggle}
                onSeekBy={seekBy}
                onPrevious={actions.previous}
                onNext={actions.next}
                onVolume={setVolume}
                onToggleMute={toggleMute}
                onCycleSpeed={() => pickSpeed(QUICK_SPEEDS[(QUICK_SPEEDS.indexOf(settings.playbackRate) + 1) % QUICK_SPEEDS.length])}
                onToggleCaptions={toggleCaptions}
                onNotebook={() => openNotebook()}
                onWrite={writeOnVideo}
                onQuickNote={openNote}
                onCut={startCut}
                onSnapshot={() => void takeSnapshot()}
                onLoop={changeLoop}
                onPip={() => void togglePip()}
                onTheater={toggleTheater}
                onFullscreen={toggleFullscreen}
                isTogether={room !== null}
                onTogether={openTogether}
              />
            )}
            {mini && video && <MiniScrubBar clock={clock} onSeek={seek} />}

            {cut.step && !mini && (
              <Suspense fallback={null}>
                <CutBox
                  step={cut.step}
                  picture={inNotebook ? null : picture.current}
                  onTake={(part) => void cut.take(part)}
                  onFindBoard={cut.findBoard}
                  onAllow={() => void cut.allow()}
                  onStandIn={() => void cut.takeStandIn()}
                  onCancel={cut.cancel}
                />
              </Suspense>
            )}

            {note && !mini && (
              <QuickNoteBox
                draft={note}
                onSave={saveNote}
                onCancel={() => {
                  setNote(null);
                  play();
                }}
              />
            )}

            {inNotebook && video && connected && !mini && (
              <Suspense fallback={<div className="notebook-soon" />}>
                <Notebook
                  key={video.id}
                  videoId={video.id}
                  videoTitle={video.title}
                  playlistName={playlist.name}
                  savedPages={video.whiteboardPages}
                  startAt={firstPage}
                  pipOpen={pip.open}
                  onShowPip={() => setPip({ open: true, size: 'normal' })}
                  onBackToVideo={backToVideo}
                  onCut={() => cut.begin()}
                  onJump={jumpTo}
                  onFilesChosen={screen.enter}
                  onSave={actions.saveNotebook}
                  onNotify={notify}
                />
              </Suspense>
            )}
          </div>
        </div>

        {together.panel && !mini && (
          <aside className="study-side together-side" aria-label="Watch together" data-own-scroll>
            {together.panel}
          </aside>
        )}
        {sidebar && !together.panel && !mini && (
          <Suspense fallback={null}>
            <StudySidebar
              tab={sidebar}
              bookmarks={ownBookmarks}
              pages={ownPages}
              playing={playing}
              settings={settings}
              timer={timer}
              onTab={chooseSidebar}
              onSeek={seek}
              getBars={getBars}
              onUpdateBookmark={actions.updateBookmark}
              onDeleteBookmark={actions.deleteBookmark}
              onMakeCard={actions.makeCard}
              onDeletePage={actions.deletePage}
              onExportPdf={() => actions.exportPdf()}
              onUpdateSettings={updateSettings}
              onAdaptive={setAdaptive}
              onClose={() => chooseSidebar(null)}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
});
